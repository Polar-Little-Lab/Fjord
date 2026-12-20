'use strict'
const fs = require('node:fs/promises')
const iconv = require('iconv-lite')
const { structuredPatch } = require('diff')
const { createHash } = require('node:crypto')
const { regular } = require('./tools.cjs')
const limit = 5_000_000

function decode(bytes) {
  if (bytes.length < 2 || bytes.length > limit || bytes.length % 2) return
  const bom = bytes.readUInt16LE()
  const charset = bom === 0xfeff ? 'utf16le' : bom === 0xfffe ? 'utf16be' : null
  if (!charset) return
  const text = iconv.decode(bytes.subarray(2), charset, { stripBOM: false })
  if (text.includes('\0') || !iconv.encode(text, charset).equals(bytes.subarray(2))) return
  return { charset, text }
}
async function compare(root, d, git) {
  const g = (...args) => git(root, args)
  const entry = await g('ls-files', '--stage', '-z', '--', d.name)
  const match = /^(100644|100755) ([a-f0-9]+) 0\t/.exec(entry)
  if (!match) return
  const [, mode, oid] = match
  async function read(id) {
    if (Number(await g('cat-file', '-s', id)) > limit) return
    return decode(await git(root, ['cat-file', 'blob', id], '', [0], {}, undefined, true))
  }
  const index = await read(oid)
  if (!index) return
  let original = index,
    updated = index
  if (d.cached) {
    const head = await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD:' + d.name], '', [0, 1])
    if (!head.trim()) return
    original = await read(head.trim())
  } else {
    const path = await regular(root, d.name).catch(() => null)
    if (!path) return
    updated = decode(await fs.readFile(path))
  }
  if (!original || !updated || updated.charset !== original.charset) return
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
    .update(entry)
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
    const bytes = iconv.encode('\ufeff' + result.join(''), charset)
    const next = (await git(root, ['hash-object', '-w', '--stdin'], bytes)).trim()
    if (entry !== (await g('ls-files', '--stage', '-z', '--', d.name)))
      throw Error('스테이징 상태가 바뀌었습니다.')
    await g('update-index', '--cacheinfo', mode + ',' + next + ',' + d.name)
  }
  return { source, charset, token, apply }
}
module.exports = compare
