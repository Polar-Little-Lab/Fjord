'use strict'
const fs = require('node:fs/promises')
const path = require('node:path')
function environment(plan) {
  const quote = (str) => "'" + str.replaceAll('\\', '/').replaceAll("'", "'\\''") + "'"
  const editor =
    quote(process.execPath) +
    ' ' +
    quote(path.join(__dirname.replace(/app\.asar$/, 'app.asar.unpacked'), 'sequence.cjs'))
  return {
    GIT_SEQUENCE_EDITOR: editor,
    GIT_EDITOR: plan.some((c) => c.action === 'reword') ? editor + ' --message' : 'true',
    FJORD_SEQUENCE: JSON.stringify(plan),
    ELECTRON_RUN_AS_NODE: '1',
  }
}
// Git removes the per-worktree rebase directory on completion or abort.
// Store only commit identifiers and replacement messages, never an editor command.
async function resume(root, g) {
  const dir = path.resolve(root, (await g('rev-parse', '--git-path', 'rebase-merge')).trimEnd())
  const file = path.join(dir, 'fjord-messages.json')
  const stat = await fs.lstat(file).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (!stat) return null
  const invalid = () => {
    throw Error('저장한 reword 계획과 진행 중인 리베이스를 확인하세요.')
  }
  if (!stat.isFile() || stat.size > 1024 * 1024) invalid()
  const { head, plan } = JSON.parse(await fs.readFile(file, 'utf8'))
  if (
    head !== (await fs.readFile(path.join(dir, 'orig-head'), 'utf8')).trim() ||
    !Array.isArray(plan) ||
    !plan.length ||
    plan.some(
      (c) =>
        c.action !== 'reword' || typeof c.message !== 'string' || !/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(c.id),
    )
  )
    invalid()
  return environment(plan)
}
module.exports = { environment, resume }
