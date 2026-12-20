'use strict'
const exec = require('node:util').promisify(require('node:child_process').execFile)

module.exports = async function membership(root, d, invoke = exec) {
  const { org, team, login, op } = d
  const valid = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,38}$/i.test(v)
  if (
    !valid(org) ||
    !valid(login) ||
    !['membershipRead', 'membershipChange'].includes(op) ||
    (team !== undefined && (typeof team !== 'string' || !/^[a-z0-9_-][a-z0-9_.-]{0,99}$/i.test(team)))
  )
    throw Error('조직, 팀 및 사용자 이름을 확인하세요.')
  const allowed = team ? ['member', 'maintainer'] : ['member', 'admin']
  const path = 'orgs/' + org + (team ? '/teams/' + team : '') + '/memberships/' + login
  const env = require('./github-session.cjs').githubEnv('gh', d.profile)
  async function request(endpoint, ...args) {
    try {
      const { stdout } = await invoke('gh', ['api', '--hostname', 'github.com', endpoint, ...args], {
        cwd: root,
        timeout: 20000,
        windowsHide: true,
        maxBuffer: 1e6,
        env,
      })
      return JSON.parse(stdout)
    } catch {
      throw Error(
        args.length
          ? '변경 결과를 확인하지 못했습니다. 재시도 전에 GitHub에서 역할과 쓰기 권한을 확인하세요.'
          : 'GitHub 로그인, 조직 접근 권한 및 SSO 승인을 확인하세요.',
      )
    }
  }
  const actor = (await request('user')).login
  if (!valid(actor) || actor.toLowerCase() === login.toLowerCase())
    throw Error('자신의 권한은 GitHub에서 직접 관리하세요.')
  const current = await request(path)
  if (current.state !== 'active' || !allowed.includes(current.role) || current.inherited)
    throw Error('활성 상태의 직접 멤버만 변경할 수 있습니다.')
  if (op === 'membershipRead') return { actor, role: current.role }
  if (
    d.actor !== actor ||
    d.previous !== current.role ||
    !allowed.includes(d.role) ||
    d.role === current.role ||
    d.confirmed !== login
  )
    throw Error('계정 또는 역할이 바뀌었습니다. 다시 확인하세요.')
  const changed = await request(path, '--method', 'PUT', '-f', 'role=' + d.role)
  if (changed.state !== 'active' || changed.role !== d.role)
    throw Error('요청한 역할이 확인되지 않습니다. GitHub에서 상태를 확인하세요.')
  return { actor, role: changed.role }
}
