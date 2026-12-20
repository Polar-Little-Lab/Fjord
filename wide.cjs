'use strict'
const fs = require('node:fs/promises')
const iconv = require('iconv-lite')
const { structuredPatch } = require('diff')
const { createHash } = require('node:crypto')
const { regular } = require('./tools.cjs')
const limit = 5_000_000

function decode(bytes, requested) {
  if (bytes.length > limit || bytes.length % 2) return
  const bom = bytes.length ? bytes.readUInt16LE() : 0
  const marked = bom === 0xfeff ? 'utf16le' : bom === 0xfffe ? 'utf16be' : null
  const charset = marked || requested
  if (!['utf16le', 'utf16be'].includes(charset) || (requested && marked && requested !== marked)) return
  const body = marked ? bytes.subarray(2) : bytes
  const text = iconv.decode(body, charset, { stripBOM: false })
  if (text.includes('\0') || !iconv.encode(text, charset).equals(body)) return
  return { charset, text, prefix: marked ? '\ufeff' : '' }
}
async function compare(root, d, git) {
  const g = (...args) => git(root, args)
  const entry = await g('ls-files', '--stage', '-z', '--', d.name)
  const match = /^(100644|100755) ([a-f0-9]+) 0\t/.exec(entry)
  const requested = ['utf16le', 'utf16be'].includes(d.charset) ? d.charset : undefined
  if (!match && (!d.untracked || d.cached || entry)) return
  let mode = match?.[1]
  const read = async (id) => {
    if (Number(await g('cat-file', '-s', id)) > limit) return
    return decode(await git(root, ['cat-file', 'blob', id], '', [0], {}, undefined, true), requested)
  }
  const empty = (like) => ({ ...like, text: '' })
  let index = match && (await read(match[2])),
    original = index,
    updated = index,
    added = false
  if (match && !index) return
  if (d.cached) {
    const head = (await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD:' + d.name], '', [0, 1])).trim()
    added = !head
    original = added ? empty(index) : await read(head)
  } else {
    const path = await regular(root, d.name).catch(() => null)
    if (!path) return
    updated = decode(await fs.readFile(path), requested)
    if (!updated) return
    if (!match) {
      const untracked = await g('ls-files', '--others', '--exclude-standard', '-z', '--', d.name)
      if (untracked !== d.name + '\0') return
      mode = process.platform !== 'win32' && (await fs.stat(path)).mode & 0o111 ? '100755' : '100644'
      original = index = empty(updated)
    }
  }
  if (!original || !updated || original.charset !== updated.charset || original.prefix !== updated.prefix)
    return
  if (
    (await g('check-attr', '-z', 'filter', 'working-tree-encoding', '--', d.name))
      .split('\0')
      .some((v, i) => i % 3 === 2 && !['unset', 'unspecified'].includes(v))
  )
    return
  const patch = structuredPatch('index', 'file', original.text, updated.text, undefined, undefined, {
    context: 3,
    timeout: 1000,
    maxEditLength: 10000,
  })
  if (!patch) return
  const source = patch.hunks
    .map(
      (h) =>
        '@@ -' +
        h.oldStart +
        ',' +
        h.oldLines +
        ' +' +
        h.newStart +
        ',' +
        h.newLines +
        ' @@\n' +
        h.lines.join('\n') +
        '\n',
    )
    .join('')
  const token = createHash('sha256')
    .update(JSON.stringify([entry, mode, d.name, !!d.cached, added, index.charset, index.prefix]))
    .update(original.text)
    .update('\0')
    .update(updated.text)
    .digest('hex')
  const charset = index.charset
  async function apply() {
    if (d.token !== token || d.source !== source) throw Error('파일이 변경됐습니다. 다시 열어 주세요.')
    const h = Number.isInteger(d.index) && patch.hunks[d.index]
    if (!h) throw Error('변경 묶음을 다시 선택하세요.')
    const chosen = d.lines ? new Set(d.lines) : null
    const base = index.text.match(/[^\n]*\n|[^\n]+$/g) || []
    const start = (d.cached ? h.newStart : h.oldStart) - 1
    const count = d.cached ? h.newLines : h.oldLines
    const replacement = []
    let changed = false
    h.lines.forEach((line, i) => {
      if (line.startsWith('\\')) return
      const keep = d.cached ? '+' : '-'
      const selected = !chosen || chosen.has(i)
      if (line[0] !== ' ' && selected) changed = true
      if (line[0] === ' ' || (line[0] === keep) !== selected) {
        replacement.push(line.slice(1) + (h.lines[i + 1]?.startsWith('\\') ? '' : '\n'))
      }
    })
    if (!changed) throw Error('변경 줄을 선택하세요.')
    const result = [...base.slice(0, start), ...replacement, ...base.slice(start + count)]
    if (result.slice(0, -1).some((line) => !line.endsWith('\n')))
      throw Error('마지막 개행이 바뀌는 줄을 함께 선택하세요.')
    const bytes = iconv.encode(index.prefix + result.join(''), charset)
    const next = (await git(root, ['hash-object', '-w', '--stdin'], bytes)).trim()
    if (entry !== (await g('ls-files', '--stage', '-z', '--', d.name)))
      throw Error('스테이징 상태가 바뀌었습니다.')
    if (added && !result.length) return g('update-index', '--force-remove', '--', d.name)
    await g('update-index', ...(!match ? ['--add'] : []), '--cacheinfo', mode + ',' + next + ',' + d.name)
  }
  return { source, charset, token, apply }
}
module.exports = compare
