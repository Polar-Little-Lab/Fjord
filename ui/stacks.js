'use strict'
function stackChain(prs, head) {
  const chain = [head]
  for (;;) {
    const parents = prs.filter((p) => !p.isCrossRepository && p.headRefName === chain[0])
    if (!parents.length) return chain
    if (parents.length !== 1 || chain.includes(parents[0].baseRefName)) return []
    chain.unshift(parents[0].baseRefName)
  }
}
async function stackPanel() {
  const root = s.root
  const [result, undo] = await Promise.all([api('stacks').catch((e) => e), api('stackUndoInfo')])
  if (s?.root !== root) return
  const prs = Array.isArray(result) ? result : []
  cacheStack(prs)
  const data = stacked(prs)
  const heads = new Set(s.refs.filter((r) => r.type === 'heads').map((r) => r.name))
  const entries = data
    .map(({ item: r, depth }) => {
      const chain = r.isCrossRepository ? [] : stackChain(prs, r.headRefName)
      const local = chain.length > 1 && chain.every((n) => heads.has(n))
      return (
        '<div class="stackItem" style="--indent:' +
        Math.min(depth * 16, 96) +
        'px"><div>' +
        btn('inspectPR', 'GitPullRequest', '#' + r.number + '  ' + r.title, r.number) +
        '<small>' +
        esc(r.headRefName + ' → ' + r.baseRefName) +
        (r.isDraft ? ' · 초안' : '') +
        (!local ? ' · 로컬 연결 필요' : '') +
        '</small></div><div>' +
        (local ? btn('planStack', 'Layers', chain.length - 1 + '개 재배치', JSON.stringify(chain)) : '') +
        btn('setBase', 'GitBranch', '대상 변경', JSON.stringify([r.number, r.baseRefName, r.headRefName])) +
        '</div></div>'
      )
    })
    .join('')
  modal(
    'PR 스택',
    '<div class="modalTools">' +
      btn('manualStack', 'GitBranch', '로컬 스택 구성') +
      btn('prStacks', 'RefreshCw', '새로 고침') +
      (undo && s.remotes.length
        ? btn('chooseStackRemote', 'ArrowUpFromLine', '스택 Push…', undo.backup)
        : '') +
      (undo ? btn('reverseStack', 'Undo2', '마지막 재배치 되돌리기') : '') +
      '</div><p class="dim">GitHub에서 열린 PR 최대 100개를 확인합니다. 재배치는 로컬 브랜치에만 적용됩니다.</p><div class="stackList">' +
      entries +
      '</div>' +
      (!prs.length ? '<p class="pad">' + esc(result.message || '열린 PR이 없습니다.') + '</p>' : ''),
    true,
  )
}
async function reviewStack(chain) {
  const current = s
  let plan
  try {
    plan = await api('stackPlan', { chain })
  } catch (e) {
    return simple('재배치 계획을 만들 수 없습니다', e.message)
  }
  if (s !== current) return
  const { rows, base, tip } = plan
  const preserve = rows.flatMap((r) => r.manual || [])
  const busy = rows.filter((r) => s.trees.some((t) => t.branch === r.name))
  const reason = busy.length
    ? '워크트리에서 사용 중인 브랜치를 먼저 전환하세요. ' + busy.map((r) => r.name).join(', ')
    : rows.every((r) => r.parent === r.fork)
      ? '이미 순서대로 연결된 스택입니다.'
      : ''
  modal(
    '로컬 스택 재배치',
    '<p>기준 브랜치 <strong>' +
      esc(base) +
      '</strong> · ' +
      tip.slice(0, 8) +
      '</p><div class="stackList">' +
      rows
        .map(
          (r, i) =>
            '<div class="stackItem"><strong>' +
            esc(r.name) +
            ' → ' +
            esc(chain[i]) +
            '</strong><small>' +
            r.count +
            '개 커밋' +
            (r.merges ? ' (병합 ' + r.merges + '개 유지)' : '') +
            ' · ' +
            r.old.slice(0, 8) +
            '</small></div>',
        )
        .join('') +
      '</div><p class="dim">임시 워크트리에서 순서대로 Rebase합니다. 충돌하면 기존 브랜치를 유지합니다. 성공하면 커밋 ID가 바뀌며 이 세션에서 마지막 작업을 한 번에 되돌릴 수 있습니다. 원격에는 전송하지 않습니다.</p>' +
      (preserve.length
        ? '<label class="preserveMerge"><input type="checkbox" id="preserveMerge"> 수동 해결 또는 다중 부모 병합 ' +
          preserve.length +
          '건의 저장된 결과를 재적용합니다. 각 부모에서 같은 결과가 나올 때만 진행합니다. 재작성 시 커밋 훅은 실행되지 않으며 기존 서명은 유지되지 않습니다.</label>'
        : '') +
      (reason ? '<p class="mod">' + esc(reason) + '</p>' : '') +
      '<div class="flex formActions">' +
      grow +
      btn('cancel', null, '취소') +
      '<button class="primary" id="runStack" ' +
      (reason ? 'disabled' : '') +
      '>재배치 실행</button></div>',
    true,
  )
  if (preserve.length && !reason) {
    $('#runStack').disabled = true
    $('#preserveMerge').onchange = (e) => ($('#runStack').disabled = !e.target.checked)
  }
  $('#runStack').onclick = async () => {
    dialog.close()
    if (s !== current) return
    try {
      await change('restack', { chain, preserve, heads: [tip, ...rows.map((r) => r.old)] })
      toast('로컬 스택 재배치 완료 · PR 스택에서 되돌릴 수 있습니다.')
      if (s?.root === current.root && s.remotes.length) {
        const done = await api('stackUndoInfo')
        if (done && s?.root === current.root)
          modal(
            '로컬 재배치 완료',
            '<p>변경된 브랜치를 원격에 반영할 수 있습니다. Push 전에 대상과 이전 커밋을 확인하세요.</p><div class="flex formActions">' +
              grow +
              btn('cancel', null, '나중에') +
              btn('chooseStackRemote', 'ArrowUpFromLine', 'Push 검토', done.backup, 'primary') +
              '</div>',
          )
      }
    } catch (e) {
      simple('재배치 실패', e.message)
    }
  }
}
Object.assign(extra, {
  prStacks: stackPanel,
  planStack: (v) => reviewStack(JSON.parse(v)),
  manualStack: (head = '') =>
    ask(
      '로컬 스택 구성',
      [
        [
          'value',
          '기준부터 한 줄에 한 브랜치씩 입력하세요.',
          [s.branch, head].filter(Boolean).join('\n'),
          'textarea',
        ],
      ],
      ({ value }) =>
        reviewStack(
          value
            .split(/\r?\n/)
            .map((x) => x.trim())
            .filter(Boolean),
        ),
    ),
  reverseStack: async () => {
    const plan = await api('stackUndoInfo')
    if (plan)
      await change(
        'stackUndo',
        { backup: plan.backup },
        plan.rows.map((r) => r.name).join(', ') +
          ' 로컬 브랜치를 재배치 전으로 되돌릴까요? 이미 Push한 원격은 바뀌지 않습니다.',
      )
  },
})
extra.chooseStackRemote = (backup) =>
  options(
    '스택을 보낼 원격',
    s.remotes.map((remote) => ['reviewPush', remote, JSON.stringify({ remote, backup })]),
  )
extra.reviewPush = async (value) => {
  const details = JSON.parse(value),
    current = s
  modal('원격 확인', '<p id="readingRemote">브랜치별 커밋을 대조하고 있습니다…</p>')
  const panel = $('#readingRemote')
  let plan
  try {
    plan = await api('stackPushPreview', details)
  } catch (e) {
    if (panel.isConnected && dialog.open) simple('Push 검토 중단', e.message)
    return
  }
  if (!panel.isConnected || !dialog.open || current !== s) return
  if (!plan.changes.length) return simple('스택 Push', '모든 브랜치가 원격과 일치합니다.')
  modal(
    '스택 Push · ' + details.remote,
    '<p class="dim">브랜치 ' +
      plan.changes.length +
      '개를 함께 반영합니다. 원격의 기존 커밋 이력이 바뀝니다.</p><div class="stackList">' +
      plan.changes
        .map(
          (r) =>
            '<div class="stackItem"><strong>' +
            esc(r.name) +
            '</strong><code>' +
            (r.before.slice(0, 8) || '신규') +
            ' → ' +
            r.next.slice(0, 8) +
            '</code></div>',
        )
        .join('') +
      '</div><p>원격이 변경됐거나 서버에서 일괄 처리를 지원하지 않으면 중단합니다. 로컬 되돌리기는 원격에 적용되지 않습니다.</p><div class="flex formActions">' +
      grow +
      btn('cancel', null, '취소') +
      '<button class="primary" id="sendStack">확인 후 Push</button></div>',
    true,
  )
  $('#sendStack').onclick = async () => {
    if (current !== s || waiting) return
    dialog.close()
    try {
      await change('stackPush', { ...details, ticket: plan.ticket })
    } catch (e) {
      simple('Push 결과 확인 필요', e.message)
    }
  }
}
const loadedStacks = new Map()
function cacheStack(prs) {
  const byBranch = new Map()
  for (const pr of prs) {
    if (pr.isCrossRepository) continue
    const chain = stackChain(prs, pr.headRefName)
    if (chain.length < 2) continue
    for (const [i, name] of chain.slice(1).entries()) {
      const item = prs.find((p) => p.headRefName === name && !p.isCrossRepository)
      if (item && (!byBranch.has(name) || byBranch.get(name).total < chain.length - 1))
        byBranch.set(name, { ...item, index: i + 1, total: chain.length - 1, chain })
    }
  }
  loadedStacks.set(s.root, byBranch)
  if ($('#scroll')) rows()
}
function prFor(ref) {
  if (ref.type !== 'heads') return
  return loadedStacks.get(s.root)?.get(ref.name)
}
function stackTitle(ref) {
  const pr = prFor(ref)
  return pr ? '#' + pr.number + ' (' + pr.index + '/' + pr.total + ') · ' + pr.title + '\n' : ''
}
function stackComposer() {
  const base = $('dialog [name=base]'),
    body = $('dialog [name=body]')
  if (!base || !body) return
  const root = s.root
  const wrap = document.createElement('div')
  wrap.className = 'reviewStack'
  wrap.innerHTML =
    '<div class="flex"><strong>PR 스택</strong>' +
    grow +
    '<label class="draftOption"><input type="checkbox" name="draft"> 초안으로 생성</label></div><div class="stackPreview dim" role="status">열린 PR 확인 중…</div>'
  body.closest('label').after(wrap)
  const preview = wrap.querySelector('.stackPreview')
  api('stacks')
    .then((prs) => {
      if (!base.isConnected || s?.root !== root) return
      cacheStack(prs)
      const list = document.createElement('datalist')
      list.id = 'suggestBases'
      for (const p of prs.filter((p) => !p.isCrossRepository && p.headRefName !== s.branch)) {
        const option = document.createElement('option')
        option.value = p.headRefName
        option.label = '#' + p.number + ' · ' + p.title
        list.append(option)
      }
      wrap.append(list)
      base.setAttribute('list', list.id)
      base.oninput = () => {
        const chain = stackChain(prs, base.value)
        const parents = chain
          .slice(1)
          .map((n) => prs.find((p) => p.headRefName === n && !p.isCrossRepository))
        preview.textContent = chain.includes(s.branch)
          ? '현재 브랜치를 포함한 순환 스택은 만들 수 없습니다.'
          : !chain.length
            ? '대상 브랜치의 PR 연결이 모호합니다.'
            : parents.length
              ? '연결 예정 · ' + parents.map((p) => '#' + p.number).join(' → ') + ' → 새 PR'
              : '열린 PR의 브랜치를 대상으로 선택하면 스택에 연결됩니다.'
        base.setCustomValidity(chain.includes(s.branch) ? '다른 대상 브랜치를 선택하세요.' : '')
      }
      base.oninput()
    })
    .catch(() => {
      preview.textContent = '스택 정보를 불러오지 못했습니다. 대상 브랜치를 직접 확인하세요.'
    })
}
async function reviewStackPanel(number, target) {
  const root = s.root
  const prs = await api('stacks').catch(() => null)
  if (!prs || !target.isConnected || root !== s?.root) return
  cacheStack(prs)
  const pr = [...loadedStacks.get(root).values()].find((p) => String(p.number) === String(number))
  if (!pr || pr.total < 2) return
  target.className = 'reviewStack'
  target.innerHTML =
    '<div class="flex"><strong>PR 스택 · ' +
    pr.index +
    ' / ' +
    pr.total +
    '</strong>' +
    grow +
    btn('planStack', 'Layers', '스택 재배치', JSON.stringify(pr.chain)) +
    '</div>' +
    pr.chain
      .slice(1)
      .reverse()
      .map((n) => {
        const r = prs.find((p) => p.headRefName === n && !p.isCrossRepository)
        return btn(
          'inspectPR',
          'GitPullRequest',
          '#' + r.number + '  ' + r.title,
          r.number,
          'stackNav ' + (n === pr.headRefName ? 'current' : ''),
        )
      })
      .join('') +
    '<small>' +
    esc(pr.chain[0]) +
    '</small>'
}
