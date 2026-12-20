'use strict'
// Only group exact renames if the merge index and both histories agree.
const fs = require('node:fs/promises')
module.exports = async function rename(root, name, { g, regular, file, hash, check, backup }, choice) {
  const stages = (await g('ls-files', '-u', '-z'))
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf('\t')
      const [mode, id, stage] = line.slice(0, tab).split(' ')
      return { mode, id, stage, path: line.slice(tab + 1) }
    })
  const here = stages.find((x) => x.path === name)
  if (!here) return
  const group = stages.filter((x) => x.id === here.id).sort((a, b) => a.stage.localeCompare(b.stage))
  if (
    group.length !== 3 ||
    group.map((x) => x.stage).join('') !== '123' ||
    group.some((x) => x.mode !== here.mode || stages.filter((y) => y.path === x.path).length !== 1)
  )
    return
  const paths = group.map((x) => file(x.path))
  if (new Set(paths.map((p) => p.normalize().toLowerCase())).size !== 3) return
  const [original, ours, theirs] = paths
  const heads = await Promise.all(
    ['HEAD', 'MERGE_HEAD'].map(async (ref) => hash((await g('rev-parse', '--verify', ref)).trim())),
  )
  const base = hash((await g('merge-base', '--all', ...heads)).trim())
  for (const [i, tip] of heads.entries()) {
    const diff = await g(
      'diff',
      '--no-ext-diff',
      '--name-status',
      '--diff-filter=R',
      '-M100%',
      '-z',
      base,
      tip,
      '--',
      original,
      paths[i + 1],
    )
    if (diff !== ['R100', original, paths[i + 1], ''].join('\0')) return
  }
  const plan = { original, ours, theirs, heads, blob: here.id }
  if (!choice) return plan
  check(
    JSON.stringify(plan) === JSON.stringify(choice.plan) && ['ours', 'theirs', 'both'].includes(choice.keep),
    '이름 변경 충돌을 다시 확인하세요.',
  )
  const absent = await regular(root, original, true)
  await fs.lstat(absent).then(
    () => {
      throw Error('원래 경로에 파일이 다시 생겼습니다.')
    },
    (e) => {
      if (e.code !== 'ENOENT') throw e
    },
  )
  for (const path of [ours, theirs]) {
    const full = await regular(root, path)
    check(
      (await g('hash-object', '--', path)).trim() === here.id,
      '파일이 수정되었습니다. 개별 파일로 해결하세요.',
    )
    if (choice.keep !== 'both' && path !== plan[choice.keep])
      await backup(root, path, (await fs.readFile(full)).toString('base64'), 'base64')
  }
  // Resolve both paths with one index operation. Roll back a removed file on failure.
  const drop = choice.keep === 'both' ? null : choice.keep === 'ours' ? theirs : ours
  let saved
  if (drop) {
    const path = await regular(root, drop)
    saved = { path, bytes: await fs.readFile(path), mode: (await fs.stat(path)).mode }
    await fs.unlink(path)
  }
  try {
    await g('add', '-A', '--', ...paths)
  } catch (e) {
    if (saved) await fs.writeFile(saved.path, saved.bytes, { flag: 'wx', mode: saved.mode })
    throw e
  }
  return true
}
