// Align replacement blocks using shared tokens. Bound work for generated files.
function alignChanges(left, right) {
  const n = left.length,
    m = right.length
  if (!n || !m || n * m > 16000)
    return Array.from({ length: Math.max(n, m) }, (_, i) => [i < n ? i : null, i < m ? i : null])
  const tokens = (line) => new Set(line.slice(1, 401).match(/[\p{L}\d_]+|[^\s]/gu) || [])
  const a = left.map(tokens),
    b = right.map(tokens)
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
