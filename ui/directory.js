'use strict'
function commandSearch(commands) {
  const root = s?.root,
    groups = new Map([
      ['명령', commands],
      ['저장소', [...new Set([...tabs, ...recents])].map((path) => ['open', path, path])],
    ])
  if (s) {
    groups.set(
      '브랜치',
      s.refs
        .filter((r) => r.type !== 'tags' && !r.symbolic)
        .map((r) => [
          'activateRef',
          r.name,
          r.type + '/' + r.name,
          r.type === 'heads' ? '로컬 전환' : '원격 추적',
        ]),
    )
    groups.set(
      '태그',
      s.refs.filter((r) => r.type === 'tags').map((r) => ['ref', r.name, 'tags/' + r.name]),
    )
    groups.set(
      '워크트리',
      s.trees.map((t) => ['open', (t.branch || 'HEAD') + ' · ' + t.path, t.path]),
    )
    groups.set(
      '스태시',
      s.stash.map(([id, msg]) => ['show', id + ' · ' + msg, id]),
    )
    groups.set('파일', [])
  }
  modal(
    '작업 검색',
    '<div class="refControls"><input id="findOption" type="search" placeholder="명령, 저장소 또는 이름 검색" aria-label="작업 검색"><select id="commandScope" aria-label="검색 범위"><option value="">전체</option>' +
      [...groups.keys()].map((k) => '<option>' + k + '</option>').join('') +
      '</select></div><div id="choices" class="commandResults"></div><div class="commandHelp dim"><span role="status" id="commandCount"></span>' +
      grow +
      '↑ ↓ 이동　Enter 실행　Esc 닫기</div>',
    true,
  )
  const input = $('#findOption'),
    scope = $('#commandScope'),
    list = $('#choices'),
    status = $('#commandCount')
  let pending = !!s,
    failure = false
  const mod = isAppleKeyboard ? '⌘' : 'Ctrl'
  const shortcuts = {
    home: 'T',
    settings: ',',
    keys: '/',
    search: 'F',
    allSearch: 'Shift+F',
    branchPicker: 'Shift+B',
    branch: 'B',
    fetch: 'L',
    reopenTabs: 'Shift+T',
    files: 'Shift+H',
    left: 'J',
    right: 'K',
  }
  const aliases = {
    branchPicker: 'checkout switch',
    new: 'open',
    settings: 'preferences',
    keys: 'shortcuts',
    launch: 'launchpad',
    orgs: 'teams',
    search: 'commit',
    home: 'tab',
    treeAdd: 'worktree',
  }
  function draw() {
    const q = input.value.trim().toLowerCase(),
      tokens = q.split(/\s+/)
    let count = 0
    const choices = []
    for (const [group, rows] of groups) {
      if (scope.value && scope.value !== group) continue
      for (const [action, label, value, hint] of rows) {
        const key = label.toLowerCase()
        const search =
          group === '명령' ? key + ' ' + action.toLowerCase() + ' ' + (aliases[action] || '') : key
        if (!tokens.every((t) => search.includes(t))) continue
        const score = !q ? 0 : key === q ? 3 : key.startsWith(q) ? 2 : 1
        count++
        if (choices.length < 100 || score > choices.at(-1).score) {
          const hit = { action, label, value, hint, group, score }
          if (!choices.length || score <= choices.at(-1).score) choices.push(hit)
          else
            choices.splice(
              choices.findIndex((c) => c.score < score),
              0,
              hit,
            )
          if (choices.length > 100) choices.pop()
        }
      }
    }
    const iconFor = {
      명령: 'Command',
      저장소: 'FolderGit2',
      브랜치: 'GitBranch',
      태그: 'Tag',
      워크트리: 'Layers',
      스태시: 'Archive',
      파일: 'FileCode2',
    }
    list.innerHTML =
      choices
        .map(
          ({ action, label, value, hint, group }) =>
            '<button class="choice" data-a="' +
            action +
            '" data-v="' +
            esc(value || '') +
            '" title="' +
            esc(label) +
            '">' +
            icon(iconFor[group], 15) +
            '<span class="ell">' +
            esc(label) +
            '</span>' +
            grow +
            (group === '명령' && (shortcuts[action] || shortcutId(pref.bindings?.[action]))
              ? keycaps(shortcutLabel(pref.bindings?.[action]) || mod + '+' + shortcuts[action])
              : '<small>' + esc(hint || group) + '</small>') +
            '</button>',
        )
        .join('') || '<p class="emptyOptions">' + (pending ? '검색 중…' : '검색 결과가 없습니다.') + '</p>'
    status.textContent =
      (count > 100 ? '상위 100 / ' : '') +
      count +
      '개' +
      (pending ? ' · 파일 읽는 중' : failure ? ' · 파일 목록 조회 실패' : '')
    list.scrollTop = 0
  }
  input.oninput = scope.onchange = draw
  dialog.onkeydown = (e) => {
    if (e.isComposing || (e.target === scope && e.key !== 'Escape')) return
    const items = [...list.children].filter((el) => el.matches('button')),
      i = items.indexOf(e.target)
    if (e.key === 'Escape' && (input.value || scope.value)) {
      e.preventDefault()
      input.value = scope.value = ''
      draw()
      input.focus()
    } else if (e.key === 'Enter' && e.target === input) {
      e.preventDefault()
      items[0]?.click()
    } else if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      ;(
        items[i < 0 && e.key === 'ArrowUp' ? items.length - 1 : i + (e.key === 'ArrowUp' ? -1 : 1)] || input
      ).focus()
    }
  }
  draw()
  input.focus()
  if (s)
    api('files')
      .then((files) =>
        groups.set(
          '파일',
          files.map((n) => ['edit', n, n]),
        ),
      )
      .catch(() => {
        failure = true
      })
      .finally(() => {
        if (!input.isConnected || !dialog.open || s?.root !== root) return
        pending = false
        const old = list.contains(document.activeElement) ? document.activeElement.dataset : null
        draw()
        if (old)
          ([...list.children].find((b) => b.dataset.a === old.a && b.dataset.v === old.v) || input).focus()
      })
}

function organizationDirectory() {
  const root = s.root
  modal(
    'GitHub 조직 및 팀',
    '<div class="reference"><div class="refControls" id="directoryPath"></div><div class="refControls"><input id="directoryQuery" type="search" placeholder="이름 검색" aria-label="조직, 팀, 멤버 검색"><select id="directoryRole" aria-label="멤버 역할" hidden></select><button id="directoryReload">새로 고침</button></div><div class="refTable" tabindex="0" id="directoryRows"></div><div class="refFooter">' +
      returnSettings(2) +
      grow +
      '<span id="directoryStatus" class="dim" role="status"></span><button id="directoryManage" hidden>GitHub에서 관리 ↗</button><button id="directorySSO" hidden>조직 SSO</button></div></div>',
    true,
  )
  const path = $('#directoryPath'),
    input = $('#directoryQuery'),
    table = $('#directoryRows'),
    status = $('#directoryStatus'),
    roles = $('#directoryRole'),
    manage = $('#directoryManage'),
    login = $('#directorySSO')
  let request = 0,
    rows = [],
    current = {}
  const titles = { orgs: '조직', teams: '팀', people: '조직 멤버', members: '팀 멤버' }
  const role = (r) =>
    current.kind === 'orgs'
      ? r.role === 'admin'
        ? '소유자'
        : r.role === 'member'
          ? '멤버'
          : r.role
      : current.kind === 'teams'
        ? r.privacy === 'secret'
          ? '비공개'
          : '조직 내 공개'
        : ({ maintainer: '팀 관리자', admin: '소유자', member: '멤버' }[r.role] || r.type) +
          (r.inherited ? ' · 상속' : '')
  function draw() {
    const q = input.value.trim().toLowerCase()
    const filtered = rows.filter((r) => [r.name, r.slug, role(r)].join(' ').toLowerCase().includes(q))
    status.textContent =
      filtered.length + ' / ' + rows.length + (['orgs', 'teams'].includes(current.kind) ? '개' : '명')
    table.innerHTML = filtered.length
      ? '<table aria-label="' +
        titles[current.kind] +
        '"><thead><tr><th>' +
        titles[current.kind] +
        '</th><th>' +
        ({ orgs: '내 역할', teams: '공개 범위' }[current.kind] || '역할 · 유형') +
        '</th><th>작업</th></tr></thead><tbody>' +
        filtered
          .map(
            (r, i) =>
              '<tr><td>' +
              esc(r.name) +
              '</td><td>' +
              releaseBadge(role(r)) +
              '</td><td>' +
              (current.kind === 'orgs'
                ? '<button data-index="' +
                  i +
                  '" data-kind="teams">팀 보기</button><button data-index="' +
                  i +
                  '" data-kind="people">멤버 보기</button>'
                : current.kind === 'teams'
                  ? '<button data-index="' + i + '" data-kind="members">멤버 보기</button>'
                  : btn('copy', 'Copy', '아이디 복사', r.name) +
                    (r.inherited || r.type !== 'User'
                      ? ''
                      : '<button data-index="' + i + '" data-kind="changeRole">역할 변경</button>')) +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table>'
      : '<p class="emptyOptions">' +
        (q ? '일치하는 항목이 없습니다.' : '조회 가능한 항목이 없습니다.') +
        '</p>'
    table.scrollTop = 0
    table.onclick = (e) => {
      const b = e.target.closest('[data-index]')
      if (!b) return
      const r = filtered[b.dataset.index]
      if (b.dataset.kind === 'changeRole') return editRole(r, b)
      load(b.dataset.kind, current.org || r.name, r.slug, r.name)
    }
  }
  async function editRole(r, button) {
    const { kind, org, team, label } = current
    const params = { org, team: kind === 'members' ? team : undefined, login: r.name }
    const id = request
    const live = () => request === id && table.isConnected && dialog.open && s?.root === root
    button.disabled = true
    try {
      const { actor, role: previous } = await api('membershipRead', params)
      if (!live() || !button.isConnected) return
      const next = previous === 'member' ? (params.team ? 'maintainer' : 'admin') : 'member'
      const names = { admin: '조직 소유자', maintainer: '팀 관리자', member: '멤버' }
      const box = document.createElement('div')
      box.className = 'membershipEditor'
      box.innerHTML =
        '<h3>' +
        esc(org + (params.team ? ' / ' + label : '')) +
        ' · ' +
        esc(r.name) +
        '</h3><p>' +
        names[previous] +
        ' → <strong>' +
        names[next] +
        '</strong></p><p class="dim">' +
        esc(actor) +
        ' 계정으로 GitHub에 즉시 적용됩니다.' +
        (next === 'admin' ? ' 조직 전체에 대한 관리 권한을 부여합니다.' : '') +
        '</p><label>확인하려면 ' +
        esc(r.name) +
        ' 입력<input aria-label="사용자 아이디 확인" autocomplete="off"></label><div class="flex formActions">' +
        grow +
        '<button id="roleCancel">취소</button><button class="primary" id="roleApply" disabled>역할 변경 적용</button></div><p role="alert" hidden></p>'
      table.replaceChildren(box)
      input.disabled = roles.disabled = true
      const check = box.querySelector('input'),
        apply = box.querySelector('#roleApply'),
        cancel = box.querySelector('#roleCancel')
      check.oninput = () => (apply.disabled = check.value !== r.name)
      cancel.onclick = () => {
        roles.disabled = input.disabled = false
        draw()
        input.focus()
      }
      apply.onclick = async () => {
        if (!live() || !box.isConnected || check.value !== r.name || apply.disabled) return
        apply.disabled = check.disabled = cancel.disabled = true
        try {
          await api('membershipChange', { ...params, actor, previous, role: next, confirmed: check.value })
          if (!live()) return
          toast(r.name + ' · ' + names[next] + ' 역할을 적용했습니다.')
          roles.value = ''
          await load(kind, org, team, label, true)
        } catch (e) {
          cancel.disabled = false
          cancel.textContent = '목록으로'
          const error = box.querySelector('[role=alert]')
          error.hidden = false
          error.textContent = e.message
        }
      }
      check.focus()
    } catch (e) {
      if (live()) status.textContent = e.message
    } finally {
      button.disabled = false
    }
  }
  async function load(kind, org, team, label, retry = false) {
    const id = ++request
    roles.disabled = false
    current = { kind, org, team, label }
    if (!retry) input.value = ''
    rows = []
    input.disabled = true
    status.textContent = ''
    path.innerHTML =
      '<button id="directoryHome">내 조직</button>' +
      (org
        ? icon('ChevronRight', 14) + '<button class="ell" id="directoryOrg">' + esc(org) + '</button>'
        : '') +
      (kind === 'members' ? icon('ChevronRight', 14) + '<strong class="ell">' + esc(label) + '</strong>' : '')
    $('#directoryHome').onclick = () => load('orgs')
    if (org) $('#directoryOrg').onclick = () => load('teams', org)
    roles.hidden = !['members', 'people'].includes(kind)
    if (!retry)
      roles.innerHTML =
        '<option value="">모든 역할</option><option value="member">멤버</option>' +
        (kind === 'people'
          ? '<option value="admin">소유자</option>'
          : '<option value="maintainer">팀 관리자</option>')
    roles.onchange = () => load(kind, org, team, label, true)
    manage.hidden = !org || !window.fjordAccount
    manage.textContent = kind === 'members' ? '팀 멤버 관리 ↗' : '조직 멤버 관리 ↗'
    manage.onclick = () =>
      window
        .fjordAccount('manage', activeProfile(), { org, team: kind === 'members' ? team : undefined })
        .catch((err) => toast(err.message))
    login.hidden = !org || !window.fjordAccount
    login.onclick = () => window.fjordAccount('sso', activeProfile(), org).catch((err) => toast(err.message))
    table.innerHTML = '<p class="emptyOptions">GitHub에서 ' + titles[kind] + ' 목록을 불러오는 중…</p>'
    try {
      const result = await api('directory', { kind, org, team, role: roles.hidden ? '' : roles.value })
      if (request !== id || !table.isConnected || s?.root !== root) return
      rows = result
      input.disabled = false
      draw()
      input.focus()
    } catch (e) {
      if (id === request) table.innerHTML = '<p class="emptyOptions" role="alert">' + esc(e.message) + '</p>'
    }
  }
  input.oninput = draw
  $('#directoryReload').onclick = () => load(current.kind, current.org, current.team, current.label, true)
  dialog.onkeydown = (e) => {
    if (e.isComposing || e.key !== 'Escape') return
    if ($('#roleCancel')) {
      e.preventDefault()
      $('#roleCancel').click()
      return
    }
    if (input.value && !input.disabled) {
      e.preventDefault()
      input.value = ''
      draw()
    } else if (current.org) {
      e.preventDefault()
      if (current.team) load('teams', current.org)
      else load('orgs')
    }
  }
  return load('orgs')
}
