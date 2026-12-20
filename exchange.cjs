'use strict'
// Explicit, opt-in exchange through a private remote. One append-only branch per channel.
// Reading never updates the index, checkout, or a local branch.
const { randomUUID } = require('node:crypto')
module.exports = async function exchange(root, d, { git, g, check, ref, hash }) {
  const remote = ref(d.remote)
  const channel = d.channel
  check(
    /^[a-z0-9][a-z0-9_-]{0,47}$/i.test(channel),
    '채널에는 영문, 숫자, 밑줄, 하이픈만 사용할 수 있습니다.',
  )
  const branch = 'refs/heads/fjord-share/' + channel
  check((await g('remote')).split('\n').includes(remote), '등록된 원격 이름을 선택하세요.')
  const head = (await g('ls-remote', '--heads', remote, branch)).split('\t')[0]
  if (d.op === 'feedHead') return head ? hash(head) : ''
  if (d.op === 'feed' && d.page) {
    check(Number.isSafeInteger(d.skip) && d.skip >= 0, '잘못된 페이지입니다.')
    check(!d.skip || head === d.first, '새 항목이 있습니다. 새로 고침 후 다시 시도하세요.')
  }
  if (d.op === 'feed' && head && head === d.since) return null
  if (head) {
    hash(head)
    await g('fetch', '--no-tags', '--no-write-fetch-head', remote, branch)
  }
  const read = async (id) => {
    const raw = await g('show', hash(id) + ':entry.json')
    check(raw.length < 3000000, '공유 항목이 너무 큽니다.')
    const entry = JSON.parse(raw)
    check(
      ['patch', 'workspace', 'status'].includes(entry.kind) &&
        typeof entry.body === 'string' &&
        typeof entry.title === 'string',
    )
    return { ...entry, id }
  }
  if (d.op === 'feed') {
    if (!head) return d.page ? { entries: [], more: false } : []
    const commits = (await g('rev-list', '--first-parent', '--skip=' + (d.page ? d.skip : 0), '-26', head))
      .trim()
      .split('\n')
      .filter(Boolean)
    const entries = []
    for (const id of commits.slice(0, 25)) entries.push(await read(id))
    return d.page ? { entries, more: commits.length > 25 } : entries
  }
  const { kind, title, body } = d
  check(
    ['patch', 'workspace', 'status'].includes(kind) &&
      typeof title === 'string' &&
      title.length > 0 &&
      title.length < 250,
  )
  check(typeof body === 'string' && body.length < 1500000, '공유할 수 있는 크기를 초과했습니다.')
  const entry = JSON.stringify({
    kind,
    title,
    body,
    date: new Date().toISOString(),
    author: (await g('config', 'user.name')).trim(),
    uuid: randomUUID(),
  })
  const blob = (await git(root, ['hash-object', '-w', '--stdin'], entry)).trim()
  const tree = (await git(root, ['mktree'], '100644 blob ' + hash(blob) + '\tentry.json\n')).trim()
  const commit = (
    await g('commit-tree', hash(tree), ...(head ? ['-p', head] : []), '-m', 'Fjord ' + kind)
  ).trim()
  await g('push', remote, hash(commit) + ':' + branch)
  return commit
}
