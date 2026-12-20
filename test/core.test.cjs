const test = require('node:test'),
  assert = require('node:assert/strict')
const { git, state, run } = require('../engine.cjs'),
  layout = require('../ui/graph.js')
const { start } = require('../server.cjs')
const fs = require('node:fs/promises'),
  path = require('node:path'),
  os = require('node:os')
async function example(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fjord-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true, maxRetries: 4 }))
  const root = path.join(dir, '예제 repo')
  await git(dir, ['init', '-b', 'main', root])
  const g = (...args) => git(root, args),
    cmd = (op, data) => run(root, { op, ...data })
  await g('config', 'user.name', 'Polar')
  await g('config', 'user.email', 'test@example.org')
  const name = '파일 one.txt',
    write = (text) => fs.writeFile(path.join(root, name), text)
  const initial = Array.from({ length: 30 }, (_, i) => 'line' + i + '\n').join('')
  const first = async () => {
    await write(initial)
    await cmd('stage', { name })
    await cmd('commit', { value: 'first' })
  }
  return { root, dir, g, cmd, write, name, initial, first }
}
test('empty and unborn branch', async (t) => {
  const { root, cmd, write, name } = await example(t)
  assert.equal((await state(root)).log.length, 0)
  await write('text')
  assert.match(await cmd('diff', { name, untracked: true }), /\+text/)
  await cmd('stage', { name })
  await cmd('unstage', { name })
  assert.equal((await state(root)).changes[0].x, '?')
})
test('partial commit and push preserve unrelated edits', async (t) => {
  const { cmd, first, write, name, initial, g, dir } = await example(t)
  await first()
  const part = initial.replace('line0', 'changed')
  await write(part.replace('line29', 'last'))
  const source = await cmd('diff', { name })
  await cmd('hunk', { source, name, index: 0 })
  await assert.rejects(cmd('hunk', { source, name, index: 0 }))
  await cmd('commit', { value: 'partial' })
  const remote = path.join(dir, 'remote.git')
  await git(dir, ['init', '--bare', remote])
  await cmd('remote', { name: 'origin', value: remote })
  await cmd('push', { name: 'origin' })
  assert.equal(await git(remote, ['show', 'main:' + name]), part)
  assert.match(await g('diff'), /\+last/)
  await cmd('fetch')
  await cmd('pull', { mode: 'ff-only' })
})
test('stage and reverse one hunk', async (t) => {
  const { cmd, first, write, name, g } = await example(t)
  await first()
  await write('new')
  await cmd('stage', { all: true })
  await cmd('hunk', { name, source: await cmd('diff', { name, cached: true }), cached: true, index: 0 })
  assert.equal(await g('diff', '--cached'), '')
})
test('branch, tag, stash, worktree', async (t) => {
  const { cmd, first, write, dir, root, g } = await example(t)
  await first()
  const id = (await state(root)).head
  await cmd('tag', { id, name: 'v1' })
  await cmd('branch', { name: 'topic', id })
  await write('keep')
  await cmd('stash', { value: 'hold' })
  const expected = (await state(root)).stash[0][2]
  await write('newer')
  await cmd('stash', { value: 'other' })
  const snapshot = await state(root)
  assert.ok(snapshot.log.some((c) => c.id === expected))
  await assert.rejects(cmd('stored', { mode: 'drop', name: 'stash@{0}', expected }), /순서/)
  await cmd('stored', { mode: 'drop', name: 'stash@{0}', expected: snapshot.stash[0][2] })
  await cmd('stored', { mode: 'pop', name: 'stash@{0}' })
  assert.match(await g('diff'), /keep/)
  const name = path.join(dir, 'tree')
  await cmd('tree', { mode: 'add', name, value: 'main' })
  assert.equal((await state(root)).trees.length, 2)
  for (const mode of ['lock', 'unlock', 'remove']) await cmd('tree', { mode, name })
})
test('merge lanes include two edges and never target a negative lane', () => {
  const lanes = layout([
    { id: 'd', parents: ['b', 'c'] },
    { id: 'c', parents: ['a'] },
    { id: 'b', parents: ['a'] },
    { id: 'a', parents: [] },
  ])
  assert.equal(lanes[0].edges.length, 2)
  assert(lanes.every((l) => l.edges.every(([i, j]) => i >= 0 && j >= 0)))
})
test('conflict resolution and inspected commit', async (t) => {
  const { cmd, first, write, root, name } = await example(t)
  await first()
  await cmd('branch', { name: 'topic' })
  for (const v of ['topic', 'main']) {
    await cmd('switch', { name: v })
    await write(v)
    await cmd('stage', { name })
    await cmd('commit', { value: v })
  }
  await assert.rejects(cmd('merge', { name: 'topic' }))
  assert.equal((await state(root)).progress, 'merge')
  await cmd('resolve', { name, mode: 'theirs' })
  await cmd('progress', { name: 'merge', mode: 'continue' })
  const id = (await state(root)).head
  assert((await cmd('details', { id })).files.includes(name))
})
test('reject invalid paths and option injection', async (t) => {
  const { cmd } = await example(t)
  for (const name of ['../outside', '.git/config', '/tmp/config'])
    await assert.rejects(cmd('stage', { name }))
  await assert.rejects(cmd('switch', { name: '--orphan' }))
})
test('HTTP requires token and same origin, opens repository', async (t) => {
  const { root } = await example(t),
    { server, origin } = await start()
  t.after(() => server.close())
  const html = await (await fetch(origin)).text()
  const token = html.match(/name="token"\s+content="([^"]+)/)[1]
  const post = (o, k) =>
    fetch(origin + '/api', {
      method: 'POST',
      headers: { origin: o, 'X-Key': k },
      body: JSON.stringify({ op: 'open', root }),
    })
  assert.equal((await post(origin, 'bad')).status, 400)
  assert.equal((await post('https://invalid.example', token)).status, 400)
  assert.equal((await (await post(origin, token)).json()).result.branch, 'main')
})
test('one line in a hunk can be staged and unstaged independently', async (t) => {
  const { cmd, first, write, name, g, initial } = await example(t)
  await first()
  await write('start\nsecond\n' + initial)
  const source = await cmd('diff', { name })
  await cmd('hunk', { name, index: 0, source, lines: [1] })
  assert.equal(await g('show', ':' + name), 'second\n' + initial)
  await cmd('hunk', {
    name,
    index: 0,
    cached: true,
    source: await cmd('diff', { name, cached: true }),
    lines: [0],
  })
  assert.equal(await g('show', ':' + name), initial)
})
test('rebase validates an ordered plan and preserves the old tip', async (t) => {
  const { first, cmd, g } = await example(t)
  await first()
  const id = (await g('rev-parse', 'HEAD')).trim()
  for (const m of ['A', 'B', 'C']) await g('commit', '--allow-empty', '-m', m)
  const plan = await cmd('plan', { id }),
    head = plan[2].id
  plan[1].action = 'drop'
  await cmd('rewrite', { id, plan: [plan[2], plan[1], plan[0]], head })
  assert.equal((await g('log', '--format=%s')).trim(), 'A\nC\nfirst')
  assert.equal((await g('for-each-ref', '--format=%(objectname)', 'refs/fjord')).trim(), head)
})
test('hosting commands only allow read-only resources and numeric IDs', () => {
  const { command } = require('../hosting.cjs')
  assert.equal(command('github', 'reviews')[1][0], 'pr')
  assert.equal(command('gitlab', 'reviews', 5)[1][0], 'mr')
  assert.throws(() => command('github', 'issues', '--help'))
  assert.throws(() => command('github', 'delete'))
})
test('undo and redo keep the index and stop after external edits', async (t) => {
  const { cmd, first, write, name, g } = await example(t)
  await first()
  await write('v2')
  await cmd('stage', { name })
  await cmd('commit', { value: 'second' })
  const tip = await g('rev-parse', 'HEAD')
  await cmd('undo')
  assert.equal(await g('show', ':' + name), 'v2')
  await cmd('redo')
  assert.equal(await g('rev-parse', 'HEAD'), tip)
  await write('v3')
  await assert.rejects(cmd('undo'))
})
test('multi-step history crosses staging and commit boundaries without modifying files', async (t) => {
  const { cmd, first, g, write, name, root, initial } = await example(t)
  await first()
  const start = await g('rev-parse', 'HEAD')
  for (const value of ['two', 'three']) {
    await write(value)
    await cmd('stage', { name })
    await cmd('commit', { value })
  }
  const tip = await g('rev-parse', 'HEAD')
  for (const kind of ['commit', 'index', 'commit', 'index']) {
    assert.equal(await cmd('undoKind', { mode: 'undo' }), kind)
    await cmd('undo')
    assert.equal(await fs.readFile(path.join(root, name), 'utf8'), 'three')
  }
  assert.equal(await g('rev-parse', 'HEAD'), start)
  assert.equal(await g('show', ':' + name), initial)
  await assert.rejects(cmd('undo'))
  for (const kind of ['index', 'commit', 'index', 'commit']) {
    assert.equal(await cmd('undoKind', { mode: 'redo' }), kind)
    await cmd('redo')
  }
  assert.equal(await g('rev-parse', 'HEAD'), tip)
  assert.equal(await g('status', '--porcelain'), '')
  await cmd('undo')
  await write('instead')
  await cmd('stage', { name })
  await assert.rejects(cmd('redo'))
  await g('reset', '--', name)
  await assert.rejects(cmd('undo'))
})
test('undo refuses remote commits and merge commits', async (t) => {
  const { cmd, first, g, write, name } = await example(t)
  await first()
  await write('remote')
  await cmd('stage', { name })
  await cmd('commit', { value: 'remote' })
  await g('update-ref', 'refs/remotes/origin/main', 'HEAD')
  await assert.rejects(cmd('undo'), /원격/)
  await g('switch', '-c', 'other')
  await g('commit', '--allow-empty', '-m', 'feature')
  await g('switch', 'main')
  await g('merge', '--no-ff', '--no-commit', 'other')
  await cmd('commit', { value: 'merge' })
  await assert.rejects(cmd('undo'))
})
test('watch detects new edits and staged revisions without status changes', async (t) => {
  const { cmd, first, write, name } = await example(t)
  await first()
  await write('edit')
  const a = await cmd('snapshot')
  await write('second edit')
  assert.notEqual(await cmd('snapshot'), a)
  await cmd('stage', { name })
  const b = await cmd('snapshot')
  await write('third edit')
  await cmd('stage', { name })
  assert.notEqual(await cmd('snapshot'), b)
})
test('shallow clones can deepen, fetch full history and show tracking divergence', async (t) => {
  const { root, dir, first, g } = await example(t)
  await first()
  for (let i = 0; i < 3; i++) await g('commit', '--allow-empty', '-m', 'next')
  const target = path.join(dir, 'clone')
  await git(dir, ['clone', '--depth=1', require('node:url').pathToFileURL(root).href, target])
  const fetch = (mode, depth, name = 'origin') => run(target, { op: 'fetch', mode, depth, name })
  assert.equal((await state(target)).shallow, true)
  await assert.rejects(fetch('deepen', 0))
  await assert.rejects(fetch('unshallow', null, '--all'))
  await fetch('deepen', 1)
  assert.equal((await state(target)).log.length, 2)
  await fetch('unshallow')
  assert.equal((await state(target)).shallow, false)
  assert.equal((await state(target)).log.length, 4)
  await g('commit', '--allow-empty', '-m', 'remote')
  await git(target, [
    '-c',
    'user.name=test',
    '-c',
    'user.email=test@example.org',
    'commit',
    '--allow-empty',
    '-m',
    'local',
  ])
  await fetch()
  const st = await state(target)
  assert.deepEqual([st.ahead, st.behind], [1, 1])
})
test('switchRef tracks remotes and refuses stale HEAD and conflicting edits', async (t) => {
  const { first, cmd, g, root, write, name, initial } = await example(t)
  await first()
  const head = (await state(root)).head
  await g('switch', '-c', 'local')
  await write('other')
  await g('commit', '-am', 'other')
  await g('switch', 'main')
  await write('pending')
  await assert.rejects(cmd('switchRef', { name: 'local', branch: 'main', expected: head }))
  assert.equal(await fs.readFile(path.join(root, name), 'utf8'), 'pending')
  await write(initial)
  await g('remote', 'add', 'origin', root)
  await g('update-ref', 'refs/remotes/origin/topic', 'local')
  await cmd('switchRef', {
    name: 'topic',
    branch: 'main',
    expected: head,
    remote: 'refs/remotes/origin/topic',
  })
  const result = await state(root)
  assert.equal(result.branch, 'topic')
  assert.equal(result.refs.find((r) => r.name === 'topic').upstream, 'refs/remotes/origin/topic')
  await assert.rejects(cmd('switchRef', { name: 'main', branch: 'main', expected: head }))
  await cmd('switchRef', { name: 'main', branch: 'topic', expected: result.head })
  assert.equal((await state(root)).head, head)
})

test('batch staging respects literal names, rejects stale and hidden paths, and supports one undo', async (t) => {
  const { root, cmd, g, first, write, name } = await example(t)
  await first()
  await write('edited')
  const odd = '-[초안] a.md'
  for (const pathName of [odd, 'other.md']) await fs.writeFile(path.join(root, pathName), 'new')
  const names = [odd, name]
  const snapshot = await cmd('snapshot')
  for (const bad of [[], ['.'], ['..'], ['not-shown'], ['other.md\0' + name]])
    await assert.rejects(cmd('stageFiles', { names: bad, snapshot }))
  await cmd('stageFiles', { names, snapshot })
  const staged = async () =>
    (await g('diff', '--cached', '--name-only', '-z')).split('\0').filter(Boolean).sort()
  assert.deepEqual(await staged(), names.sort())
  await assert.rejects(cmd('unstageFiles', { names, snapshot }))
  await cmd('undo')
  assert.deepEqual(await staged(), [])
  await cmd('redo')
  await cmd('unstageFiles', { names, snapshot: await cmd('snapshot') })
  assert.deepEqual(await staged(), [])
  assert.equal(await fs.readFile(path.join(root, name), 'utf8'), 'edited')
})
test('ignore by extension or directory keeps git patterns literal', async (t) => {
  const { root, cmd, g } = await example(t)
  await cmd('ignore', { name: 'cache[1]/x.log', mode: 'folder' })
  await cmd('ignore', { name: 'docs/z.tmp', mode: 'extension' })
  await cmd('ignore', { name: 'docs/z.tmp', mode: 'extension' })
  await assert.rejects(cmd('ignore', { name: 'x', mode: 'folder' }))
  assert.equal(await fs.readFile(path.join(root, '.gitignore'), 'utf8'), '/cache\\[1\\]/\n*.tmp\n')
  await fs.writeFile(path.join(root, 'z.tmp'), 'temp')
  assert.ok(!(await state(root)).changes.some((f) => f.name === 'z.tmp'))
})

test('selection patch and stash leave unrelated files alone', async (t) => {
  const { root, first, write, cmd, g, name } = await example(t)
  await first()
  await write('patch only\n')
  await fs.writeFile(path.join(root, 'untouched.md'), 'keep')
  const snapshot = await cmd('snapshot')
  const bytes = await cmd('selectionPatch', { names: [name], snapshot })
  assert.match(Buffer.from(bytes, 'base64').toString(), /\+patch only/)
  await assert.rejects(cmd('selectionPatch', { names: [name, 'untouched.md'], snapshot }))
  await fs.writeFile(path.join(root, 'other.txt'), 'save')
  await cmd('stashFilesSelected', {
    names: [name, 'other.txt'],
    snapshot: await cmd('snapshot'),
    value: 'only selected',
  })
  assert.deepEqual(
    (await state(root)).changes.map((f) => f.name),
    ['untouched.md'],
  )
  assert.match(await g('stash', 'list'), /only selected/)
  await g('stash', 'pop')
  assert.equal(await fs.readFile(path.join(root, 'other.txt'), 'utf8'), 'save')
})
