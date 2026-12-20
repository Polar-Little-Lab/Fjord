// Track outstanding parent edges by object ID. Colors follow their lane across joins.
function layout(commits) {
  let lanes = [],
    next = 0
  return commits.map((c) => {
    let i = lanes.findIndex((l) => l.id === c.id)
    const incoming = lanes.slice()
    if (i < 0) {
      i = lanes.length
      lanes.push({ id: c.id, color: next++ })
    }
    const color = lanes[i].color
    lanes.splice(i, 1)
    c.parents.forEach((id, k) => {
      if (!lanes.some((l) => l.id === id)) lanes.splice(i + k, 0, { id, color: k ? next++ : color })
    })
    const edges = []
    incoming.forEach((l, j) => {
      if (j === i) edges.push([i, i, l.color, 0, 16])
      else edges.push([j, lanes.findIndex((a) => a.id === l.id), l.color, 0, 32])
    })
    for (const id of c.parents) {
      const j = lanes.findIndex((a) => a.id === id)
      edges.push([i, j, lanes[j].color, 16, 32])
    }
    return { i, color, edges, width: Math.max(i + 1, lanes.length, incoming.length) }
  })
}
if (typeof module !== 'undefined') module.exports = layout

// Process parents first and contract hidden chains to their nearest visible ancestors.
function projected(commits, visible) {
  const links = new Map(),
    result = []
  for (let i = commits.length - 1; i >= 0; i--) {
    const c = commits[i],
      parents = new Set()
    for (const p of c.parents) {
      if (visible.has(p)) parents.add(p)
      else for (const id of links.get(p) || []) parents.add(id)
    }
    const ids = [...parents]
    if (visible.has(c.id))
      result.push({ ...c, parents: ids, indirect: c.parents.some((p) => !visible.has(p)) })
    else links.set(c.id, ids)
  }
  return result.reverse()
}
function markerKind(line, size) {
  const token = line.match(/^(<+|>+|\|+|=+)(?:[ \t].*)?\r?$/)?.[1]
  return token?.length === size ? token[0] : ''
}
function hasMarkers(text, size = 7) {
  return text.split('\n').some((line) => markerKind(line, size))
}
function conflictBlocks(text, size = 7) {
  const blocks = []
  let start, base, divider
  for (const m of text.matchAll(/^(?:<+|>+|\|+|=+)[^\n]*(?:\n|$)/gm)) {
    const kind = markerKind(m[0].replace(/\n$/, ''), size)
    if (!kind) continue
    const line = { from: m.index, to: m.index + m[0].length }
    if (kind === '<') {
      start = line
      base = divider = null
    } else if (start) {
      if (kind === '|' && !base && !divider) base = line
      else if (kind === '=' && !divider) divider = line
      else {
        if (kind === '>' && divider)
          blocks.push({
            from: start.from,
            to: line.to,
            ours: text.slice(start.to, (base || divider).from),
            theirs: text.slice(divider.to, line.from),
            base: base ? text.slice(base.to, divider.from) : undefined,
          })
        start = null
      }
    }
  }
  return blocks
}
if (typeof module !== 'undefined') Object.assign(module.exports, { projected, conflictBlocks, hasMarkers })
