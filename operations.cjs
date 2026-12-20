'use strict'
const fs = require('node:fs/promises'),
  path = require('node:path')
const os = require('node:os')
const hooks = [
  'pre-commit',
  'prepare-commit-msg',
  'commit-msg',
  'post-commit',
  'pre-push',
  'pre-rebase',
  'post-checkout',
  'post-merge',
  'post-rewrite',
  'applypatch-msg',
  'pre-applypatch',
  'post-applypatch',
]
const activity = new Map()
async function trace(root, operation, fn) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'fjord-trace-'))
  const dest = path.join(temp, 'events')
  try {
    return await fn({ GIT_TRACE2_EVENT: dest })
  } finally {
    try {
      const events = (await fs.readFile(dest, 'utf8'))
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l))
      const history = activity.get(root) || []
      for (const item of events.filter((x) => x.event === 'child_start' && x.child_class === 'hook')) {
        const end = events.find(
          (x) => x.event === 'child_exit' && x.sid === item.sid && x.child_id === item.child_id,
        )
        history.unshift({
          operation,
          hook: item.hook_name || path.basename(item.argv[0]),
          time: item.time,
          code: end?.code,
          ms: Math.round((end?.t_rel || 0) * 1000),
        })
      }
      activity.set(root, history.slice(0, 100))
    } catch {}
    await fs.rm(temp, { recursive: true, force: true }).catch(() => {})
  }
}
async function operations(root, d, { g, git, file, hash, check, ref, regular, backup }) {
  const { name, value } = d
  switch (d.op) {
    case 'hookList':
    case 'hookRead':
    case 'hookToggle':
    case 'hookWrite': {
      const standard = path.resolve(root, (await g('rev-parse', '--git-common-dir')).trimEnd(), 'hooks')
      const active = path.resolve(root, (await g('rev-parse', '--git-path', 'hooks')).trimEnd())
      const dir = active
      const custom = dir !== standard
      const local = path.relative(root, dir)
      if (custom) {
        check(
          local &&
            !path.isAbsolute(local) &&
            !local.startsWith('..') &&
            !local.split(path.sep).some((p) => p.toLowerCase() === '.git'),
          '저장소 외부의 훅 경로는 외부 편집기로 관리하세요. ' + dir,
        )
        let parent = root
        for (const part of local.split(path.sep)) {
          parent = path.join(parent, part)
          const info = await fs.lstat(parent).catch((e) => {
            if (e.code !== 'ENOENT') throw e
          })
          check(
            !info || (info.isDirectory() && !info.isSymbolicLink()),
            '링크된 훅 폴더는 편집할 수 없습니다.',
          )
        }
      }
      const folder = await fs.lstat(dir).catch((e) => {
        if (e.code !== 'ENOENT') throw e
      })
      check(!folder || folder.isDirectory(), '링크된 훅 폴더는 편집할 수 없습니다.')
      const parked = (h) => h + '.fjord-disabled'
      const digest = (buf) => require('node:crypto').createHash('sha256').update(buf).digest('hex')
      if (d.op === 'hookList') {
        const active = await fs.readdir(dir).catch((e) => {
          if (e.code !== 'ENOENT') throw e
          return []
        })
        const states = await Promise.all(
          hooks.map(async (hook) => {
            const live = active.includes(hook),
              off = active.includes(parked(hook))
            if (!live && !off) return { hook, state: 'empty' }
            if (live && off) return { hook, state: 'blocked' }
            try {
              const target = await regular(dir, live ? hook : parked(hook))
              const stat = await fs.lstat(target)
              const buf = await fs.readFile(target)
              const executable = process.platform === 'win32' || !!(stat.mode & 0o111)
              return { hook, state: off ? 'paused' : executable ? 'active' : 'inactive', token: digest(buf) }
            } catch {
              return { hook, state: 'blocked' }
            }
          }),
        )
        return { hooks, dir, custom, active, states, history: activity.get(root) || [] }
      }
      check(hooks.includes(name))
      if (custom || d.dir) check(d.dir === dir, '훅 경로가 변경됐습니다. 다시 열어 주세요.')
      await fs.mkdir(dir, { recursive: true })
      check(!(await fs.lstat(dir)).isSymbolicLink(), '링크된 훅 폴더는 편집할 수 없습니다.')
      if (d.op === 'hookToggle') {
        check(d.dir === dir && typeof d.enable === 'boolean')
        const source = await regular(dir, d.enable ? parked(name) : name)
        const destination = path.join(dir, d.enable ? name : parked(name))
        const previous = await fs.readFile(source)
        check(digest(previous) === d.token, '훅 내용이 바뀌었습니다. 다시 열어 주세요.')
        check(process.platform === 'win32' || (await fs.stat(source)).mode & 0o111, '실행 권한을 확인하세요.')
        // link fails if a new hook has appeared. Never overwrite a replacement.
        await fs.link(source, destination)
        try {
          await fs.unlink(source)
        } catch (e) {
          await fs.unlink(destination).catch(() => {})
          throw e
        }
        return true
      }
      check(!(await fs.readdir(dir)).includes(parked(name)), '일시 중지 중인 훅을 먼저 재개하세요.')
      const target = await regular(dir, name, true)
      const data = await fs.readFile(target).catch((e) => {
        if (e.code !== 'ENOENT') throw e
        return null
      })
      check(!data?.includes(0))
      const old = data ? new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(data) : null
      if (d.op === 'hookRead') return old
      check(
        d.previous === old && typeof value === 'string' && value.length < 200000 && value.startsWith('#!'),
        '기존 파일 변경 또는 스크립트 첫 줄을 확인하세요.',
      )
      if (old !== null) await backup(root, 'hook-' + name, old)
      const temp = target + '.' + require('node:crypto').randomUUID()
      try {
        await fs.writeFile(temp, value, { flag: 'wx', mode: 0o700 })
        await fs.rename(temp, target)
      } finally {
        await fs.unlink(temp).catch(() => {})
      }
      return true
    }
    case 'modulePointer': {
      const key = file(name)
      const index = await g('ls-files', '--stage', '-z', '--', key)
      check(index.startsWith('160000 ') && index.split('\0').length === 2, '정상적인 서브모듈을 선택하세요.')
      const folder = path.join(root, key)
      check((await fs.realpath(folder)) === path.join(await fs.realpath(root), key))
      check(
        (await git(folder, ['rev-parse', '--show-prefix'])).trim() === '',
        '서브모듈을 먼저 초기화하세요.',
      )
      const target = (await git(folder, ['rev-parse', '--verify', hash(value) + '^{commit}'])).trim()
      check(target === value)
      return g('update-index', '--cacheinfo', '160000', target, key)
    }
    case 'resolveRename': {
      const ok = await require('./rename.cjs')(root, file(name), { g, regular, file, hash, check, backup }, d)
      check(ok === true, '이름 변경 상태가 달라졌습니다.')
      return true
    }
    case 'conflictInfo':
    case 'selectSide': {
      const key = file(name)
      const current = await g('ls-files', '-u', '-z', '--', key)
      check(current, '이미 해결된 충돌입니다.')
      const sides = current
        .split('\0')
        .filter(Boolean)
        .map((x) => x.split('\t')[0].split(' '))
      check(
        sides.every(([mode]) => ['100755', '100644'].includes(mode)),
        '링크와 서브모듈은 Git에서 직접 확인하세요.',
      )
      const dest = await regular(root, key, true)
      const old = await fs.readFile(dest).catch((e) => {
        if (e.code !== 'ENOENT') throw e
        return null
      })
      const marker = old ? require('node:crypto').createHash('sha256').update(old).digest('hex') : null
      const found = sides.map((x) => x[2])
      if (d.op === 'conflictInfo')
        return {
          current,
          marker,
          found,
          rename:
            found.length === 1
              ? await require('./rename.cjs')(root, key, { g, regular, file, hash, check, backup }).catch(
                  () => null,
                )
              : null,
          binary: old?.includes(0) || !found.includes('2') || !found.includes('3'),
        }
      check(current === d.current && marker === d.marker, '충돌 상태가 변경되었습니다.')
      check(['2', '3'].includes(d.side))
      if (old) await backup(root, key, old.toString('base64'), 'base64')
      if (!found.includes(d.side)) return g('rm', '-f', '--', key)
      await g('checkout', d.side === '2' ? '--ours' : '--theirs', '--', key)
      return g('add', '--', key)
    }
    case 'predictMany': {
      check(Array.isArray(d.names) && d.names.length <= 25)
      const list = []
      const head = hash((await g('rev-parse', '--verify', 'HEAD')).trim())
      if (d.head) check(head === d.head, 'HEAD가 바뀌었습니다. 저장소를 새로 고치세요.')
      for (const name of d.names) {
        try {
          const qualified = /^refs\/(heads|remotes)\//.test(ref(name)) ? name : 'refs/heads/' + name
          const id = hash((await g('rev-parse', '--verify', qualified + '^{commit}')).trim())
          const result = await git(
            root,
            ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', head, id],
            '',
            [0, 1],
          )
          const [tree, ...paths] = result.split('\0')
          hash(tree)
          list.push({ name, id, head, files: paths.filter(Boolean) })
        } catch {
          list.push({ name, error: true })
        }
      }
      return list
    }
    default:
      throw Error('지원하지 않는 작업입니다.')
  }
}
module.exports = { operations, trace }
