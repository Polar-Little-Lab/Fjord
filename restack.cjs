'use strict'
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const last = new Map()
module.exports = async function restack(root, d, { g, git, check, hash, ref }) {
  const checkedOut = async () =>
    new Set(
      (await g('worktree', 'list', '--porcelain', '-z'))
        .split('\0')
        .filter((v) => v.startsWith('branch refs/heads/'))
        .map((v) => v.slice(18)),
    )
  async function available(rows) {
    const busy = await checkedOut()
    for (const row of rows)
      check(
        !busy.has(row.name),
        row.name + ' 브랜치가 워크트리에서 열려 있습니다. 기준 브랜치로 전환한 뒤 다시 시도하세요.',
      )
  }
  async function publish(plan, undo = false) {
    const { base, tip, rows, backup } = plan
    await available(rows)
    const commands = ['start']
    if (!undo) commands.push('verify refs/heads/' + base + ' ' + tip)
    for (const { name, old, next } of rows) {
      if (undo) commands.push('update refs/heads/' + name + ' ' + old + ' ' + next)
      else {
        commands.push('create ' + backup + '/' + name + ' ' + old)
        commands.push('update refs/heads/' + name + ' ' + next + ' ' + old)
      }
    }
    await git(
      root,
      ['update-ref', '-m', undo ? 'Fjord undo stack' : 'Fjord restack', '--stdin'],
      commands.concat('prepare', 'commit', '').join('\n'),
    )
  }
  if (d.op === 'stackUndoInfo') {
    const plan = last.get(root)
    if (!plan) return null
    const { pendingPush, ...info } = plan
    return info
  }
  if (d.op === 'stackPushPreview' || d.op === 'stackPush') {
    const plan = last.get(root)
    check(plan && plan.backup === d.backup, '이 세션에서 재배치한 스택을 다시 선택하세요.')
    const remote = ref(d.remote)
    check((await g('remote')).split('\n').includes(remote), '등록된 원격을 선택하세요.')
    const url = (await g('remote', 'get-url', '--push', '--all', remote)).trim()
    check(
      url && !/[\r\n]/.test(url) && url === (await g('remote', 'get-url', remote)).trim(),
      '단일 주소로 가져오기와 Push를 하는 원격만 지원합니다.',
    )
    const mirror = await git(root, ['config', '--bool', '--get', 'remote.' + remote + '.mirror'], '', [0, 1])
    check(mirror.trim() !== 'true', '미러 원격에는 스택을 Push할 수 없습니다.')
    const rows = plan.rows.filter((r) => r.old !== r.next)
    const refs = rows.map((r) => 'refs/heads/' + r.name)
    const online = new Map(
      (await g('ls-remote', '--heads', remote, ...refs))
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((l) => {
          const [id, name] = l.split('\t')
          return [name, hash(id)]
        }),
    )
    const leases = [],
      specs = [],
      changes = []
    for (const [i, r] of rows.entries()) {
      const name = refs[i],
        before = online.get(name)
      check(
        (await g('rev-parse', '--verify', name)).trim() === r.next,
        r.name + ' 로컬 브랜치가 재배치 후 변경됐습니다.',
      )
      check(
        !before || before === r.old || before === r.next,
        r.name + ' 원격에 다른 변경이 있습니다. Fetch 후 이력을 확인하세요.',
      )
      if (before === r.next) continue
      leases.push('--force-with-lease=' + name + ':' + (before || ''))
      specs.push(r.next + ':' + name)
      changes.push({ name: r.name, before: before || '', next: r.next })
    }
    if (d.op === 'stackPushPreview') {
      const ticket = randomUUID()
      plan.pendingPush = { ticket, remote, url, changes }
      return { ticket, changes }
    }
    const expected = plan.pendingPush
    delete plan.pendingPush
    check(
      expected &&
        expected.ticket === d.ticket &&
        expected.remote === remote &&
        expected.url === url &&
        JSON.stringify(changes) === JSON.stringify(expected.changes) &&
        changes.length,
      'Push 계획이 달라졌습니다. 다시 확인하세요.',
    )
    await g('push', '--atomic', '--no-follow-tags', '--recurse-submodules=no', ...leases, remote, ...specs)
    plan.pushed = remote
    return true
  }

  if (d.op === 'stackUndo') {
    const plan = last.get(root)
    check(plan && plan.backup === d.backup, '되돌릴 스택이 없습니다.')
    await publish(plan, true)
    last.delete(root)
    return true
  }
  check(
    Array.isArray(d.chain) &&
      d.chain.length >= 2 &&
      d.chain.length <= 51 &&
      new Set(d.chain).size === d.chain.length,
    '중복 없이 기준 브랜치와 작업 브랜치 1~50개를 선택하세요.',
  )
  const heads = []
  for (const name of d.chain) {
    await g('check-ref-format', 'refs/heads/' + ref(name))
    heads.push(hash((await g('rev-parse', '--verify', 'refs/heads/' + name)).trim()))
  }
  // Number nodes by walking ordered parents from the tip. This compares the
  // entire topology (including shared parents) independent of rewritten IDs.
  async function topology(base, tip, manual) {
    const graph = new Map()
    for (const line of (await g('log', '--format=%H %T %P', base + '..' + tip)).trim().split('\n')) {
      const [id, tree, ...parents] = line.trim().split(' ')
      graph.set(id, { tree, parents })
    }
    const order = new Map([
      [base, 0],
      [tip, 1],
    ])
    const edges = []
    for (const id of order.keys()) {
      if (id === base) continue
      const node = graph.get(id)
      check(
        node && node.parents.length > 0 && node.parents.length <= 2,
        '스택 밖에서 분기한 이력이나 부모가 셋 이상인 병합은 지원하지 않습니다.',
      )
      const { parents, tree } = node
      if (manual && parents.length === 2) {
        let result
        try {
          result = (await g('merge-tree', '--write-tree', ...parents)).trim()
        } catch {}
        if (result !== tree) manual.push(id)
      }
      edges.push(
        parents.map((p) => {
          if (!order.has(p)) order.set(p, order.size)
          return order.get(p)
        }),
      )
    }
    return JSON.stringify(edges)
  }
  // Replay the recorded changes rather than re-running a hand-resolved merge.
  // Every parent must independently yield the same tree as replaying from the fork.
  async function replay(row, target) {
    const mapped = new Map([[row.fork, target]])
    const commits = (await g('rev-list', '--reverse', '--topo-order', '--parents', row.fork + '..' + row.old))
      .trim()
      .split('\n')
    for (const line of commits) {
      const [id, ...parents] = line.split(' ')
      const next = parents.map((p) => mapped.get(p))
      check(next.every(Boolean), '스택 밖에서 분기한 이력입니다.')
      const transplant = async (base, onto) => {
        try {
          return hash((await g('merge-tree', '--write-tree', '--merge-base=' + base, onto, id)).trim())
        } catch {
          throw Error(id.slice(0, 8) + ' 변경을 재적용할 수 없습니다. Git 버전과 새로운 충돌을 확인하세요.')
        }
      }
      const tree = await transplant(row.fork, target)
      for (const [i, p] of parents.entries()) {
        if (p !== row.fork)
          check((await transplant(p, next[i])) === tree, id.slice(0, 8) + ' 부모별 재적용 결과가 다릅니다.')
      }
      const raw = await g('cat-file', 'commit', id)
      const split = raw.indexOf('\n\n')
      const header = raw.slice(0, split)
      const author = header.match(/^author (.*) <([^>]+)> (\d+ [+-]\d{4})$/m)
      check(
        author && split > 0 && !raw.includes('\uFFFD') && !/^encoding /m.test(header),
        '커밋 작성자 또는 문자 인코딩을 보존할 수 없습니다.',
      )
      const message = raw.slice(split + 2)
      const oid = hash(
        (
          await git(root, ['commit-tree', tree, ...next.flatMap((p) => ['-p', p])], message, [0], {
            GIT_AUTHOR_NAME: author[1],
            GIT_AUTHOR_EMAIL: author[2],
            GIT_AUTHOR_DATE: author[3],
          })
        ).trim(),
      )
      const recorded = await g('cat-file', 'commit', oid)
      check(
        recorded.slice(recorded.indexOf('\n\n') + 2) === message &&
          recorded.split('\n\n')[0].split('\n').includes(author[0]),
        '커밋 메시지 또는 작성자가 바뀌어 중단했습니다.',
      )
      mapped.set(id, oid)
    }
    return mapped.get(row.old)
  }
  const shapes = new Map()
  const rows = []
  for (let i = 1; i < heads.length; i++) {
    const name = d.chain[i],
      old = heads[i],
      parent = heads[i - 1]
    const forks = (await g('merge-base', '--all', parent, old)).trim().split('\n')
    check(forks.length === 1, '공통 조상이 여러 개인 브랜치입니다.')
    const fork = hash(forks[0])
    const range = fork + '..' + old
    const merges = Number((await g('rev-list', '--merges', '--count', range)).trim())
    const manual = []
    if (merges) shapes.set(name, await topology(fork, old, manual))
    const count = Number((await g('rev-list', '--count', range)).trim())
    check(count > 0, name + '에 독립된 커밋이 없습니다.')
    rows.push({ name, old, parent, fork, count, merges, manual })
  }
  const plan = { base: d.chain[0], tip: heads[0], rows }
  if (d.op === 'stackPlan') return plan
  check(
    d.op === 'restack' && JSON.stringify(d.heads) === JSON.stringify(heads),
    '브랜치가 바뀌었습니다. 계획을 다시 확인하세요.',
  )
  const edits = rows.flatMap((r) => r.manual)
  check(
    !edits.length || JSON.stringify(d.preserve) === JSON.stringify(edits),
    '자동으로 재현할 수 없는 병합입니다. 수동 해결 보존을 확인하세요.',
  )
  await available(rows)
  check(
    rows.some((r) => r.fork !== r.parent),
    '이미 순서대로 연결된 스택입니다.',
  )
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'fjord-stack-'))
  const tree = path.join(temp, 'work')
  let added = false
  try {
    await g('worktree', 'add', '--detach', tree, plan.tip)
    added = true
    let target = plan.tip
    for (const r of rows) {
      if (target === r.fork) r.next = r.old
      else {
        if (r.manual.length) r.next = await replay(r, target)
        else {
          try {
            await git(
              tree,
              [
                '-c',
                'rebase.updateRefs=false',
                '-c',
                'rebase.autoStash=false',
                '-c',
                'rerere.enabled=false',
                'rebase',
                r.merges ? '--rebase-merges=no-rebase-cousins' : '--no-rebase-merges',
                '--no-fork-point',
                '--reapply-cherry-picks',
                '--empty=keep',
                '--onto',
                target,
                r.fork,
                r.old,
              ],
              '',
              [0],
              { GIT_EDITOR: 'true', GIT_SEQUENCE_EDITOR: 'true' },
            )
          } catch (e) {
            throw Error(r.name + ' 재배치 실패 · 기존 브랜치를 유지했습니다.\n' + e.message)
          }
          r.next = hash((await git(tree, ['rev-parse', 'HEAD'])).trim())
        }
        check(
          Number((await g('rev-list', '--count', target + '..' + r.next)).trim()) === r.count,
          '커밋 수가 달라져 중단했습니다.',
        )
        if (r.merges)
          check(
            (await topology(target, r.next, false)) === shapes.get(r.name),
            '병합 구조가 달라져 기존 브랜치를 유지했습니다.',
          )
      }
      target = r.next
    }
  } finally {
    if (added) await g('worktree', 'remove', '--force', tree)
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 4 })
  }
  plan.backup = 'refs/fjord/backups/stack-' + randomUUID()
  await publish(plan)
  last.set(root, plan)
  return plan
}
