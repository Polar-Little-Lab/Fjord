// Align replacement blocks using shared tokens. Bound work for generated files.
function alignChanges(left, right) {
  const n = left.length,
    m = right.length
  if (!n || !m) return Array.from({ length: Math.max(n, m) }, (_, i) => [i < n ? i : null, i < m ? i : null])
  const tokens = (line) => new Set(line.slice(1, 401).match(/[\p{L}\d_]+|[^\s]/gu) || [])
  const a = left.map(tokens),
    b = right.map(tokens)
  if (n * m > 16000) {
    // Use unambiguous full lines to resynchronize after long inserted or removed blocks.
    function unique(lines) {
      const found = new Map()
      lines.forEach((line, index) => {
        const key = line.slice(1)
        if (key.trim()) found.set(key, found.has(key) ? -1 : index)
      })
      return found
    }
    const from = unique(left),
      to = unique(right)
    const result = []
    const score = (i, j) => {
      if (i >= n || j >= m) return 0
      let common = 0
      for (const x of a[i]) if (b[j].has(x)) common++
      return (2 * common) / Math.max(1, a[i].size + b[j].size)
    }
    let i = 0,
      j = 0
    while (i < n && j < m) {
      const x = left[i].slice(1),
        y = right[j].slice(1)
      if (x !== y) {
        const l = to.get(y) === j ? from.get(y) : -1
        const r = from.get(x) === i ? to.get(x) : -1
        if (l > i + 12 && !(r > j)) {
          while (i < l) result.push([i++, null])
          continue
        }
        if (r > j + 12 && !(l > i)) {
          while (j < r) result.push([null, j++])
          continue
        }
      }
      let step = 0,
        best = score(i, j)
      for (let k = 1; k <= 12 && best < 0.98; k++) {
        const l = score(i + k, j) - k * 0.025,
          r = score(i, j + k) - k * 0.025
        if (Math.max(l, r) > Math.max(best + 0.09, 0.53)) {
          step = l > r ? k : -k
          best = Math.max(l, r)
        }
      }
      while (step > 0) {
        result.push([i++, null])
        step--
      }
      while (step < 0) {
        result.push([null, j++])
        step++
      }
      result.push([i++, j++])
    }
    while (i < n) result.push([i++, null])
    while (j < m) result.push([null, j++])
    return result
  }
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1))
  for (let i = 0; i <= n; i++) cost[i][0] = i
  for (let j = 0; j <= m; j++) cost[0][j] = j
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) {
      let common = 0
      for (const x of a[i - 1]) if (b[j - 1].has(x)) common++
      const ratio = (2 * common) / Math.max(1, a[i - 1].size + b[j - 1].size)
      cost[i][j] = Math.min(cost[i - 1][j] + 1, cost[i][j - 1] + 1, cost[i - 1][j - 1] + 1.6 * (1 - ratio))
    }
  let i = n,
    j = m
  const pairs = []
  while (i || j) {
    if (i && cost[i][j] === cost[i - 1][j] + 1) pairs.push([--i, null])
    else if (j && cost[i][j] === cost[i][j - 1] + 1) pairs.push([null, --j])
    else pairs.push([--i, --j])
  }
  return pairs.reverse()
}
if (typeof module !== 'undefined') module.exports = alignChanges
