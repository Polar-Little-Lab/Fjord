// A reversible soft reset is offered only for a commit created in this session.
const stack = new Map()
async function markers(g) {
  const head = (await g('rev-parse', '--verify', 'HEAD')).trim()
  const branch = (await g('symbolic-ref', 'HEAD')).trim()
  const tree = (await g('write-tree')).trim()
  const log = (await g('reflog', '-1', '--format=%H %gs')).trim()
  return { head, branch, tree, log }
}
async function record(root, g, previous) {
  stack.delete(root)
  const now = await markers(g)
  const parent = (await g('rev-parse', 'HEAD^')).trim()
  if (parent === previous) stack.set(root, { now, previous, redo: false })
}
async function move(root, g, redo) {
  const entry = stack.get(root)
  if (!entry || entry.redo !== redo) throw Error('이 세션에서 되돌릴 수 있는 일반 커밋이 없습니다.')
  const current = await markers(g)
  if (JSON.stringify(current) !== JSON.stringify(entry.now) || (await g('diff', '--name-only'))) {
    stack.delete(root)
    throw Error('브랜치 또는 파일 상태가 변경되어 중지했습니다.')
  }
  if (!redo && (await g('branch', '-r', '--contains', current.head)).trim())
    throw Error('원격 참조에 포함된 커밋입니다. Revert를 사용하세요.')
  await g(
    'update-ref',
    '-m',
    redo ? 'Fjord redo' : 'Fjord undo',
    current.branch,
    entry.previous,
    current.head,
  )
  stack.set(root, { now: await markers(g), previous: current.head, redo: !redo })
}
module.exports = { record, move }
