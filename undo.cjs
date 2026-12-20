'use strict'
// Keep history per worktree, in memory only. Never check out working files.
const histories = new Map()
const limit = 20
async function markers(g) {
  // An unborn HEAD is expected. Don't leave sibling Git processes holding
  // the worktree open on Windows when a preliminary check fails.
  const head = await g('rev-parse', '--verify', 'HEAD')
  const branch = await g('symbolic-ref', 'HEAD')
  const log = await g('reflog', '-1', '--format=%H %gs')
  const tree = await g('write-tree')
  return { head: head.trim(), branch: branch.trim(), tree: tree.trim(), log: log.trim() }
}
const same = (a, b) => a && b && ['head', 'branch', 'tree', 'log'].every((k) => a[k] === b[k])
function push(root, before, now, index) {
  let h = histories.get(root)
  if (!same(h?.now, before)) h = { undo: [] }
  h.undo.push({ index, before: index ? before.tree : before.head, after: index ? now.tree : now.head })
  if (h.undo.length > limit) h.undo.shift()
  h.redo = []
  h.now = now
  h.pending = null
  histories.set(root, h)
}
async function track(root, g, index, apply) {
  const before = await markers(g).catch(() => null)
  const result = await apply()
  // Bookkeeping failures must not turn a successful Git operation into a retry.
  try {
    if (!before) histories.delete(root)
    else {
      const now = await markers(g)
      if (index) {
        if (before.branch !== now.branch || before.head !== now.head) histories.delete(root)
        else if (before.tree !== now.tree) push(root, before, now, true)
      } else if (
        before.branch === now.branch &&
        before.tree === now.tree &&
        (await g('rev-list', '--parents', '-1', 'HEAD')).trim() === now.head + ' ' + before.head &&
        (await g('rev-parse', 'HEAD^{tree}')).trim() === now.tree
      ) {
        push(root, before, now, false)
      } else histories.delete(root)
    }
  } catch {
    histories.delete(root)
  }
  return result
}
// Undoing staging may itself leave tracked edits. Allow only that exact diff
// when crossing the next commit boundary, without retaining the file data.
async function pending(g) {
  const diff = await g('diff', '--binary', '--no-ext-diff', '--no-textconv', '--')
  return diff ? require('node:crypto').createHash('sha256').update(diff).digest('hex') : null
}
function next(root, redo) {
  const entry = histories.get(root)?.[redo ? 'redo' : 'undo'].at(-1)
  if (!entry)
    throw Error(redo ? '다시 실행할 작업이 없습니다.' : '이 세션에서 되돌릴 수 있는 작업이 없습니다.')
  return entry
}
async function move(root, g, redo) {
  const entry = next(root, redo)
  const h = histories.get(root)
  const current = await markers(g)
  if (!same(current, h.now) || (!entry.index && (await pending(g)) !== h.pending)) {
    histories.delete(root)
    throw Error('브랜치 또는 파일 상태가 변경되어 중지했습니다.')
  }
  const target = redo ? entry.after : entry.before
  if (entry.index) await g('read-tree', target)
  else {
    if (!redo && (await g('branch', '-r', '--contains', current.head)).trim())
      throw Error('원격 참조에 포함된 커밋입니다. Revert를 사용하세요.')
    await g('update-ref', '-m', redo ? 'Fjord redo' : 'Fjord undo', current.branch, target, current.head)
  }
  h[redo ? 'redo' : 'undo'].pop()
  h[redo ? 'undo' : 'redo'].push(entry)
  try {
    const now = await markers(g)
    if (
      now.branch !== current.branch ||
      now.head !== (entry.index ? current.head : target) ||
      now.tree !== (entry.index ? target : current.tree)
    )
      return void histories.delete(root)
    h.now = now
    if (entry.index && [h.undo.at(-1), h.redo.at(-1)].some((e) => e && !e.index)) h.pending = await pending(g)
  } catch {
    histories.delete(root)
  }
}
module.exports = {
  availability(root) {
    const h = histories.get(root)
    return { undo: h?.undo.length || 0, redo: h?.redo.length || 0 }
  },
  move,
  indexChange: (root, g, apply) => track(root, g, true, apply),
  commitChange: (root, g, apply) => track(root, g, false, apply),
  describe: (root, redo) => (next(root, redo).index ? 'index' : 'commit'),
}
