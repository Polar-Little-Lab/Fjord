const { spawn } = require('node:child_process')
module.exports = async function fullSearch(root, query, filters) {
  const {
    author = '',
    path = '',
    from = '',
    to = '',
    scope = 'all',
    kind = 'all',
    field = 'all',
    skip = 0,
  } = filters || {}
  const q = String(query || '')
    .toLowerCase()
    .trim()
  if (!filters && !q) return []
  const validDate = (v) =>
    !v ||
    (/^\d{4}-\d\d-\d\d$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v)
  if (
    ![path, author, from, to].every((v) => typeof v === 'string' && !v.includes('\0')) ||
    !validDate(from) ||
    !validDate(to) ||
    (from && to && from > to) ||
    !Number.isSafeInteger(skip) ||
    skip < 0 ||
    !['all', 'current'].includes(scope) ||
    !['all', 'merge', 'normal'].includes(kind) ||
    !['all', 'message', 'author', 'sha'].includes(field)
  )
    throw Error('검색 조건과 날짜 범위를 확인하세요.')
  const args = [
    '--no-pager',
    '--literal-pathspecs',
    'log',
    '--no-show-signature',
    '--no-notes',
    ...(scope === 'all' ? ['--exclude=refs/fjord/backups/*', '--all'] : ['HEAD']),
    ...(kind === 'merge' ? ['--merges'] : kind === 'normal' ? ['--no-merges'] : []),
    '-z',
    '--format=%H%x00%an%x00%s%x00%ae%x00%aI%x00%b',
    '--',
    ...(path ? [path] : []),
  ]
  const p = spawn('git', args, { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
  const done = new Promise((resolve) => {
    p.once('error', () => resolve(-1))
    p.once('close', resolve)
  })
  const results = [],
    limit = filters ? 100 : 300
  const by = author.toLowerCase().trim()
  let rest = '',
    parts = [],
    matched = 0,
    more = false
  p.stdout.setEncoding('utf8')
  try {
    outer: for await (const chunk of p.stdout) {
      const fields = (rest + chunk).split('\0')
      rest = fields.pop()
      for (const part of fields) {
        parts.push(part)
        if (parts.length !== 6) continue
        const [id, name, title, email, date, body] = parts
        parts = []
        const identity = (name + ' <' + email + '>').toLowerCase()
        if (!identity.includes(by) || (from && date.slice(0, 10) < from) || (to && date.slice(0, 10) > to))
          continue
        const values =
          field === 'sha'
            ? [id]
            : field === 'author'
              ? [identity]
              : field === 'message'
                ? [title, body]
                : [id, identity, title, body]
        if (q && !values.some((v) => v.toLowerCase().includes(q))) continue
        if (matched++ < skip) continue
        if (results.length === limit) {
          more = true
          p.kill()
          break outer
        }
        results.push(
          filters
            ? [
                id,
                name,
                title,
                email,
                date.slice(0, 10),
                body
                  .split('\n')
                  .find((l) => q && l.toLowerCase().includes(q))
                  ?.slice(0, 300) || '',
              ]
            : [id, name, title],
        )
      }
    }
    if ((await done) !== 0 && !more)
      throw Error('이력을 검색할 수 없습니다. 경로와 현재 브랜치를 확인하세요.')
    return filters ? { results, more } : results
  } finally {
    if (p.exitCode === null) p.kill()
  }
}
