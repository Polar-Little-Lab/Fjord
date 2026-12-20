'use strict'
const fs = require('node:fs/promises')
const { randomUUID } = require('node:crypto')

// Recreate only affected commits and their descendants. No checkout or temporary index.
module.exports = async function editMessages(root, d, commits, { g, git, check, hash }) {
  const head = commits.at(-1).id
  const branch = (await g('symbolic-ref', '-q', 'HEAD')).trim()
  check(branch.startsWith('refs/heads/'), '먼저 로컬 브랜치로 전환하세요.')
  const refs = commits.map((c) => c.id)
  const plan = []
  for (const id of refs) {
    const raw = await g('cat-file', 'commit', id)
    const sep = raw.indexOf('\n\n')
    const header = raw.slice(0, sep)
    check(
      sep > 0 && !raw.includes('\ufffd') && !/^(?:encoding|mergetag) /m.test(header),
      '보존할 수 없는 커밋 형식입니다.',
    )
    const parents = Array.from(header.matchAll(/^parent ([a-f0-9]+)$/gm), (m) => hash(m[1]))
    const tree = hash(header.match(/^tree ([a-f0-9]+)$/m)?.[1])
    const author = header.match(/^author (.*) <([^>]+)> (\d+ [+-]\d{4})$/m)
    check(author, '기존 커밋 작성자를 확인할 수 없습니다.')
    const body = raw.slice(sep + 2)
    plan.push({ id, parents, tree, author, body, signed: /^gpgsig(?:-sha256)? /m.test(header) })
  }
  if (d.op === 'plan')
    return commits.map((c, i) => ({
      ...c,
      branch,
      topology: true,
      parents: plan[i].parents.length,
      signed: plan[i].signed,
      original: plan[i].body.replace(/\n$/, ''),
    }))
  check(
    d.head === head && d.branch === branch && Array.isArray(d.plan) && d.plan.length === commits.length,
    'HEAD 또는 브랜치가 바뀌었습니다. 다시 확인하세요.',
  )
  async function validate() {
    check(
      (await g('symbolic-ref', '-q', 'HEAD')).trim() === branch &&
        (await g('rev-parse', 'HEAD')).trim() === head,
      '브랜치가 바뀌었습니다.',
    )
    check(!(await g('status', '--porcelain')), '변경을 먼저 커밋하거나 보관하세요.')
    for (const marker of [
      'MERGE_HEAD',
      'CHERRY_PICK_HEAD',
      'REVERT_HEAD',
      'rebase-merge',
      'rebase-apply',
      'sequencer',
      'BISECT_START',
    ]) {
      const location = (await g('rev-parse', '--path-format=absolute', '--git-path', marker)).trimEnd()
      check(
        !(await fs.lstat(location).catch((e) => {
          if (e.code !== 'ENOENT') throw e
        })),
        '진행 중인 Git 작업을 먼저 마치세요.',
      )
    }
  }
  await validate()
  const map = new Map()
  for (const [i, c] of plan.entries()) {
    const edit = d.plan[i]
    check(
      edit.id === c.id && ['pick', 'reword'].includes(edit.action),
      '병합 이력은 순서와 부모를 유지해야 합니다.',
    )
    const parents = c.parents.map((p) => map.get(p) || p)
    let body = c.body
    if (edit.action === 'reword') {
      check(
        typeof edit.message === 'string' &&
          edit.message.trim() &&
          !edit.message.includes('\0') &&
          Buffer.byteLength(edit.message) < 100000,
        '새 커밋 메시지를 확인하세요.',
      )
      body = edit.message.replace(/\r\n/g, '\n') + '\n'
    }
    if (body === c.body && parents.every((p, i) => p === c.parents[i])) continue
    check(
      !c.signed || d.removeSignatures === true,
      '원본 서명을 유지할 수 없습니다. 확인 후 다시 시도하세요.',
    )
    const oid = hash(
      (
        await git(root, ['commit-tree', c.tree, ...parents.flatMap((p) => ['-p', p])], body, [0], {
          GIT_AUTHOR_NAME: c.author[1],
          GIT_AUTHOR_EMAIL: c.author[2],
          GIT_AUTHOR_DATE: c.author[3],
        })
      ).trim(),
    )
    const raw = await g('cat-file', 'commit', oid)
    const headers = raw.slice(0, raw.indexOf('\n\n')).split('\n')
    check(
      raw.slice(raw.indexOf('\n\n') + 2) === body &&
        headers.includes(c.author[0]) &&
        headers[0] === 'tree ' + c.tree &&
        headers.filter((h) => h.startsWith('parent ')).join('\n') ===
          parents.map((p) => 'parent ' + p).join('\n'),
      '원본 이력을 보존할 수 없습니다.',
    )
    map.set(c.id, oid)
  }
  check(map.has(head), '변경된 메시지가 없습니다.')
  await validate()
  const backup = 'refs/fjord/backups/' + Date.now() + '-' + randomUUID()
  await git(
    root,
    ['update-ref', '-m', 'Fjord: reword merge history', '--stdin'],
    'start\ncreate ' +
      backup +
      ' ' +
      head +
      '\nupdate ' +
      branch +
      ' ' +
      map.get(head) +
      ' ' +
      head +
      '\nprepare\ncommit\n',
  )
  return { backup, head: map.get(head) }
}
