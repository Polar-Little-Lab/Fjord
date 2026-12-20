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
            '개 커밋 · ' +
            r.old.slice(0, 8) +
            '</small></div>',
        )
        .join('') +
      '</div><p class="dim">임시 워크트리에서 순서대로 Rebase합니다. 충돌하면 기존 브랜치를 유지합니다. 성공하면 커밋 ID가 바뀌며 이 세션에서 마지막 작업을 한 번에 되돌릴 수 있습니다. 원격에는 전송하지 않습니다.</p>' +
      (reason ? '<p class="mod">' + esc(reason) + '</p>' : '') +
      '<div class="flex formActions">' +
      grow +
      btn('cancel', null, '취소') +
      '<button class="primary" id="runStack" ' +
      (reason ? 'disabled' : '') +
      '>재배치 실행</button></div>',
    true,
  )
  $('#runStack').onclick = async () => {
    dialog.close()
    if (s !== current) return
    try {
      await change('restack', { chain, heads: [tip, ...rows.map((r) => r.old)] })
      toast('로컬 스택 재배치 완료 · PR 스택에서 되돌릴 수 있습니다.')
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
          ' 브랜치를 재배치 전으로 되돌릴까요? 이후 브랜치가 이동했다면 중단합니다.',
      )
  },
})
