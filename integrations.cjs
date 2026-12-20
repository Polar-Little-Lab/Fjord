const exec = require('node:util').promisify(require('node:child_process').execFile)
const { version } = require('./package.json')
function command(d) {
  const { op, number, value } = d
  switch (op) {
    case 'account':
      return d.provider === 'gitlab' ? ['glab', 'api', 'user'] : ['gh', 'api', 'user']
    case 'stacks':
      return [
        'gh',
        'pr',
        'list',
        '--state',
        'open',
        '--limit',
        '100',
        '--json',
        'number,title,baseRefName,headRefName,isCrossRepository,isDraft',
      ]
    case 'changeBase':
      if (!/^[1-9]\d*$/.test(number) || !value || /^-|\s|\0/.test(value))
        throw Error('PR 번호와 대상 브랜치를 확인하세요.')
      return ['gh', 'pr', 'edit', String(number), '--base', value]
    case 'updates':
      return [
        'gh',
        'release',
        'list',
        '--repo',
        'Polar-Little-Lab/Fjord',
        '--exclude-drafts',
        '--limit',
        '50',
        '--json',
        'tagName,isPrerelease,publishedAt',
      ]
    case 'organizations':
      return ['gh', 'api', 'user/orgs', '--jq', '.[].login']
    default:
      throw Error('지원하지 않는 연동입니다.')
  }
}
async function execute(root, d) {
  const [bin, ...args] = command(d)
  try {
    const { stdout } = await exec(bin, args, {
      cwd: root,
      windowsHide: true,
      timeout: 25000,
      maxBuffer: 4e6,
      env: { ...require('./cli-profile.cjs')(d.profile), GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
    })
    if (d.op === 'organizations') return stdout.trim().split('\n').filter(Boolean)
    if (d.op === 'changeBase') return true
    const result = JSON.parse(stdout)
    if (d.op === 'account') return { login: result.login || result.username, name: result.name }
    return d.op === 'updates' ? { version, releases: result } : result
  } catch (e) {
    throw Error(bin + ' CLI 설치와 로그인, 저장소 접근 권한을 확인하세요.')
  }
}
module.exports = { command, execute }
