'use strict'
const iconv = require('iconv-lite')
const single = ['cp949', 'shift_jis', 'windows1252']
function decode(bytes, charset) {
  const text = iconv.decode(bytes, charset, { stripBOM: false })
  if (text.includes('\0') || !iconv.encode(text, charset).equals(bytes))
    throw Error('손실 없이 읽을 수 없습니다. 다른 인코딩을 선택하세요.')
  return text
}
function detect(bytes, allowWide = true) {
  if (allowWide && bytes.length >= 2) {
    const bom = bytes.readUInt16BE()
    if (bom === 0xfffe || bom === 0xfeff) return bom === 0xfffe ? 'utf16le' : 'utf16be'
  }
  if (bytes.includes(0)) throw Error('바이너리 파일입니다.')
  if (require('node:buffer').isUtf8(bytes)) return 'utf8'
  const scores = []
  for (const charset of single) {
    try {
      const text = decode(bytes, charset)
      const re = charset === 'cp949' ? /[가-힣]/g : charset === 'shift_jis' ? /[ぁ-ゟァ-ヿ]/g : /[À-ÿ]/g
      const points = (text.match(re) || []).length
      scores.push({ charset, score: points * (charset === 'windows1252' ? 1 : 4) })
    } catch {}
  }
  if (!scores.length) throw Error('텍스트 인코딩을 확인하세요.')
  return scores.sort((a, b) => b.score - a.score)[0].charset
}
// Git quotes file names independently from the encoding of hunk contents.
function diffText(bytes, requested) {
  const offset = bytes.indexOf('\n@@ ') + 1
  if (!offset) return { source: bytes.toString(), charset: 'utf8' }
  const header = bytes.subarray(0, offset),
    body = bytes.subarray(offset)
  if (!require('node:buffer').isUtf8(header)) throw Error('파일 경로 인코딩을 확인하세요.')
  const charset = requested || detect(body, false)
  if (!['utf8', ...single].includes(charset)) throw Error('지원하지 않는 비교 인코딩입니다.')
  return { source: header.toString() + decode(body, charset), charset }
}
function encodePatch(text, charset) {
  const offset = text.indexOf('\n@@ ') + 1
  if (!offset) throw Error('변경 묶음을 다시 선택하세요.')
  const body = text.slice(offset),
    bytes = iconv.encode(body, charset)
  if (decode(bytes, charset) !== body) throw Error('인코딩 변환에 실패했습니다.')
  return Buffer.concat([Buffer.from(text.slice(0, offset)), bytes])
}
module.exports = { detect, diffText, encodePatch }
