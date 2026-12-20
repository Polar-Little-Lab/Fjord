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
