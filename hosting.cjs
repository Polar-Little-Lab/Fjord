// Delegate repository resolution and authentication to the user's installed CLI.
const { promisify } = require('node:util')
const execute = promisify(require('node:child_process').execFile)
function command(provider, kind, number) {
  if (!['github', 'gitlab'].includes(provider) || !['reviews', 'issues'].includes(kind))
    throw Error('지원하지 않는 서비스입니다.')
  if (number !== undefined && !/^[1-9]\d*$/.test(String(number))) throw Error('번호를 확인하세요.')
  const github = provider === 'github',
    resource = kind === 'issues' ? 'issue' : github ? 'pr' : 'mr'
  const args = [resource, ...(number ? ['view', String(number)] : ['list'])]
  if (github) args.push('--json', 'number,title,url,author,updatedAt' + (number ? ',body' : ''))
  else args.push('--output', 'json')
  return [github ? 'gh' : 'glab', args]
}
async function hosting(cwd, d) {
  const [bin, args] = command(d.provider, d.kind, d.number)
  try {
    const { stdout } = await execute(bin, args, {
      cwd,
      timeout: 30000,
      windowsHide: true,
      maxBuffer: 4e6,
      env: { ...require('./cli-profile.cjs')(d.profile), GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
    })
    return [JSON.parse(stdout)].flat().map((r) => ({
      id: r.number ?? r.iid,
      title: r.title,
      url: r.url ?? r.web_url,
      body: r.body ?? r.description,
      author: r.author?.login ?? r.author?.username,
    }))
  } catch (e) {
    if (e.code === 'ENOENT') throw Error(bin + ' CLI를 설치하고 로그인하세요.')
    throw Error(bin + ' 연동을 확인하세요. 원격 저장소, 인증 상태와 접근 권한을 확인하세요.')
  }
}
module.exports = { command, hosting }
module.exports.publish = async function (cwd, d) {
  if (
    !['github', 'gitlab'].includes(d.provider) ||
    !['approve', 'closeIssue', 'reopenIssue', 'comment', 'review', 'issue'].includes(d.kind)
  )
    throw Error('지원하지 않는 연동')
  const gh = d.provider === 'github',
    bin = gh ? 'gh' : 'glab',
    args = [d.kind === 'issue' ? 'issue' : gh ? 'pr' : 'mr']
  if (['approve', 'closeIssue', 'reopenIssue'].includes(d.kind)) {
    if (!/^[1-9]\d*$/.test(d.number)) throw Error('번호를 확인하세요.')
    if (d.kind === 'approve')
      args.push(...(gh ? ['review', String(d.number), '--approve'] : ['approve', String(d.number)]))
    else args.splice(0, 1, 'issue', d.kind === 'closeIssue' ? 'close' : 'reopen', String(d.number))
  } else {
    if (!d.body?.trim()) throw Error('본문을 입력하세요.')
    if (d.kind === 'comment') {
      if (!/^[1-9]\d*$/.test(d.number)) throw Error('리뷰 번호를 확인하세요.')
      args.push(gh ? 'comment' : 'note', String(d.number), gh ? '--body' : '--message', d.body)
    } else {
      args.push('create', '--title', d.title, gh ? '--body' : '--description', d.body)
      if (d.kind === 'review') args.push(gh ? '--base' : '--target-branch', d.base)
      if (!gh) args.push('--yes')
    }
  }
  try {
    const { stdout } = await execute(bin, args, {
      cwd,
      timeout: 45000,
      windowsHide: true,
      env: { ...require('./cli-profile.cjs')(d.profile), GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
    })
    return stdout || '게시 요청 완료'
  } catch {
    throw Error('게시 결과를 확인할 수 없습니다. 서비스에서 중복 여부와 로그인 상태를 확인하세요.')
  }
}
