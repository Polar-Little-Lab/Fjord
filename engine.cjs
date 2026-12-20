'use strict'
const { spawn } = require('node:child_process')
const fs = require('node:fs/promises'),
  path = require('node:path')
const reword = require('./reword.cjs')
function git(cwd, args, input = '', ok = [0], env = {}, job, rawOutput = false) {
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
      resolve(rawOutput ? Buffer.concat(out) : Buffer.concat(out).toString())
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
function readRefs(g) {
  return g(
    'for-each-ref',
    '--format=%(refname)%00%(objectname)%00%(*objectname)%00%(upstream)%00%(symref)',
    'refs/heads',
    'refs/remotes',
    'refs/tags',
  )
}
function readChanges(g) {
  return g('status', '--porcelain=v1', '--no-renames', '-z', '-uall')
}
function fingerprint(...parts) {
  return require('node:crypto').createHash('sha256').update(JSON.stringify(parts)).digest('hex')
}
async function workspaceStamp(root, refs, raw, trees) {
  // Include index blob IDs and worktree metadata even when porcelain flags stay unchanged.
  const paths = split(raw)
    .filter((line) => line[1] !== ' ')
    .map((line) => line.slice(3))
  const stamps = []
  for (let i = 0; i < paths.length; i += 32) {
    stamps.push(
      ...(await Promise.all(
        paths.slice(i, i + 32).map(async (name) => {
          const st = await fs.lstat(path.join(root, name), { bigint: true }).catch(() => null)
          return st ? [String(st.size), String(st.mtimeNs), String(st.ctimeNs)] : null
        }),
      )),
    )
  }
  const index = raw
    ? await git(root, ['diff', '--cached', '--raw', '--no-abbrev', '--no-renames', '-z', '--'])
    : ''
  return fingerprint(refs, raw, trees, stamps, index)
}
async function state(root, limit = 400) {
  const g = (...args) => git(root, args)
  const head = (await git(root, ['rev-parse', '-q', '--verify', 'HEAD'], '', [0, 1])).trim()
  const stashes = g('stash', 'list', '--format=%gd%x00%gs%x00%H')
  const [branch, refs, raw, log, stash, trees, remotes, upstream, modules, undo, dir, shallow] =
    await Promise.all([
      git(root, ['symbolic-ref', '-q', '--short', 'HEAD'], '', [0, 1]),
      readRefs(g),
      readChanges(g),
      stashes.then((entries) =>
        git(
          root,
          [
            'log',
            '--stdin',
            '--exclude=refs/fjord/backups/*',
            '--all',
            ...(head ? ['HEAD'] : []),
            '--topo-order',
            '--max-count=' + Math.min(30000, Number(limit) || 400),
            '--format=%H%x00%P%x00%an%x00%at%x00%s',
          ],
          list(entries)
            .map((line) => hash(line.split('\0')[2]) + '\n')
            .join(''),
        ),
      ),
      stashes,
      g('worktree', 'list', '--porcelain', '-z'),
      g('remote'),
      g('status', '-sb', '-uno', '--porcelain=v1'),
      g('ls-files', '--stage').then((s) =>
        list(s)
          .filter((l) => l.startsWith('160000 '))
          .map((l) => l.split('\t')[1]),
      ),
      head ? g('reflog', '-50', '--format=%H%x00%gs') : '',
      g('rev-parse', '--absolute-git-dir'),
      g('rev-parse', '--is-shallow-repository'),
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
    snapshot: await workspaceStamp(root, refs, raw, trees),
    shallow: shallow.trim() === 'true',
    ahead: Number(upstream.match(/\[ahead (\d+)/)?.[1] || 0),
    behind: Number(upstream.match(/(?:\[|, )behind (\d+)/)?.[1] || 0),
    history: require('./undo.cjs').availability(root),
    name: path.basename(root),
    head,
    detached: !branch.trim(),
    branch: branch.trim() || head.slice(0, 8),
    progress: progress[0],
    upstream: list(upstream)[0]?.slice(3),
    remotes: list(remotes),
    modules,
    refs: list(refs).map((l) => {
      let [full, id, peeled, upstream, symbolic] = l.split('\0')
      return {
        type: full.split('/')[1],
        name: full.split('/').slice(2).join('/'),
        id: peeled || id,
        upstream,
        symbolic,
      }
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
      .split('\0\0')
      .filter(Boolean)
      .map((l) => ({
        path: l.split('\0')[0].slice(9),
        branch: l.match(/\0branch refs\/heads\/([^\0]+)/)?.[1],
        locked: l.includes('\0locked'),
      })),
  }
}
async function run(root, d, job) {
  const network = (...args) =>
    require('./operations.cjs').trace(root, args[0], (env) => git(root, args, '', [0], env, job))
  const { op, name: n, value: v, id, mode } = d,
    g = (...args) => git(root, args)
  const diff = async () => {
    const args = [
      'diff',
      '--no-ext-diff',
      '--no-textconv',
      '--no-color',
      ...(d.untracked ? ['--no-index', '--', '/dev/null'] : [...(d.cached ? ['--cached'] : []), '--']),
      file(n),
    ]
    const bytes = await git(root, args, '', d.untracked ? [0, 1] : [0], {}, undefined, true)
    if (!d.untracked && /^Binary files .* differ$/m.test(bytes.toString())) {
      const wide = await require('./wide.cjs')(root, d, git)
      if (wide) return wide
    }
    return require('./codec.cjs').diffText(bytes, d.charset)
  }
  switch (op) {
    case 'snapshot':
      return workspaceStamp(
        root,
        ...(await Promise.all([readRefs(g), readChanges(g), g('worktree', 'list', '--porcelain', '-z')])),
      )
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
      const env = { ...reword.environment(plan), FJORD_ORIGINAL_HEAD: head }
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
    }
    case 'stackPushPreview':
    case 'stackPush':
    case 'stackPlan':
    case 'stackUndoInfo':
    case 'stackUndo':
    case 'restack':
      return require('./restack.cjs')(root, d, { g, git, check, hash, ref })
    case 'account':
    case 'stacks':
    case 'changeBase':
    case 'releaseNotes':
    case 'updates':
    case 'directory':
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
    case 'diffText':
      return diff()
    case 'diff':
      return id
        ? g('show', '--first-parent', '--no-ext-diff', '--no-textconv', '--format=', hash(id), '--', file(n))
        : (await diff()).source
    case 'compare':
      return g(
        'diff',
        '--no-ext-diff',
        '--no-textconv',
        hash(id),
        ...(v ? [hash(v)] : []),
        '--',
        ...(n ? [file(n)] : []),
      )
    case 'blame':
      return g('blame', '--date=short', ...(id ? [hash(id)] : []), '--', file(n))
    case 'history':
      return g('log', '--follow', '--format=%h  %ad  %an  %s', '--date=short', '--', file(n))
    case 'undoKind':
      return require('./undo.cjs').describe(root, mode === 'redo')
    case 'selectionPatch':
    case 'stashFilesSelected':
    case 'stageFiles':
    case 'unstageFiles': {
      check(Array.isArray(d.names) && d.names.length > 0)
      const names = [...new Set(d.names.map(file))]
      const staging = op === 'stageFiles' || (op !== 'unstageFiles' && !d.cached)
      const raw = await readChanges(g)
      const changes = split(raw)
      const allowed = new Set(
        changes
          .filter(
            (l) =>
              !/^(DD|AU|UD|UA|DU|AA|UU)$/.test(l.slice(0, 2)) &&
              (staging ? l[1] !== ' ' : ![' ', '?'].includes(l[0])),
          )
          .map((l) => l.slice(3)),
      )
      check(
        names.every((name) => allowed.has(name)),
        '선택한 파일의 상태가 바뀌었거나 충돌이 있습니다.',
      )
      const revision = await workspaceStamp(
        root,
        await readRefs(g),
        raw,
        await g('worktree', 'list', '--porcelain', '-z'),
      )
      check(d.snapshot === revision, '저장소가 변경되었습니다. 다시 선택하세요.')
      if (op === 'selectionPatch') {
        const untracked = new Set(changes.filter((l) => l[0] === '?').map((l) => l.slice(3)))
        check(
          names.every((name) => !untracked.has(name)),
          '추적하지 않는 파일을 먼저 스테이징하세요.',
        )
        check(Buffer.byteLength(names.join(' ')) < 24000, '파일을 나누어 선택하세요.')
        const bytes = await git(
          root,
          [
            'diff',
            '--no-ext-diff',
            '--no-textconv',
            '--binary',
            ...(!staging ? ['--cached'] : []),
            '--',
            ...names,
          ],
          '',
          [0],
          {},
          undefined,
          true,
        )
        check(bytes.length > 0, '내보낼 변경이 없습니다.')
        return bytes.toString('base64')
      }
      if (op === 'stashFilesSelected') {
        check(typeof v === 'string' && v.trim() && !v.includes('\0'))
        return git(
          root,
          ['stash', 'push', '-u', '-m', v, '--pathspec-from-file=-', '--pathspec-file-nul'],
          names.join('\0') + '\0',
        )
      }
      const args = staging ? ['add', '-A'] : ['reset', '-q']
      return require('./undo.cjs').indexChange(root, g, () =>
        git(root, [...args, '--pathspec-from-file=-', '--pathspec-file-nul'], names.join('\0') + '\0'),
      )
    }
    case 'stage':
    case 'unstage': {
      const target = d.all ? '.' : file(n)
      check(
        !(await g('ls-files', '-u', '-z', '--', target)),
        '미해결 파일이 있습니다. 충돌 편집기에서 결과를 확인하세요.',
      )
      return require('./undo.cjs').indexChange(root, g, () =>
        op === 'stage' ? g('add', '-A', '--', target) : g('reset', '-q', '--', target),
      )
    }
    case 'hunk': {
      check(!d.untracked || !d.cached)
      const { source, charset, apply } = await diff()
      if (apply) return require('./undo.cjs').indexChange(root, g, apply)
      check(!d.token, '파일 형식이 바뀌었습니다. 다시 열어 주세요.')
      check(source === d.source, '파일이 변경됐습니다. 다시 열어 주세요.')
      const patch = require('./patch.cjs')(source, d.index, d.lines, d.cached)

      return require('./undo.cjs').indexChange(root, g, () =>
        git(
          root,
          ['apply', '--cached', ...(d.cached ? ['--reverse'] : []), '-'],
          require('./codec.cjs').encodePatch(patch, charset),
        ),
      )
    }
    case 'undo':
    case 'redo':
      return require('./undo.cjs').move(root, g, op === 'redo')
    case 'commit': {
      check(v?.trim(), '커밋 메시지를 입력하세요.')
      const apply = () =>
        require('./operations.cjs').trace(root, 'commit', (env) =>
          git(root, ['commit', ...(d.amend ? ['--amend'] : []), '-m', v], '', [0], env),
        )
      return d.amend ? apply() : require('./undo.cjs').commitChange(root, g, apply)
    }
    case 'switchRef': {
      const name = ref(n)
      const branch = (await git(root, ['symbolic-ref', '-q', '--short', 'HEAD'], '', [0, 1])).trim()
      const head = (await git(root, ['rev-parse', '-q', '--verify', 'HEAD'], '', [0, 1])).trim()
      check(
        head === d.expected && (branch || head.slice(0, 8)) === d.branch,
        '현재 브랜치가 바뀌었습니다. 다시 선택하세요.',
      )
      await g('check-ref-format', 'refs/heads/' + name)
      if (d.remote) {
        check(typeof d.remote === 'string' && d.remote.startsWith('refs/remotes/'))
        await g('show-ref', '--verify', '--quiet', d.remote)
        return g('switch', '--track', '-c', name, d.remote)
      }
      await g('show-ref', '--verify', '--quiet', 'refs/heads/' + name)
      return g('switch', '--no-guess', '--', name)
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
      const escapeRule = (text) => text.replace(/[\\*?\[\] ]/g, (c) => '\\' + c)
      let pattern = '/' + escapeRule(name)
      if (mode === 'extension') {
        const ext = path.posix.extname(name)
        check(ext.length > 1)
        pattern = '*' + escapeRule(ext)
      } else if (mode === 'folder') {
        const folder = path.posix.dirname(name)
        check(folder !== '.' && !folder.split('/').includes('.'))
        pattern = '/' + escapeRule(folder) + '/'
      }
      check(!stat || stat.nlink === 1)
      const current = stat ? await fs.readFile(target, 'utf8') : ''
      const end = current.includes('\r\n') ? '\r\n' : '\n'
      if (current.trimEnd().split(/\r?\n/).at(-1) !== pattern)
        await fs.appendFile(target, (current && !current.endsWith('\n') ? end : '') + pattern + end)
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
    case 'resolve': {
      check(['ours', 'theirs'].includes(mode))
      const info = await run(root, { op: 'conflictInfo', name: n })
      return run(root, { op: 'selectSide', name: n, ...info, side: mode === 'ours' ? '2' : '3' })
    }
    case 'progress':
      check(['merge', 'rebase', 'cherry-pick', 'revert'].includes(n) && ['continue', 'abort'].includes(mode))
      if (n === 'rebase' && mode === 'continue') {
        const env = await reword.resume(root, g)
        if (env) return git(root, ['rebase', '--continue'], '', [0], env)
      }
      return g('-c', 'core.editor=true', n, '--' + mode)
    case 'fetch':
      if (d.mode === 'deepen' || d.mode === 'unshallow') {
        check(
          (await g('rev-parse', '--is-shallow-repository')).trim() === 'true',
          '이미 전체 이력이 있습니다.',
        )
        check(list(await g('remote')).includes(n) && !n.startsWith('-'), '원격 저장소를 확인하세요.')
        const amount = Number(d.depth)
        if (d.mode === 'deepen')
          check(
            Number.isSafeInteger(amount) && amount > 0 && amount <= 100000,
            '1~100000 사이의 정수를 입력하세요.',
          )
        return network('fetch', '--progress', d.mode === 'deepen' ? '--deepen=' + amount : '--unshallow', n)
      }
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
      if (d.expected)
        check(
          (await g('rev-parse', '--verify', n)).trim() === hash(d.expected),
          '스태시 순서가 변경됐습니다. 새로 고침 후 다시 선택하세요.',
        )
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
