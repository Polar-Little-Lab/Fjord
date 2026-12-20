const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
module.exports = async function fullSearch(root, query) {
  const q = String(query).toLowerCase().trim()
  if (!q) return []
  const p = spawn(
    'git',
    ['--no-pager', 'log', '--exclude=refs/fjord/backups/*', '--all', '--format=%H%x00%an%x00%s'],
    {
      cwd: root,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    },
  )
  const done = new Promise((resolve, reject) => {
    p.once('error', reject)
    p.once('close', resolve)
  })
  const result = []
  const lines = createInterface({ input: p.stdout, crlfDelay: Infinity })
  try {
    for await (const line of lines) {
      if (line.toLowerCase().includes(q)) result.push(line.split('\0'))
      if (result.length >= 300) {
        p.kill()
        break
      }
    }
    if ((await done) !== 0 && result.length < 300) throw Error('이력을 검색할 수 없습니다.')
    return result
  } finally {
    lines.close()
    if (p.exitCode === null) p.kill()
  }
}
