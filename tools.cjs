const fs = require('node:fs/promises'),
  path = require('node:path'),
  { randomUUID } = require('node:crypto')
function vault(root) {
  const key = require('node:crypto').createHash('sha256').update(root).digest('hex')
  return path.join(require('node:os').homedir(), '.fjord', 'backups', key)
}
async function entries(root) {
  const dir = vault(root)
  const files = await fs.readdir(dir).catch((e) => {
    if (e.code === 'ENOENT') return []
    throw e
  })
  const items = []
  for (const f of files.filter((f) => /^[a-f0-9-]{36}\.json$/.test(f))) {
    const { name, time } = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'))
    items.push({ name, time, id: f.slice(0, -5) })
  }
  return items.sort((a, b) => b.time - a.time)
}
async function imageVersion(root, spec) {
  const exec = require('node:util').promisify(require('node:child_process').execFile)
  try {
    const { stdout } = await exec('git', ['cat-file', 'blob', spec], {
      cwd: root,
      encoding: 'buffer',
      maxBuffer: 5000000,
      windowsHide: true,
    })
    return stdout
  } catch (e) {
    if (e.code === 128) return null
    throw e
  }
}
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
function encoded(value, charset) {
  if (!charset || charset === 'utf8') return Buffer.from(value)
  if (!['cp949', 'shift_jis', 'utf16le', 'utf16be', 'windows1252'].includes(charset))
    throw Error('지원하지 않는 문자 인코딩')
  const iconv = require('iconv-lite'),
    bytes = iconv.encode(value, charset)
  if (iconv.decode(bytes, charset, { stripBOM: false }) !== value)
    throw Error('이 인코딩에 저장할 수 없는 문자가 있습니다.')
  return bytes
}
async function textFile(root, name, charset) {
  const data = await fs.readFile(await regular(root, name))
  if (charset && charset !== 'utf8') {
    encoded('', charset)
    const value = require('iconv-lite').decode(data, charset, { stripBOM: false })
    if (value.includes('\0') || !encoded(value, charset).equals(data))
      throw Error('인코딩을 다시 선택하세요.')
    return value
  }
  if (data.includes(0)) throw Error('바이너리는 수정할 수 없습니다.')
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
}
async function backup(root, name, body, format) {
  const id = randomUUID(),
    dir = vault(root)
  await fs.mkdir(dir, { recursive: true, mode: 0o700 })
  await fs.writeFile(path.join(dir, id + '.json'), JSON.stringify({ name, time: Date.now(), body, format }), {
    flag: 'wx',
    mode: 0o600,
  })
  return id
}
async function markerSize(g, n) {
  const attr = (await g('check-attr', '-z', 'conflict-marker-size', '--', n)).split('\0')[2]
  const size = Number.parseInt(attr, 10)
  return Number.isSafeInteger(size) && size > 0 ? size : 7
}
async function tools(root, d, { g, git, check, ref, file, hash, list, split }) {
  const { name: n, value: v, mode, id } = d
  const safeUrl = (url) => check(/^(https:\/\/|ssh:\/\/|git@|\/|[A-Za-z]:[\\/])/.test(url))
  const stash = () => {
    check(/^stash@\{\d+\}$/.test(n))
    return n
  }
  switch (d.op) {
    case 'hookRead':
    case 'hookList':
    case 'hookToggle':
    case 'hookWrite':
    case 'modulePointer':
    case 'resolveRename':
    case 'conflictInfo':
    case 'selectSide':
    case 'predictMany':
      return require('./operations.cjs').operations(root, d, {
        g,
        git,
        file,
        hash,
        check,
        ref,
        regular,
        backup,
      })
    case 'feedHead':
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
    case 'readAuto': {
      const bytes = await fs.readFile(await regular(root, file(n)))
      const charset = require('./codec.cjs').detect(bytes)
      return { charset, text: await textFile(root, n, charset) }
    }
    case 'read':
      return textFile(root, file(n), d.charset)
    case 'binary':
    case 'image': {
      const fmt = path.extname(file(n)).slice(1).toLowerCase()
      if (d.op === 'image') check(['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(fmt))
      const pair =
        mode === 'past' ? [hash(id) + '^:', id + ':'] : mode === 'cached' ? ['HEAD:', ':'] : [':', null]
      const values = await Promise.all(
        pair.map(async (prefix) => {
          const data =
            prefix === null
              ? await fs.readFile(await regular(root, n)).catch((e) => {
                  if (e.code === 'ENOENT') return null
                  throw e
                })
              : await imageVersion(root, prefix + n)
          return data
        }),
      )
      if (d.op === 'image')
        return values.map((data) =>
          data ? 'data:image/' + fmt + ';base64,' + data.toString('base64') : null,
        )
      const [before, after] = values.map((v) => v || Buffer.alloc(0)),
        rows = []
      let count = 0
      for (let offset = 0; offset < Math.max(before.length, after.length); offset += 16) {
        const a = before.subarray(offset, offset + 16),
          b = after.subarray(offset, offset + 16)
        if (a.equals(b)) continue
        for (let j = 0; j < Math.max(a.length, b.length); j++) if (a[j] !== b[j]) count++
        if (rows.length < 512) rows.push([offset, [...a], [...b]])
      }
      return { count, rows, sizes: values.map((v) => v?.length ?? null) }
    }
    case 'create':
      await fs.writeFile(await regular(root, file(n), true), v, { flag: 'wx' })
      return true
    case 'save':
    case 'discard':
    case 'resolved': {
      const old = await textFile(root, file(n), d.charset)
      check(old === d.previous, '파일이 외부에서 변경됐습니다. 다시 열어 주세요.')
      if (d.op === 'resolved') {
        const stages = await g('ls-files', '-u', '-z', '--', n)
        check(stages && stages === d.current, '충돌 상태가 변경됐습니다. 파일을 다시 열어 주세요.')
        const size = await markerSize(g, n)
        check(
          typeof v === 'string' && !require('./ui/graph.js').hasMarkers(v, size),
          '남은 충돌 표시를 확인하세요.',
        )
      }
      await backup(root, n, encoded(old, d.charset).toString('base64'), 'base64')
      if (d.op === 'discard') return g('restore', '--worktree', '--', n)
      check(typeof v === 'string')
      await fs.writeFile(await regular(root, n), encoded(v, d.charset))
      if (d.op === 'resolved') await g('add', '--', n)
      return true
    }
    case 'backups':
      return entries(root)
    case 'clearBackups':
      for (const b of await entries(root)) await fs.unlink(path.join(vault(root), b.id + '.json'))
      return true
    case 'recoverFile': {
      check(/^[a-f0-9-]{36}$/.test(id))
      const b = JSON.parse(await fs.readFile(path.join(vault(root), id + '.json'), 'utf8'))
      const target = await regular(root, file(b.name), true)
      await fs.writeFile(
        target + '.restored-' + id.slice(0, 6),
        b.format === 'base64' ? Buffer.from(b.body, 'base64') : b.body,
        { flag: 'wx', mode: 0o600 },
      )
      return true
    }
    case 'conflict': {
      const work = await textFile(root, file(n))
      const stages = await g('ls-files', '-u', '-z', '--', n)
      check(stages, '충돌 파일이 아닙니다.')
      const read = (i) => (stages.includes(' ' + i + '\t') ? g('show', ':' + i + ':' + n) : '')
      return {
        ours: await read(2),
        theirs: await read(3),
        base: await read(1),
        work,
        current: stages,
        size: await markerSize(g, n),
      }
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
    case 'template': {
      const local = await git(root, ['config', '--local', '--get', 'fjord.template'], '', [0, 1])
      if (local) return local
      const target = (await git(root, ['config', '--path', '--get', 'commit.template'], '', [0, 1])).trimEnd()
      if (!target) return ''
      const template = path.resolve(root, target)
      const stat = await fs.lstat(template)
      check(stat.isFile() && stat.size < 100000)
      return fs.readFile(template, 'utf8')
    }
    case 'setTemplate':
      return g('config', '--local', 'fjord.template', v)
    case 'hooks': {
      const folder = path.resolve(root, (await g('rev-parse', '--git-path', 'hooks')).trim())
      const hooks = await fs.readdir(folder).catch(() => [])
      return hooks.filter((name) => !name.endsWith('.sample')).join('\n') || '활성 훅 없음'
    }
    case 'sparsePaths': {
      const enabled = async (key) =>
        (await git(root, ['config', '--bool', '--get', key], '', [0, 1])).trim() === 'true'
      if (!(await enabled('core.sparseCheckout'))) return []
      check(await enabled('core.sparseCheckoutCone'), '패턴 기반 Sparse Checkout은 Git에서 편집하세요.')
      const current = await g('-c', 'core.quotePath=false', 'sparse-checkout', 'list')
      const paths = current.split('\n').filter(Boolean)
      check(
        paths.every((line) => !line.startsWith('"')),
        '특수 문자가 포함된 경로는 Git에서 편집하세요.',
      )
      return paths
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
      check(n !== v)
      if (d.tag) {
        check(/^(release|hotfix)\//.test(n) && d.back !== n && d.back !== v)
        await g('show-ref', '--verify', 'refs/heads/' + ref(d.back))
        await g('check-ref-format', 'refs/tags/' + ref(d.tag))
        check(!(await g('tag', '--list', d.tag)), '이미 있는 태그입니다.')
      }
      await g('switch', ref(v))
      await g('merge', '--no-ff', '--no-edit', ref(n))
      if (d.tag) {
        await g('tag', '-a', d.tag, '-m', d.tag)
        await g('switch', d.back)
        await g('merge', '--no-ff', '--no-edit', n)
      }
      return true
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
      return require('./history.cjs')(root, v, d.filters)
    case 'inspect':
      check((await g('cat-file', '-t', hash(id))).trim() === 'commit', '커밋이 아닙니다.')
      return {
        id: hash(id),
        title: (await g('show', '-s', '--format=%s', id)).trimEnd(),
        author: (await g('show', '-s', '--format=%an', id)).trimEnd(),
        time: +(await g('show', '-s', '--format=%at', id)),
        parents: (await g('show', '-s', '--format=%P', id)).trim().split(' ').filter(Boolean),
      }
    default:
      throw Error('지원하지 않는 작업입니다.')
  }
}
module.exports = tools
module.exports.regular = regular
