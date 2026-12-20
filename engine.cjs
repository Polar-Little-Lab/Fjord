'use strict'
const { spawn } = require('node:child_process')
const fs = require('node:fs/promises'),
  path = require('node:path')
const rewrites = new Map()
function git(cwd, args, input = '', ok = [0], env = {}, job) {
  return new Promise((resolve, reject) => {
    const p = spawn('git', ['--no-pager', '--literal-pathspecs', ...args], {
      cwd,
      windowsHide: true,
      detached: !!job && process.platform !== 'win32',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C', ...env },
    })
    if (job) {
      job.cancel = () => {
        job.cancelled = true
        if (!p.pid || p.exitCode !== null) return
        if (process.platform === 'win32')
          spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }).on('error', () =>
            p.kill(),
          )
        else
          try {
            process.kill(-p.pid, 'SIGTERM')
          } catch {
            p.kill()
          }
      }
      if (job.cancelled) job.cancel()
      p.stderr.on('data', (data) => {
        const line = data
          .toString()
          .replace(/(https?:\/\/)[^/\s]*@/g, '$1***@')
          .trim()
          .split(/[\r\n]/)
          .at(-1)
        if (line) job.message = line.slice(0, 220)
      })
    }
    let out = [],
      err = [],
      len = 0
    const timer = setTimeout(() => (job ? job.cancel() : p.kill()), job ? 1800000 : 120000)
    p.on('error', reject)
    for (const [stream, buff] of [
      [p.stdout, out],
      [p.stderr, err],
    ])
      stream.on('data', (c) => {
        len += c.length
        if (len > 32 * 1024 * 1024) p.kill()
        else buff.push(c)
      })
    p.stdin.on('error', () => {})
    p.stdin.end(input)
    p.on('close', (code) => {
      clearTimeout(timer)
      const msg = Buffer.concat(err)
        .toString()
        .replace(/(https?:\/\/)[^/\s]*@/g, '$1***@')
      if (job?.cancelled) return reject(Error('작업을 중단했습니다. 로컬 및 원격 상태를 확인하세요.'))
      if (!ok.includes(code) || len > 32 * 1024 * 1024)
        return reject(Error(msg || 'Git 작업이 시간 또는 출력 한도를 초과했습니다.'))
      resolve(Buffer.concat(out).toString())
    })
  })
}
function check(condition, message = '올바르지 않은 요청입니다.') {
  if (!condition) throw Error(message)
}
function ref(s) {
  check(typeof s === 'string' && /^[^\s-][^\s\0]*$/u.test(s), '참조 이름을 확인하세요.')
  return s
}
function hash(s) {
  check(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(s))
  return s
}
function file(s) {
  check(
    typeof s === 'string' &&
      s &&
      !path.isAbsolute(s) &&
      !s.split(/[\\/]/).some((x) => ['..', '.git', ''].includes(x.toLowerCase())),
  )
  return s
}
const list = (s) => s.trimEnd().split('\n').filter(Boolean)
const split = (s) => s.split('\0').filter(Boolean)
async function state(root, limit = 400) {
  const g = (...args) => git(root, args)
  const head = (await git(root, ['rev-parse', '-q', '--verify', 'HEAD'], '', [0, 1])).trim()
  const [branch, refs, raw, log, stash, trees, remotes, upstream, modules, undo, dir] = await Promise.all([
    git(root, ['symbolic-ref', '-q', '--short', 'HEAD'], '', [0, 1]),
    g(
      'for-each-ref',
      '--format=%(refname)%00%(objectname)%00%(*objectname)',
      'refs/heads',
      'refs/remotes',
      'refs/tags',
    ),
    g('status', '--porcelain=v1', '--no-renames', '-z', '-uall'),
    g(
      'log',
      '--all',
      ...(head ? ['HEAD'] : []),
      '--topo-order',
      '--max-count=' + Math.min(30000, Number(limit) || 400),
      '--format=%H%x00%P%x00%an%x00%at%x00%s',
    ),
    g('stash', 'list', '--format=%gd%x00%gs'),
    g('worktree', 'list', '--porcelain'),
    g('remote'),
    g('status', '-sb', '-uno', '--porcelain=v1'),
    g('ls-files', '--stage').then((s) =>
      list(s)
        .filter((l) => l.startsWith('160000 '))
        .map((l) => l.split('\t')[1]),
    ),
    head ? g('reflog', '-50', '--format=%H%x00%gs') : '',
    g('rev-parse', '--absolute-git-dir'),
  ])
  const progress = []
  for (const [marker, operation] of Object.entries({
    'rebase-merge': 'rebase',
    'rebase-apply': 'rebase',
    MERGE_HEAD: 'merge',
    CHERRY_PICK_HEAD: 'cherry-pick',
    REVERT_HEAD: 'revert',
  })) {
    if (await fs.stat(path.join(dir.trimEnd(), marker)).catch(() => false)) progress.push(operation)
  }
  return {
    root,
    name: path.basename(root),
    head,
    branch: branch.trim() || head.slice(0, 8),
    progress: progress[0],
    upstream: list(upstream)[0]?.slice(3),
    remotes: list(remotes),
    modules,
    refs: list(refs).map((l) => {
      let [full, id, peeled] = l.split('\0')
      return { type: full.split('/')[1], name: full.split('/').slice(2).join('/'), id: peeled || id }
    }),
    changes: split(raw).map((l) => ({
      x: l[0],
      y: l[1],
      name: l.slice(3),
      conflict: /^(DD|AU|UD|UA|DU|AA|UU)$/.test(l.slice(0, 2)),
    })),
    log: list(log).map((l) => {
      let [id, parents, author, time, title] = l.split('\0')
      return { id, parents: parents.split(' ').filter(Boolean), author, time: +time, title }
    }),
    stash: list(stash).map((l) => l.split('\0')),
    undo: list(undo).map((l) => l.split('\0')),
    trees: trees
      .split('\n\n')
      .filter(Boolean)
      .map((l) => ({
        path: l.split('\n')[0].slice(9),
        branch: l.match(/branch refs\/heads\/(.*)/)?.[1],
        locked: l.includes('\nlocked'),
      })),
  }
}
async function run(root, d, job) {
  const network = (...args) =>
    require('./operations.cjs').trace(root, args[0], (env) => git(root, args, '', [0], env, job))
  const { op, name: n, value: v, id, mode } = d,
    g = (...args) => git(root, args)
  const diff = async () =>
    d.untracked
      ? git(
          root,
          ['diff', '--no-index', '--no-color', '--no-ext-diff', '--no-textconv', '--', '/dev/null', file(n)],
          '',
          [0, 1],
        )
      : g(
          'diff',
          '--no-ext-diff',
          '--no-textconv',
          '--no-color',
          ...(d.cached ? ['--cached'] : []),
          '--',
          file(n),
        )
  switch (op) {
    case 'plan':
    case 'rewrite': {
      const base = hash(id)
      await g('merge-base', '--is-ancestor', base, 'HEAD')
      const commits = list(await g('log', '--reverse', '--format=%H%x00%P%x00%s', base + '..HEAD')).map(
        (l) => {
          const [id, parents, title] = l.split('\0')
          check(!parents.includes(' '), '병합 커밋이 포함된 이력은 편집할 수 없습니다.')
          return { id, title, action: 'pick' }
        },
      )
      check(commits.length && commits.length <= 200, 'HEAD 이전의 1~200개 커밋을 선택하세요.')
      if (op === 'plan') return commits
      check(!(await g('status', '--porcelain')), '변경을 먼저 커밋하거나 보관하세요.')
      const ids = new Set(commits.map((c) => c.id))
      check(d.plan.length === ids.size)
      const plan = d.plan.map((c) => {
        check(ids.delete(c.id) && ['pick', 'reword', 'drop', 'squash', 'fixup'].includes(c.action))
        if (c.action === 'reword') check(c.message?.trim(), '새 메시지를 입력하세요.')
        return { id: c.id, action: c.action, ...(c.action === 'reword' ? { message: c.message } : {}) }
      })
      check(
        ['pick', 'reword'].includes(plan.find((c) => c.action !== 'drop')?.action),
        '첫 번째로 남길 커밋은 유지해야 합니다.',
      )
      check(
        !plan.some((c) => c.action === 'reword') || !plan.some((c) => ['squash', 'fixup'].includes(c.action)),
        '메시지 수정과 합치기는 따로 실행하세요.',
      )
      const head = commits.at(-1).id
      check(head === d.head, 'HEAD가 변경됐습니다.')
      await g('update-ref', 'refs/fjord/backups/' + Date.now(), head)
      const quote = (str) => "'" + str.replaceAll('\\', '/').replaceAll("'", "'\\''") + "'"
      const editor =
        quote(process.execPath) +
        ' ' +
        quote(path.join(__dirname.replace(/app\.asar$/, 'app.asar.unpacked'), 'sequence.cjs'))
      const env = {
        GIT_SEQUENCE_EDITOR: editor,
        GIT_EDITOR: plan.some((c) => c.action === 'reword') ? editor + ' --message' : 'true',
        FJORD_SEQUENCE: JSON.stringify(plan),
        ELECTRON_RUN_AS_NODE: '1',
      }
      rewrites.delete(root)
      try {
        return await git(
          root,
          [
            '-c',
            'rebase.autosquash=false',
            '-c',
            'rebase.updateRefs=false',
            'rebase',
            '--interactive',
            '--no-autostash',
            base,
          ],
          '',
          [0],
          env,
        )
      } catch (e) {
        if ((await g('rev-parse', '--verify', 'ORIG_HEAD').catch(() => '')).trim() === head)
          rewrites.set(root, { env, head })
        throw e
      }
    }
    case 'account':
    case 'stacks':
    case 'changeBase':
    case 'updates':
    case 'organizations':
      return require('./integrations.cjs').execute(root, d)
    case 'publish':
      return require('./hosting.cjs').publish(root, d)
    case 'highlight':
      return require('./highlight.cjs')(d)
    case 'hosting':
      return require('./hosting.cjs').hosting(root, d)
    case 'state':
      return state(root, d.limit)
    case 'details':
      return {
        body: await g('show', '-s', '--format=%B', hash(id)),
        files: split(
          await g(
            'diff-tree',
            '--root',
            '--no-commit-id',
            '-r',
            '--first-parent',
            '-m',
            '--name-only',
            '-z',
            id,
          ),
        ).filter((v, i, a) => a.indexOf(v) === i),
      }
    case 'diff':
      return id
        ? g('show', '--first-parent', '--no-ext-diff', '--no-textconv', '--format=', hash(id), '--', file(n))
        : diff()
    case 'compare':
      return g('diff', '--no-ext-diff', '--no-textconv', hash(id), ...(v ? [hash(v)] : []), '--')
    case 'blame':
      return g('blame', '--date=short', ...(id ? [hash(id)] : []), '--', file(n))
    case 'history':
      return g('log', '--follow', '--format=%h  %ad  %an  %s', '--date=short', '--', file(n))
    case 'undoKind':
      return require('./undo.cjs').describe(root)
    case 'stage':
      return require('./undo.cjs').indexChange(root, g, () => g('add', '-A', '--', d.all ? '.' : file(n)))
    case 'unstage':
      return require('./undo.cjs').indexChange(root, g, () => g('reset', '-q', '--', d.all ? '.' : file(n)))
    case 'hunk': {
      check(!d.untracked || !d.cached)
      const source = await diff()
      check(source === d.source, '파일이 변경됐습니다. 다시 열어 주세요.')
      const patch = require('./patch.cjs')(source, d.index, d.lines, d.cached)

      return require('./undo.cjs').indexChange(root, g, () =>
        git(root, ['apply', '--cached', ...(d.cached ? ['--reverse'] : []), '-'], patch),
      )
    }
    case 'undo':
    case 'redo':
      return require('./undo.cjs').move(root, g, op === 'redo')
    case 'commit': {
      check(v?.trim(), '커밋 메시지를 입력하세요.')
      const before = await g('rev-parse', '--verify', 'HEAD').catch(() => '')
      const result = await require('./operations.cjs').trace(root, 'commit', (env) =>
        git(root, ['commit', ...(d.amend ? ['--amend'] : []), '-m', v], '', [0], env),
      )
      if (before && !d.amend)
        await require('./undo.cjs')
          .record(root, g, before.trim())
          .catch(() => {})
      return result
    }
    case 'switch':
      return g('switch', ref(n))
    case 'checkout':
      return g('switch', '--detach', hash(id))
    case 'branch':
      return g('switch', '-c', ref(n), ...(id ? [hash(id)] : []))
    case 'rename':
      return g('branch', '-m', ref(n), ref(v))
    case 'deleteBranch':
      return g('branch', '-d', ref(n))
    case 'ignore': {
      const name = file(n)
      check(!/[\r\n]/.test(name))
      const target = path.join(root, '.gitignore')
      const stat = await fs.lstat(target).catch((e) => {
        if (e.code !== 'ENOENT') throw e
      })
      check(!stat || stat.isFile(), '일반 .gitignore 파일만 수정할 수 있습니다.')
      const pattern = '/' + name.replace(/[\\*?\[\] ]/g, (c) => '\\' + c)
      await fs.appendFile(target, '\n' + pattern + '\n')
      if (d.remove) await g('rm', '--cached', '--', name)
      return true
    }
    case 'restore':
      return g('restore', '--source=' + hash(id), '--worktree', '--', file(n))
    case 'tag':
      return g('tag', ...(v ? ['-a', '-m', v] : []), ref(n), hash(id))
    case 'deleteTag':
      return g('tag', '-d', ref(n))
    case 'merge':
      return g('merge', '--no-edit', ref(n))
    case 'rebase':
      return g('rebase', ref(n))
    case 'cherry':
      return g('cherry-pick', hash(id))
    case 'revert':
      return g('revert', '--no-edit', hash(id))
    case 'reset':
      check(['soft', 'mixed', 'hard'].includes(mode))
      return g('reset', '--' + mode, hash(id))
    case 'resolve':
      check(['ours', 'theirs'].includes(mode))
      await g('checkout', '--' + mode, '--', file(n))
      return g('add', '--', n)
    case 'progress':
      check(['merge', 'rebase', 'cherry-pick', 'revert'].includes(n) && ['continue', 'abort'].includes(mode))
      if (n === 'rebase' && rewrites.has(root)) {
        const { env, head } = rewrites.get(root)
        const original = path.resolve(
          root,
          (await g('rev-parse', '--git-path', 'rebase-merge/orig-head')).trim(),
        )
        if (mode === 'continue' && (await fs.readFile(original, 'utf8').catch(() => '')).trim() === head) {
          const result = await git(root, ['rebase', '--continue'], '', [0], env)
          rewrites.delete(root)
          return result
        }
        rewrites.delete(root)
      }
      return g('-c', 'core.editor=true', n, '--' + mode)
    case 'fetch':
      return network('fetch', '--progress', '--all', '--prune')
    case 'pull':
      check(['ff-only', 'rebase', 'no-rebase'].includes(mode))
      return network('pull', '--progress', '--no-edit', '--' + mode)
    case 'push':
      return n ? network('push', '--progress', '-u', ref(n), 'HEAD') : network('push', '--progress')
    case 'pushTag':
      return network('push', '--progress', ref(v), 'refs/tags/' + ref(n))
    case 'remote':
      check(/^(https:\/\/|ssh:\/\/|git@|\/|[A-Za-z]:[\\/])/.test(v))
      return g('remote', 'add', ref(n), v)
    case 'stash':
      return g('stash', 'push', '-u', ...(v ? ['-m', v] : []), ...(n ? ['--', file(n)] : []))
    case 'stored':
      check(['apply', 'pop', 'drop', 'show'].includes(mode) && /^stash@\{\d+\}$/.test(n))
      return g('stash', mode, ...(mode === 'show' ? ['-p'] : []), n)
    case 'tree':
      check(['add', 'lock', 'unlock', 'remove'].includes(mode))
      return g('worktree', mode, '--', n, ...(mode === 'add' ? [ref(v)] : []))
    case 'submodule':
      return network('submodule', 'update', '--init', '--progress', '--', file(n))
    case 'lfs':
      check(['ls-files', 'track', 'pull', 'install'].includes(mode))
      return network(
        'lfs',
        mode,
        ...(mode === 'track' ? ['--', file(n)] : mode === 'install' ? ['--local'] : []),
      )
    case 'config':
      check(['user.name', 'user.email', 'commit.gpgsign', 'user.signingkey'].includes(n))
      return g('config', '--local', n, v)
    default:
      return require('./tools.cjs')(root, d, { g, git, check, ref, file, hash, list, split })
  }
}
module.exports = { git, state, run }
