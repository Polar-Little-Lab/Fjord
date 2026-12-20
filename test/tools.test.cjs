const test = require('node:test'),
  assert = require('node:assert/strict')
const fs = require('node:fs/promises'),
  os = require('node:os'),
  path = require('node:path')
const { git, run, state } = require('../engine.cjs')
async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fjord-check-'))
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 4 }))
  const g = (...a) => git(root, a),
    cmd = (op, data) => run(root, { op, ...data })
  await g('init', '-b', 'main')
  await g('config', 'user.email', 'test@example.org')
  await g('config', 'user.name', 'Fjord')
  const name = '파일.txt'
  await cmd('create', { name, value: 'init\n' })
  await g('add', '.')
  await g('commit', '-m', 'first')
  return { root, g, cmd, name }
}
test('file edits check old text, patch roundtrip, backup recovery', async (t) => {
  const { cmd, name } = await setup(t)
  await cmd('save', { name, previous: 'init\n', value: 'edit\n' })
  await assert.rejects(cmd('save', { name, previous: 'init\n', value: 'overwritten' }))
  const patch = await cmd('patch', { name })
  await cmd('discard', { name, previous: 'edit\n' })
  assert.equal(await cmd('read', { name }), 'init\n')
  await cmd('patchApply', { value: patch })
  assert.equal(await cmd('read', { name }), 'edit\n')
  const { id } = (await cmd('backups'))[0]
  await cmd('recoverFile', { id })
  assert.equal(await cmd('read', { name: name + '.restored-' + id.slice(0, 6) }), 'edit\n')
  await assert.rejects(cmd('create', { name: '../escape', value: 'bad' }))
})
test('preflight and three-way resolution', async (t) => {
  const { cmd, name, g } = await setup(t)
  await g('switch', '-c', 'topic')
  for (const branch of ['topic', 'main']) {
    await g('switch', branch)
    await cmd('save', { name, previous: 'init\n', value: branch + '\n' })
    await g('commit', '-am', branch)
  }
  assert.match(await cmd('predict', { name: 'topic' }), /CONFLICT/)
  await assert.rejects(g('merge', 'topic'))
  const versions = await cmd('conflict', { name })
  assert.equal(versions.base, 'init\n')
  assert.equal(versions.theirs, 'topic\n')
  assert.equal(versions.ours, 'main\n')
  for (const op of ['stage', 'unstage']) {
    await assert.rejects(cmd(op, { all: true }), /미해결/)
    await assert.rejects(cmd(op, { name }), /미해결/)
  }
  const payload = { name, previous: versions.work, current: versions.current }
  await assert.rejects(cmd('resolved', { ...payload, current: 'stale', value: 'bad' }), /상태/)
  await assert.rejects(cmd('resolved', { ...payload, value: versions.work }), /충돌 표시/)
  assert.equal(await cmd('read', { name }), versions.work)
  await cmd('resolved', { ...payload, value: 'final\n' })
  await cmd('progress', { name: 'merge', mode: 'continue' })
  assert.equal(await cmd('read', { name }), 'final\n')
})
test('stash rename, selective restore, template, profile and search', async (t) => {
  const { cmd, name, g } = await setup(t)
  await cmd('save', { name, previous: 'init\n', value: 'modified\n' })
  await cmd('stash', { value: 'before' })
  await cmd('stashRename', { name: 'stash@{0}', value: 'renamed' })
  assert.match(await g('stash', 'list'), /renamed/)
  assert.deepEqual(await cmd('stashFiles', { name: 'stash@{0}' }), [name])
  await cmd('stashRestore', { name: 'stash@{0}', value: name })
  assert.equal(await cmd('read', { name }), 'modified\n')
  await cmd('setTemplate', { value: 'feat: ' })
  assert.equal(await cmd('template'), 'feat: \n')
  await cmd('identity', { name: 'User', value: 'user@example.com' })
  assert.equal((await cmd('fullSearch', { value: 'first' })).filter((row) => row[2] === 'first').length, 1)
})
test('flow branch lifecycle keeps source', async (t) => {
  const { cmd, root, g } = await setup(t)
  await cmd('flowStart', { name: 'work', mode: 'feature', value: 'main' })
  await g('commit', '--allow-empty', '-m', 'topic')
  await cmd('flowFinish', { name: 'feature/work', value: 'main' })
  assert.equal((await state(root)).branch, 'main')
  assert.equal((await state(root)).log[0].parents.length, 2)
})
test('stage an individual line of a new file', async (t) => {
  const { cmd, g } = await setup(t)
  const name = 'added.md'
  await cmd('create', { name, value: 'A\nB\nC\n' })
  const source = await cmd('diff', { name, untracked: true })
  await cmd('hunk', { name, source, untracked: true, index: 0, lines: [1] })
  assert.equal(await g('show', ':' + name), 'B\n')
  assert.equal(await cmd('read', { name }), 'A\nB\nC\n')
})
test('reword changes the message while preserving content', async (t) => {
  const { cmd, g } = await setup(t)
  const id = (await g('rev-parse', 'HEAD')).trim()
  await g('commit', '--allow-empty', '-m', 'old')
  const plan = await cmd('plan', { id })
  plan[0].action = 'reword'
  plan[0].message = '새 메시지'
  await cmd('rewrite', { id, plan, head: plan[0].id })
  assert.equal((await g('log', '-1', '--format=%s')).trim(), '새 메시지')
})
test('hosting adapters validate service origin and keep tokens out of URLs', async () => {
  const { load, service } = require('../services.cjs')
  const env = {
    FJORD_JIRA_SITE: 'sample',
    FJORD_JIRA_EMAIL: 'test@example.org',
    FJORD_JIRA_TOKEN: 'secret',
    FJORD_JIRA_PROJECT: 'TEST',
  }
  const result = await load('jira', env, async (url, o) => {
    assert.equal(new URL(url).hostname, 'sample.atlassian.net')
    assert(!url.includes('secret'))
    assert.equal(o.redirect, 'error')
    return {
      ok: true,
      json: async () => ({ issues: [{ key: 'TEST-42', fields: { summary: 'Issue title' } }] }),
    }
  })
  assert.equal(result[0].title, 'Issue title')
  assert.throws(() => service('jira', { ...env, FJORD_JIRA_SITE: 'bad/other' }))
  for (const [provider, values] of Object.entries({
    bitbucket: { WORKSPACE: 'acme', REPO: 'repo' },
    azure: { ORG: 'acme', PROJECT: 'Test', REPO: 'repo' },
    trello: { BOARD: 'board', KEY: 'key' },
  })) {
    const settings = Object.fromEntries(
      Object.entries({ ...values, TOKEN: 'secret' }).map(([k, v]) => [
        'FJORD_' + provider.toUpperCase() + '_' + k,
        v,
      ]),
    )
    assert(!service(provider, settings).url.includes('secret'))
  }
})
test('shared feed on a bare remote preserves local HEAD and index', async (t) => {
  const { root, cmd, g } = await setup(t)
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fjord-remote-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true, maxRetries: 4 }))
  await git(dir, ['init', '--bare'])
  await g('remote', 'add', 'team', dir)
  const c = { remote: 'team', channel: 'qa' }
  const initial = await g('rev-parse', 'HEAD')
  assert.deepEqual(await cmd('feed', c), [])
  for (const kind of ['status', 'patch', 'workspace'])
    await cmd('sendEntry', { ...c, kind, title: 'sample', body: kind })
  assert.deepEqual(
    (await cmd('feed', c)).map((i) => i.body),
    ['workspace', 'patch', 'status'],
  )
  const latest = (await cmd('feed', c))[0].id
  const page = await cmd('feed', { ...c, page: true, skip: 1, first: latest })
  assert.deepEqual(
    page.entries.map((i) => i.body),
    ['patch', 'status'],
  )
  assert.equal(page.more, false)
  await assert.rejects(cmd('feed', { ...c, page: true, skip: 1, first: initial.trim() }), /새 항목/)
  assert.equal(await cmd('feedHead', c), latest)
  assert.equal(await cmd('feed', { ...c, since: latest }), null)
  assert.equal(await g('rev-parse', 'HEAD'), initial)
  assert.equal(await g('status', '--porcelain'), '')
  await assert.rejects(cmd('sendEntry', { ...c, channel: '../main' }))
})
test('filtered lanes join through hidden merges without duplicate edges', () => {
  const { projected } = require('../ui/graph.js')
  const rows = [['a', 'b', 'c'], ['b', 'd'], ['c', 'd', 'e'], ['d'], ['e']].map(([id, ...parents]) => ({
    id,
    parents,
  }))
  assert.deepEqual(projected(rows, new Set(['a', 'd', 'e']))[0], {
    id: 'a',
    parents: ['d', 'e'],
    indirect: true,
  })
})
test('diff3 and repeated conflicts preserve adjacent text', () => {
  const { conflictBlocks } = require('../ui/graph.js')
  const piece = '<<<<<<< HEAD\nA\n||||||| base\nX\n=======\nB\n>>>>>>> incoming\n'
  const raw = 'text\n' + piece + 'else\n' + piece
  const blocks = conflictBlocks(raw)
  assert.equal(blocks.length, 2)
  assert.equal(blocks[0].ours, 'A\n')
  assert.equal(blocks[1].theirs, 'B\n')
  assert.equal(raw.slice(blocks[0].to, blocks[1].from), 'else\n')
})
test('Gitflow release tags main and back merges to develop', async (t) => {
  const { cmd, g } = await setup(t)
  await g('branch', 'develop')
  await cmd('flowStart', { name: '1', mode: 'release', value: 'develop' })
  await g('commit', '--allow-empty', '-m', 'final')
  await cmd('flowFinish', { name: 'release/1', value: 'main', back: 'develop', tag: 'v1' })
  assert.equal(await g('rev-parse', 'v1^{}'), await g('rev-parse', 'main'))
  await g('merge-base', '--is-ancestor', 'release/1', 'develop')
  assert.equal((await g('branch', '--show-current')).trim(), 'develop')
  assert.equal((await cmd('fullSearch', { value: 'final' }))[0][2], 'final')
})
test('binary image comparison distinguishes HEAD, index and worktree', async (t) => {
  const { root, g, cmd } = await setup(t)
  const name = 'a b.png',
    write = (i) => fs.writeFile(path.join(root, name), Buffer.from([0, i]))
  await write(1)
  await g('add', '--', name)
  await g('commit', '-m', 'image')
  await write(2)
  await g('add', '--', name)
  await write(3)
  const values = async (mode) =>
    (await cmd('image', { mode, name })).map((x) => Buffer.from(x.split(',')[1], 'base64')[1])
  assert.deepEqual(await values('cached'), [1, 2])
  assert.deepEqual(await values('working'), [2, 3])
})
test('partial new file without trailing newline keeps an exact index blob', async (t) => {
  const { cmd, g, root } = await setup(t)
  const name = 'eof.txt'
  await fs.writeFile(path.join(root, name), 'skip\nlast')
  const source = await cmd('diff', { name, untracked: true })
  await cmd('hunk', { name, source, index: 0, lines: [1], untracked: true })
  assert.equal(await g('show', ':' + name), 'last')
  await cmd('undo')
  assert.equal(await g('ls-files', '--', name), '')
  await cmd('redo')
  assert.equal(await g('show', ':' + name), 'last')
})
test('replace final line without newline and unstage while preserving worktree', async (t) => {
  const { cmd, g, root, name } = await setup(t)
  await fs.writeFile(path.join(root, name), 'one\nold')
  await g('commit', '-am', 'no newline')
  await fs.writeFile(path.join(root, name), 'one\nnew')
  for (const cached of [false, true]) {
    const source = await cmd('diff', { name, cached })
    await cmd('hunk', { name, source, index: 0, lines: [1, 3], cached })
    assert.equal(await g('show', ':' + name), cached ? 'one\nold' : 'one\nnew')
  }
})
test('legacy encodings round trip, reject loss and recover original bytes', async (t) => {
  const { root, cmd, name } = await setup(t)
  const iconv = require('iconv-lite'),
    charset = 'cp949',
    previous = '한글 파일\r\n'
  const bytes = iconv.encode(previous, charset)
  await fs.writeFile(path.join(root, name), bytes)
  assert.equal(await cmd('read', { name, charset }), previous)
  await assert.rejects(cmd('save', { name, charset, previous, value: '🧸' }))
  await cmd('save', { name, charset, previous, value: '테스트' })
  const [{ id }] = await cmd('backups')
  await cmd('recoverFile', { id })
  assert.deepEqual(await fs.readFile(path.join(root, name + '.restored-' + id.slice(0, 6))), bytes)
})
test('binary diff shows changed offsets, missing bytes and lengths', async (t) => {
  const { root, cmd, name, g } = await setup(t)
  await fs.writeFile(path.join(root, name), Buffer.from([0, 1, 3]))
  await g('add', '.')
  await fs.writeFile(path.join(root, name), Buffer.from([0, 2]))
  const r = await cmd('binary', { name, mode: 'working' })
  assert.equal(r.count, 2)
  assert.deepEqual(r.sizes, [3, 2])
  assert.deepEqual(r.rows, [[0, [0, 1, 3], [0, 2]]])
})
test('conflict side checks stale worktree and backs up binary contents', async (t) => {
  const { root, cmd, name, g } = await setup(t)
  const write = (i) => fs.writeFile(path.join(root, name), Buffer.from([0, i]))
  await g('switch', '-c', 'feature')
  await write(1)
  await g('commit', '-am', 'a')
  await g('switch', 'main')
  await write(2)
  await g('commit', '-am', 'b')
  const [p] = await cmd('predictMany', { names: ['feature'] })
  assert.deepEqual(p.files, [name])
  await assert.rejects(g('merge', 'feature'))
  const data = await cmd('conflictInfo', { name })
  assert.equal(data.binary, true)
  await write(3)
  await assert.rejects(cmd('selectSide', { ...data, name, side: '3' }))
  await cmd('selectSide', { ...(await cmd('conflictInfo', { name })), name, side: '3' })
  assert.deepEqual(await fs.readFile(path.join(root, name)), Buffer.from([0, 1]))
  assert.equal(await g('ls-files', '-u'), '')
})
test('hook editor validates target, logs commit hook and detects stale changes', async (t) => {
  const { cmd, name, root, g } = await setup(t)
  const hook = { name: 'pre-commit', value: '#!/bin/sh\nexit 0\n', previous: null }
  await cmd('hookWrite', hook)
  await assert.rejects(cmd('hookWrite', hook))
  await assert.rejects(cmd('hookRead', { name: '../config' }))
  await fs.writeFile(path.join(root, name), 'test')
  await g('add', '.')
  await cmd('commit', { value: 'test' })
  const { history } = await cmd('hookList')
  assert.ok(history.some((r) => r.hook === 'pre-commit' && r.code === 0))
})
test('align inserted lines and highlight consecutive replacements', () => {
  const align = require('../ui/align.js')
  const a = ['-const left = 10', '-const right = 12'],
    b = ['+// new', '+const left = 20', '+const right = 24']
  assert.deepEqual(align(a, b), [
    [null, 0],
    [0, 1],
    [1, 2],
  ])
  const rows = require('../highlight.cjs')({
    name: 'test.js',
    value: ['@@ -1,2 +1,3 @@', ...a, ...b].join('\n'),
  })
  for (const i of [1, 2, 4, 5]) assert.ok(rows[i].some(([, c]) => c.includes('wordChange')))
})
test('stack base validates inputs and private updates use the intended project', () => {
  const { command } = require('../integrations.cjs')
  assert.throws(() => command({ op: 'changeBase', number: '--help', value: 'main' }))
  assert.throws(() => command({ op: 'changeBase', number: 1, value: '--help' }))
  assert.ok(command({ op: 'updates' }).includes('Polar-Little-Lab/Fjord'))
  assert.throws(() => command({ op: 'releaseNotes', value: '--help' }))
  assert.deepEqual(command({ op: 'releaseNotes', value: 'v0.3.0-rc.6' }), [
    'gh',
    'release',
    'view',
    'v0.3.0-rc.6',
    '--repo',
    'Polar-Little-Lab/Fjord',
    '--json',
    'body',
  ])
})
test('submodule pointer updates the index without moving submodule HEAD', async (t) => {
  const { root, g, cmd } = await setup(t)
  const folder = path.join(root, 'module')
  await g('init', '-b', 'main', 'module')
  const m = (...args) => git(folder, args)
  await m('config', 'user.email', 'test@example.org')
  await m('config', 'user.name', 'Test')
  await m('commit', '--allow-empty', '-m', 'A')
  const first = (await m('rev-parse', 'HEAD')).trim()
  await m('commit', '--allow-empty', '-m', 'B')
  const last = await m('rev-parse', 'HEAD')
  await g('add', 'module')
  await cmd('modulePointer', { name: 'module', value: first })
  assert.equal((await g('rev-parse', ':module')).trim(), first)
  assert.equal(await m('rev-parse', 'HEAD'), last)
})
test('conflicted picks resume reword from a different Node process', async (t) => {
  const { root, g, cmd, name } = await setup(t)
  const id = (await g('rev-parse', 'HEAD')).trim()
  for (const message of ['A', 'B']) {
    await fs.writeFile(path.join(root, name), message + '\n')
    await g('commit', '-am', message)
  }
  await fs.writeFile(path.join(root, 'C'), 'C')
  await g('add', 'C')
  await g('commit', '-m', 'C')
  const [a, b, c] = await cmd('plan', { id })
  c.action = 'reword'
  c.message = 'renamed'
  await assert.rejects(cmd('rewrite', { id, head: c.id, plan: [b, a, c] }))
  assert.equal((await state(root)).progress, 'rebase')
  await fs.writeFile(path.join(root, name), 'B\n')
  await g('add', name)
  const resume = () =>
    require('node:util').promisify(require('node:child_process').execFile)(
      process.execPath,
      [
        '-e',
        "require('./engine.cjs').run(process.argv[1],{op:'progress',name:'rebase',mode:'continue'}).catch(e=>{console.error(e);process.exitCode=1})",
        root,
      ],
      { cwd: path.resolve(__dirname, '..') },
    )
  try {
    await resume()
  } catch {
    await fs.writeFile(path.join(root, name), 'A\n')
    await g('add', name)
    await resume()
  }
  assert.equal((await g('log', '-1', '--format=%s')).trim(), 'renamed')
})
test('detect encodings and stage CP949 bytes by line without transcoding paths or content', async (t) => {
  const { root, cmd, g, name } = await setup(t)
  const iconv = require('iconv-lite')
  const encode = (text) => iconv.encode(text, 'cp949')
  const write = (text) => fs.writeFile(path.join(root, name), encode(text))
  await write('이전 내용\n둘째 줄\n')
  await g('add', name)
  await g('commit', '-m', 'legacy')
  await write('변경 내용\n둘째 줄\n마지막 줄\n')
  assert.equal((await cmd('readAuto', { name })).charset, 'cp949')
  const diff = await cmd('diffText', { name })
  assert.equal(diff.charset, 'cp949')
  assert.match(diff.source, /변경 내용/)
  await cmd('hunk', { ...diff, name, index: 0, lines: [0, 1] })
  const stored = await git(root, ['show', ':' + name], '', [0], {}, undefined, true)
  assert.deepEqual(stored, encode('변경 내용\n둘째 줄\n'))
  await assert.rejects(cmd('hunk', { ...diff, name, index: 0 }))
  const cached = await cmd('diffText', { name, cached: true })
  await cmd('hunk', { ...cached, name, cached: true, index: 0 })
  assert.equal(await g('diff', '--cached'), '')
  await fs.writeFile(path.join(root, name), iconv.encode('\ufeff다른 파일', 'utf16le'))
  assert.equal((await cmd('readAuto', { name })).charset, 'utf16le')
})
test('custom hooks stay within the repository, recheck folder before saving', async (t) => {
  const { root, g, cmd } = await setup(t)
  await g('config', 'core.hooksPath', '.githooks')
  const { dir, custom } = await cmd('hookList')
  assert.ok(custom)
  const hook = { dir, name: 'pre-commit', value: '#!/bin/sh\nexit 0\n', previous: null }
  await cmd('hookWrite', hook)
  assert.equal(await fs.readFile(path.join(root, '.githooks', 'pre-commit'), 'utf8'), hook.value)
  await g('config', 'core.hooksPath', '.other')
  await assert.rejects(cmd('hookWrite', hook))
  await g('config', 'core.hooksPath', '../unsafe')
  await assert.rejects(cmd('hookList'))
})
test('repository fingerprint follows changes and ref updates', async (t) => {
  const { root, cmd, g, name } = await setup(t)
  const snap = (await state(root)).snapshot
  assert.equal(await cmd('snapshot'), snap)
  await g('branch', 'topic')
  const second = await cmd('snapshot')
  assert.notEqual(second, snap)
  await fs.writeFile(path.join(root, name), 'new')
  assert.notEqual(await cmd('snapshot'), second)
  const head = (await g('rev-parse', 'HEAD')).trim()
  await g('commit', '-am', 'new')
  assert.deepEqual((await cmd('inspect', { id: (await g('rev-parse', 'HEAD')).trim() })).parents, [head])
})
test('large split diff follows inserted lines without dropping either side', () => {
  const align = require('../ui/align.js')
  const left = Array.from({ length: 400 }, (_, i) => '-item' + i)
  const right = left.map((x) => '+' + x.slice(1))
  right.splice(12, 0, '+inserted', '+another')
  const pairs = align(left, right)
  assert.equal(pairs.length, 402)
  assert.deepEqual(pairs.slice(12, 15), [
    [null, 12],
    [null, 13],
    [12, 14],
  ])
  assert.deepEqual(pairs.at(-1), [399, 401])
})
test('Windows drive mounts and WSL shares only convert on Windows', () => {
  const local = require('../paths.cjs')
  assert.equal(local('/mnt/c/Users/Polar Lab', 'win32'), 'C:\\Users\\Polar Lab')
  assert.equal(local('wsl://Ubuntu/home/me/repo', 'win32'), '\\\\wsl.localhost\\Ubuntu\\home\\me\\repo')
  assert.equal(local('/mnt/c/test', 'linux'), '/mnt/c/test')
})
test('CLI profiles separate config directories and ignore inherited token overrides', () => {
  const profile = require('../cli-profile.cjs')
  const base = { PATH: 'bin', GH_TOKEN: 'placeholder', GITLAB_TOKEN: 'placeholder', GH_CONFIG_DIR: 'default' }
  const id = require('node:crypto').randomUUID()
  const env = profile(id, base)
  assert.equal(env.GH_TOKEN, undefined)
  assert.equal(env.GITLAB_TOKEN, undefined)
  assert.equal(env.PATH, 'bin')
  assert.ok(env.GH_CONFIG_DIR.endsWith(path.join(id, 'gh')))
  assert.notEqual(env.GLAB_CONFIG_DIR, profile(require('node:crypto').randomUUID(), base).GLAB_CONFIG_DIR)
  assert.deepEqual(profile(undefined, base), base)
  assert.throws(() => profile('../invalid', base))
})
test('sparse checkout editor loads active cone paths and preserves Unicode', async (t) => {
  const { cmd, root, g } = await setup(t)
  assert.deepEqual(await cmd('sparsePaths'), [])
  for (const dir of ['문서', 'src', 'tools']) {
    await fs.mkdir(path.join(root, dir))
    await fs.writeFile(path.join(root, dir, 'file'), 'hello')
  }
  await g('add', '.')
  await g('commit', '-m', 'add folders')
  await cmd('sparse', { value: '문서\nsrc' })
  assert.deepEqual((await cmd('sparsePaths')).sort(), ['src', '문서'])
  await cmd('sparse', { mode: 'disable' })
  assert.deepEqual(await cmd('sparsePaths'), [])
})
test('wide diff realigns after long inserts and deletions', () => {
  const align = require('../ui/align.js')
  const a = Array.from({ length: 250 }, (_, i) => 'row ' + i)
  const b = a.slice()
  b.splice(30, 0, ...Array.from({ length: 90 }, (_, i) => 'inserted ' + i))
  for (const [left, right] of [
    [a, b],
    [b, a],
  ]) {
    const pairs = align(
      left.map((s) => '-' + s),
      right.map((s) => '+' + s),
    )
    assert.equal(pairs.length, 340)
    assert.equal(pairs.filter(([i, j]) => i !== null && j !== null && left[i] === right[j]).length, 250)
  }
})
for (const encoding of ['utf16le', 'utf16be'])
  test(encoding + ' partial stage, stale data, reverse and undo preserve BOM and CRLF', async (t) => {
    const { cmd, root, g, name } = await setup(t)
    const encode = (s) => require('iconv-lite').encode('\ufeff' + s, encoding)
    const disk = (s) => fs.writeFile(path.join(root, name), encode(s))
    const index = () => git(root, ['show', ':' + name], '', [0], {}, undefined, true)
    const old = '처음\r\n중간\r\n끝',
      after = '변경😀\r\n중간\r\n마지막'
    await disk(old)
    await g('commit', '-am', 'wide')
    await disk(after)
    const part = async (cached = false) => {
      const { source, token, charset } = await cmd('diffText', { name, cached })
      assert.equal(charset, encoding)
      return { name, cached, source, token, index: 0 }
    }
    const data = await part()
    await disk(after + '!')
    await assert.rejects(cmd('hunk', data))
    await disk(after)
    await cmd('hunk', { ...data, lines: [0, 1] })
    assert.deepEqual(await index(), encode('변경😀\r\n중간\r\n끝'))
    await cmd('hunk', await part(true))
    assert.deepEqual(await index(), encode(old))
    await cmd('undo')
    assert.deepEqual(await index(), encode('변경😀\r\n중간\r\n끝'))
    await cmd('hunk', await part())
    assert.deepEqual(await index(), encode(after))
    assert.deepEqual(await fs.readFile(path.join(root, name)), encode(after))
  })

async function stackExample(t, conflict = false) {
  const ctx = await setup(t)
  const { root, g, cmd, name } = ctx
  async function commit(file, text) {
    await fs.writeFile(path.join(root, file), text)
    await g('add', file)
    await g('commit', '-m', text)
  }
  await g('switch', '-c', 'topic/first')
  await commit('one', 'first')
  await g('switch', '-c', 'topic/second')
  await commit(conflict ? name : 'two', 'second')
  await g('switch', 'main')
  await commit(name, 'advance')
  const chain = ['main', 'topic/first', 'topic/second']
  const tips = async () => Promise.all(chain.map(async (name) => (await g('rev-parse', name)).trim()))
  const heads = await tips()
  return { ...ctx, chain, tips, heads }
}
test('restack updates dependent branches together and reverses them without touching local edits', async (t) => {
  const { g, root, cmd, name, chain, tips, heads } = await stackExample(t)
  await fs.writeFile(path.join(root, name), 'local work')
  await g('add', name)
  const plan = await cmd('stackPlan', { chain })
  assert.deepEqual(
    plan.rows.map((r) => r.count),
    [1, 1],
  )
  await assert.rejects(cmd('restack', { chain, heads: heads.slice(1) }))
  const { backup } = await cmd('restack', { chain, heads })
  const after = await tips()
  assert.notEqual(after[2], heads[2])
  assert.equal(
    (await state(root)).log.some((c) => c.id === heads[2]),
    false,
  )
  assert.equal((await g('rev-parse', chain[2] + '^')).trim(), after[1])
  assert.equal((await g('rev-parse', chain[1] + '^')).trim(), heads[0])
  assert.equal((await g('rev-parse', backup + '/' + chain[1])).trim(), heads[1])
  assert.equal(await g('show', ':' + name), 'local work')
  await cmd('stackUndo', { backup })
  assert.deepEqual(await tips(), heads)
  assert.equal(await cmd('stackUndoInfo'), null)
})
test('restack conflict, checked out branches and stale undo cannot partially move a stack', async (t) => {
  const { g, cmd, chain, tips, heads } = await stackExample(t, true)
  await g('switch', chain[1])
  await assert.rejects(cmd('restack', { chain, heads }), /워크트리/)
  await g('switch', 'main')
  await assert.rejects(cmd('restack', { chain, heads }), /second/)
  assert.deepEqual(await tips(), heads)
  assert.equal((await g('worktree', 'list')).trim().split('\n').length, 1)
  const { backup } = await cmd('restack', { chain: chain.slice(0, 2), heads: heads.slice(0, 2) })
  await g('branch', '-f', chain[1], heads[2])
  await assert.rejects(cmd('stackUndo', { backup }))
  assert.equal((await tips())[1], heads[2])
})

test('stack push verifies leases, rejects remote drift without partial updates and keeps undo local', async (t) => {
  const { root, g, chain, heads, cmd, tips } = await stackExample(t)
  const bare = await fs.mkdtemp(path.join(os.tmpdir(), 'fjord-stack-remote-'))
  t.after(() => fs.rm(bare, { recursive: true, force: true, maxRetries: 4 }))
  const remote = (...a) => git(bare, a)
  await remote('init', '--bare')
  await g('remote', 'add', 'origin', bare)
  await g('push', 'origin', ...chain)
  const { backup } = await cmd('restack', { chain, heads })
  const after = await tips()
  const data = { remote: 'origin', backup }
  const preview = await cmd('stackPushPreview', data)
  assert.equal(preview.changes.length, 2)
  assert.ok(!JSON.stringify(await cmd('stackUndoInfo')).includes(bare))
  await remote('update-ref', 'refs/heads/' + chain[2], heads[0])
  await assert.rejects(cmd('stackPush', { ...data, ticket: preview.ticket }), /다른 변경/)
  assert.equal((await remote('rev-parse', chain[1])).trim(), heads[1])
  await remote('update-ref', 'refs/heads/' + chain[2], heads[2])
  const { ticket } = await cmd('stackPushPreview', data)
  await cmd('stackPush', { ...data, ticket })
  await cmd('stackUndo', { backup })
  assert.deepEqual(await tips(), heads)
  for (const i of [1, 2]) assert.equal((await remote('rev-parse', chain[i])).trim(), after[i])
})

test('GitHub device flow spaces requests, isolates profile, cancellation and disconnect', async () => {
  const { deviceFlow, githubEnv } = require('../github-session.cjs')
  const profile = require('node:crypto').randomUUID()
  let time = 0,
    calls = 0
  const responses = [
    { error: 'authorization_pending' },
    { error: 'slow_down' },
    { access_token: 'test-only' },
  ]
  const request = deviceFlow({
    now: () => time,
    post: async (path) => {
      if (path === 'device/code')
        return { user_code: 'DEMO', device_code: 'test-device', expires_in: 900, interval: 5 }
      return responses[calls++]
    },
  })
  const client = 'testclientid'
  assert.deepEqual(await request('begin', profile, client), { code: 'DEMO', delay: 5000 })
  await request('poll', profile)
  assert.equal(calls, 0)
  time = 5000
  await request('poll', profile)
  time = 10000
  assert.equal((await request('poll', profile)).delay, 10000)
  time = 16000
  await request('poll', profile)
  assert.equal(calls, 2)
  time = 20000
  assert.deepEqual(await request('poll', profile), { connected: true })
  assert.equal(githubEnv('gh', profile).GH_TOKEN, 'test-only')
  assert.equal(githubEnv('glab', profile).GH_TOKEN, undefined)
  assert.equal(githubEnv('gh', require('node:crypto').randomUUID()).GH_TOKEN, undefined)
  await request('disconnect', profile)
  assert.equal(githubEnv('gh', profile).GH_TOKEN, undefined)
  await request('begin', profile, client)
  await request('cancel', profile)
  await assert.rejects(request('poll', profile))
})
test('release downloads choose native assets and remove files on checksum mismatch', async (t) => {
  const { artifact, download } = require('../release-download.cjs')
  const tag = 'v0.3.0-rc.6'
  assert.match(artifact(tag, 'darwin', 'arm64'), /mac-arm64.zip$/)
  assert.match(artifact(tag, 'win32', 'x64'), /win-x64.exe$/)
  assert.throws(() => artifact('../not-a-release'))
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'fjord-releases-'))
  t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 4 }))
  const file = artifact(tag),
    data = 'test archive'
  const hash = require('node:crypto').createHash('sha256').update(data).digest('hex')
  const fake = (contents) => async (bin, args) => {
    assert.equal(bin, 'gh')
    assert.ok(args.includes(file))
    const temp = args.at(-1)
    await fs.writeFile(path.join(temp, file), contents)
    await fs.writeFile(path.join(temp, 'SHA256SUMS.txt'), hash + '  ' + file + '\n')
  }
  await assert.rejects(download(folder, tag, '', fake('different')), /체크섬/)
  assert.deepEqual(await fs.readdir(folder), [])
  const target = await download(folder, tag, '', fake(data))
  assert.equal(await fs.readFile(target, 'utf8'), data)
})

test('restack preserves both merge parents and refuses a manual merge amendment', async (t) => {
  const { root, cmd, g, chain, tips } = await stackExample(t)
  await g('switch', '-c', 'side', 'topic/first')
  await fs.writeFile(path.join(root, 'side.txt'), 'side')
  await g('add', 'side.txt')
  await g('commit', '-m', 'side work')
  await g('switch', 'topic/second')
  await g('merge', '--no-ff', '-m', 'combine', 'side')
  await g('switch', 'main')
  const heads = await tips()
  const plan = await cmd('stackPlan', { chain })
  assert.equal(plan.rows[1].merges, 1)
  const { backup } = await cmd('restack', { chain, heads })
  assert.equal((await g('show', '-s', '--format=%s', 'topic/second^1')).trim(), 'second')
  assert.equal((await g('show', '-s', '--format=%s', 'topic/second^2')).trim(), 'side work')
  assert.equal((await g('rev-parse', 'topic/second^2^')).trim(), (await tips())[1])
  assert.equal((await g('show', 'topic/second:side.txt')).trim(), 'side')
  await cmd('stackUndo', { backup })
  assert.deepEqual(await tips(), heads)
  await g('switch', 'topic/second')
  await fs.writeFile(path.join(root, 'side.txt'), 'manual edit')
  await g('commit', '-am', 'combined', '--amend')
  await g('switch', 'main')
  const amended = await tips()
  await assert.rejects(cmd('restack', { chain, heads: amended }), /자동으로 재현/)
  assert.deepEqual(await tips(), amended)
})

test('GitHub directory only queries paginated membership and team routes', () => {
  const { command } = require('../integrations.cjs')
  const route = (kind, org = 'Polar-Little-Lab', team = 'desktop') =>
    command({ op: 'directory', kind, org, team })
  assert.deepEqual(route('orgs'), [
    'gh',
    'api',
    '--hostname',
    'github.com',
    '--paginate',
    '--slurp',
    'user/memberships/orgs?state=active&per_page=100',
  ])
  assert.equal(route('teams').at(-1), 'orgs/Polar-Little-Lab/teams?per_page=100')
  assert.equal(route('members').at(-1), 'orgs/Polar-Little-Lab/teams/desktop/members?per_page=100')
  assert.equal(route('people').at(-1), 'orgs/Polar-Little-Lab/members?per_page=100')
  assert.throws(() => route('members', 'org', '../admin'))
  assert.throws(() => route('teams', '--bad'))
  assert.throws(() => route('delete'))
  const team = { op: 'directory', org: 'org', team: 'test', kind: 'members' }
  assert.equal(
    command({ ...team, role: 'maintainer' }).at(-1),
    'orgs/org/teams/test/members?per_page=100&role=maintainer',
  )
  assert.throws(() => command({ ...team, role: 'admin' }))
  assert.throws(() => command({ ...team, role: 'member&foo=1' }))
})

test('custom conflict sizes, CRLF, empty sides and malformed boundaries', () => {
  const { conflictBlocks, hasMarkers } = require('../ui/graph.js')
  const text = 'intro\r\n<<<< HEAD\r\n|||| base\r\nold\r\n====\r\nright\r\n>>>> topic\r\nend'
  const [block] = conflictBlocks(text, 4)
  assert.equal(block.ours, '')
  assert.equal(block.theirs, 'right\r\n')
  assert.equal(block.base, 'old\r\n')
  assert.equal(text.slice(block.to), 'end')
  assert.equal(conflictBlocks(text).length, 0)
  assert.ok(hasMarkers(text, 4))
  assert.equal(hasMarkers('========\nplain', 7), false)
  assert.equal(
    conflictBlocks('<<<<<<< one\nleft\n=======\nright\n<<<<<<< two\nA\n=======\nB\n>>>>>>> end')[0].ours,
    'A\n',
  )
})
test('explicit stack replay preserves hand-resolved merges and stops on new overlap', async (t) => {
  const { root, cmd, g, chain, tips } = await stackExample(t)
  await g('switch', '-c', 'side', 'topic/first')
  await fs.writeFile(path.join(root, 'two'), 'side')
  await g('add', 'two')
  await g('commit', '-m', 'other side')
  await g('switch', 'topic/second')
  await assert.rejects(g('merge', 'side'))
  await fs.writeFile(path.join(root, 'two'), 'manual combined result')
  await g('add', 'two')
  await g('commit', '-m', 'resolve both sides')
  await g('switch', 'main')
  const heads = await tips()
  const { rows } = await cmd('stackPlan', { chain })
  const preserve = rows.flatMap((r) => r.manual)
  assert.deepEqual(preserve, [heads[2]])
  const { backup } = await cmd('restack', { chain, heads, preserve })
  assert.equal(await g('show', 'topic/second:two'), 'manual combined result')
  assert.equal((await g('show', '-s', '--format=%s', 'topic/second^2')).trim(), 'other side')
  assert.equal((await g('show', '-s', '--format=%s', 'topic/second')).trim(), 'resolve both sides')
  await cmd('stackUndo', { backup })
  assert.deepEqual(await tips(), heads)
  await fs.writeFile(path.join(root, 'two'), 'new conflict')
  await g('add', 'two')
  await g('commit', '-m', 'overlap')
  const latest = await tips()
  await assert.rejects(cmd('restack', { chain, heads: latest, preserve }), /재적용/)
  assert.deepEqual(await tips(), latest)
})

test('history searches literal paths, multiline bodies, author email, date and branch', async (t) => {
  const { cmd, g, root, name } = await setup(t)
  const search = (value, filters = {}) => cmd('fullSearch', { value, filters })
  await g('switch', '-c', 'side')
  await fs.writeFile(path.join(root, name), 'two')
  await g('commit', '-am', 'second', '-m', 'other\n찾을 본문')
  await g('switch', 'main')
  const { results } = await search('찾을', { field: 'message', path: name, author: 'EXAMPLE.ORG' })
  assert.equal(results.length, 1)
  assert.equal(results[0][5], '찾을 본문')
  assert.equal((await search('찾을', { scope: 'current' })).results.length, 0)
  assert.equal((await search('first', { path: '*.txt' })).results.length, 0)
  assert.equal((await search('first', { to: '1999-01-01' })).results.length, 0)
  assert.equal((await search('', { skip: 1 })).results.length, 1)
  await assert.rejects(search('', { from: '2026-02-30' }))
  await assert.rejects(search('', { to: '2025-05-02', from: '2026-05-02' }))
})
test('octopus stack replay checks all parents and preserves order through undo', async (t) => {
  const { root, cmd, g, chain, tips } = await stackExample(t)
  for (const name of ['left', 'right']) {
    await g('switch', '-c', name, 'topic/first')
    await fs.writeFile(path.join(root, name), name)
    await g('add', name)
    await g('commit', '-m', name)
  }
  await g('switch', 'topic/second')
  await g('merge', '--no-ff', '-m', 'combined', 'left', 'right')
  await g('switch', 'main')
  const heads = await tips()
  const { rows } = await cmd('stackPlan', { chain })
  const preserve = rows.flatMap((r) => r.manual)
  assert.equal(preserve.length, 1)
  await assert.rejects(cmd('restack', { chain, heads }), /자동으로 재현/)
  const { backup } = await cmd('restack', { chain, heads, preserve })
  for (const [i, name] of ['second', 'left', 'right'].entries())
    assert.equal((await g('show', '-s', '--format=%s', 'topic/second^' + (i + 1))).trim(), name)
  assert.equal(await g('show', 'topic/second:right'), 'right')
  await cmd('stackUndo', { backup })
  assert.deepEqual(await tips(), heads)
})
for (const keep of ['ours', 'theirs', 'both'])
  test('two-sided rename validates contents and resolves ' + keep, async (t) => {
    const { root, g, cmd, name } = await setup(t)
    await g('switch', '-c', 'other')
    await g('mv', name, 'right.txt')
    await g('commit', '-m', 'right')
    await g('switch', 'main')
    await g('mv', name, 'left.txt')
    await g('commit', '-m', 'left')
    await assert.rejects(g('merge', 'other'))
    const plan = (await cmd('conflictInfo', { name })).rename
    assert.equal(plan.ours, 'left.txt')
    assert.equal(plan.theirs, 'right.txt')
    const resolve = () => cmd('resolveRename', { name: 'left.txt', plan, keep })
    const right = path.join(root, 'right.txt')
    await fs.writeFile(right, 'changed')
    await assert.rejects(resolve(), /수정/)
    await fs.writeFile(right, 'init\n')
    await resolve()
    assert.equal(await g('ls-files', '-u'), '')
    assert.equal((await g('ls-files')).trim(), keep === 'both' ? 'left.txt\nright.txt' : plan[keep])
    await assert.rejects(resolve())
  })

for (const charset of ['utf16le', 'utf16be'])
  for (const prefix of ['', '\ufeff']) {
    test('partial new file and reverse preserve ' + charset + ' BOM=' + !!prefix, async (t) => {
      const { cmd, root, g } = await setup(t)
      const name = 'new file.txt'
      const encode = (s) => require('iconv-lite').encode(prefix + s, charset)
      const file = path.join(root, name)
      const content = encode('alpha\r\n한글\r\n마지막')
      await fs.writeFile(file, content)
      const opts = prefix ? {} : { charset }
      const part = async (flags) => ({
        name,
        index: 0,
        ...flags,
        ...(await cmd('diffText', { name, ...opts, ...flags })),
      })
      const first = await part({ untracked: true })
      assert.ok(first.token)
      await cmd('hunk', { ...first, lines: [0] })
      const index = () => git(root, ['show', ':' + name], '', [0], {}, undefined, true)
      assert.deepEqual(await index(), encode('alpha\r\n'))
      await cmd('hunk', await part({}))
      assert.deepEqual(await index(), content)
      await cmd('hunk', await part({ cached: true }))
      assert.equal(await g('ls-files', '--', name), '')
      assert.deepEqual(await fs.readFile(file), content)
      await cmd('undo')
      assert.deepEqual(await index(), content)
    })
  }

test('edit merge messages with fixed parents and restore via a separate branch', async (t) => {
  const { cmd, g, root } = await setup(t)
  const id = (await g('rev-parse', 'HEAD')).trim()
  for (const name of ['topic', 'main']) {
    if (name === 'topic') await g('switch', '-c', name)
    else await g('switch', 'main')
    await fs.writeFile(path.join(root, name), name)
    await g('add', name)
    await g('commit', '-m', name, '-m', 'body')
  }
  await g('merge', '--no-ff', 'topic', '-m', 'combined')
  const head = (await g('rev-parse', 'HEAD')).trim()
  const plan = await cmd('plan', { id })
  assert.equal(plan.at(-1).parents, 2)
  const branch = plan[0].branch
  const apply = () => cmd('rewrite', { id, head, plan, branch })
  plan[0].action = 'drop'
  await assert.rejects(apply(), /순서/)
  plan[0].action = 'reword'
  plan[0].message = plan[0].original + '\n\nnew'
  plan.at(-1).action = 'reword'
  plan.at(-1).message = '병합 변경'
  await g('switch', '-c', 'another')
  await assert.rejects(apply(), /브랜치/)
  await g('switch', 'main')
  const result = await apply()
  assert.equal((await g('show', '-s', '--format=%s', 'HEAD')).trim(), '병합 변경')
  assert.equal(await g('diff', head, 'HEAD'), '')
  assert.equal((await g('show', '-s', '--format=%P', 'HEAD')).trim().split(' ').length, 2)
  assert.equal((await cmd('historyBackups'))[0][1], head)
  await cmd('recoverHistory', { value: result.backup, id: head, name: 'old' })
  assert.equal((await g('rev-parse', 'old')).trim(), head)
  assert.equal((await g('rev-parse', 'HEAD')).trim(), result.head)
  await assert.rejects(apply())
})
test('pause and resume hooks, refuse stale or colliding targets and trace checkout failures', async (t) => {
  const { root, g, cmd } = await setup(t)
  const name = 'post-checkout',
    value = '#!/bin/sh\nexit 1\n'
  await cmd('hookWrite', { name, value, previous: null })
  const { dir, states } = await cmd('hookList')
  const token = states.find((s) => s.hook === name).token
  const toggle = (enable, hash = token) => cmd('hookToggle', { name, dir, token: hash, enable })
  await assert.rejects(toggle(false, 'stale'))
  await toggle(false)
  await g('switch', '-c', 'side')
  const hook = path.join(dir, name)
  await fs.writeFile(hook, 'replacement')
  await assert.rejects(toggle(true))
  assert.equal(await fs.readFile(hook, 'utf8'), 'replacement')
  await fs.unlink(hook)
  await toggle(true)
  await assert.rejects(cmd('switch', { name: 'main' }))
  const { history } = await cmd('hookList')
  assert.ok(history.some((x) => x.hook === name && x.code === 1 && x.operation === 'switch'))
  assert.equal(await fs.readFile(hook, 'utf8'), value)
})
test('interactive branch rebase validates both branch tips, supports multiline editing and preserves target', async (t) => {
  const { g, cmd, root } = await setup(t)
  await g('branch', 'feature')
  await fs.writeFile(path.join(root, 'base'), 'main')
  await g('add', '.')
  await g('commit', '-m', 'base')
  const id = (await g('rev-parse', 'HEAD')).trim(),
    onto = 'refs/heads/main'
  await g('switch', 'feature')
  await fs.writeFile(path.join(root, 'feature'), 'feature')
  await g('add', '.')
  await g('commit', '-m', 'subject', '-m', '본문\n두 줄')
  const plan = await cmd('plan', { id, onto })
  assert.equal(plan[0].original, 'subject\n\n본문\n두 줄')
  plan[0].action = 'reword'
  plan[0].message = plan[0].original.replace('subject', 'updated')
  const head = plan[0].id,
    apply = () => cmd('rewrite', { id, onto, plan, head, branch: plan[0].branch })
  await g('branch', '-f', 'main', 'HEAD^')
  await assert.rejects(apply(), /대상/)
  await g('branch', '-f', 'main', id)
  await g('switch', '-c', 'same-tip')
  await assert.rejects(apply(), /브랜치/)
  await g('switch', 'feature')
  await apply()
  assert.equal((await g('rev-parse', 'HEAD^')).trim(), id)
  assert.equal((await g('show', '-s', '--format=%B', 'HEAD')).trim(), plan[0].message)
  assert.equal((await g('rev-parse', 'main')).trim(), id)
  assert.equal(await g('show', 'HEAD:base'), 'main')
})
test(
  'Linux watches cover populated moves and release nested handles on removal and close',
  { skip: process.platform !== 'linux' },
  async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fjord-watcher-'))
    t.after(() => fs.rm(dir, { recursive: true, force: true }))
    const root = path.join(dir, 'root'),
      src = path.join(dir, 'source'),
      dest = path.join(root, 'imported')
    await fs.mkdir(root)
    await fs.mkdir(path.join(src, 'b', 'c'), { recursive: true })
    await fs.mkdir(path.join(src, 'node_modules', 'ignored'), { recursive: true })
    await fs.symlink(dir, path.join(src, 'outside'))
    let seen = 0
    const watcher = require('../workspace-watch.cjs')(root, () => seen++)
    t.after(() => watcher.close())
    async function until(check) {
      for (let i = 0; i < 200; i++) {
        if (check()) return
        await new Promise((r) => setTimeout(r, 20))
      }
      assert.ok(check(), 'watcher timeout: ' + watcher.size)
    }
    await until(() => watcher.size === 1)
    await fs.rename(src, dest)
    await until(() => watcher.size === 4)
    seen = 0
    await fs.writeFile(path.join(dest, 'b', 'c', 'nested'), 'changed')
    await until(() => seen > 0)
    await fs.rename(dest, src)
    await until(() => watcher.size === 1)
    watcher.close()
    assert.equal(watcher.size, 0)
  },
)
test('moved lines match swapped blocks by repeated surrounding lines but never join unrelated files', () => {
  const { movedPairs } = require('../ui/align.js')
  const make = (lines, file = 1, group = 1) => lines.map((text, row) => ({ text, row, file, group }))
  const a = ['begin()', 'alpha()', 'end()'],
    b = ['begin()', 'beta()', 'end()']
  const left = make(a.concat(b)),
    right = make(b.concat(a))
  const pairs = movedPairs([left, right])
  assert.equal(pairs.length, 6)
  assert.ok(pairs.every(([x, y]) => x.text === y.text && Math.abs(x.row - y.row) === 3))
  assert.equal(movedPairs([left, make(b.concat(a), 2)]).length, 0)
  assert.equal(movedPairs([left, make(a.concat(b))]).length, 0)
  const repeated = [...make(a), ...make(a, 1, 2)]
  assert.equal(movedPairs([repeated, repeated.map((r) => ({ ...r, row: r.row + 10 }))]).length, 0)
})
test('role change requires matching actor, active membership, explicit user and previous role', async () => {
  const membership = require('../membership.cjs')
  for (const team of ['desktop', undefined]) {
    const calls = []
    let state = 'active'
    const invoke = async (bin, args) => {
      calls.push(args)
      assert.equal(bin, 'gh')
      assert.deepEqual(args.slice(0, 3), ['api', '--hostname', 'github.com'])
      return {
        stdout: JSON.stringify(
          args[3] === 'user'
            ? { login: 'actor' }
            : { state, role: args.includes('PUT') ? args.at(-1).slice(5) : 'member' },
        ),
      }
    }
    const d = { org: 'Northwind', login: 'Polar', team, op: 'membershipRead' }
    assert.deepEqual(await membership('.', d, invoke), { actor: 'actor', role: 'member' })
    Object.assign(d, {
      op: 'membershipChange',
      role: team ? 'maintainer' : 'admin',
      actor: 'actor',
      previous: 'member',
      confirmed: 'Polar',
    })
    for (const delta of [
      { actor: 'changed' },
      { confirmed: '' },
      { login: 'actor' },
      { org: '../unsafe' },
      { previous: 'admin' },
      { team: '../one' },
      { role: team ? 'admin' : 'maintainer' },
    ])
      await assert.rejects(membership('.', { ...d, ...delta }, invoke))
    state = 'pending'
    await assert.rejects(membership('.', d, invoke))
    assert.equal(calls.filter((c) => c.includes('PUT')).length, 0)
    state = 'active'
    assert.equal((await membership('.', d, invoke)).role, d.role)
    assert.deepEqual(calls.at(-1).slice(3), [
      'orgs/Northwind' + (team ? '/teams/' + team : '') + '/memberships/Polar',
      '--method',
      'PUT',
      '-f',
      'role=' + d.role,
    ])
  }
})
