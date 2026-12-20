'use strict'
let fileQuery = ''
function fileControls() {
  return (
    '<div class="fileControls">' +
    icon('Search', 14) +
    '<input id="fileQuery" aria-label="파일 필터" placeholder="파일 필터" value="' +
    esc(fileQuery) +
    '">' +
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
              folder.open = true
              folder.className = 'folder'
              folder.innerHTML = '<summary>' + icon('FolderOpen', 14) + esc(part) + '</summary>'
              target.append(folder)
              folders.set(prefix, folder)
            }
            target = folders.get(prefix)
          }
        b.querySelector('.ell').textContent = pref.fileTree ? leaf : path
        target.append(node)
      }
      if (bar) {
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
  }
  input.oninput = draw
  input.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      input.value = ''
      draw()
    }
  }
  draw()
}
function sidePicker(name, info) {
  const actions = ['2', '3'].map((side, i) => {
    const label = (i ? '상대 쪽' : '현재 쪽') + (info.found.includes(side) ? ' 파일 사용' : ' 삭제 적용')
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
      '</pre>',
    true,
  )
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
  encodedEdit: (v) => {
    const [name, c] = JSON.parse(v)
    return editor(name, false, c)
  },
  binaryView: (v) => binaryView(...JSON.parse(v)),
  takeSide: (v) => {
    const d = JSON.parse(v)
    return change('selectSide', d, d.name + ' · ' + d.label + ' 후 스테이징할까요?')
  },
  density: () =>
    options('그래프 행 간격', [
      ['setDensity', '좁게 · 24 px', 24],
      ['setDensity', '기본 · 28 px', 28],
      ['setDensity', '넓게 · 32 px', 32],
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
  expandPath: (v) => {
    const parents = s.log.find((c) => c.id === v)?.parents || []
    const hidden = parents.filter((id) => !viewState.visible?.has(id))
    if (!hidden.length) return toast('숨겨진 부모 커밋이 없습니다.')
    const loaded = new Map(s.log.map((c) => [c.id, c]))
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
  hooks: async () => {
    const { hooks, active, history } = await api('hookList')
    options('저장소 훅', [
      ['hookHistory', '실행 기록 · ' + history.length],
      ...hooks.map((h) => ['editHook', (active.includes(h) ? '●  ' : '＋  ') + h, h]),
    ])
  },
  hookHistory: async () =>
    simple(
      '최근 실행 · 현재 세션',
      (await api('hookList')).history
        .map((x) =>
          [new Date(x.time).toLocaleString(), x.operation, x.hook, x.ms + 'ms', 'exit ' + x.code].join('   '),
        )
        .join('\n') || '커밋·원격 작업에서 실행한 훅이 없습니다.',
    ),
  editHook: async (name) => {
    const previous = await api('hookRead', { name })
    modal(
      name,
      '<p>저장하면 Git이 실행할 수 있는 로컬 스크립트가 됩니다. 이 저장소의 다른 워크트리에도 적용됩니다.</p><textarea class="codeEdit" spellcheck="false"></textarea><button id="writeHook" class="primary">저장 및 활성화</button>',
      true,
    )
    $('.codeEdit').value = previous ?? '#!/bin/sh\n'
    $('#writeHook').onclick = () => {
      const value = $('.codeEdit').value
      if (!confirm(name + ' 스크립트를 실행 가능하게 저장할까요?')) return
      dialog.close()
      change('hookWrite', { name, value, previous }).catch((e) => toast(e.message))
    }
  },
  predictMany: async () => {
    const names = s.refs
      .filter((r) => r.type === 'heads' && r.name !== s.branch)
      .map((r) => r.name)
      .slice(0, 25)
    const results = await api('predictMany', { names })
    simple(
      '현재 브랜치와 병합 검사 · 최대 25개',
      results
        .map(
          (r) =>
            r.name +
            '   ' +
            (r.error ? '확인 불가' : r.files.length ? '충돌 · ' + r.files.join(', ') : '충돌 없음'),
        )
        .join('\n') || '다른 로컬 브랜치가 없습니다.',
    )
  },
})
const bindingNames = {
  palette: '명령 검색',
  branches: '브랜치 찾기',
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
document.addEventListener(
  'keydown',
  (e) => {
    if (
      !s ||
      waiting ||
      e.isComposing ||
      dialog.open ||
      e.target.closest('input,textarea,[contenteditable],#terminalPanel') ||
      !e.altKey ||
      !e.shiftKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return
    const a = Object.keys(bindingNames).find((k) => pref.bindings?.[k] === e.code)
    if (a) {
      e.preventDefault()
      e.stopImmediatePropagation()
      go(a)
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
  shortcuts: () =>
    options('추가 단축키 · Alt / Option + Shift', [
      ['clearBindings', '추가 단축키 초기화'],
      ...Object.entries(bindingNames).map(([a, t]) => [
        'bind',
        t + '   ' + (pref.bindings?.[a]?.slice(3) || ''),
        a,
      ]),
    ]),
  bind: (a) =>
    ask(bindingNames[a], [['key', '영문 키 한 글자 · Alt / Option + Shift와 함께 사용']], ({ key }) => {
      if (!/^[a-z]$/i.test(key)) throw Error('영문 한 글자를 입력하세요.')
      const code = 'Key' + key.toUpperCase()
      pref.bindings ??= {}
      if (Object.entries(pref.bindings).some(([b, c]) => c === code && a !== b))
        throw Error('다른 동작에 지정된 키입니다.')
      pref.bindings[a] = code
      persist()
      extra.shortcuts()
    }),
  clearBindings: () => {
    pref.bindings = {}
    persist()
    extra.shortcuts()
  },
  prStacks: async () => {
    const data = stacked(await api('stacks'))
    modal(
      'GitHub · 열린 PR 스택',
      '<div style="overflow:auto;max-height:65vh">' +
        data
          .map(
            ({ item: r, depth }) =>
              '<div class="flex" style="padding-left:' +
              Math.min(depth * 18, 180) +
              'px">' +
              btn('inspectPR', 'GitPullRequest', '#' + r.number + '  ' + r.title, r.number) +
              grow +
              '<small>' +
              esc(r.headRefName + ' → ' + r.baseRefName) +
              '</small>' +
              btn(
                'setBase',
                'GitBranch',
                '대상 변경',
                JSON.stringify([r.number, r.baseRefName, r.headRefName]),
              ) +
              '</div>',
          )
          .join('') +
        '</div>' +
        (data.length ? '' : '열린 PR이 없습니다.'),
      true,
    )
  },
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
  accountCenter: () =>
    options('계정 · 로컬 CLI 인증', [
      ['accountInfo', 'GitHub 계정 확인', 'github'],
      ['accountInfo', 'GitLab 계정 확인', 'gitlab'],
      ['orgs', 'GitHub 조직 목록'],
      ['authTerminal', 'GitHub 브라우저 로그인', 'gh auth login --web --hostname github.com'],
      ['authTerminal', 'GitHub CLI 활성 계정 변경', 'gh auth switch --hostname github.com'],
      ['authTerminal', 'GitLab 로그인', 'glab auth login'],
      ['authTerminal', 'GitHub 로그아웃', 'gh auth logout --hostname github.com'],
      ['authTerminal', 'GitLab 로그아웃', 'glab auth logout'],
    ]),
  orgs: async () =>
    simple('GitHub 조직', (await api('organizations')).join('\n') || '공개된 조직이 없습니다.'),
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
      !confirm('새 터미널에서 다음 명령을 실행할까요? CLI 로그인 상태는 다른 저장소에도 적용됩니다.\n' + cmd)
    )
      return
    const id = await newTerm()
    if (id) nativeTerminal.input(id, cmd + '\r')
  },
  checkUpdate: async () => {
    if (!s)
      return simple(
        'Fjord 업데이트',
        '저장소를 연 후 로그인된 GitHub CLI로 확인하세요.\nhttps://github.com/Polar-Little-Lab/Fjord/releases',
      )
    const { version, releases } = await api('updates')
    modal(
      '설치 버전 · ' + version,
      '<p>최근 GitHub Releases</p>' +
        releases
          .map(
            (r) =>
              '<p>' +
              esc(r.tagName) +
              ' · ' +
              esc(r.publishedAt.slice(0, 10)) +
              (r.isPrerelease ? ' · 사전 배포' : '') +
              '</p>',
          )
          .join('') +
        btn('copy', 'Copy', '릴리스 주소 복사', 'https://github.com/Polar-Little-Lab/Fjord/releases'),
    )
  },
})
