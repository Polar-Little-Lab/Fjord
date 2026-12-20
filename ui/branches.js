'use strict'
function refHint(r) {
  return r.name + (r.type === 'tags' ? ' · 커밋 보기' : ' · 클릭하여 커밋 보기 · 더블클릭 또는 Enter로 전환')
}
function updateBranchTools() {
  const hiddenKeys = new Set(viewState.hidden),
    soloKeys = new Set(viewState.solo)
  for (const row of $$('aside .refEntry')) {
    const key = row.dataset.key,
      hidden = hiddenKeys.has(key),
      solo = soloKeys.has(key)
    row.classList.toggle('mutedRef', hidden)
    row.classList.toggle('outsideSolo', !!viewState.solo.length && !solo)
    for (const [action, value, title] of [
      ['hideRef', hidden, hidden ? '다시 표시' : '그래프에서 숨기기'],
      ['solo', solo, solo ? '단독 표시 해제' : '단독 표시'],
    ]) {
      const b = row.querySelector('[data-a=' + action + ']')
      b.setAttribute('aria-pressed', String(value))
      b.setAttribute('aria-label', title)
      b.title = title
    }
  }
}
function showBranchPicker() {
  const choices = s.refs
    .filter((r) => r.type !== 'tags' && !r.symbolic)
    .map((r) => [
      'activateRef',
      (r.type === 'heads' ? (r.name === s.branch ? '✓ 현재 · ' : '로컬 · ') : '원격 · ') + r.name,
      r.type + '/' + r.name,
    ])
  options('브랜치 전환', [...choices, ['branch', '새 브랜치 만들기']])
}
async function activateRef(key) {
  const current = s
  const r = current?.refs.find((r) => r.type + '/' + r.name === key)
  if (!r || waiting) return
  if (r.type === 'tags') return act('commitRow', r.id)
  if (current.progress || current.changes.some((f) => f.conflict))
    throw Error('진행 중인 작업이나 충돌을 먼저 마무리하세요.')
  let local = r,
    create = false,
    name = r.name
  if (r.type === 'remotes') {
    const remote = r.symbolic ? r.symbolic.replace(/^refs\/remotes\//, '') : r.name
    const origin = current.remotes
      .filter((x) => remote.startsWith(x + '/'))
      .sort((a, b) => b.length - a.length)[0]
    if (!origin) throw Error('원격 연결을 확인하세요.')
    name = remote.slice(origin.length + 1)
    const tracking = current.refs.filter(
      (ref) => ref.type === 'heads' && ref.upstream === 'refs/remotes/' + remote,
    )
    if (tracking.length > 1)
      return options(
        '추적 중인 로컬 브랜치 선택',
        tracking.map((t) => ['activateRef', t.name, 'heads/' + t.name]),
      )
    local = tracking[0]
    if (!local) {
      create = true
      if (current.refs.some((t) => t.type === 'heads' && t.name === name)) {
        const d = await form(
          '같은 이름의 로컬 브랜치가 있습니다',
          [['name', '새 추적 브랜치 이름', remote]],
          '만들고 전환',
        )
        if (!d || s !== current) return
        name = d.name
      }
    } else name = local.name
  }
  if (!create) {
    const tree = current.trees.find((t) => t.branch === name && t.path !== current.root)
    if (tree) {
      await openRoot('open', tree.path)
      if (s?.root === tree.path && !s.changes.length && s.head) return act('commitRow', s.head)
      return
    }
  }
  const already = !create && name === current.branch && !current.detached
  if (!already) {
    try {
      await change('switchRef', {
        name,
        remote: create ? r.symbolic || 'refs/remotes/' + r.name : '',
        expected: current.head,
        branch: current.branch,
      })
    } catch (error) {
      if (s?.root !== current.root) return
      return simple(
        '브랜치 전환 실패 · ' + name,
        'Git이 브랜치를 전환하지 못했습니다. 작업 변경을 확인한 뒤 다시 시도하세요.\n\n' + error.message,
      )
    }
  }
  if (s?.root !== current.root) return
  query = filter = ''
  viewState = { hidden: [], solo: [] }
  marked.clear()
  currentFile = null
  render()
  if (!s.changes.length && s.head) await act('commitRow', s.head)
  else await choose('')
  $('aside .refEntry .active')?.scrollIntoView({ block: 'nearest' })
  if (!already) toast(name + ' 브랜치로 전환했습니다.')
}
function branchDrop(from, to, x, y) {
  const find = (key) => s.refs.find((r) => r.type + '/' + r.name === key)
  const source = find(from),
    target = find(to)
  if (!source || !target) return
  const current = s.detached ? '' : 'heads/' + s.branch
  const items = [
    ['compareRefs', target.name + ' → ' + source.name + ' 비교', JSON.stringify([target.id, source.id])],
  ]
  if (to === current) items.push(['predict', '병합 충돌 사전 확인', 'refs/' + from])
  if (!s.progress && !s.changes.some((c) => c.conflict)) {
    if (to === current) items.push(['merge', source.name + ' → ' + target.name + ' 병합', 'refs/' + from])
    if (from === current && ['heads', 'remotes'].includes(target.type))
      items.push(['ontoPlan', source.name + ' → ' + target.name + ' 대화형 리베이스…', 'refs/' + to])
    if (from === current) items.push(['rebase', source.name + ' → ' + target.name + ' Rebase', 'refs/' + to])
  }
  popup(items, x, y)
}
Object.assign(extra, {
  compareRefs: (pair) => {
    const [id, value] = JSON.parse(pair)
    return show('compare', { id, value }, '브랜치 비교 · ' + id.slice(0, 8) + ' → ' + value.slice(0, 8))
  },
  activateRef,
  branchPicker: showBranchPicker,
  switch: (name) => activateRef('heads/' + name),
  remoteSwitch: (name) => activateRef('remotes/' + name),
  clearGraphFilters: () => {
    query = ''
    viewState = { hidden: [], solo: [] }
    graph()
    $('#search')?.focus()
  },
  graphDepth: () =>
    options(
      '처음 불러올 커밋 수',
      [400, 1000, 2000, 5000, 10000, 30000].map((n) => [
        'setGraphDepth',
        n.toLocaleString() + '개' + (n === 2000 ? ' · 기본' : ''),
        n,
      ]),
    ),
  setGraphDepth: async (n) => {
    pref.graphDepth = +n
    persist()
    if (s && !viewer) {
      limit = +n
      await refresh()
    }
  },
})
document.addEventListener('keydown', (e) => {
  if (!s || dialog.open || waiting || e.isComposing || e.target.closest('#terminalPanel')) return
  const ref = e.target.closest('aside [data-a=ref]')
  if (ref && e.key === 'F2' && ref.dataset.v.startsWith('heads/')) {
    e.preventDefault()
    go('rename', ref.dataset.v.slice(6))
  }
  if (ref && e.key === 'Enter' && !e.repeat) {
    e.preventDefault()
    go('activateRef', ref.dataset.v)
  }
  if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'b') {
    e.preventDefault()
    go('branchPicker')
  }
})
document.addEventListener('auxclick', (e) => {
  if (e.button !== 1) return
  const tab = e.target.closest('#tabs .tab')
  if (!tab) return
  const close = tab.querySelector('[data-a=close],[data-a=backTab]')
  if (close) {
    e.preventDefault()
    close.click()
  }
})

function refKeys(type, remote) {
  return graphRefs()
    .filter((r) => r.type === type && (!remote || r.name.startsWith(remote + '/')))
    .map((r) => type + '/' + (type === 'stash' ? r.id : r.name))
}
function refGroupMenu(type, remote = '') {
  const keys = refKeys(type, remote)
  const hidden = new Set(viewState.hidden),
    solo = new Set(viewState.solo)
  if (!keys.length) return []
  const title =
    remote || { heads: '로컬 브랜치', remotes: '원격 브랜치', tags: '태그', stash: '스태시' }[type]
  const actions = [
    ['hide', '모두 숨기기'],
    ['show', '모두 표시'],
    ['solo', '단독 표시에 추가'],
    ['remove', '단독 표시에서 제외'],
  ]
  return actions
    .filter(([a]) =>
      keys.some(
        (k) =>
          ({
            hide: !hidden.has(k),
            show: hidden.has(k) || (viewState.solo.length && !solo.has(k)),
            solo: !solo.has(k),
            remove: solo.has(k),
          })[a],
      ),
    )
    .map(([action, label]) => ['refGroup', title + ' ' + label, JSON.stringify([action, type, remote])])
}
function applyRefGroup(action, keys) {
  const hidden = new Set(viewState.hidden),
    solo = new Set(viewState.solo)
  const focused = solo.size > 0
  for (const key of keys) {
    if (action === 'hide') {
      hidden.add(key)
      solo.delete(key)
    }
    if (action === 'remove') solo.delete(key)
    if (action === 'show' || action === 'solo') {
      hidden.delete(key)
      if (action === 'solo' || focused) solo.add(key)
    }
  }
  viewState.hidden = [...hidden]
  viewState.solo = [...solo]
  viewState.expanded = []
  graph()
}
