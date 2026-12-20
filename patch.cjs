// Keep only selected changes. Unselected deletions become context lines when
// staging; reverse application instead keeps the unselected additions.
module.exports = function patch(source, index, lines, reverse) {
  const [header, ...hunks] = source.split(/(?=^@@ )/m)
  const part = hunks[index]
  if (!part || !Number.isInteger(index)) throw Error('변경 범위를 다시 선택하세요.')
  if (!lines) return header + part
  if (/^new file /m.test(header) && !reverse && Array.isArray(lines)) {
    const marked = part.trimEnd().endsWith('\\ No newline at end of file')
    const last = part.slice(0, -1).split('\n').length - 3
    const chosen = part
      .slice(0, -1)
      .split('\n')
      .slice(1)
      .filter((v, i) => lines.includes(i) && v.startsWith('+'))
    if (!chosen.length) throw Error('추가할 줄을 선택하세요.')
    return (
      header.replace(/^index .*\n/m, '') +
      '@@ -0,0 +1,' +
      chosen.length +
      ' @@\n' +
      chosen.join('\n') +
      '\n' +
      (marked && lines.includes(last) ? '\\ No newline at end of file\n' : '')
    )
  }
  if (!Array.isArray(lines) || !lines.length || /^old mode |^new file |^deleted file /m.test(source))
    throw Error('이 파일은 묶음 단위로 적용하세요.')
  const [range, ...body] = part.slice(0, -1).split('\n')
  const match = range.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
  if (!match) throw Error('지원하지 않는 변경 형식입니다.')
  const selected = new Set(lines)
  const keep = reverse ? '+' : '-'
  let before = 0,
    after = 0,
    any = false
  const text = []
  body.forEach((line, i) => {
    if (line.startsWith('\\ No newline')) {
      if (selected.has(i - 1) || body[i - 1]?.startsWith(keep) || body[i - 1]?.startsWith(' '))
        text.push(line)
      return
    }
    if (line[0] !== ' ') {
      if (!selected.has(i)) {
        if (line[0] !== keep) return
        line = ' ' + line.slice(1)
      } else any = true
    }
    if (line[0] !== '+') before++
    if (line[0] !== '-') after++
    text.push(line)
  })
  if (!any) throw Error('변경 줄을 선택하세요.')
  const start = reverse ? match[2] : match[1]
  return (
    header + '@@ -' + start + ',' + before + ' +' + start + ',' + after + ' @@\n' + text.join('\n') + '\n'
  )
}
