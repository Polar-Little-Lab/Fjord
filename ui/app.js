'use strict'
const $ = (q) => document.querySelector(q),
  $$ = (q) => [...document.querySelectorAll(q)]
const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const icon = (k, size = 16) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
  (glyphs[k] || glyphs.CircleDot) +
  '</svg>'
let marked = new Set(),
  viewState = { hidden: [], solo: [] }
const labels = {
  fileTree: '트리 보기',
  fileList: '목록 보기',
  stage: '스테이징',
  unstage: '스테이징 해제',
  new: '저장소 열기',
  home: '새 탭',
  backTab: '탭 닫기',
  close: '탭 닫기',
  right: '오른쪽 패널',
  left: '왼쪽 패널',
  terminal: '터미널',
  palette: '명령 검색',
  refresh: '새로 고침',
  commitPush: '커밋 후 Push',
  search: '검색',
  settings: '설정',
  columnMenu: '그래프 열 설정',
  workspaces: '워크스페이스',
  cancel: '닫기',
  prevMatch: '이전 검색 결과',
  nextMatch: '다음 검색 결과',
  authorFilter: '작성자 필터',
  pickTab: '열린 탭 목록',
  commitPush: '커밋 후 Push',
  fileList: '파일 목록',
  fileTree: '파일 트리',
  columnMenu: '그래프 열 설정',
  close: '탭 닫기',
}
const colors = ['#77aeed', '#c795f0', '#eda75c', '#64c3ce', '#ed8999', '#bdb0ff']
const btn = (a, k, t = '', v = '', cls = '') =>
  '<button type="button" class="' +
  cls +
  '" data-a="' +
  a +
  '" data-v="' +
  esc(v) +
  '" title="' +
  esc(t || labels[a] || a) +
  '\x22 aria-label=\x22' +
  esc(t || labels[a] || a) +
  '">' +
  (k ? icon(k) : '') +
  (t ? '<span class="ell">' + esc(t) + '</span>' : '') +
  '</button>'
const grow = '<span class="grow"></span>',
  sep = '<i class="sep"></i>'
const center = $('#center'),
  panel = $('article'),
  dialog = $('dialog'),
  menu = $('#menu')
let s,
  selected = '',
  details,
  viewer,
  limit = 400,
  tabs = [],
  recents = JSON.parse(localStorage.fjordRecent || '[]'),
  draft = {},
  waiting = false,
  serial = 0,
  timer,
  query = '',
  filter = '',
  currentFile,
  staged = false
function toast(msg) {
  clearTimeout(timer)
  $('#toast').hidden = false
  $('#toast').textContent = msg
  timer = setTimeout(() => ($('#toast').hidden = true), 4600)
}
async function api(op, data = {}) {
  const response = await fetch('/api', {
    method: 'POST',
    headers: { 'X-Key': $('meta[name=token]').content, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      root: s?.root,
      ...data,
      op,
      profile: typeof pref === 'undefined' ? undefined : pref.cliByRepo?.[s?.root],
    }),
  })
  const { error, result } = await response.json()
  if (error) throw Error(error)
  return result
}
function form(title, fields, submit = '확인') {
  if (dialog.open) dialog.close()
  dialog.classList.remove('wide')
  dialog.onkeydown = null
  dialog.setAttribute('aria-label', title)
  dialog.innerHTML =
    '<form method="dialog"><h3 id="formHeading">' +
    esc(title) +
    '</h3>' +
    fields
      .map(
        ([key, label, value = '', type = 'text']) =>
          '<label>' +
          esc(label) +
          '<div class="flex">' +
          (type === 'textarea'
            ? '<textarea required name="' + key + '">' + esc(value) + '</textarea>'
            : '<input required type="' + type + '" name="' + key + '" value="' + esc(value) + '">') +
          (key === 'root' && document.body.dataset.native === 'yes' ? btn('pick', 'FolderOpen') : '') +
          '</div></label>',
      )
      .join('') +
    '<div class="flex formActions">' +
    grow +
    btn('cancel', null, '취소') +
    '<button class="primary">' +
    esc(submit) +
    '</button></div></form>'
  dialog.returnValue = ''
  dialog.showModal()
  return new Promise((resolve) => {
    const currentForm = dialog.querySelector('form')
    currentForm.onsubmit = (e) => {
      e.preventDefault()
      const values = Object.fromEntries(new FormData(currentForm))
      dialog.onclose = null
      dialog.close('yes')
      resolve(values)
    }
    // A close event from the menu that launched this form can arrive after showModal.
    dialog.onclose = () => {
      if (dialog.open || !currentForm.isConnected) return
      dialog.onclose = null
      resolve(null)
    }
  })
}
async function openRoot(op = 'open', root) {
  const d = root
    ? { root }
    : await form({ open: '저장소 열기', init: '새 저장소', clone: '저장소 복제' }[op], [
        ...(op === 'clone'
          ? [
              ['value', '원격 URL'],
              ['depth', '이력 깊이 · 0은 전체', 0, 'number'],
            ]
          : []),
        ['root', '폴더의 절대 경로'],
      ])
  if (!d) return
  if (d.depth) d.depth = Number(d.depth)
  const ticket = ++serial
  d.limit = pref.graphDepth || 2000
  const r = op === 'clone' ? await cloneWithProgress(d) : await api(op, d)
  if (ticket !== serial) return
  clearTimeout(timer)
  $('#toast').hidden = true
  marked.clear()
  commitAnchor = ''
  viewState = { hidden: [], solo: [] }
  s = r
  if (typeof followTerminal === 'function') followTerminal(s.root)
  if (typeof fileQuery !== 'undefined') fileQuery = ''
  query = filter = selected = ''
  limit = d.limit
  viewer = currentFile = details = null
  tabs = [...new Set([...tabs, r.root])]
  recents = [r.root, ...recents.filter((x) => x !== r.root)].slice(0, 12)
  localStorage.fjordRecent = JSON.stringify(recents)
  if (!draft[r.root]) {
    const tpl = await api('template').catch(() => '')
    if (ticket !== serial) return
    draft[r.root] = tpl.trimEnd()
  }
  render()
}
async function refresh() {
  if (!s) return
  const ticket = ++serial,
    r = await api('state', { limit })
  if (ticket !== serial) return
  marked.clear()
  commitAnchor = ''
  s = r
  viewer = details = currentFile = null
  selected = ''
  render()
}
async function change(op, data = {}, prompt) {
  if (waiting || !s) return
  if (prompt && !confirm(prompt + '\n' + s.root + ' · ' + s.branch)) return
  waiting = true
  serial++
  $('footer').textContent = 'Git · ' + op + ' …'
  let error
  try {
    if (['fetch', 'pull', 'push', 'pushTag', 'submodule', 'lfs'].includes(op))
      await cloneWithProgress(data, op)
    else await api(op, data)
    if (op === 'commit') {
      draft[s.root] = ''
      fileQuery = ''
    }
  } catch (e) {
    error = e
  }
  try {
    await refresh()
  } finally {
    waiting = false
  }
  if (error) throw error
  toast(
    {
      hunk: data.cached ? '선택 변경 스테이징 해제' : '선택 변경 스테이징 완료',
      stashFilesSelected: '선택한 파일을 보관했습니다.',
      ignore: '무시 규칙을 추가했습니다.',
      stackPush: '스택 Push 완료',
      stackUndo: '재배치 전으로 되돌렸습니다.',
      stage: '스테이징 완료',
      stageFiles: (data.names?.length || 0) + '개 파일 스테이징 완료',
      unstageFiles: (data.names?.length || 0) + '개 파일 스테이징 해제',
      resolveRename: '이름 변경 충돌 해결 완료',
      resolved: '충돌 해결 및 스테이징 완료',
      unstage: '스테이징 해제',
      cherries: 'Cherry-pick 완료',
    }[op] || '작업 완료 · ' + op,
  )
}
function render() {
  if (s && typeof syncTreeGroup === 'function') syncTreeGroup()
  if (typeof collectTabs === 'function') collectTabs()
  document.body.classList.toggle('home', !s)
  document.title = (s ? s.name + ' · ' : '') + 'Fjord'
  $('#tabs').innerHTML =
    tabs
      .map(
        (t) =>
          '<div class="tab ' +
          (s?.root === t ? 'current' : '') +
          '">' +
          btn('open', 'FolderGit2', t.split(/[\\/]/).pop(), t) +
          btn('close', 'X', '', t) +
          '</div>',
      )
      .join('') +
    (!s
      ? '<div class="tab current">' +
        btn('home', 'LayoutGrid', homeSection === 'new' ? '새 탭' : '저장소 관리') +
        (tabs.length ? btn('backTab', 'X') : '') +
        '</div>'
      : '') +
    btn('home', 'Plus') +
    grow +
    (s ? btn('pickTab', 'ChevronDown') : btn('settings', 'Settings'))
  if (typeof onDraw === 'function') onDraw()
  if (typeof decorateTabs === 'function') decorateTabs()
  if (!s) {
    repositoryHome()
    $('#repoSearch').focus?.()
    return
  }
  repoStatus.set(s.root, { branch: s.branch, changes: s.changes.length })
  const combo = (a, label, k, t) =>
    '<button class="combo" data-a="' +
    a +
    '"><small>' +
    label +
    '</small><span>' +
    icon(k, 13) +
    '<b class="ell">' +
    esc(t) +
    '</b>' +
    icon('ChevronDown', 12) +
    '</span></button>'
  const tool = (a, k, t) => btn(a, k, t, '', 'tool')
  $('nav').innerHTML =
    btn('workspaces', 'LayoutGrid') +
    combo('homeSection', '저장소', 'FolderGit2', s.name) +
    combo('branchPicker', '현재 브랜치', 'GitBranch', s.branch) +
    sep +
    grow +
    tool('undo', 'Undo2', 'Undo') +
    tool('redo', 'Redo2', 'Redo') +
    sep +
    tool('pull', 'ArrowDownToLine', 'Pull ⌄') +
    tool('push', 'ArrowUpFromLine', 'Push') +
    sep +
    tool('branch', 'GitBranch', 'Branch') +
    tool('stash', 'Archive', 'Stash') +
    tool('pop', 'ArchiveRestore', 'Pop') +
    grow +
    btn('refresh', 'RefreshCw') +
    btn('terminal', 'SquareTerminal') +
    btn('palette', 'Command') +
    btn('search', 'Search') +
    btn('settings', 'Settings')
  for (const [action, count, label] of [
    ['push', s.ahead, '보낼 커밋'],
    ['pull', s.behind, '받을 커밋'],
  ]) {
    if (!count) continue
    const tool = $('nav [data-a=' + action + ']')
    tool.innerHTML += '<small class="syncCount">' + (count > 99 ? '99+' : count) + '</small>'
    tool.title += ' · ' + label + ' ' + count + '개 (마지막 Fetch 기준)'
    tool.setAttribute('aria-label', tool.title)
  }
  if (s.history)
    for (const action of ['undo', 'redo']) {
      const b = $('nav [data-a=' + action + ']')
      b.disabled = !s.history[action]
      b.title += ' · ' + s.history[action]
    }
  $('footer').innerHTML =
    btn('left', 'PanelLeft') +
    icon('GitBranch', 13) +
    esc(s.upstream) +
    (s.shallow ? btn('deepen', 'History', '얕은 복제 · 이력 추가') : '') +
    sep +
    icon('FilePen', 13) +
    ' ' +
    s.changes.length +
    grow +
    '<span class="ell">' +
    esc(s.root) +
    '</span>' +
    sep +
    esc(s.head.slice(0, 8)) +
    btn('right', 'PanelRight')
  sidebar()
  graph()
  right()
  if (typeof onDraw === 'function') onDraw()
}
function graphRefs() {
  return s.refs.concat(s.stash.map(([name, message, id]) => ({ name, id, message, type: 'stash' })))
}
function sidebar() {
  const validKeys = new Set(graphRefs().map((r) => r.type + '/' + (r.type === 'stash' ? r.id : r.name)))
  viewState.solo = viewState.solo.filter((k) => validKeys.has(k))
  viewState.hidden = viewState.hidden.filter((k) => validKeys.has(k))
  const side = $('aside'),
    closed = $$('aside details:not([open])').map((e) => e.dataset.key)
  const group = (title, k, rows, add) =>
    '<details data-key="' +
    title +
    '" ' +
    (closed.includes(title) ? '' : 'open') +
    '><summary>' +
    icon(k, 14) +
    title +
    grow +
    '<small>' +
    rows.length +
    '</small>' +
    (add ? btn(add, 'Plus') : '') +
    '</summary>' +
    rows.join('') +
    '</details>'
  const pinned = (r) => (typeof onDraw === 'function' && pref.pins?.includes(r.type + '/' + r.name) ? 1 : 0)
  const refs = (type, k) =>
    s.refs
      .filter((r) => r.type === type)
      .sort((a, b) => pinned(b) - pinned(a))
      .map((r) => {
        const key = r.type + '/' + r.name
        return (
          '<div class="refEntry" data-key="' +
          esc(key) +
          '">' +
          btn(
            'ref',
            pinned(r) ? 'Bookmark' : k,
            r.name,
            r.type + '/' + r.name,
            r.type === 'heads' && !s.detached && s.branch === r.name ? 'hot active' : '',
          ) +
          '<div class="refActions">' +
          btn('solo', 'CircleDot', '', key) +
          btn('hideRef', 'Eye', '', key) +
          '</div></div>'
        )
      })
  side.innerHTML =
    '<div class="bar">' +
    icon('ListFilter') +
    '<input id="filter" aria-label="참조 필터" placeholder="참조 필터" value="' +
    esc(filter) +
    '"></div>' +
    group('로컬', 'GitBranch', refs('heads', 'GitBranch'), 'branch') +
    group(
      '원격',
      'Cloud',
      refs('remotes', 'Cloud').concat(s.remotes.map((n) => btn('remoteItem', 'Cloud', n, n))),
      'remote',
    ) +
    group('협업', 'GitPullRequest', [
      btn('prStacks', 'GitFork', 'PR 스택'),
      btn('exchange', 'Layers', '팀 공유'),
      btn('integrations', 'Globe', '외부 서비스'),
      btn('reviews', 'GitPullRequest', 'Pull Requests'),
      btn('issues', 'CircleDot', '이슈'),
    ]) +
    group('태그', 'Tag', refs('tags', 'Tag'), 'tag') +
    group(
      '스태시',
      'Archive',
      s.stash.map(([name, msg, id]) => {
        const key = 'stash/' + id
        return (
          '<div class="refEntry" data-key="' +
          esc(key) +
          '">' +
          btn('stored', 'Archive', msg, name) +
          '<div class="refActions">' +
          btn('solo', 'CircleDot', '', key) +
          btn('hideRef', 'Eye', '', key) +
          '</div></div>'
        )
      }),
      'stash',
    ) +
    group(
      '워크트리',
      'Layers',
      s.trees.map((t) => btn('tree', 'FolderGit2', t.branch || t.path, t.path)),
      'treeAdd',
    ) +
    group(
      '서브모듈',
      'Boxes',
      s.modules.map((n) => btn('submodule', 'Box', n, n)),
      'addModule',
    ) +
    group('도구', 'SlidersHorizontal', [
      btn('launch', 'LayoutGrid', 'Launchpad'),
      btn('flow', 'GitBranch', 'Gitflow'),
      btn('lfs', 'Boxes', 'Git LFS'),
      btn('files', 'FileCode2', '파일 탐색기'),
      btn('patches', 'FileText', '패치'),
      btn('reflog', 'History', 'Reflog'),
      btn('settings', 'Settings', '설정'),
    ]) +
    '<p id="noRefs" hidden role="status">일치하는 항목이 없습니다.</p>'
  const collapsed = new Set(closed)
  let searching = false
  $('#filter').onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Escape' && e.target.value) {
      e.preventDefault()
      e.stopPropagation()
      e.target.value = ''
      e.target.dispatchEvent(new Event('input'))
    } else if (['ArrowDown', 'Enter'].includes(e.key)) {
      const first = $('aside .refEntry:not([hidden]) > button')
      if (first) {
        e.preventDefault()
        e.stopPropagation()
        first.focus()
        if (e.key === 'Enter') first.click()
      }
    }
  }
  if (typeof followForecasts === 'function') followForecasts()
  $('#filter').oninput = (e) => {
    filter = e.target.value
    const q = filter.trim().toLowerCase()
    const remote = s.remotes.find(
      (n) => q.startsWith(n.toLowerCase() + ':') || q.startsWith(n.toLowerCase() + '/'),
    )
    for (const group of $$('aside details')) {
      if (!searching && q) {
        if (group.open) collapsed.delete(group.dataset.key)
        else collapsed.add(group.dataset.key)
      }
      let matches = 0
      for (const b of group.querySelectorAll(':scope>button,:scope>.refEntry')) {
        const name = b.textContent.toLowerCase()
        b.hidden = remote
          ? !(
              b.dataset.key?.startsWith('remotes/' + remote + '/') &&
              name.slice(remote.length + 1).includes(q.slice(remote.length + 1))
            )
          : !name.includes(q)
        if (!b.hidden) matches++
      }
      group.hidden = !!q && !matches
      if (q || searching) group.open = q ? !!matches : !collapsed.has(group.dataset.key)
      group.querySelector('summary small').textContent = q ? matches : group.children.length - 1
    }
    searching = !!q
    $('#noRefs').hidden = !q || !!$('aside details:not([hidden])')
  }
  $('#filter').dispatchEvent(new Event('input'))
}
function stepMatch(dir) {
  const ids = viewState.results || []
  if (!ids.length) return
  const pos = ids.indexOf(selected)
  go('commitRow', ids[pos < 0 ? (dir < 0 ? ids.length - 1 : 0) : (pos + dir + ids.length) % ids.length])
}
function updateMatch() {
  const el = $('#matchPosition')
  if (!el) return
  const ids = viewState.results || []
  const i = ids.indexOf(selected)
  el.textContent = i < 0 ? '' : i + 1 + ' / ' + ids.length
  for (const b of $$('.searchReview .matchNav')) b.disabled = !ids.length
}
function graph() {
  viewer = null
  center.innerHTML =
    '<div class="bar">' +
    icon('Search', 15) +
    '<input id="search" aria-label="커밋 검색" placeholder="커밋 메시지, 작성자, SHA 검색" value="' +
    esc(query) +
    '">' +
    (viewState.expanded?.length ? btn('collapsePaths', 'Minus', '접기') : '') +
    '<button id="commitSelection" data-a="commitActions" hidden></button>' +
    btn('authorFilter', 'User', viewState.author || '', '', viewState.author ? 'hot' : '') +
    btn('allSearch', 'History', '전체 이력') +
    btn('columnMenu', 'SlidersHorizontal') +
    '</div><div class="searchReview" hidden><span id="matchStats" class="ell" role="status"></span><kbd>Enter 다음 · Shift + Enter 이전</kbd>' +
    '<button data-a="contextMatches" title="검색 결과 주변 이력 표시">주변 이력</button><span id="matchPosition"></span>' +
    btn('prevMatch', 'ChevronDown', '', '', 'matchNav') +
    btn('nextMatch', 'ChevronDown', '', '', 'matchNav') +
    btn('clearGraphFilters', 'X', '필터 해제') +
    '</div><div id="scroll"></div>'
  $('#search').onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Escape' && (query || viewState.author)) {
      e.stopPropagation()
      e.preventDefault()
      go('clearGraphFilters')
    }
    if (e.key === 'Enter' && query) {
      e.preventDefault()
      e.stopPropagation()
      stepMatch(e.shiftKey ? -1 : 1)
    }
  }
  $('#search').onpaste = (e) => {
    const link = e.clipboardData
      .getData('text')
      .trim()
      .match(/^fjord:\/\/commit\/([a-f0-9]{40}|[a-f0-9]{64})$/)
    if (link) {
      e.preventDefault()
      go('openCommitLink', link[1])
    }
  }
  $('#search').oninput = (e) => {
    viewState.expanded = []
    query = e.target.value
    $('#scroll').scrollTop = 0
    rows()
  }
  rows()
}
function rows() {
  const box = $('#scroll'),
    q = query.toLowerCase()
  if (typeof updateBranchTools === 'function') updateBranchTools()
  const ancestry = new Map()
  const refs = new Map(),
    hidden = new Set(viewState.hidden),
    solo = new Set(viewState.solo)
  const allowed = new Set(),
    excluded = new Set(),
    contextIds = new Set(),
    all = new Set()
  for (const r of graphRefs()) {
    const key = r.type + '/' + (r.type === 'stash' ? r.id : r.name)
    if (hidden.has(key)) {
      excluded.add(r.id)
      continue
    }
    if (solo.size && !solo.has(key)) continue
    allowed.add(r.id)
    if (!refs.has(r.id)) refs.set(r.id, [])
    refs.get(r.id).push(r)
  }
  if (!solo.size && !s.refs.some((r) => r.id === s.head)) allowed.add(s.head)
  for (const c of s.log) {
    if (allowed.has(c.id)) c.parents.forEach((id) => allowed.add(id))
    if (excluded.has(c.id)) c.parents.forEach((id) => excluded.add(id))
    if ((solo.size && !allowed.has(c.id)) || (excluded.has(c.id) && !allowed.has(c.id))) continue
    if (viewState.author && c.author !== viewState.author) continue
    if (q && viewState.context) contextIds.add(c.id)
    if (!q || [c.author, c.title, c.id].some((v) => v.toLowerCase().includes(q))) all.add(c.id)
  }
  viewState.results = Array.from(all)
  updateMatch()
  for (const id of marked) if (!all.has(id)) marked.delete(id)
  if (typeof paintCommits === 'function') paintCommits()
  const status = $('.searchReview')
  status.hidden = !(q || viewState.author || solo.size || hidden.size)
  $('#matchStats').textContent = [
    solo.size
      ? '단독 · ' +
        (solo.size === 1
          ? s.stash.find(([, , id]) => 'stash/' + id === viewState.solo[0])?.[0] ||
            viewState.solo[0].split('/').slice(1).join('/')
          : solo.size + '개')
      : '',
    hidden.size ? '숨김 ' + hidden.size + '개' : '',
    viewState.results.length + ' / ' + s.log.length + '개 커밋',
  ]
    .filter(Boolean)
    .join('  ·  ')
  function highlight(text) {
    const i = q ? text.toLowerCase().indexOf(q) : -1
    if (i < 0) return esc(text)
    return (
      esc(text.slice(0, i)) +
      '<mark>' +
      esc(text.slice(i, i + q.length)) +
      '</mark>' +
      esc(text.slice(i + q.length))
    )
  }
  const contextButton = $('[data-a=contextMatches]')
  if (contextButton) {
    contextButton.hidden = !q
    contextButton.setAttribute('aria-pressed', String(!!viewState.context))
  }
  const matchesQuery = new Set(all)
  for (const id of contextIds) all.add(id)
  if (viewState.expanded) for (const id of viewState.expanded) all.add(id)
  viewState.visible = all
  const stride = typeof pref === 'undefined' ? 32 : pref.density || 32
  box.style.setProperty('--stride', stride + 'px')
  const visible = q || solo.size || hidden.size || viewState.author ? projected(s.log, all) : s.log
  const lanes = layout(visible),
    width = Math.max(70, ...lanes.map((l) => l.width * 17 + 20))
  const matches = visible.map((c, j) => [c, j])
  for (const c of visible) {
    const label = refs.get(c.id)?.find((r) => r.type === 'heads')?.name || ancestry.get(c.id)
    if (label && c.parents[0] && !ancestry.has(c.parents[0])) ancestry.set(c.parents[0], label)
  }
  const x = (i) => 14 + i * 17,
    color = (i) => colors[i % colors.length]
  const compact = document.body.classList.contains('compact')
  box.style.setProperty('--lanes', width + 'px')
  box.style.setProperty('--ref', innerWidth < 1251 ? '124px' : '146px')
  box.style.setProperty('--minimum', width + (compact ? 276 : innerWidth <= 1250 ? 339 : 520) + 'px')
  const head =
    '<div class="row cols">' +
    ['브랜치 / 태그', '그래프', '커밋 메시지', '작성자', '날짜', 'SHA']
      .map((n, i) => '<span draggable="true" data-col="' + i + '">' + n + '</span>')
      .join('') +
    '</div>'
  const wip =
    '<button data-a="wip" class="row ' +
    (!selected ? 'selected' : '') +
    '"><span class="refs"></span><span class="hot">' +
    icon('CircleDot', 15) +
    '</span><span class="wip ell">// WIP　' +
    s.changes.length +
    '개 변경</span></button>'
  function row([c, j]) {
    const l = lanes[j],
      col = color(l.color),
      labels = refs.get(c.id) || []
    const lines = l.edges
      .map(
        ([a, b, k, y, z]) =>
          '<path d="M' +
          x(a) +
          ' ' +
          y +
          ' C' +
          x(a) +
          ' ' +
          (y + z) / 2 +
          ' ' +
          x(b) +
          ' ' +
          (y + z) / 2 +
          ' ' +
          x(b) +
          ' ' +
          z +
          '" fill="none" stroke="' +
          color(k) +
          '" stroke-width="2.4"/>',
      )
      .join('')
    const svg =
      '<svg width="' +
      width +
      '" height="' +
      stride +
      '" viewBox="0 0 ' +
      width +
      ' 32" preserveAspectRatio="none">' +
      lines +
      '<circle cx="' +
      x(l.i) +
      '" cy="16" r="' +
      (c.id === s.head ? 6 : 4) +
      '" stroke="' +
      col +
      '" stroke-width="2" fill="' +
      (c.parents.length > 1 ? '#20242e' : col) +
      '"/></svg>'
    const pills = labels
      .sort((a, b) => Number(b.name === s.branch) - Number(a.name === s.branch))
      .map((r) =>
        r.type === 'stash'
          ? '<span class="pill stashPill" title="' +
            esc(r.message) +
            '" data-a="stored" data-v="' +
            esc(r.name) +
            '">' +
            icon('Archive', 12) +
            esc(r.name) +
            '</span>'
          : '<span draggable="true" data-a="ref" data-v="' +
            esc(r.type + '/' + r.name) +
            '" title="' +
            esc(
              (typeof stackTitle === 'function' ? stackTitle(r) : '') +
                (typeof refHint === 'function' ? refHint(r) : r.name),
            ) +
            '" class="pill" style="color:' +
            (r.type === 'tags' ? '#efbe73' : col) +
            '">' +
            icon(r.type === 'tags' ? 'Tag' : r.type === 'heads' ? 'Laptop' : 'Cloud', 12) +
            esc(r.name) +
            '</span>',
      )
      .join('')
    return (
      '<button class="row ' +
      (selected === c.id ? 'selected' : '') +
      (contextIds.size && !matchesQuery.has(c.id) ? ' contextRow' : '') +
      (marked.has(c.id) ? ' marked' : '') +
      '" draggable="true" data-a="commitRow" data-v="' +
      c.id +
      '" title="' +
      esc(c.title) +
      '"><span class="refs">' +
      (pills || (ancestry.has(c.id) ? '<span class="ghost">' + esc(ancestry.get(c.id)) + '</span>' : '')) +
      '</span>' +
      svg +
      '<span class="ell">' +
      (c.indirect
        ? '<span title="숨긴 부모 경로 펼치기" class="expandPath" data-a="expandPath" data-v="' +
          c.id +
          '">···</span>'
        : '') +
      highlight(c.title) +
      '</span><span class="author"><i class="avatar">' +
      esc(c.author[0]) +
      '</i><span class="ell">' +
      highlight(c.author) +
      '</span></span><time>' +
      new Date(c.time * 1000).toISOString().slice(2, 10) +
      '</time><span class="sha">' +
      highlight(c.id.slice(0, 7)) +
      '</span></button>'
    )
  }
  if (matches.length < 140 || !box.addEventListener) {
    box.innerHTML =
      head +
      wip +
      matches.map(row).join('') +
      (!matches.length && q
        ? '<div class="pad dim">불러온 이력에서 찾지 못했습니다. ' +
          btn('allSearch', 'History', '전체 이력 검색') +
          '</div>'
        : '') +
      more()
    box.onscroll = null
    box.jump = () => {}
    return
  }
  function more() {
    return s.log.length >= limit && limit < 30000 ? btn('more', 'ChevronDown', '이력 더 보기') : ''
  }
  box.innerHTML =
    head +
    wip +
    '<div id="windowed" style="position:relative;height:' +
    matches.length * stride +
    'px"></div>' +
    more()
  const container = $('#windowed')
  let last = -1
  function paint() {
    const start = Math.max(0, Math.floor(box.scrollTop / stride) - 12)
    if (last === start) return
    last = start
    container.innerHTML =
      '<div style="position:absolute;top:' +
      start * stride +
      'px;width:100%">' +
      matches
        .slice(start, start + Math.ceil(box.clientHeight / stride) + 26)
        .map(row)
        .join('') +
      '</div>'
  }
  box.onscroll = paint
  box.jump = (id) => {
    const idx = matches.findIndex(([c]) => c.id === id)
    if (idx >= 0) {
      box.scrollTop = idx * stride
      paint()
    }
  }
  paint()
}
function right() {
  if (selected && details) {
    const c = s.log.find((v) => v.id === selected)
    panel.innerHTML =
      '<div class="bar">' +
      btn('wip', 'ChevronRight', '작업 변경') +
      grow +
      btn('copy', 'Copy', selected.slice(0, 8), selected) +
      '</div><div class="pad commitInfo"><div class="byline"><i class="avatar">' +
      esc(c.author[0]) +
      '</i><strong>' +
      esc(c.author) +
      '</strong>' +
      grow +
      '<time>' +
      new Date(c.time * 1000).toLocaleDateString() +
      '</time></div><h3>' +
      esc(c.title) +
      '</h3><p class="dim">' +
      (c.parents || []).map((p) => btn('commitRow', 'GitCommitHorizontal', p.slice(0, 7), p)).join('') +
      '</p><p style="white-space:pre-wrap">' +
      esc(details.body.split('\n').slice(1).join('\n').trim()) +
      '</p>' +
      btn('compare', 'GitFork', '작업 폴더와 비교', selected) +
      '</div><div class="bar">변경 파일 ' +
      details.files.length +
      '</div>' +
      (typeof fileControls === 'function' ? fileControls() : '') +
      '<div class="pastFiles">' +
      details.files.map((n) => btn('past', 'FileText', n, n, 'file')).join('') +
      '</div>'
    if (typeof organizeFiles === 'function') organizeFiles()
    return
  }
  const stagedCount = s.changes.filter((f) => ![' ', '?'].includes(f.x) && !f.conflict).length
  const group = (cached) => {
    const files = s.changes.filter((f) =>
      cached ? ![' ', '?'].includes(f.x) && !f.conflict : f.y !== ' ' || f.conflict,
    )
    return (
      '<div class="group" data-side="' +
      (cached ? 'cached' : 'working') +
      '"><div class="bar">' +
      (cached ? '스테이징됨' : '변경 파일') +
      ' · ' +
      '<span class="fileCount">' +
      files.length +
      '</span>' +
      grow +
      btn(cached ? 'unstageAll' : 'stageAll', cached ? 'Minus' : 'Plus', cached ? '전체 해제' : '전체 추가') +
      '</div>' +
      files
        .map(
          (f) =>
            '<div class="flex"><button class="file" draggable="true" data-a="' +
            (cached ? 'cached' : 'working') +
            '" data-v="' +
            esc(f.name) +
            '" title="' +
            esc(f.name) +
            '"><span class="' +
            (f.conflict
              ? 'del'
              : f.x === '?' || f.x === 'A'
                ? 'new'
                : (cached ? f.x : f.y) === 'D'
                  ? 'del'
                  : 'mod') +
            '">' +
            (f.conflict ? '!' : esc(f.x === '?' ? '+' : cached ? f.x : f.y)) +
            '</span><span class="ell">' +
            esc(f.name) +
            '</span></button>' +
            (f.conflict
              ? btn('conflict', 'GitMerge', '해결', f.name)
              : btn(cached ? 'unstage' : 'stage', cached ? 'Minus' : 'Plus', '', f.name)) +
            '</div>',
        )
        .join('') +
      '</div>'
    )
  }
  const unresolved = s.changes.filter((f) => f.conflict)
  panel.innerHTML =
    (s.progress
      ? '<div class="pad mod">' +
        esc(s.progress) +
        ' 진행 중 ' +
        btn('continue', 'Check', '계속') +
        btn('abort', 'X', '중단') +
        '</div>'
      : '') +
    (unresolved.length
      ? '<div class="conflictNotice"><strong>충돌 ' +
        unresolved.length +
        '개</strong>' +
        grow +
        btn('conflict', 'GitMerge', '해결 시작', unresolved[0].name) +
        '</div>'
      : '') +
    (typeof fileControls === 'function' ? fileControls() : '') +
    group(false) +
    '<div id="stageGrip" role="separator" tabindex="0" aria-label="스테이징 패널 높이" aria-orientation="horizontal"></div>' +
    group(true) +
    '<div class="editor"><input id="message" aria-label="커밋 요약" placeholder="요약" value="' +
    esc((draft[s.root] || '').split('\n')[0]) +
    '"><textarea id="description" placeholder="상세 설명" aria-label="커밋 상세 설명">' +
    esc((draft[s.root] || '').replace(/^[^\n]*\n?\n?/, '')) +
    '</textarea><div class="flex"><label><input type="checkbox" id="amend"> 마지막 커밋 수정</label>' +
    grow +
    btn('coauthor', 'User', '공동 작성자') +
    '</div>' +
    '<div class="flex">' +
    btn('commit', 'GitCommitHorizontal', '커밋 · ' + stagedCount + '개 파일', '', 'primary') +
    btn('commitPush', 'ArrowUpFromLine') +
    '</div>' +
    '</div>'
  if (typeof organizeFiles === 'function') organizeFiles()
  if (typeof stageDivider === 'function') stageDivider()
  if (unresolved.length && $('article [data-a=continue]')) {
    $('article [data-a=continue]').disabled = true
    $('article [data-a=continue]').title = '충돌을 모두 해결한 후 진행할 수 있습니다.'
  }
  const updateCommit = () => {
    const disabled =
      !$('#message').value.trim() ||
      (!stagedCount && !$('#amend').checked) ||
      s.changes.some((f) => f.conflict)
    for (const b of $$('.editor [data-a=commit], .editor [data-a=commitPush]')) b.disabled = disabled
  }
  $('#amend').onchange = updateCommit
  $('#description').oninput = $('#message').oninput = () => {
    draft[s.root] = commitText()
    updateCommit()
  }
  updateCommit()
}
async function choose(id) {
  const ticket = ++serial
  if (!id) {
    serial++
    selected = ''
    details = null
    graph()
    right()
    return
  }
  const result = await api('details', { id })
  if (ticket !== serial) return
  details = result
  selected = id
  updateMatch()
  if (viewer) graph()
  if (!$('.row[data-a=commitRow][data-v="' + id + '"]')) $('#scroll').jump?.(id)
  $$('.row[data-a]').forEach((b) => b.classList.toggle('selected', b.dataset.v === id))
  $('.row.selected')?.scrollIntoView({ block: 'nearest' })
  right()
}
async function show(op, data, title) {
  const ticket = ++serial,
    editable = op === 'diff' && !data.id,
    result = await api(editable ? 'diffText' : op, data),
    source = editable ? result.source : result
  if (editable) {
    data.charset = result.charset
    data.token = result.token
  }
  if (ticket !== serial) return
  if (op === 'diff' && /^Binary files .* differ$/m.test(source))
    return binaryView(data.name, data.id ? 'past' : data.cached ? 'cached' : 'working')
  viewer = { op, data, source }
  let i = 0,
    inHunk = false,
    line = -1
  center.innerHTML =
    '<div class="bar">' +
    btn('back', 'X') +
    '<span class="ell">' +
    esc(title) +
    '</span>' +
    grow +
    (editable ? btn('diffCharset', null, data.charset.toUpperCase()) : '') +
    (['compare', 'diff'].includes(op)
      ? btn('prevChange', 'ChevronDown', '이전') +
        btn('nextChange', 'ChevronDown', '다음') +
        btn('findDiff', 'Search') +
        btn('annotateDiff', 'FileCode2', '강조') +
        btn('split', 'PanelRight', '좌우 비교')
      : '') +
    btn('copyText', 'Copy') +
    '</div><pre>' +
    source
      .split('\n')
      .map((l) => {
        if (l.startsWith('@@ ')) {
          inHunk = true
          line = -1
        } else line++
        if (l.startsWith('@@ ') && op === 'diff' && !data.id)
          return (
            '<span class="hunk">' +
            esc(l) +
            grow +
            btn('hunk', data.cached ? 'Minus' : 'Plus', data.cached ? '묶음 해제' : '묶음 추가', i++) +
            '</span>'
          )
        const box =
          i && /^[+-]/.test(l)
            ? '<input type="checkbox" data-part="' +
              (i - 1) +
              '" value="' +
              line +
              '" title="선택한 줄만 적용">'
            : ''
        return (
          '<span class="line ' +
          (inHunk && l.startsWith('+')
            ? 'add'
            : inHunk && l.startsWith('-')
              ? 'del'
              : l.startsWith('@@ ')
                ? 'changeAnchor'
                : '') +
          '">' +
          box +
          esc(l) +
          '</span>'
        )
      })
      .join('') +
    '</pre>'
}
function popup(items, x = window.innerWidth / 2 - 110, y = 100) {
  menu.innerHTML = items
    .filter(Boolean)
    .map(([a, t, v]) => btn(a, null, t, v))
    .join('')
  menu.hidden = false
  menu.scrollTop = 0
  menu.setAttribute('role', 'menu')
  for (const b of menu.querySelectorAll('button')) b.setAttribute('role', 'menuitem')
  menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth - 5)) + 'px'
  menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight - 5)) + 'px'
}
function context(a, v, x, y) {
  let items = []
  if (a === 'commitRow' && marked.has(v) && marked.size > 1) return commitActions(x, y)
  if (a === 'commitRow' && marked.size && !marked.has(v)) extra.clearMarks()
  if (a === 'commitRow')
    items = [
      ['copy', 'SHA 복사', v],
      ['copy', 'Fjord 커밋 링크 복사', 'fjord://commit/' + v],
      ['branch', '여기서 브랜치 생성', v],
      ['tag', '태그 생성', v],
      ['annotate', '주석 태그 생성', v],
      ['checkout', '이 커밋 체크아웃', v],
      ['compare', '작업 폴더와 비교', v],
      selected && selected !== v && ['two', '선택한 커밋과 비교', v],
      ['rewrite', '이후 커밋 편집', v],
      ['historyBackups', '편집 전 이력 복구…'],
      ['cherry', 'Cherry-pick', v],
      ['revert', 'Revert', v],
      ...['soft', 'mixed', 'hard'].map((m) => [m, 'Reset · ' + m, v]),
    ]
  if (a === 'ref') {
    const r = s.refs.find((r) => r.type + '/' + r.name === v)
    if (!r) return
    const n = r.name
    const pr = prFor(r)
    items = [
      pr && ['inspectPR', 'PR #' + pr.number + ' 보기', pr.number],
      pr && pr.total > 1 && ['planStack', '스택 전체 재배치', JSON.stringify(pr.chain)],
      ['commitRow', '커밋으로 이동', r.id],
      ['copy', '이름 복사', n],
      ['compare', '작업 폴더와 비교', r.id],
    ]
    if (r.type === 'heads')
      items.push(
        ['switch', '브랜치 전환', n],
        ['rename', '이름 변경', n],
        ['treeAdd', '워크트리 만들기', n],
        ['deleteBranch', '병합된 브랜치 삭제', n],
      )
    if (r.type === 'tags') items.push(['pushTag', '원격으로 보내기', n], ['deleteTag', '로컬 태그 삭제', n])
    if (
      ['heads', 'remotes'].includes(r.type) &&
      !s.detached &&
      !s.progress &&
      !(r.type === 'heads' && s.branch === n)
    )
      items.push(['ontoPlan', '이 기준으로 대화형 리베이스…', 'refs/' + r.type + '/' + n])
    items.push(['merge', s.branch + '에 병합', n], ['rebase', '이 기준으로 Rebase', n])
  }
  if (['past', 'working', 'cached'].includes(a)) {
    currentFile = v
    staged = a === 'cached'
    items = [
      ['copy', '상대 경로 복사', v],
      ['history', '파일 이력', v],
      ['blame', '줄별 작성자', v],
    ]
    if (a === 'past') items.push(['restore', '이 버전 복원', v])
    else
      items.push(
        ['ignoreOptions', '무시 규칙 추가…', v],
        s.changes.find((f) => f.name === v)?.x !== '?' && ['untrack', '무시하고 추적 중단', v],
      )
    if (a !== 'past')
      items.push(
        [staged ? 'unstage' : 'stage', staged ? '스테이징 해제' : '스테이징', v],
        ['stash', '이 파일 보관', v],
      )
    if (a !== 'past' && s.changes.find((f) => f.name === v)?.conflict)
      items.push(['ours', 'Ours로 해결', v], ['theirs', 'Theirs로 해결', v])
  }
  if (a === 'stored')
    items = ['show', 'apply', 'pop', 'drop'].map((m, i) => [
      m,
      ['변경 보기', '적용', '적용 후 제거', '삭제'][i],
      v,
    ])
  if (a === 'tree') {
    const t = s.trees.find((t) => t.path === v)
    items = [
      ['open', '탭에서 열기', v],
      ['copy', '경로 복사', v],
      t !== s.trees[0] && [t.locked ? 'unlock' : 'lock', t.locked ? '잠금 해제' : '잠금', v],
      v !== s.root && t !== s.trees[0] && ['remove', '워크트리 제거', v],
    ]
  }
  items = extendMenu(items, a, v)
  if (items.length) popup(items, x, y)
}
const commands = [
  ['new', '저장소 열기'],
  ['clone', '저장소 복제'],
  ['init', '새 저장소'],
  ['reopenTabs', '최근 닫은 탭 다시 열기'],
  ['branch', '브랜치 생성'],
  ['branchPicker', '브랜치 전환'],
  ['tag', '태그 생성'],
  ['remote', '원격 추가'],
  ['fetch', 'Fetch'],
  ['pull', 'Pull'],
  ['push', 'Push'],
  ['treeAdd', '워크트리 생성'],
  ['stash', 'Stash'],
  ['reflog', 'Reflog'],
  ['lfs', 'Git LFS'],
  ['settings', '설정'],
  ['left', '왼쪽 패널'],
  ['right', '오른쪽 패널'],
  ['search', '커밋 검색'],
  ['allSearch', '전체 이력 상세 검색'],
  ['wip', '작업 폴더'],
]
function palette() {
  const common = [
    ['home', '새 탭'],
    ['homeSection', '저장소 관리', 'all'],
    ['workspaces', '워크스페이스'],
    ['keys', '키보드 단축키'],
    ['checkUpdate', '릴리스 내역 및 업데이트 확인'],
    ['version', 'Fjord 버전 정보'],
  ]
  commandSearch(
    s
      ? [
          ...commands,
          ...common,
          ['launch', 'Launchpad'],
          ['orgs', 'GitHub 조직 및 팀'],
          ['prStacks', 'PR 스택'],
          ['exchange', '팀 공유'],
          ['predictMany', '여러 브랜치 충돌 검사'],
          ['branches', '참조 필터'],
          ['diagnostics', '시스템 정보'],
          ['backups', '파일 복구본'],
          ['historyBackups', '이력 편집 전 브랜치 복구'],
          ['shortcuts', '추가 단축키 설정'],
          ['terminal', '터미널'],
          ['hooks', 'Git 훅 관리'],
          ['accountCenter', 'GitHub · GitLab 계정'],
          ['files', '파일 검색'],
          ['sparse', 'Sparse Checkout'],
          ['template', '커밋 템플릿'],
          ['importPatch', '패치 적용'],
        ]
      : [...commands.slice(0, 3), ...common, ['settings', '환경설정']],
  )
}
function toggleLayout(a) {
  document.body.classList.toggle(a === 'compact' ? a : a + 'off')
  localStorage.fjordLayout = JSON.stringify([...document.body.classList].filter((k) => k !== 'home'))
  if ($('#scroll')) rows()
}
async function act(a, v = '', x, y) {
  if (waiting) return
  if (typeof extra !== 'undefined' && Object.hasOwn(extra, a)) {
    if (dialog.open) dialog.close()
    return extra[a](v, x, y)
  }
  if (a === 'cancel') {
    dialog.close()
    return
  }
  if (a === 'pick') {
    const p = await api('pick')
    if (p) dialog.querySelector('[name=root]').value = p
    return
  }
  if (dialog.open) dialog.close()
  if (a === 'palette') return palette()
  if (a === 'home' || a === 'homeSection') {
    if (s) returnTab = s.root
    homeSection = a === 'home' ? 'new' : v || 'all'
    homeQuery = ''
    $('nav').innerHTML = ''
    if ($('#terminalPanel')) $('#terminalPanel').hidden = true
    serial++
    s = null
    viewer = null
    panel.innerHTML = ''
    $('aside').innerHTML = ''
    return render()
  }
  if (a === 'open' || a === 'new') return openRoot('open', v)
  if (['clone', 'init'].includes(a)) return openRoot(a)
  if (a === 'close' && tabs.includes(v)) return closeTabs([v])
  if (a === 'split') {
    const prev = $('.split')
    if (prev) prev.remove()
    else center.append(splitDiff(viewer.source))
    $('pre').hidden = !prev
    $('[data-a=split] span').textContent = prev ? '좌우 비교' : '통합 보기'
    return
  }
  if (a === 'provider')
    return popup(
      [
        ['setProvider', 'GitHub', 'github'],
        ['setProvider', 'GitLab', 'gitlab'],
      ],
      x,
      y,
    )
  if (a === 'setProvider') {
    localStorage.fjordProvider = v
    toast('연동 서비스 · ' + v)
    return
  }
  if (['reviews', 'issues', 'reviewsItem', 'issuesItem'].includes(a))
    return hostingView(a.replace('Item', ''), v || undefined)
  if (a === 'ontoPlan') {
    const target = s.refs.find((r) => 'refs/' + r.type + '/' + r.name === v)
    if (!target) return toast('대상 브랜치를 다시 선택하세요.')
    return rebasePlan(target.id, v)
  }
  if (a === 'rewrite') return rebasePlan(v)
  if (a === 'legacySettings')
    return popup(
      [
        ['left', '왼쪽 패널 표시 전환'],
        ['right', '오른쪽 패널 표시 전환'],
        ['compact', '그래프 열 간소화'],
        ...(s
          ? [
              ['provider', 'GitHub / GitLab 선택'],
              ['user.name', '저장소 작성자 이름'],
              ['user.email', '저장소 이메일'],
              ['commit.gpgsign', '커밋 서명 설정'],
            ]
          : []),
      ],
      x,
      y,
    )
  if (['left', 'right', 'compact'].includes(a)) {
    toggleLayout(a)
    return
  }
  if (!s) return
  if (a === 'refresh') return refresh()
  if (a === 'more') {
    limit = Math.min(30000, limit * 2)
    return refresh()
  }
  if (a === 'branches') {
    document.body.classList.remove('leftoff')
    $('#filter').select()
    return
  }
  if (a === 'search') {
    if (viewer) graph()
    $('#search').focus()
    return
  }
  if (a === 'commitRow') {
    extra.clearMarks()
    commitAnchor = v
    currentFile = null
    if (!s.log.some((c) => c.id === v)) {
      limit = 30000
      const ticket = ++serial
      const next = await api('state', { limit })
      if (ticket !== serial) return
      if (!next.log.some((c) => c.id === v)) next.log.push(await api('inspect', { id: v }))
      if (ticket !== serial) return
      s = next
      graph()
    }
    if ((query || viewState.author) && !viewState.visible?.has(v)) {
      viewState.author = ''
      query = ''
      graph()
    }
    document.body.classList.remove('rightoff')
    return choose(v)
  }
  if (a === 'wip') {
    commitAnchor = ''
    currentFile = null
    marked.clear()
    return choose('')
  }
  if (a === 'back') {
    currentFile = null
    serial++
    return graph()
  }
  if (a === 'ref') {
    const target = s.refs.find((r) => r.type + '/' + r.name === v)
    if (!target) return
    if (!viewState.visible?.has(target.id)) {
      query = ''
      viewState = { hidden: [], solo: [] }
      graph()
    }
    return act('commitRow', target.id)
  }
  if (a === 'copy' || a === 'copyText') {
    await navigator.clipboard.writeText(a === 'copy' ? v : viewer.source)
    return toast('복사했습니다.')
  }
  if (a === 'undo' || a === 'redo')
    return change(
      a,
      {},
      (await api('undoKind', { mode: a })) === 'index'
        ? a === 'undo'
          ? '직전 스테이징 상태로 되돌릴까요?'
          : '스테이징 변경을 다시 적용할까요?'
        : a === 'undo'
          ? '최근 로컬 커밋을 취소하고 변경을 스테이징 상태로 둘까요?'
          : '취소한 커밋을 다시 적용할까요?',
    )
  if (a === 'reflog' && !s.undo.length) return toast('표시할 기록이 없습니다.')
  if (a === 'reflog')
    return popup(
      s.undo.map(([id, msg]) => ['recover', id.slice(0, 7) + ' ' + msg, id]),
      x,
      y,
    )
  if (a === 'recover') return act('branch', v)
  if (a === 'tree') return openRoot('open', v)
  if (a === 'stored') return context(a, v, x, y)
  if (a === 'pull')
    return popup(
      [
        ['fetch', 'Fetch All'],
        ...(s.shallow
          ? [
              ['deepen', '이전 이력 더 받기'],
              ['unshallow', '전체 이력 받기'],
            ]
          : []),
        ['ff-only', 'Fast-forward only'],
        ['no-rebase', 'Merge'],
        ['pullRebase', 'Rebase'],
      ],
      x,
      y,
    )
  if (a === 'lfs')
    return popup(
      [
        ['locks', '잠금 목록'],
        ['lfsLock', '파일 잠금'],
        ['lfsUnlock', '파일 잠금 해제'],
        ['ls-files', 'LFS 파일'],
        ['install', '저장소에서 활성화'],
        ['track', '추적 패턴 추가'],
        ['lfsPull', 'LFS Pull'],
      ],
      x,
      y,
    )
  if (a === 'ls-files') return show('lfs', { mode: a }, 'Git LFS')
  if (a === 'install' || a === 'lfsPull')
    return change('lfs', { mode: a === 'install' ? a : 'pull' }, 'Git LFS 작업을 실행할까요?')
  if (a === 'track') {
    const d = await form('LFS', [['name', '추적 패턴']])
    if (d) return change('lfs', { mode: a, ...d })
    return
  }
  if (['user.name', 'user.email', 'commit.gpgsign'].includes(a)) {
    const d = await form('저장소 설정', [['value', a, a === 'commit.gpgsign' ? 'true' : '']])
    if (d) return change('config', { name: a, ...d })
    return
  }
  if (a === 'coauthor')
    return ask(
      '공동 작성자',
      [
        ['name', '이름'],
        ['email', '이메일'],
      ],
      (d) => {
        $('#description').value +=
          ($('#description').value ? '\n\n' : '') + 'Co-authored-by: ' + d.name + ' <' + d.email + '>'
        draft[s.root] = commitText()
      },
    )
  if ((a === 'commit' || a === 'commitPush') && $('.editor [data-a=commit]')?.disabled)
    return toast('스테이징한 파일과 커밋 메시지를 확인하세요.')
  if (a === 'commitPush') {
    if (!confirm('커밋하고 원격에 Push할까요?')) return
    await change('commit', { value: commitText(), amend: $('#amend').checked })
    return act('push')
  }
  if (['working', 'cached', 'past'].includes(a)) {
    if (a === 'working' && s.changes.some((f) => f.name === v && f.conflict)) return conflict(v)
    if (/\.(png|jpg|jpeg|gif|webp)$/i.test(v)) {
      const pair = await api('image', { name: v, mode: a, id: selected })
      const sides =
        a === 'past'
          ? ['부모 커밋', '선택 커밋']
          : a === 'cached'
            ? ['HEAD', '스테이징']
            : ['스테이징', '작업 폴더']
      return modal(
        v,
        '<div class="images">' +
          pair
            .map(
              (src, i) =>
                '<div><h3>' +
                sides[i] +
                '</h3>' +
                (src ? '<img src="' + esc(src) + '">' : '해당 버전 없음') +
                '</div>',
            )
            .join('') +
          '</div>',
        true,
      )
    }
    currentFile = v
    staged = a === 'cached'
    return show(
      'diff',
      {
        name: v,
        cached: staged,
        id: a === 'past' ? selected : '',
        untracked: a === 'working' && s.changes.find((f) => f.name === v)?.x === '?',
      },
      v,
    )
  }
  if (['history', 'blame'].includes(a)) return show(a, { name: v, id: selected }, v)
  if (a === 'compare' || a === 'two')
    return show('compare', { id: v, value: a === 'two' ? selected : '' }, '변경 비교')
  if (a === 'hunk') {
    const lines = $$('input[data-part]:checked')
      .filter((b) => b.dataset.part === v)
      .map((b) => +b.value)
    return change('hunk', {
      ...viewer.data,
      source: viewer.source,
      index: +v,
      lines: lines.length ? lines : undefined,
    })
  }
  if (a === 'restore')
    return change('restore', { id: selected, name: v }, v + ' 작업본을 선택한 커밋 내용으로 덮어쓸까요?')
  if (a === 'ignore' || a === 'untrack')
    return change(
      'ignore',
      { name: v, remove: a === 'untrack' },
      v + (a === 'untrack' ? ' 추적을 중단하고 무시할까요?' : ' 무시 규칙을 추가할까요?'),
    )
  if (['stageAll', 'unstageAll'].includes(a) && fileQuery)
    return toast('전체 작업을 하려면 파일 필터를 지우세요.')
  if (['stageAll', 'unstageAll'].includes(a) && s.changes.some((f) => f.conflict)) {
    const stage = a === 'stageAll'
    const names = s.changes
      .filter((f) => !f.conflict && (stage ? f.y !== ' ' : ![' ', '?'].includes(f.x)))
      .map((f) => f.name)
    if (!names.length) return toast('충돌 이외의 대상 파일이 없습니다.')
    return change(stage ? 'stageFiles' : 'unstageFiles', { names, snapshot: s.snapshot })
  }
  if (['stage', 'unstage', 'stageAll', 'unstageAll'].includes(a))
    return change(a.replace('All', ''), { name: v, all: a.endsWith('All') })
  if (a === 'commit' && $('#message') && $('[data-a=commit]').disabled)
    return toast('커밋 메시지와 스테이징 상태를 확인하세요.')
  if (a === 'commit')
    return change(
      'commit',
      { value: commitText(), amend: $('#amend').checked },
      $('#amend').checked ? '마지막 커밋을 교체할까요?' : null,
    )
  if (a === 'deepen' || a === 'unshallow') {
    if (!s.remotes.length) return toast('먼저 원격 저장소를 추가하세요.')
    const fields = [['name', '원격 저장소', s.remotes.includes('origin') ? 'origin' : s.remotes[0]]]
    if (a === 'deepen') fields.push(['depth', '추가로 받을 깊이', 100, 'number'])
    const data = await form(a === 'deepen' ? '이전 이력 더 받기' : '전체 이력 받기', fields, '가져오기')
    if (data)
      return change(
        'fetch',
        { ...data, mode: a },
        a === 'unshallow'
          ? '전체 이력을 받으면 시간과 디스크 공간이 많이 필요할 수 있습니다. 진행할까요?'
          : null,
      )
    return
  }
  if (['fetch', 'push'].includes(a)) {
    if (a === 'push' && !s.upstream.includes('...')) {
      const d = await form('첫 Push', [['name', '원격 이름', s.remotes[0]]])
      if (!d) return
      return change('push', d, '현재 브랜치를 원격에 보내고 추적할까요?')
    }
    return change(a, {}, a === 'push' ? '현재 브랜치를 원격에 보낼까요?' : null)
  }
  if (['ff-only', 'no-rebase', 'pullRebase'].includes(a))
    return change('pull', { mode: a === 'pullRebase' ? 'rebase' : a }, 'Pull을 실행할까요?')
  if (a === 'annotate') {
    const d = await form('주석 태그 생성', [
      ['name', '이름'],
      ['value', '설명'],
    ])
    if (d) return change('tag', { id: v, ...d })
    return
  }
  if (['remote', 'branch', 'tag', 'rename', 'treeAdd', 'stash', 'pushTag'].includes(a)) {
    const fields = {
      remote: [
        ['name', '원격 이름', 'origin'],
        ['value', '원격 URL'],
      ],
      branch: [['name', '새 브랜치 이름']],
      tag: [['name', '태그 이름']],
      rename: [['value', '새 이름', v]],
      treeAdd: [
        ['name', '새 폴더의 절대 경로'],
        ['value', '사용하지 않는 기존 브랜치', v],
      ],
      stash: [['value', '보관 메시지', 'WIP']],
      pushTag: [['value', '원격 이름', s.remotes[0]]],
    }
    const d = await form(
      {
        remote: '원격 추가',
        branch: '브랜치 생성 후 전환',
        tag: '태그 생성',
        rename: '브랜치 이름 변경',
        treeAdd: '워크트리 추가',
        stash: '변경 보관',
        pushTag: '태그 보내기',
      }[a],
      fields[a],
    )
    if (d) return change(a === 'treeAdd' ? 'tree' : a, { name: v, id: v || s.head, mode: 'add', ...d })
    return
  }
  if (a === 'show') return show('stored', { mode: a, name: v }, v)
  if (['apply', 'drop', 'pop'].includes(a))
    return change(
      'stored',
      {
        mode: a,
        name: v || 'stash@{0}',
        expected: s.stash.find(([name]) => name === (v || 'stash@{0}'))?.[2],
      },
      a + ' · ' + (v || 'stash@{0}') + ' 실행할까요?',
    )
  if (['lock', 'unlock', 'remove'].includes(a))
    return change('tree', { mode: a, name: v }, v + ' · ' + a + ' 실행할까요?')
  if (['soft', 'mixed', 'hard'].includes(a))
    return change(
      'reset',
      { mode: a, id: v },
      (a === 'hard' ? '추적 파일의 미커밋 변경이 사라집니다. ' : '') +
        a +
        ' reset → ' +
        v.slice(0, 8) +
        ' 실행할까요?',
    )
  if (['ours', 'theirs'].includes(a)) {
    const root = s.root
    const info = await api('conflictInfo', { name: v })
    if (s?.root !== root) return
    const side = a === 'ours' ? '2' : '3'
    return change(
      'selectSide',
      { name: v, side, ...info },
      v + ' · ' + a + (info.found.includes(side) ? ' 파일을 사용' : ' 삭제를 적용') + '하고 스테이징할까요?',
    )
  }
  if (['continue', 'abort'].includes(a))
    return change('progress', { mode: a, name: s.progress }, s.progress + ' · ' + a + ' 실행할까요?')
  if (
    [
      'switch',
      'checkout',
      'deleteBranch',
      'deleteTag',
      'merge',
      'rebase',
      'cherry',
      'revert',
      'submodule',
    ].includes(a)
  )
    return change(a, { name: v, id: v }, a + ' · ' + v + ' 실행할까요?')
}
function go(...args) {
  act(...args).catch((e) => toast(e.message))
}
document.onchange = (e) => {
  if (e.target.dataset.part !== undefined) {
    const part = e.target.dataset.part,
      b = $('[data-a=hunk][data-v="' + part + '"] span')
    if (b)
      b.textContent = $$('input[data-part]:checked').some((c) => c.dataset.part === part)
        ? viewer.data.cached
          ? '선택 줄 해제'
          : '선택 줄 추가'
        : viewer.data.cached
          ? '묶음 해제'
          : '묶음 추가'
  }
}
document.onclick = (e) => {
  const b = e.target.closest('[data-a]')
  menu.hidden = true
  if (b?.dataset.a === 'ref' && e.detail >= 2 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault()
    if (e.detail === 2) go('activateRef', b.dataset.v)
    return
  }
  if (b?.dataset.a === 'commitRow' && (e.ctrlKey || e.metaKey || e.shiftKey)) {
    multiSelect(b.dataset.v, e.shiftKey)
    return
  }
  if (!b) return
  e.preventDefault()
  go(b.dataset.a, b.dataset.v, e.clientX, e.clientY)
}
function diffLineMenu(e) {
  const line = e.target.closest('#center pre .line')
  if (!line || viewer?.op !== 'diff' || viewer.data.id) return false
  const selection = window.getSelection()
  const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null
  const highlighted =
    range && range.intersectsNode(line) && line.parentElement.contains(range.commonAncestorContainer)
  const inputs = highlighted
    ? $$('#center pre .line input[data-part]').filter((el) => range.intersectsNode(el.parentElement))
    : [line.querySelector('input[data-part]')].filter(Boolean)
  if (!inputs.length) return false
  e.preventDefault()
  const part = inputs[0].dataset.part
  if (inputs.some((el) => el.dataset.part !== part)) {
    toast('변경 묶음 하나 안에서 줄을 선택하세요.')
    return true
  }
  const diff = viewer
  const lines = inputs.map((el) => Number(el.value))
  const items = [
    ['applyRange', '변경 ' + lines.length + '줄 ' + (diff.data.cached ? '스테이징 해제' : '스테이징')],
  ]
  items.push(['applyPart', diff.data.cached ? '변경 묶음 전체 해제' : '변경 묶음 전체 스테이징'])
  if (highlighted) items.push(['copyRange', '선택한 텍스트 복사'])
  popup(items, e.clientX, e.clientY)
  const text = highlighted ? selection.toString() : ''
  for (const button of menu.querySelectorAll('button')) {
    button.onclick = (event) => {
      event.stopPropagation()
      menu.hidden = true
      if (button.dataset.a === 'copyRange') return go('copy', text)
      if (viewer !== diff || waiting || !line.isConnected) return
      change('hunk', {
        ...diff.data,
        source: diff.source,
        index: Number(part),
        lines: button.dataset.a === 'applyPart' ? undefined : lines,
      }).catch((err) => toast(err.message))
    }
  }
  return true
}
document.oncontextmenu = (e) => {
  if (diffLineMenu(e)) return
  const b = e.target.closest('[data-a]')
  if (!b) return
  if (!s && b.dataset.a === 'open') {
    e.preventDefault()
    return go('repoOptions', b.dataset.v, e.clientX, e.clientY)
  }
  if (!s) return
  e.preventDefault()
  context(b.dataset.a, b.dataset.v, e.clientX, e.clientY)
}
document.onkeydown = (e) => {
  if (e.target.closest('#terminalPanel')) return
  if (e.isComposing || e.keyCode === 229 || dialog.open || waiting) return
  const m = e.ctrlKey || e.metaKey,
    k = e.key.toLowerCase()
  const input = e.target.matches('input,textarea,[contenteditable]')
  let a
  if (k === 'escape' && !menu.hidden) {
    menu.hidden = true
    e.preventDefault()
    return
  }
  if (k === 'escape') {
    menu.hidden = true
    if (viewer) a = 'back'
    else e.target.blur()
  } else if (m && k === 'enter' && $('#message') && s) a = 'commit'
  else if (s && m && e.shiftKey && k === 'f') a = 'allSearch'
  else if (m && k === 'p') a = 'palette'
  else if (m && k === 't') a = 'home'
  else if (!input && s) {
    if (m && e.shiftKey && k === 'm') {
      $('#message')?.focus()
      return
    }
    if (m && e.shiftKey) a = { s: 'stageAll', u: 'unstageAll', o: 'new', z: 'redo' }[k]
    else if (m) a = { z: 'undo', y: 'redo', b: 'branch', l: 'fetch', f: 'search', j: 'left', k: 'right' }[k]
    else if (['j', 'k', 'arrowup', 'arrowdown'].includes(k) && $('#scroll')) {
      const list = viewState.results || []
      const i = list.indexOf(selected)
      const down = k === 'j' || k === 'arrowdown'
      if (!down && i === 0) go('wip')
      else if (list.length) go('commitRow', list[Math.max(0, Math.min(list.length - 1, i + (down ? 1 : -1)))])
      e.preventDefault()
      return
    } else if (currentFile && !selected && ((k === 's' && !staged) || (k === 'u' && staged))) {
      go(staged ? 'unstage' : 'stage', currentFile)
      return
    }
  }
  if (a) {
    e.preventDefault()
    go(a)
  }
}
document.body.classList.add(...JSON.parse(localStorage.fjordLayout || '[]'))
render()
async function rebasePlan(id, onto) {
  const head = s.head,
    root = s.root,
    plan = await api('plan', { id, onto })
  if (s?.root !== root || s.head !== head) return
  const initial = structuredClone(plan)
  const actionNames = {
    pick: '유지',
    reword: '메시지 수정',
    squash: '합치기',
    fixup: '내용만 합치기',
    drop: '제외',
  }
  const topology = !!plan[0]?.topology,
    signed = plan.some((c) => c.signed)
  modal(
    topology ? '병합 이력 메시지 편집' : '대화형 리베이스',
    (onto
      ? '<p class="ontoSummary">' +
        esc(s.branch) +
        ' → ' +
        esc(onto.replace(/^refs\/(heads|remotes)\//, '')) +
        ' · ' +
        id.slice(0, 8) +
        '</p>'
      : '') +
      (topology
        ? '<p class="dim">병합 순서와 파일 내용을 유지합니다. reword를 선택해 메시지를 편집하세요. 변경된 커밋과 그 자손의 ID가 바뀌며 훅은 실행되지 않습니다.</p>' +
          (signed
            ? '<label><input type="checkbox" id="removeSignatures"> 다시 쓴 커밋의 원본 서명이 제거됨을 확인합니다.</label>'
            : '')
        : '<p class="dim">오래된 커밋부터 적용합니다. 행을 끌거나 Alt + ↑ / ↓로 순서를 바꿀 수 있습니다.</p>') +
      '<div id="steps"></div><p id="planWarning" role="status" hidden></p><div class="flex formActions">' +
      '<button id="planReset">초기화</button><span id="planCount" class="dim" aria-live="polite"></span>' +
      grow +
      btn('cancel', null, '취소') +
      '<button class="primary" id="rewriteNow">이력 다시 쓰기</button></div>',
    true,
  )
  function validate() {
    const first = plan.find((c) => c.action !== 'drop')
    let issue = ''
    if (!first || !['pick', 'reword'].includes(first.action))
      issue = '첫 번째로 남길 커밋은 pick 또는 reword를 선택하세요.'
    else if (plan.some((c) => c.action === 'reword')) {
      if (plan.some((c) => ['squash', 'fixup'].includes(c.action)))
        issue = '메시지 수정과 커밋 합치기는 따로 실행하세요.'
      else if (plan.some((c) => c.action === 'reword' && !c.message?.trim()))
        issue = '새 커밋 메시지를 입력하세요.'
    }
    if (topology && !issue && !plan.some((c) => c.action === 'reword' && c.message !== c.original))
      issue = '변경할 메시지를 선택하세요.'
    if (topology && signed && !$('#removeSignatures').checked) issue = '서명 변경을 확인하세요.'
    $('#planWarning').hidden = !issue
    $('#planWarning').textContent = issue
    const changed = plan.filter((c, i) => initial[i].id !== c.id || c.action !== 'pick').length
    const kept = plan.filter((c) => ['pick', 'reword'].includes(c.action)).length
    const dropped = plan.filter((c) => c.action === 'drop').length
    $('#planCount').textContent =
      plan.length + '개 → ' + kept + '개' + (dropped ? ' · 제외 ' + dropped + '개' : '')
    $('#planReset').disabled = !changed && !plan.some((c) => c.message !== undefined)
    $('#rewriteNow').disabled = !!issue || (!changed && !onto)
  }
  function move(from, to) {
    if (topology || !plan[from] || !plan[to] || from === to) return
    plan.splice(to, 0, plan.splice(from, 1)[0])
    draw()
    $$('#steps select')[to].focus()
  }
  function draw() {
    $('#steps').innerHTML = plan
      .map(
        (c, i) =>
          '<div draggable="' +
          !topology +
          '" class="flex pad" data-index="' +
          i +
          '"><span class="dim">' +
          (topology ? (c.parents > 1 ? '병합 · ' + c.parents : '커밋') : '⠿') +
          '</span><select>' +
          (topology ? ['pick', 'reword'] : ['pick', 'reword', 'squash', 'fixup', 'drop'])
            .map(
              (action) =>
                '<option value="' +
                action +
                '" ' +
                (c.action === action ? 'selected' : '') +
                '>' +
                action +
                ' · ' +
                actionNames[action] +
                '</option>',
            )
            .join('') +
          '</select><span class="sha">' +
          c.id.slice(0, 7) +
          '</span><span class="ell">' +
          esc(c.title) +
          '</span></div>',
      )
      .join('')
    $$('#steps>div').forEach((b, i) => {
      b.querySelector('select').setAttribute('aria-label', plan[i].title + ' 작업')
      b.onkeydown = (e) => {
        if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault()
          move(i, i + (e.key === 'ArrowUp' ? -1 : 1))
        }
      }
      b.querySelector('.ell').title = plan[i].original || plan[i].title
      const edit = (focus) => {
        b.dataset.operation = plan[i].action
        b.querySelector('textarea')?.remove()
        if (plan[i].action === 'reword') {
          const field = document.createElement('textarea')
          field.rows = 3
          field.value = plan[i].message ??= plan[i].original ?? plan[i].title
          field.setAttribute('aria-label', '새 커밋 메시지')
          field.oninput = () => {
            plan[i].message = field.value
            validate()
          }
          b.append(field)
          if (focus) field.focus()
        }
      }
      b.querySelector('select').onchange = (e) => {
        plan[i].action = e.target.value
        edit(true)
        validate()
      }
      edit(false)
      if (topology) return
      b.ondragstart = (e) => {
        if (e.target !== b || b.querySelector('textarea:focus')) return e.preventDefault()
        e.dataTransfer.setData('application/x-fjord-step', String(i))
      }
      b.ondragover = (e) => e.preventDefault()
      b.ondrop = (e) => {
        e.preventDefault()
        const raw = e.dataTransfer.getData('application/x-fjord-step')
        if (/^\d+$/.test(raw)) move(Number(raw), i)
      }
    })
    validate()
  }
  draw()
  $('#planReset').onclick = () => {
    plan.splice(0, plan.length, ...structuredClone(initial))
    if ($('#removeSignatures')) $('#removeSignatures').checked = false
    draw()
    $('#steps select').focus()
  }
  if ($('#removeSignatures')) $('#removeSignatures').onchange = validate
  $('#rewriteNow').onclick = () => {
    if (s?.root !== root || s.head !== head) return toast('저장소가 바뀌었습니다.')
    const removeSignatures = !!$('#removeSignatures')?.checked
    dialog.close()
    change(
      'rewrite',
      { id, head, onto, plan: plan.map(({ original, ...c }) => c), branch: plan[0].branch, removeSignatures },
      '커밋 ID가 바뀔 수 있습니다. 이력을 다시 쓸까요?',
    ).catch((e) => toast(e.message))
  }
}
async function hostingView(kind, number, override) {
  const provider = override || localStorage.fjordProvider || 'github',
    ticket = ++serial
  const result = await api('hosting', { provider, kind, number })
  if (ticket !== serial) return
  viewer = { source: result.map((r) => r.url).join('\n') }
  center.innerHTML =
    '<div class="bar">' +
    btn(override ? 'prStacks' : number ? kind : 'back', 'X') +
    ' ' +
    (provider === 'github' ? 'GitHub' : 'GitLab') +
    ' · ' +
    (kind === 'issues' ? '이슈' : '코드 리뷰') +
    grow +
    btn('provider', 'Settings', '서비스 변경') +
    '</div><div style="overflow:auto">' +
    (result.length
      ? result
          .map((r) =>
            number
              ? '<div class="pad"><h3>' +
                esc(r.title) +
                '</h3>' +
                btn('copy', 'Copy', '링크 복사', r.url) +
                (override && override !== (localStorage.fjordProvider || 'github')
                  ? ''
                  : kind === 'reviews'
                    ? btn('comment', 'FileText', '댓글', r.id) + btn('approve', 'Check', '승인', r.id)
                    : btn('closeIssue', 'X', '이슈 닫기', r.id) +
                      btn('reopenIssue', 'Undo', '다시 열기', r.id)) +
                '<div id="prStackView"></div><p style="white-space:pre-wrap">' +
                esc(r.body) +
                '</p></div>'
              : btn(
                  kind + 'Item',
                  kind === 'issues' ? 'CircleDot' : 'GitPullRequest',
                  '#' + r.id + '  ' + r.title + '  ·  ' + r.author,
                  r.id,
                  'file',
                ),
          )
          .join('')
      : '<p class="pad dim">열린 항목이 없습니다.</p>') +
    '</div>'
  if (number && kind === 'reviews' && provider === 'github' && $('#prStackView'))
    reviewStackPanel(number, $('#prStackView'))
}
function splitDiff(source) {
  const pane = document.createElement('div')
  pane.className = 'split'
  let fileIndex = 0,
    block = 0
  let group = 0
  const candidates = [[], []]
  const remember = (cell, side, text) =>
    candidates[side].push({ cell, text: text.slice(1), file: fileIndex, group, row: pane.childElementCount })
  let removed = [],
    added = []
  function append(l, r) {
    const row = document.createElement('div')
    if (l.startsWith('@@ ')) row.className = 'changeAnchor'
    for (const value of [l, r]) {
      const cell = document.createElement('span')
      cell.textContent = value
      cell.className = value.startsWith('+') ? 'add' : value.startsWith('-') ? 'del' : ''
      if (l !== r && value && block && /^[+-]/.test(value)) remember(cell, value[0] === '-' ? 0 : 1, value)
      row.append(cell)
    }
    pane.append(row)
  }
  function flush() {
    group++
    for (const [a, b] of alignChanges(removed, added)) append(removed[a] || '', added[b] || '')
    removed = []
    added = []
  }
  for (const line of source.split('\n')) {
    if (line.startsWith('diff --git ')) {
      flush()
      fileIndex++
      block = 0
    }
    if (line.startsWith('@@ ')) {
      flush()
      block++
    }
    if (line.startsWith('-')) removed.push(line)
    else if (line.startsWith('+')) added.push(line)
    else {
      flush()
      append(line, line)
    }
  }
  flush()
  for (const [left, right] of movedPairs(candidates)) {
    for (const [a, b] of [
      [left.cell, right.cell],
      [right.cell, left.cell],
    ]) {
      a.classList.add('movedLine')
      a.tabIndex = 0
      a.title = '같은 내용의 ' + (a === left.cell ? '추가' : '삭제') + ' 위치로 이동 · Enter'
      a.setAttribute('role', 'button')
      a.onclick = () => {
        b.focus({ preventScroll: true })
        b.scrollIntoView({ block: 'center' })
      }
      a.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          e.stopPropagation()
          a.click()
        }
      }
    }
  }
  return pane
}
