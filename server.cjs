const http = require('node:http'),
  path = require('node:path'),
  fs = require('node:fs/promises')
const { randomUUID } = require('node:crypto')
const { git, state, run } = require('./engine.cjs')
function start(pick) {
  const key = randomUUID(),
    roots = new Set(),
    busy = new Set(),
    clones = new Map()
  let origin
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    )
    const json = (data) => {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(data))
    }
    try {
      if (req.headers.host !== origin.slice(7)) throw Error('Host')
      if (req.method === 'GET') {
        const name = req.url === '/' ? 'index.html' : req.url.slice(1)
        if (name === 'mark.png') {
          res.setHeader('Content-Type', 'image/png')
          return res.end(await fs.readFile(path.join(__dirname, 'ui', 'mark.png')))
        }
        if (!/^[a-z]+\.(html|css|js)$/.test(name)) return res.writeHead(404).end()
        const vendor = {
          'xterm.js': '@xterm/xterm/lib/xterm.js',
          'xterm.css': '@xterm/xterm/css/xterm.css',
          'fit.js': '@xterm/addon-fit/lib/addon-fit.js',
        }
        if (Object.hasOwn(vendor, name)) {
          res.setHeader('Content-Type', name.endsWith('css') ? 'text/css' : 'text/javascript')
          return res.end(
            await fs.readFile(path.join(__dirname, 'node_modules', vendor[name])).catch(() => ''),
          )
        }
        const content = await fs.readFile(path.join(__dirname, 'ui', name), 'utf8')
        res.setHeader(
          'Content-Type',
          { html: 'text/html', js: 'text/javascript', css: 'text/css' }[name.split('.')[1]] +
            '; charset=utf-8',
        )
        return res.end(
          content
            .replace('__VERSION__', require('./package.json').version)
            .replace('__TOKEN__', key)
            .replace('__NATIVE__', pick ? 'yes' : 'no'),
        )
      }
      if (
        req.method !== 'POST' ||
        req.url !== '/api' ||
        req.headers.origin !== origin ||
        req.headers['x-key'] !== key
      )
        throw Error('접근할 수 없습니다.')
      let raw = ''
      req.setEncoding('utf8')
      for await (const c of req) {
        raw += c
        if (raw.length > 9000000) throw Error('요청이 너무 큽니다.')
      }
      const d = JSON.parse(raw)
      if (['updates', 'releaseNotes'].includes(d.op) && !d.root)
        return json({
          result: await require('./integrations.cjs').execute(require('node:os').homedir(), {
            op: d.op,
            value: d.value,
          }),
        })
      if (d.op === 'cloneStatus' || d.op === 'cancelClone') {
        const job = clones.get(d.job)
        if (job && d.op === 'cancelClone') {
          job.cancelled = true
          job.cancel?.()
        }
        return json({ result: job?.message || '' })
      }
      if (d.op === 'pick' && pick) return json({ result: await pick() })
      if (['open', 'clone', 'init'].includes(d.op)) {
        if (d.op === 'open') d.root = require('./paths.cjs')(d.root)
        if (!path.isAbsolute(d.root)) throw Error('폴더의 절대 경로를 입력하세요.')
        if (d.op === 'clone') {
          if (!/^(https:\/\/|ssh:\/\/|git@|\/|[A-Za-z]:[\\/])/.test(d.value)) throw Error('URL을 확인하세요.')
          const job = { message: '원격에 연결하는 중…' }
          if (clones.has(d.job)) throw Error('작업이 이미 진행 중입니다.')
          clones.set(d.job, job)
          try {
            await git(
              undefined,
              [
                'clone',
                '--progress',
                ...(Number.isSafeInteger(d.depth) && d.depth > 0 ? ['--depth', String(d.depth)] : []),
                '--',
                d.value,
                d.root,
              ],
              '',
              [0],
              {},
              job,
            )
          } catch (e) {
            const remains = await fs.readdir(d.root).catch(() => [])
            if (remains.length)
              throw Error(
                e.message +
                  ' 대상 폴더에 ' +
                  remains.length +
                  '개 항목이 남아 있습니다. 기존 파일을 보존했습니다. ' +
                  d.root,
              )
            throw e
          } finally {
            clones.delete(d.job)
          }
        }
        if (d.op === 'init') await git(undefined, ['init', '-b', 'main', '--', d.root])
        const root = (await git(d.root, ['rev-parse', '--show-toplevel'])).trimEnd()
        const result = await state(root, d.limit)
        roots.add(root)
        return json({ result })
      }
      if (!roots.has(d.root)) throw Error('저장소를 먼저 여세요.')
      const write = ![
        'state',
        'snapshot',
        'feedHead',
        'details',
        'diff',
        'blame',
        'history',
        'compare',
      ].includes(d.op)
      if (write && busy.has(d.root)) throw Error('진행 중인 작업을 기다려 주세요.')
      let job
      if (d.job && ['fetch', 'pull', 'push', 'pushTag', 'submodule', 'lfs'].includes(d.op)) {
        if (clones.has(d.job)) throw Error('이미 진행 중입니다.')
        job = { message: 'Git · ' + d.op }
        clones.set(d.job, job)
      }
      if (write) busy.add(d.root)
      try {
        json({ result: await run(d.root, d, job) })
      } finally {
        if (job) clones.delete(d.job)
        if (write) busy.delete(d.root)
      }
    } catch (e) {
      res.statusCode = 400
      json({ error: e.message })
    }
  })
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      origin = 'http://127.0.0.1:' + server.address().port
      resolve({ server, origin, opened: (root) => roots.has(root) })
    }),
  )
}
if (require.main === module) start().then(({ origin }) => console.log(origin))
module.exports = { start }
