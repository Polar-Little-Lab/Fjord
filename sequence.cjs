// Invoked by Git as a sequence editor. Accept only the exact plan reviewed by the user.
const fs = require('node:fs')
const plan = JSON.parse(process.env.FJORD_SEQUENCE)
if (process.argv[2] === '--message') {
  const cp = require('node:child_process')
  const gitPath = (name) =>
    cp.execFileSync('git', ['rev-parse', '--git-path', 'rebase-merge/' + name], { encoding: 'utf8' }).trim()
  const done = fs.readFileSync(gitPath('done'), 'utf8').trim().split('\n').at(-1)
  if (!/^(reword|r) /.test(done)) process.exit(0)
  const ref = done.split(/\s+/)[1]
  const entry = plan.find((c) => c.action === 'reword' && c.id.startsWith(ref))
  if (!entry?.message) throw Error('Commit changed during reword')
  fs.writeFileSync(process.argv[3], entry.message + '\n')
  process.exit(0)
}
const file = process.argv[2]
const todo = fs
  .readFileSync(file, 'utf8')
  .split(/\r?\n/)
  .filter((l) => l && !l.startsWith('#'))
if (todo.length !== plan.length || todo.some((l) => !/^pick [a-f0-9]+ /.test(l)))
  throw Error('Unexpected rebase plan')
const result = plan.map(({ id, action }) => {
  const index = todo.findIndex((l) => id.startsWith(l.split(' ')[1]))
  if (index < 0 || !['pick', 'reword', 'drop', 'fixup', 'squash'].includes(action))
    throw Error('Invalid operation')
  todo.splice(index, 1)
  return action + ' ' + id
})
const messages = plan.filter((c) => c.action === 'reword')
if (messages.length) {
  const saved = require('node:path').join(require('node:path').dirname(file), 'fjord-messages.json')
  fs.writeFileSync(saved, JSON.stringify({ head: process.env.FJORD_ORIGINAL_HEAD, plan: messages }), {
    flag: 'wx',
    mode: 0o600,
  })
}
fs.writeFileSync(file, result.join('\n') + '\n')
