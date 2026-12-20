const test = require('node:test'),
  assert = require('node:assert/strict')
const fs = require('node:fs/promises'),
  os = require('node:os'),
  path = require('node:path')
const { git, run, state } = require('../engine.cjs')
async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fjord-check-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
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
  await cmd('resolved', { name, previous: versions.work, value: 'final\n' })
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
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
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
