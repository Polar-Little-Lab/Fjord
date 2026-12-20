'use strict'
let fileQuery = ''
const closedFolders = new Set()
function folderMenu(folder, x, y) {
  const path = folder.dataset.folder,
    group = folder.closest('.group')
  const files = [...folder.querySelectorAll('button.file')]
  const ids = new Set(files.map((b) => b.dataset.v))
  const changes = s.changes.filter((f) => ids.has(f.name) && !f.conflict)
  const payload = JSON.stringify([group?.dataset.side, path, changes.map((f) => f.name), s.snapshot, s.root])
  popup(
    [
      group &&
        changes.length && [
          'stageFolder',
          (fileQuery ? '검색된 ' : '') +
            changes.length +
            '개 파일 ' +
            (group.dataset.side === 'cached' ? '스테이징 해제' : '스테이징'),
          payload,
        ],
      group && ['selectFolder', files.length + '개 파일 선택', payload],
      ['pathSearch', '폴더 이력 검색', path],
      ['copy', '폴더 경로 복사', path],
      ['foldTree', '모두 접기', 'close'],
      ['foldTree', '모두 펼치기', 'open'],
    ],
    x,
    y,
  )
}
function syncTreeToggle() {
  const b = $('[data-a=foldTree].treeSwitch')
  if (!b) return
  const nodes = $$('article details.folder')
  b.disabled = !nodes.length
  const close = nodes.some((f) => f.open)
  b.dataset.v = close ? 'close' : 'open'
  b.title = close ? '모든 폴더 접기' : '모든 폴더 펼치기'
  b.setAttribute('aria-label', b.title)
  b.innerHTML = icon(close ? 'Minus' : 'Plus', 14)
}
Object.assign(extra, {
  foldTree: (v) => {
    for (const el of $$('article details.folder')) el.open = v === 'open'
    syncTreeToggle()
  },
  stageFolder: async (v) => {
    const [side, , names, snapshot, root] = JSON.parse(v)
    if (s.root !== root || s.snapshot !== snapshot) return toast('파일 상태가 바뀌었습니다. 다시 선택하세요.')
    return change(side === 'cached' ? 'unstageFiles' : 'stageFiles', { names, snapshot })
  },
  selectFolder: (v) => {
    const [side, path, , snapshot, root] = JSON.parse(v)
    if (s.root !== root || s.snapshot !== snapshot) return
    const el = $$('article details.folder').find(
      (f) => f.dataset.folder === path && f.closest('.group')?.dataset.side === side,
    )
    if (!el) return
    el.open = true
    for (const child of el.querySelectorAll('details')) child.open = true
    clearFiles()
    pickedFiles = new Set(el.querySelectorAll('button.file'))
    fileAnchor = [...pickedFiles][0]
    paintFiles()
    fileAnchor?.focus()
  },
})
function fileControls() {
  return (
    '<div class="fileControls">' +
    icon('Search', 14) +
    '<input id="fileQuery" aria-label="파일 필터" placeholder="파일 필터" value="' +
    esc(fileQuery) +
    '">' +
    (pref.fileTree ? btn('foldTree', 'Minus', '', 'close', 'treeSwitch') : '') +
    btn('fileList', 'ListFilter', '', '', pref.fileTree ? '' : 'current') +
    btn('fileTree', 'FolderOpen', '', '', pref.fileTree ? 'current' : '') +
    '</div>'
  )
}
function organizeFiles() {
  const input = $('#fileQuery')
  if (!input) return
  const lists = $$('article .group,article .pastFiles').map((parent) => {
    const nodes = [...parent.children].filter((x) => !x.classList.contains('bar'))
    return {
      parent,
      items: nodes.map((node) => {
        const b = node.matches('.file') ? node : node.querySelector('.file')
        return { node, b, path: b.dataset.v }
      }),
    }
  })
  function draw() {
    clearFiles()
    fileQuery = input.value
    for (const { parent, items } of lists) {
      const folders = new Map()
      const bar = parent.querySelector('.bar')
      parent.replaceChildren(...(bar ? [bar] : []))
      const visible = items.filter(({ path }) => path.toLowerCase().includes(fileQuery.toLowerCase()))
      if (pref.fileTree) visible.sort((a, b) => a.path.localeCompare(b.path))
      for (const { path, node, b } of visible) {
        const parts = path.split('/'),
          leaf = parts.pop()
        let target = parent,
          prefix = ''
        if (pref.fileTree)
          for (const part of parts) {
            prefix += '/' + part
            if (!folders.has(prefix)) {
              const folder = document.createElement('details')
              folder.className = 'folder'
              folder.dataset.folder = prefix.slice(1)
              const key = JSON.stringify([s.root, parent.dataset.side || 'past', prefix])
              const filtering = !!fileQuery
              folder.open = filtering || !closedFolders.has(key)
              folder.innerHTML =
                '<summary>' +
                icon('ChevronDown', 12) +
                icon('FolderOpen', 14) +
                '<span class="ell">' +
                esc(part) +
                '</span><small></small><button type="button" aria-label="폴더 작업" title="폴더 작업">•••</button></summary>'
              const summary = folder.firstElementChild
              summary.title = folder.dataset.folder
              folder.ontoggle = () => {
                if (!folder.isConnected) return
                if (!filtering) {
                  if (folder.open) closedFolders.delete(key)
                  else closedFolders.add(key)
                }
                syncTreeToggle()
              }
              summary.oncontextmenu = (e) => {
                consume(e)
                folderMenu(folder, e.clientX, e.clientY)
              }
              summary.querySelector('button').onclick = (e) => {
                consume(e)
                const rect = e.currentTarget.getBoundingClientRect()
                folderMenu(folder, rect.right - 245, rect.bottom)
              }
              target.append(folder)
              folders.set(prefix, folder)
            }
            target = folders.get(prefix)
          }
        b.querySelector('.ell').textContent = pref.fileTree ? leaf : path
        target.append(node)
      }
      for (const el of folders.values())
        el.querySelector('summary small').textContent = el.querySelectorAll('button.file').length
      if (bar) {
        bar.querySelector('.fileCount').textContent = fileQuery
          ? visible.length + ' / ' + items.length
          : items.length
        const all = bar.querySelector('button')
        if (all) {
          all.disabled = !items.length || !!fileQuery
          if (fileQuery) all.title = '전체 작업은 필터를 지운 후 사용할 수 있습니다.'
          else all.title = all.textContent
        }
      }
      if (!visible.length) {
        const empty = document.createElement('div')
        empty.className = 'dim pad'
        empty.textContent = fileQuery
          ? '일치하는 파일 없음'
          : parent.querySelector('[data-a=stageAll]')
            ? '변경 파일 없음'
            : '스테이징한 파일 없음'
        parent.append(empty)
      }
    }
    syncTreeToggle()
  }
  input.oninput = () => {
    draw()
    paintFiles()
  }
  input.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      input.value = ''
      draw()
      paintFiles()
    }
  }
  draw()
  paintFiles()
}
function sidePicker(name, info) {
  if (info.rename) {
    const plan = info.rename
    modal(
      '이름 변경 충돌',
      '<p class="dim">같은 파일이 양쪽에서 다른 이름으로 변경됐습니다. 남길 경로를 선택하세요.</p><div class="renamePaths">' +
        [
          ['원래 경로', plan.original],
          ['현재 쪽', plan.ours],
          ['상대 쪽', plan.theirs],
        ]
          .map(([label, path]) => '<div><span>' + label + '</span><code>' + esc(path) + '</code></div>')
          .join('') +
        '</div><div class="flex formActions">' +
        [
          ['ours', '현재 쪽만'],
          ['theirs', '상대 쪽만'],
          ['both', '두 경로 모두 유지'],
        ]
          .map(([keep, label]) => btn('keepRename', null, label, JSON.stringify({ name, plan, keep })))
          .join('') +
        '</div>',
    )
    return
  }
  const actions = ['2', '3'].map((side, i) => {
    const label =
      (s.progress === 'rebase' ? (i ? '재적용 쪽' : '기준 쪽') : i ? '상대 쪽' : '현재 쪽') +
      (info.found.includes(side) ? ' 파일 사용' : ' 삭제 적용')
    return ['takeSide', label, JSON.stringify({ name, ...info, side, label })]
  })
  options('파일 충돌 · ' + name, actions)
}
async function binaryView(name, mode) {
  const { sizes, count, rows } = await api('binary', { name, mode, id: selected })
  const format = (a, b) =>
    a
      .map((x, j) => {
        const h = x.toString(16).padStart(2, '0')
        return x === b[j] ? h : '<mark>' + h + '</mark>'
      })
      .join(' ')
  modal(
    name + ' · ' + count + '바이트 차이',
    '<p>' +
      sizes.map((x) => (x === null ? '없음' : x + ' B')).join(' → ') +
      ' · 변경된 첫 512행까지 표시</p><pre style="overflow:auto;max-height:58vh">' +
      rows
        .map(
          ([o, a, b]) => o.toString(16).padStart(8, '0') + '    ' + format(a, b) + '   │   ' + format(b, a),
        )
        .join('\n') +
      '</pre>' +
      (mode === 'past'
        ? ''
        : '<div class="refFooter"><span class="dim">BOM 없는 UTF-16으로 비교</span>' +
          grow +
          ['utf16le', 'utf16be']
            .map((charset) =>
              btn(
                'wideView',
                null,
                charset.toUpperCase(),
                JSON.stringify({
                  name,
                  cached: mode === 'cached',
                  charset,
                  untracked: mode === 'working' && s.changes.some((f) => f.name === name && f.x === '?'),
                }),
              ),
            )
            .join('') +
          '</div>'),
    true,
  )
}
extra.wideView = (value) => {
  const data = JSON.parse(value)
  return show('diff', data, data.name)
}
// Only groups created via the worktree command follow Git membership.
// Closed tabs stay closed. Manual groups with overlapping paths are independent.
function syncTreeGroup() {
  if (!s.trees.length) return
  const title = 'Worktrees · ' + s.trees[0].path
  if (!pref.autoTrees?.includes(title)) return
  const before = pref.groups[title] || []
  const paths = s.trees.map((t) => t.path)
  if (JSON.stringify(paths) === JSON.stringify(before)) return
  const removed = before.filter((p) => !paths.includes(p))
  tabs = tabs.filter((t) => t === s.root || !removed.includes(t))
  const added = paths.filter((p) => !before.includes(p) && !tabs.includes(p))
  const last = tabs.findLastIndex((t) => paths.includes(t))
  tabs.splice(last + 1, 0, ...added)
  pref.groups[title] = paths
  persist()
}
function revealParents(ids) {
  viewState.expanded = [...new Set([...(viewState.expanded || []), ...ids])]
  const previous = $('#scroll').scrollTop
  graph()
  $('#scroll').scrollTop = previous
}
Object.assign(extra, {
  fileList: () => {
    pref.fileTree = false
    persist()
    right()
  },
  fileTree: () => {
    pref.fileTree = true
    persist()
    right()
  },
  changeCharset: (name) =>
    options(
      '다른 인코딩으로 다시 열기',
      ['utf8', 'cp949', 'shift_jis', 'windows1252', 'utf16le', 'utf16be'].map((c) => [
        'encodedEdit',
        c,
        JSON.stringify([name, c]),
      ]),
    ),
  diffCharset: () =>
    options(
      '비교 인코딩',
      ['auto', 'utf8', 'cp949', 'shift_jis', 'windows1252', 'utf16le', 'utf16be'].map((c) => [
        'decodeDiff',
        c,
        c,
      ]),
    ),
  decodeDiff: (c) =>
    show('diff', { ...viewer.data, charset: c === 'auto' ? undefined : c }, viewer.data.name),
  encodedEdit: (v) => {
    const [name, c] = JSON.parse(v)
    return editor(name, false, c)
  },
  binaryView: (v) => binaryView(...JSON.parse(v)),
  keepRename: (v) => {
    const d = JSON.parse(v)
    const { ours, theirs } = d.plan
    return change(
      'resolveRename',
      d,
      (d.keep === 'both'
        ? '두 파일을 모두 유지합니다.'
        : (d.keep === 'ours' ? theirs : ours) + ' 파일을 백업한 후 제거합니다.') + ' 변경을 스테이징할까요?',
    )
  },
  takeSide: (v) => {
    const d = JSON.parse(v)
    return change('selectSide', d, d.name + ' · ' + d.label + ' 후 스테이징할까요?')
  },
  density: () =>
    options('그래프 행 간격', [
      ['setDensity', '좁게 · 24 px', 24],
      ['setDensity', '보통 · 28 px', 28],
      ['setDensity', '기본 · 32 px', 32],
    ]),
  setDensity: (v) => {
    pref.density = +v
    persist()
    if (s && !viewer) rows()
  },
  collapsePaths: () => {
    viewState.expanded = []
    graph()
  },
  expandPath: async (v) => {
    const parents = s.log.find((c) => c.id === v)?.parents || []
    const hidden = parents.filter((id) => !viewState.visible?.has(id))
    if (!hidden.length) return toast('숨겨진 부모 커밋이 없습니다.')
    const loaded = new Map(s.log.map((c) => [c.id, c]))
    const current = s,
      filterState = viewState.visible
    for (const id of hidden) {
      if (loaded.has(id) || s.log.length >= 30000) continue
      const parent = await api('inspect', { id }).catch(() => null)
      if (s !== current || viewState.visible !== filterState) return
      if (parent && !s.log.some((c) => c.id === id)) {
        s.log.push(parent)
        loaded.set(id, parent)
      }
    }
    const ids = hidden.filter((id) => loaded.has(id))
    if (ids.length === 1 && hidden.length === 1) return revealParents(ids)
    const choices = ids.map((id) => [
      'showParents',
      '부모 ' + (parents.indexOf(id) + 1) + ' · ' + id.slice(0, 7) + ' · ' + loaded.get(id).title,
      id,
    ])
    if (ids.length > 1) choices.push(['showParents', '숨긴 부모 모두 펼치기', ids.join(',')])
    if (ids.length < hidden.length && s.log.length >= limit && limit < 30000)
      choices.push(['more', '이력 더 불러오기'])
    if (!choices.length) return toast('현재 이력에서 부모 커밋을 찾을 수 없습니다.')
    options('펼칠 부모 커밋 선택', choices)
  },
  showParents: (v) => revealParents(v.split(',')),
  treeGroup: async () => {
    const paths = s.trees.map((t) => t.path)
    if (paths.length < 2) return toast('추가로 열 워크트리가 없습니다.')
    const title = 'Worktrees · ' + paths[0]
    if (
      pref.groups[title] &&
      !pref.autoTrees?.includes(title) &&
      !confirm('같은 이름의 그룹을 워크트리 자동 그룹으로 바꿀까요?')
    )
      return
    pref.autoTrees = [...new Set([...(pref.autoTrees || []), title])]
    pref.groups[title] = paths
    persist()
    tabs = [...tabs.filter((t) => !paths.includes(t)), ...paths]
    render()
  },
  modulePointer: (name) =>
    ask('서브모듈 · ' + name, [['value', '새 커밋 SHA 전체']], (d) =>
      change(
        'modulePointer',
        { ...d, name },
        '인덱스에 이 커밋을 지정할까요? 서브모듈 작업 폴더는 유지됩니다.',
      ),
    ),
  hooks: () => hookCenter(false),
  hookHistory: () => hookCenter(true),
  hookToggle: async (v) => {
    const d = JSON.parse(v)
    if (
      confirm(
        d.name + (d.enable ? ' 훅을 다시 실행하도록 설정할까요?' : ' 훅을 일시 중지할까요?') + '\n' + d.dir,
      )
    ) {
      await api('hookToggle', d)
      toast(d.name + (d.enable ? ' 재개 완료' : ' 일시 중지 완료'))
    }
    await hookCenter(false)
  },
  editHook: async (v) => {
    const [name, dir] = JSON.parse(v)
    const previous = await api('hookRead', { name, dir })
    modal(
      name,
      '<p>저장하면 Git이 실행할 수 있는 로컬 스크립트가 됩니다. 이 저장소의 다른 워크트리에도 적용됩니다.</p><textarea class="codeEdit" spellcheck="false"></textarea><div class="flex formActions"><button data-a="hooks">훅 목록</button><span class="grow"></span><button id="writeHook" class="primary">저장 및 활성화</button></div>',
      true,
    )
    $('.codeEdit').value = previous ?? '#!/bin/sh\n'
    $('#writeHook').onclick = () => {
      const value = $('.codeEdit').value
      if (!confirm(name + ' 스크립트를 실행 가능하게 저장할까요?')) return
      dialog.close()
      change('hookWrite', { name, dir, value, previous }).catch((e) => toast(e.message))
    }
  },
  predictMany: () => mergeForecast(),
  forecastFile: (value) => {
    const [id, other, name] = JSON.parse(value)
    return show('compare', { id, value: other, name }, '충돌 예상 · ' + name)
  },
})
const bindingNames = {
  palette: '명령 검색',
  branches: '참조 필터',
  branchPicker: '브랜치 전환',
  branch: '브랜치 생성',
  tag: '태그 생성',
  treeAdd: '워크트리 생성',
  allSearch: '전체 이력 상세 검색',
  wip: '작업 폴더',
  reflog: 'Reflog',
  historyBackups: '이력 복구',
  backups: '파일 복구본',
  launch: 'Launchpad',
  hooks: 'Git 훅 관리',
  hookHistory: '훅 실행 기록',
  keys: '키보드 단축키',
  home: '새 탭',
  reopenTabs: '최근 닫은 탭 복원',
  workspaces: '워크스페이스',
  orgs: 'GitHub 조직 및 팀',
  exchange: '팀 공유',
  accountCenter: '연동 계정',
  diagnostics: '시스템 정보',
  checkUpdate: '릴리스 내역',
  new: '저장소 열기',
  clone: '저장소 복제',
  init: '새 저장소',
  search: '이력 검색',
  files: '파일 탐색기',
  terminal: '터미널',
  left: '왼쪽 패널',
  right: '오른쪽 패널',
  refresh: '새로 고침',
  settings: '설정',
  prStacks: 'PR 스택',
  predictMany: '충돌 검사',
}
// Legacy KeyQ values are Alt+Shift bindings. Use physical key codes across keyboard layouts.
function shortcutId(value) {
  if (typeof value !== 'string') return ''
  if (/^Key[A-Z]$/.test(value)) return 'Alt+Shift+' + value
  return /^(?:(?:Alt(?:\+Shift)?|Mod\+Shift)\+(?:Key[A-Z]|Digit[0-9])|F(?:[1-9]|1[0-2]))$/.test(value)
    ? value
    : ''
}
function readShortcut(e) {
  const mod = e.ctrlKey || e.metaKey
  if (e.getModifierState?.('AltGraph') || (mod && e.altKey) || (e.metaKey && e.ctrlKey)) return ''
  return shortcutId(
    [mod ? 'Mod' : e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', e.code].filter(Boolean).join('+'),
  )
}
function reservedShortcut(id) {
  return /^(?:F(?:2|5|7|10|11|12)|Mod\+Shift\+(?:Key[BFHMNOSTUWZ]|Digit[1-9]))$/.test(id)
}
function shortcutLabel(value) {
  return shortcutId(value)
    .replace('Mod', isAppleKeyboard ? '⌘' : 'Ctrl')
    .replace('Alt', isAppleKeyboard ? 'Option' : 'Alt')
    .replace(/Key|Digit/, '')
}
window.addEventListener(
  'keydown',
  (e) => {
    if (
      !s ||
      waiting ||
      e.isComposing ||
      dialog.open ||
      !menu.hidden ||
      e.target.closest?.('input,textarea,select,[contenteditable],#terminalPanel')
    )
      return
    if (!e.altKey && !e.ctrlKey && !e.metaKey && !/^F\d+$/.test(e.code)) return
    const id = readShortcut(e)
    if (!id || reservedShortcut(id)) return
    const action = Object.keys(bindingNames).find((k) => shortcutId(pref.bindings?.[k]) === id)
    if (action) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) go(action)
    }
  },
  true,
)
function stacked(prs) {
  const map = new Map(prs.filter((r) => !r.isCrossRepository).map((r) => [r.headRefName, r]))
  const results = [],
    seen = new Set()
  function walk(item, depth) {
    if (seen.has(item.number)) return
    seen.add(item.number)
    results.push({ item, depth })
    if (!item.isCrossRepository)
      for (const child of prs) if (child.baseRefName === item.headRefName) walk(child, depth + 1)
  }
  for (const item of prs) if (!map.has(item.baseRefName)) walk(item, 0)
  for (const item of prs) walk(item, 0)
  return results
}
Object.assign(extra, {
  shortcuts: () => shortcutSheet(true),
  inspectPR: (v) => hostingView('reviews', v, 'github'),
  setBase: (v) => {
    const [number, base, head] = JSON.parse(v)
    return ask('GitHub PR #' + number, [['value', '새 대상 브랜치', base]], async ({ value }) => {
      if (value === head || value === base) throw Error('다른 브랜치를 선택하세요.')
      if (
        !confirm(
          'GitHub PR #' +
            number +
            '의 대상을 ' +
            base +
            ' → ' +
            value +
            '로 바꿀까요? 기존 리뷰와 비교 범위가 달라질 수 있습니다.',
        )
      )
        return
      await api('changeBase', { number, value })
      return extra.prStacks()
    })
  },
  accountCenter: () => {
    const profile = pref.cliByRepo?.[s?.root] || ''
    const title = pref.cliProfiles?.find((p) => p.id === profile)?.label || '시스템 기본값'
    function card(github) {
      const service = github ? 'GitHub' : 'GitLab'
      return (
        '<section class="providerCard"><div class="flex"><strong>' +
        service +
        '</strong>' +
        grow +
        '<span class="dim" id="' +
        service +
        'State" role="status">계정 확인 전</span></div>' +
        '<div class="modalTools">' +
        btn(
          'authTerminal',
          'User',
          'CLI 로그인',
          github ? 'gh auth login --web --hostname github.com' : 'glab auth login',
          'primary',
        ) +
        (github && window.fjordAccount
          ? btn('deviceLogin', null, 'OAuth 기기 인증') + btn('organizationSSO', null, '조직 SSO')
          : '') +
        (github
          ? btn('orgs', null, '조직 목록') +
            btn('authTerminal', null, '계정 전환', 'gh auth switch --hostname github.com')
          : '') +
        btn(
          'authTerminal',
          null,
          'CLI 로그아웃',
          github ? 'gh auth logout --hostname github.com' : 'glab auth logout',
        ) +
        '</div></section>'
      )
    }
    modal(
      '계정 및 연동',
      '<div class="modalTools">' +
        btn('chooseCLI', 'Settings', 'CLI 설정 · ' + title) +
        grow +
        '<button id="refreshAccounts">연결 상태 확인</button></div><p class="dim">이 저장소의 PR과 이슈에 사용할 계정입니다. Git 전송 인증은 별도로 관리됩니다.</p>' +
        card(true) +
        card(false),
      true,
    )
    const refresh = $('#refreshAccounts')
    refresh.onclick = async () => {
      refresh.disabled = true
      await Promise.all(
        ['GitHub', 'GitLab'].map(async (service) => {
          const label = $('#' + service + 'State')
          label.textContent = '확인 중…'
          try {
            const { login } = await api('account', { provider: service.toLowerCase() })
            const oauth =
              service === 'GitHub' &&
              window.fjordAccount &&
              (await window.fjordAccount('status', profile)).connected
            label.textContent = (oauth ? 'OAuth' : 'CLI') + ' · @' + login
            label.classList.add('connected')
          } catch {
            label.textContent = 'CLI 설치와 로그인 확인 필요'
            label.classList.remove('connected')
          }
        }),
      )
      refresh.disabled = false
    }
  },
  chooseCLI: () => {
    if (!s) return toast('저장소를 먼저 여세요.')
    options('이 저장소의 GitHub · GitLab CLI 설정', [
      ['bindCLI', '시스템 기본값', ''],
      ['addCLI', '새 프로필 만들기'],
      ...(pref.cliProfiles || []).map((p) => ['bindCLI', p.label, p.id]),
    ])
  },
  addCLI: () =>
    ask('CLI 프로필 만들기', [['label', '표시 이름']], ({ label }) => {
      label = label.trim()
      if (!label || (pref.cliProfiles || []).some((p) => p.label === label))
        return toast('다른 이름을 입력하세요.')
      const id = crypto.randomUUID()
      ;(pref.cliProfiles ??= []).push({ label, id })
      extra.bindCLI(id)
    }),
  bindCLI: (id) => {
    if (!s || (id && !pref.cliProfiles?.some((p) => p.id === id))) return
    pref.cliByRepo ??= {}
    if (id) pref.cliByRepo[s.root] = id
    else delete pref.cliByRepo[s.root]
    persist()
    extra.accountCenter()
    toast('CLI 설정 변경 완료 · 로그인 후 활성 계정을 확인하세요. Git 인증은 별도입니다.')
  },
  orgs: () => organizationDirectory(),
  accountInfo: async (provider) => {
    const r = await api('account', { provider })
    simple(provider, [r.login, r.name].filter(Boolean).join(' · '))
  },
  authTerminal: async (cmd) => {
    if (
      ![
        'gh auth login --web --hostname github.com',
        'gh auth switch --hostname github.com',
        'glab auth login',
        'gh auth logout --hostname github.com',
        'glab auth logout',
      ].includes(cmd)
    )
      return
    if (
      !confirm(
        '로그인 터미널에서 다음 명령을 실행할까요? 같은 CLI 설정을 사용하는 저장소에 적용됩니다.\n' + cmd,
      )
    )
      return
    const id = await newTerm(true)
    if (id) nativeTerminal.input(id, cmd + '\r')
  },
})

Object.assign(extra, {
  toggleWatch: () => {
    pref.noWatch = !pref.noWatch
    observeWorkspace()
    persist()
    settings()
  },
  authorFilter: () => {
    const counts = new Map()
    for (const { author } of s.log) counts.set(author, (counts.get(author) || 0) + 1)
    options('작성자 · 불러온 이력', [
      ['pickAuthor', '전체 작성자', ''],
      ...[...counts].sort((a, b) => b[1] - a[1]).map(([a, n]) => ['pickAuthor', a + ' · ' + n, a]),
    ])
  },
  pickAuthor: (author) => {
    viewState.author = author
    viewState.expanded = []
    graph()
  },
})
// Keep a viewed diff and unsaved inputs stable when another Git client is active.
let checking = false
async function checkWorkspace() {
  if (checking || pref.noWatch || !s?.snapshot || waiting || document.hidden) return
  const current = s,
    ticket = serial
  const idle = () =>
    current === s &&
    ticket === serial &&
    !waiting &&
    !dialog.open &&
    menu.hidden &&
    !viewer &&
    !selected &&
    !marked.size &&
    !pickedFiles.size &&
    !$('#amend')?.checked &&
    !document.activeElement?.matches('input,textarea,select,[contenteditable]')
  checking = true
  try {
    const revision = await api('snapshot')
    if (current !== s || ticket !== serial || revision === s.snapshot) return
    const button = $('nav [data-a=refresh]')
    if (!idle()) {
      button?.classList.add('pendingRefresh')
      if (button) button.title = '외부 변경이 있습니다. 새로 고침'
      return
    }
    const result = await api('state', { limit })
    if (!idle()) return
    const pos = ['#scroll', 'aside'].map((k) => $(k)?.scrollTop || 0)
    s = result
    render()
    ;['#scroll', 'aside'].forEach((k, i) => {
      $(k).scrollTop = pos[i]
    })
  } catch {
    // A removed or temporarily locked repository may become available again.
  } finally {
    checking = false
  }
}
window.workspaceEvents?.listen((root) => {
  if (root === s?.root) checkWorkspace()
})
observeWorkspace()
window.addEventListener('focus', checkWorkspace)
setInterval(checkWorkspace, 6000)

let branchTimer
$('aside').addEventListener('pointerover', (e) => {
  const button = e.target.closest('[data-a=ref]')
  if (!button || button.contains(e.relatedTarget)) return
  clearTimeout(branchTimer)
  branchTimer = setTimeout(() => {
    if (!button.isConnected || viewer || !s) return
    const ref = s.refs.find((r) => r.type + '/' + r.name === button.dataset.v)
    if (!ref) return
    const ancestry = new Set([ref.id])
    for (const c of s.log) if (ancestry.has(c.id)) for (const parent of c.parents) ancestry.add(parent)
    const rows = $$('#scroll [data-a=commitRow]')
    if (rows.some((b) => ancestry.has(b.dataset.v)))
      for (const b of rows) b.classList.toggle('unrelated', !ancestry.has(b.dataset.v))
  }, 130)
})
$('aside').addEventListener('pointerout', (e) => {
  const button = e.target.closest('[data-a=ref]')
  if (!button || button.contains(e.relatedTarget)) return
  clearTimeout(branchTimer)
  for (const b of $$('#scroll .unrelated')) b.classList.remove('unrelated')
})

extra.openCommitLink = async (id) => {
  const current = s
  if (!s.log.some((c) => c.id === id)) {
    const commit = await api('inspect', { id })
    if (s !== current) return
    s.log.push(commit)
  }
  viewState = { hidden: [], solo: [] }
  query = ''
  graph()
  return act('commitRow', id)
}
function stageDivider() {
  const grip = $('#stageGrip')
  const [upper, lower] = $$('article>.group')
  const fit = (value) => {
    const pct = Math.round(Math.max(15, Math.min(85, value)))
    upper.style.flex = pct + ' 1 0'
    lower.style.flex = 100 - pct + ' 1 0'
    grip.setAttribute('aria-valuenow', pct)
    return pct
  }
  const save = (value) => {
    pref.stageRatio = fit(value)
    persist()
  }
  fit(pref.stageRatio || 50)
  grip.ondblclick = () => save(50)
  grip.onkeydown = (e) => {
    if (!['ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    save(e.key === 'Home' ? 50 : (pref.stageRatio || 50) + (e.key === 'ArrowUp' ? -5 : 5))
  }
  grip.onpointerdown = (e) => {
    if (e.button !== 0) return
    const top = upper.getBoundingClientRect().top
    const height = lower.getBoundingClientRect().bottom - top
    grip.setPointerCapture(e.pointerId)
    grip.onpointermove = (ev) => fit((100 * (ev.clientY - top)) / height)
    grip.onlostpointercapture = () => {
      grip.onpointermove = null
      save(+grip.getAttribute('aria-valuenow'))
    }
  }
}

// External links require a deliberate choice of repository. Never close an active editor.
window.onFjordCommit?.((id) => {
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(id)) return
  $('#incomingLink')?.remove()
  const box = document.createElement('div')
  box.id = 'incomingLink'
  box.setAttribute('role', 'status')
  box.innerHTML =
    '<span>커밋 링크 · ' +
    id.slice(0, 8) +
    '</span><button class="primary">현재 저장소에서 열기</button><button aria-label="링크 닫기">×</button>'
  const [open, close] = box.querySelectorAll('button')
  close.onclick = () => box.remove()
  open.onclick = async () => {
    if (!s) return toast('커밋이 있는 저장소를 먼저 열어 주세요.')
    if (waiting || dialog.open) return
    open.disabled = true
    try {
      await extra.openCommitLink(id)
      if (selected === id) box.remove()
    } catch {
      toast('현재 저장소에서 해당 커밋을 찾을 수 없습니다. 다른 탭에서 다시 시도하세요.')
    } finally {
      open.disabled = false
    }
  }
  document.body.append(box)
})
extra.historyBackups = async () => {
  const entries = await api('historyBackups')
  if (!entries.length) return toast('이 저장소의 이력 편집 백업이 없습니다.')
  options(
    '편집 전 이력 · 새 브랜치로 복구',
    entries.map(([ref, id, title]) => [
      'recoverHistory',
      new Date(Number(ref.split('/').pop().split('-')[0])).toLocaleString() +
        ' · ' +
        id.slice(0, 8) +
        ' · ' +
        title,
      JSON.stringify([ref, id]),
    ]),
  )
}
extra.recoverHistory = async (v) => {
  const [value, id] = JSON.parse(v)
  const root = s.root
  const result = await form(
    '기존 브랜치를 유지하고 복구',
    [['name', '새 브랜치 이름', 'recovered/' + id.slice(0, 8)]],
    '브랜치 생성',
  )
  if (result && s?.root === root) await change('recoverHistory', { value, id, name: result.name })
}
async function hookCenter(log) {
  const root = s.root
  const { states, history, dir } = await api('hookList')
  if (s?.root !== root) return
  const statuses = {
    active: '활성',
    paused: '일시 중지',
    inactive: '권한 없음',
    empty: '미등록',
    blocked: '경로 확인',
  }
  modal(
    'Git 훅',
    `<div class="reference hookCenter">
 <div class="flex"><button data-a="hooks" aria-pressed="${!log}">훅 관리</button><button data-a="hookHistory" aria-pressed="${log}">실행 기록 · ${history.length}</button>${grow}<button data-a="copy" data-v="${esc(dir)}" title="${esc(dir)}">경로 복사</button></div>
 <div class="refControls"><input id="hookFilter" type="search" aria-label="훅 검색" placeholder="훅 이름 또는 작업 검색"><select aria-label="상태" id="hookScope"><option value="">모든 상태</option>${Object.entries(
   log ? { ok: '성공', failed: '실패' } : statuses,
 )
   .map(([key, label]) => '<option value="' + key + '">' + label + '</option>')
   .join('')}</select></div>
 <div class="refTable" tabindex="0"><table><thead><tr>${(log ? ['실행 시각', '작업', '훅', '소요 시간', '종료 코드'] : ['훅', '상태', '최근 결과', '작업']).map((t) => '<th>' + t + '</th>').join('')}</tr></thead><tbody></tbody></table></div>
 <div class="refFooter"><span class="ell" title="${esc(dir)}">${log ? '현재 앱 세션의 최근 실행 100건' : esc(dir)}</span>${grow}<span role="status"></span></div></div>`,
    true,
  )
  const input = $('#hookFilter'),
    scope = $('#hookScope')
  function draw() {
    const needle = input.value.trim().toLowerCase()
    const items = (log ? history : states).filter(
      (r) =>
        (r.hook + ' ' + (r.operation || '')).toLowerCase().includes(needle) &&
        (!scope.value || scope.value === (log ? (r.code === 0 ? 'ok' : 'failed') : r.state)),
    )
    const badge = (x) =>
      !x
        ? '—'
        : '<span class="' +
          (x.code === 0 ? 'hot' : 'hookFail') +
          '">' +
          (x.code === 0 ? '성공' : '실패') +
          ' · ' +
          esc(x.code ?? '?') +
          '</span>'
    $('.hookCenter tbody').innerHTML =
      items
        .map((row) => {
          const name = row.hook
          if (log)
            return (
              '<tr><td>' +
              esc(new Date(row.time).toLocaleString()) +
              '</td><td>' +
              esc(row.operation) +
              '</td><td>' +
              esc(name) +
              '</td><td>' +
              row.ms +
              ' ms</td><td>' +
              badge(row) +
              '</td></tr>'
            )
          const state = row.state
          const edit = ['paused', 'blocked'].includes(state)
            ? ''
            : btn('editHook', null, state === 'empty' ? '추가' : '편집', JSON.stringify([name, dir]))
          const toggle = ['active', 'paused'].includes(state)
            ? btn(
                'hookToggle',
                null,
                state === 'active' ? '일시 중지' : '재개',
                JSON.stringify({ name, dir, enable: state === 'paused', token: row.token }),
              )
            : ''
          return (
            '<tr><td><code>' +
            esc(name) +
            '</code></td><td>' +
            statuses[state] +
            '</td><td>' +
            badge(history.find((r) => r.hook === name)) +
            '</td><td>' +
            edit +
            toggle +
            '</td></tr>'
          )
        })
        .join('') || '<tr><td colspan="5" class="dim">표시할 항목이 없습니다.</td></tr>'
    $('.hookCenter [role=status]').textContent = items.length + '건'
  }
  input.oninput = scope.onchange = draw
  draw()
  input.focus()
}
