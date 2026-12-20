'use strict'
const fs = require('node:fs/promises'),
  path = require('node:path')
const { createHash } = require('node:crypto')
const exec = require('node:util').promisify(require('node:child_process').execFile)
function artifact(tag, platform = process.platform, arch = process.arch) {
  if (!/^v\d+\.\d+\.\d+(?:-rc\.\d+)?$/.test(tag)) throw Error('릴리스 버전을 확인하세요.')
  const ext = {
    'darwin-arm64': 'mac-arm64.zip',
    'darwin-x64': 'mac-x64.zip',
    'linux-x64': 'linux-x64.AppImage',
    'win32-x64': 'win-x64.exe',
  }[platform + '-' + arch]
  if (!ext) throw Error('이 환경의 설치 파일은 릴리스에서 확인하세요.')
  return 'Fjord-' + tag.slice(1) + '-' + ext
}
async function download(folder, tag, profile, run = exec) {
  const file = artifact(tag)
  const temp = await fs.mkdtemp(path.join(folder, 'Fjord-'))
  try {
    await run(
      'gh',
      [
        'release',
        'download',
        tag,
        '--repo',
        'github.com/Polar-Little-Lab/Fjord',
        '--pattern',
        file,
        '--pattern',
        'SHA256SUMS.txt',
        '--dir',
        temp,
      ],
      {
        cwd: temp,
        timeout: 300000,
        windowsHide: true,
        env: require('./github-session.cjs').githubEnv('gh', profile),
      },
    )
    const target = path.join(temp, file)
    const sums = await fs.readFile(path.join(temp, 'SHA256SUMS.txt'), 'utf8')
    const hash = createHash('sha256')
    for await (const chunk of require('node:fs').createReadStream(target)) hash.update(chunk)
    if (!sums.split(/\r?\n/).includes(hash.digest('hex') + '  ' + file)) throw Error('checksum')
    return target
  } catch (e) {
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 4 })
    throw Error(
      e.message === 'checksum'
        ? '체크섬이 일치하지 않아 다운로드를 삭제했습니다.'
        : '다운로드 실패 · GitHub CLI 로그인과 릴리스 접근 권한을 확인하세요.',
    )
  }
}
module.exports = { artifact, download }
