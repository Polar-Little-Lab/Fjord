const path = require('node:path')
module.exports = function highlight(d) {
  const hl = require('highlight.js/lib/common')
  if (d.value.length > 500000) throw Error('500KB 이하 파일만 강조할 수 있습니다.')
  const ext = path.extname(d.name || '').slice(1),
    lang = hl.getLanguage(ext) ? ext : 'plaintext'
  const lines = d.value.split('\n'),
    results = []
  const { diffWordsWithSpace } = require('diff')
  const changed = new Map()
  for (let i = 0; i < lines.length - 1; i++) {
    const a = lines[i],
      b = lines[i + 1]
    if (!a.startsWith('-') || !b.startsWith('+') || a.startsWith('---') || a.length + b.length > 1600)
      continue
    let l = 1,
      r = 1
    for (const p of diffWordsWithSpace(a.slice(1), b.slice(1))) {
      if (p.added || p.removed) {
        const row = p.added ? i + 1 : i,
          x = p.added ? r : l
        if (!changed.has(row)) changed.set(row, new Set())
        for (let k = 0; k < p.value.length; k++) changed.get(row).add(x + k)
      }
      if (!p.removed) r += p.value.length
      if (!p.added) l += p.value.length
    }
  }
  for (const [i, line] of lines.entries()) {
    const parts = []
    let pos = 0
    function visit(node, scope = '') {
      if (typeof node === 'string') {
        for (const ch of node) {
          const cls =
            (scope ? 'syntax-' + scope.split('.')[0] : '') + (changed.get(i)?.has(pos) ? ' wordChange' : '')
          if (parts.at(-1)?.[1] === cls) parts.at(-1)[0] += ch
          else parts.push([ch, cls])
          pos += ch.length
        }
      } else for (const child of node.children || []) visit(child, node.scope || scope)
    }
    if (line.length < 2000)
      visit(hl.highlight(line, { language: lang, ignoreIllegals: true })._emitter.rootNode)
    else visit(line)
    results.push(parts)
  }
  return results
}
