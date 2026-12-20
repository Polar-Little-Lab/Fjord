const fs = require('node:fs/promises'),
  path = require('node:path'),
  { randomUUID } = require('node:crypto')
const { tmpdir } = require('node:os')
const backups = new Map()
async function regular(root, name, create = false) {
  const target = path.join(root, name)
  const parent = await fs.realpath(path.dirname(target))
  const rel = path.relative(await fs.realpath(root), parent)
  if (
    rel.startsWith('..') ||
    path.isAbsolute(rel) ||
    rel.split(path.sep).some((s) => s.toLowerCase() === '.git')
  )
    throw Error('저장소 밖의 경로입니다.')
  const info = await fs.lstat(target).catch((e) => {
    if (e.code !== 'ENOENT' || !create) throw e
  })
  if (info && (!info.isFile() || info.nlink !== 1 || info.size > 5e6))
    throw Error('5MB 이하의 일반 파일만 지원합니다.')
  return target
}
async function textFile(root, name) {
  const data = await fs.readFile(await regular(root, name))
  if (data.includes(0)) throw Error('바이너리는 수정할 수 없습니다.')
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
}
async function backup(root, name, body) {
  const id = randomUUID(),
    location = path.join(tmpdir(), 'fjord-' + id)
  await fs.writeFile(location, body, { flag: 'wx', mode: 0o600 })
  backups.set(id, { root, name, location })
  return id
}
async function tools(root, d, { g, git, check, ref, file, hash, list, split }) {
  const { name: n, value: v, mode, id } = d
  const safeUrl = (url) => check(/^(https:\/\/|ssh:\/\/|git@|\/|[A-Za-z]:[\\/])/.test(url))
  const stash = () => {
    check(/^stash@\{\d+\}$/.test(n))
    return n
  }
  switch (d.op) {
    case 'feed':
    case 'sendEntry':
      return require('./exchange.cjs')(root, d, { git, g, check, ref, hash })
    case 'service':
      return require('./services.cjs').load(d.kind)
    case 'externalDiff':
      return g('difftool', '--no-prompt', ...(d.cached ? ['--cached'] : []), '--', file(n))
    case 'externalEditor': {
      const target = await regular(root, file(n))
      check(
        /\.(txt|md|json|css|html|[cm]?js|ts|tsx|py|java|rs|kt|sql|xml|ya?ml)$/i.test(n),
        '텍스트 파일만 열 수 있습니다.',
      )
      check(process.versions.electron, '데스크톱 전용 기능입니다.')
      const error = await require('electron').shell.openPath(target)
      if (error) throw Error(error)
      return true
    }
    case 'ssh': {
      check(
        path.isAbsolute(n) && !/['"$`\r\n]/.test(n) && (await fs.stat(n)).isFile(),
        '개인 키 경로를 확인하세요.',
      )
      return g(
        'config',
        '--local',
        'core.sshCommand',
        "ssh -o IdentitiesOnly=yes -i '" + n.replaceAll('\\', '/') + "'",
      )
    }
    case 'sshReset':
      return git(root, ['config', '--local', '--unset-all', 'core.sshCommand'], '', [0, 5])
    case 'files':
      return split(await g('ls-files', '--cached', '--others', '--exclude-standard', '-z'))
    case 'read':
      return textFile(root, file(n))
    case 'image': {
      const fmt = path.extname(file(n)).slice(1).toLowerCase()
      check(['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(fmt))
      return 'data:image/' + fmt + ';base64,' + (await fs.readFile(await regular(root, n))).toString('base64')
    }
    case 'create':
      await fs.writeFile(await regular(root, file(n), true), v, { flag: 'wx' })
      return true
    case 'save':
    case 'discard':
    case 'resolved': {
      const old = await textFile(root, file(n))
      check(old === d.previous, '파일이 외부에서 변경됐습니다. 다시 열어 주세요.')
      await backup(root, n, old)
      if (d.op === 'discard') return g('restore', '--worktree', '--', n)
      check(typeof v === 'string')
      await fs.writeFile(await regular(root, n), v)
      if (d.op === 'resolved') await g('add', '--', n)
      return true
    }
    case 'backups':
      return [...backups.entries()]
        .filter(([, b]) => b.root === root)
        .map(([id, b]) => ({ id, name: b.name }))
        .reverse()
    case 'recoverFile': {
      const b = backups.get(id)
      check(b?.root === root)
      const target = await regular(root, b.name, true)
      await fs.writeFile(target + '.restored-' + id.slice(0, 6), await fs.readFile(b.location), {
        flag: 'wx',
      })
      return true
    }
    case 'conflict': {
      const work = await textFile(root, file(n))
      const stages = await g('ls-files', '-u', '-z', '--', n)
      check(stages, '충돌 파일이 아닙니다.')
      const read = (i) => (stages.includes(' ' + i + '\t') ? g('show', ':' + i + ':' + n) : '')
      return { ours: await read(2), theirs: await read(3), base: await read(1), work }
    }
    case 'predict':
      return git(root, ['merge-tree', '--write-tree', '--name-only', 'HEAD', ref(n)], '', [0, 1]).then(
        (r) => r.split('\n').slice(1).join('\n').trim() || '충돌 없음',
      )
    case 'remoteEdit':
      safeUrl(v)
      return g('remote', 'set-url', ref(n), v)
    case 'remoteDelete':
      return g('remote', 'remove', ref(n))
    case 'track':
      return g('branch', '--set-upstream-to=' + ref(v), ref(n))
    case 'remoteSwitch':
      return g('switch', '--track', ref(n))
    case 'remoteDrop':
      return g('push', ref(n), '--delete', 'refs/heads/' + ref(v))
    case 'tagDrop':
      return g('push', ref(n), '--delete', 'refs/tags/' + ref(v))
    case 'cherries':
      check(Array.isArray(d.ids) && d.ids.length > 0)
      return g('cherry-pick', ...d.ids.map(hash))
    case 'stashFiles':
      return split(await g('stash', 'show', '--name-only', '-z', stash()))
    case 'stashRestore':
      return g('restore', '--source=' + stash(), '--worktree', '--', file(v))
    case 'stashRename': {
      const sha = (await g('rev-parse', stash())).trim()
      const index = +n.slice(7, -1)
      const [tree, ...parents] = (await g('show', '-s', '--format=%T %P', hash(sha))).trim().split(' ')
      const renamed = (
        await g('commit-tree', hash(tree), ...parents.flatMap((p) => ['-p', hash(p)]), '-m', v)
      ).trim()
      if (renamed === sha) return true
      await g('stash', 'store', '-m', v, hash(renamed))
      const previous = 'stash@{' + (index + 1) + '}'
      check((await g('rev-parse', previous)).trim() === sha, '기존 항목도 보존했습니다.')
      return g('stash', 'drop', previous)
    }
    case 'moduleAdd':
      safeUrl(v)
      return g('submodule', 'add', '--', v, file(n))
    case 'lfsMore':
      check(['locks', 'lock', 'unlock'].includes(mode))
      return g('lfs', mode, ...(mode === 'locks' ? [] : ['--', file(n)]))
    case 'patch':
      return g(
        'diff',
        '--binary',
        '--no-ext-diff',
        '--no-textconv',
        ...(d.cached ? ['--cached'] : []),
        '--',
        ...(n ? [file(n)] : []),
      )
    case 'patchApply': {
      check(typeof v === 'string' && v.length < 7000000)
      await git(root, ['apply', '--check', '-'], v)
      if (!d.checkOnly) await git(root, ['apply', '-'], v)
      return true
    }
    case 'template':
      return git(root, ['config', '--local', '--get', 'fjord.template'], '', [0, 1])
    case 'setTemplate':
      return g('config', '--local', 'fjord.template', v)
    case 'hooks': {
      const folder = path.resolve(root, (await g('rev-parse', '--git-path', 'hooks')).trim())
      const hooks = await fs.readdir(folder).catch(() => [])
      return hooks.filter((name) => !name.endsWith('.sample')).join('\n') || '활성 훅 없음'
    }
    case 'sparse': {
      if (mode === 'disable') return g('sparse-checkout', 'disable')
      return g('sparse-checkout', 'set', '--cone', '--', ...v.split('\n').filter(Boolean).map(file))
    }
    case 'flowStart': {
      check(['feature', 'release', 'hotfix'].includes(mode))
      return g('switch', '-c', mode + '/' + ref(n), ref(v))
    }
    case 'flowFinish': {
      check(
        /^(feature|release|hotfix)\//.test(n) && !(await g('status', '--porcelain')),
        '작업 폴더가 깨끗해야 합니다.',
      )
      check((await g('branch', '--show-current')).trim() === n)
      await g('switch', ref(v))
      return g('merge', '--no-ff', '--no-edit', ref(n))
    }
    case 'identity': {
      check(n?.trim() && v?.includes('@'))
      await g('config', '--local', 'user.name', n)
      return g('config', '--local', 'user.email', v)
    }
    case 'diagnostics':
      return [
        process.platform,
        process.arch,
        process.version,
        (await g('--version')).trim(),
        (await g('count-objects', '-v')).trim(),
      ].join('\n')
    case 'fullSearch':
      return list(await g('log', '--all', '--format=%H%x00%an%x00%s'))
        .filter((l) => l.toLowerCase().includes(v.toLowerCase()))
        .slice(0, 300)
        .map((l) => l.split('\0'))
    case 'inspect':
      return {
        id: hash(id),
        title: (await g('show', '-s', '--format=%s', id)).trimEnd(),
        author: (await g('show', '-s', '--format=%an', id)).trimEnd(),
        time: +(await g('show', '-s', '--format=%at', id)),
        parents: [],
      }
    default:
      throw Error('지원하지 않는 작업입니다.')
  }
}
module.exports = tools
