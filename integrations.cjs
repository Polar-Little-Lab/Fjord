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
    case 'releaseNotes':
      if (typeof value !== 'string' || !/^v?\d+\.\d+\.\d+(?:-(?:dev|alpha|beta|rc)\.\d+)?$/.test(value))
        throw Error('릴리스 태그를 확인하세요.')
      return ['gh', 'release', 'view', value, '--repo', 'Polar-Little-Lab/Fjord', '--json', 'body']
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
    case 'directory': {
      let endpoint = 'user/memberships/orgs?state=active&per_page=100'
      if (d.kind !== 'orgs') {
        if (typeof d.org !== 'string' || !/^[a-z0-9][a-z0-9-]{0,38}$/i.test(d.org))
          throw Error('조직 이름을 확인하세요.')
        const base = 'orgs/' + d.org
        if (d.kind === 'teams') endpoint = base + '/teams?per_page=100'
        else if (
          d.kind === 'members' &&
          typeof d.team === 'string' &&
          /^[a-z0-9_.-]+$/i.test(d.team) &&
          !/^\.{1,2}$/.test(d.team)
        )
          endpoint = base + '/teams/' + d.team + '/members?per_page=100'
        else if (d.kind === 'people') endpoint = base + '/members?per_page=100'
        else throw Error('팀을 확인하세요.')
      }
      if (d.role) {
        if (
          !(
            d.kind === 'members' ? ['maintainer', 'member'] : d.kind === 'people' ? ['admin', 'member'] : []
          ).includes(d.role)
        )
          throw Error('역할을 확인하세요.')
        endpoint += '&role=' + d.role
      }
      return ['gh', 'api', '--hostname', 'github.com', '--paginate', '--slurp', endpoint]
    }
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
      env: require('./github-session.cjs').githubEnv(bin, d.profile),
    })
    if (d.op === 'organizations') return stdout.trim().split('\n').filter(Boolean)
    if (d.op === 'changeBase') return true
    const result = JSON.parse(stdout)
    if (d.op === 'directory')
      return result
        .flat()
        .map((r) =>
          d.kind === 'orgs'
            ? { name: r.organization.login, role: r.role }
            : d.kind === 'teams'
              ? { name: r.name, slug: r.slug, privacy: r.privacy }
              : { name: r.login, type: r.type, role: r.role || d.role, inherited: r.inherited === true },
        )
    if (d.op === 'account') return { login: result.login || result.username, name: result.name }
    return d.op === 'updates' ? { version, releases: result } : result
  } catch (e) {
    if (d.op === 'directory')
      throw Error('GitHub CLI 로그인, 조직 읽기 권한(read:org) 및 SSO 승인을 확인하세요.')
    throw Error(bin + ' CLI 설치와 로그인, 저장소 접근 권한을 확인하세요.')
  }
}
module.exports = { command, execute }
