'use strict'
const names = { azure: 'AZURE', bitbucket: 'BITBUCKET', jira: 'JIRA', trello: 'TRELLO' }
function service(kind, env = process.env) {
  const name = names[kind]
  if (typeof name !== 'string') throw Error('지원하지 않는 연동입니다.')
  function get(k) {
    const key = 'FJORD_' + name + '_' + k
    if (!env[key]) throw Error(key + ' 환경변수를 설정한 다음 앱을 다시 여세요.')
    return env[key]
  }
  function segment(k) {
    const value = get(k)
    if (!/^[\w.-]+$/.test(value) || ['.', '..'].includes(value))
      throw Error('프로젝트 또는 조직 이름을 확인하세요.')
    return encodeURIComponent(value)
  }
  let url, auth
  const basic = (user, token) => 'Basic ' + Buffer.from(user + ':' + token).toString('base64')
  if (kind === 'azure') {
    url =
      'https://dev.azure.com/' +
      segment('ORG') +
      '/' +
      encodeURIComponent(get('PROJECT')) +
      '/_apis/git/repositories/' +
      segment('REPO') +
      '/pullrequests?api-version=7.1'
    auth = basic('', get('TOKEN'))
  } else if (kind === 'bitbucket') {
    url =
      'https://api.bitbucket.org/2.0/repositories/' +
      segment('WORKSPACE') +
      '/' +
      segment('REPO') +
      '/pullrequests'
    auth = 'Bearer ' + get('TOKEN')
  } else if (kind === 'jira') {
    const site = segment('SITE')
    if (!/^[a-z0-9-]+$/i.test(site)) throw Error('Jira 사이트 이름을 확인하세요.')
    url =
      'https://' +
      site +
      '.atlassian.net/rest/api/3/search/jql?fields=summary,status&jql=' +
      encodeURIComponent('project = "' + segment('PROJECT') + '" ORDER BY updated DESC')
    auth = basic(get('EMAIL'), get('TOKEN'))
  } else {
    url = 'https://api.trello.com/1/boards/' + segment('BOARD') + '/cards/open'
    const key = segment('KEY'),
      token = segment('TOKEN')
    auth = 'OAuth oauth_consumer_key="' + key + '", oauth_token="' + token + '"'
  }
  return { url, auth }
}
async function load(kind, env, request = fetch) {
  const { url, auth } = service(kind, env)
  const result = await request(url, {
    headers: { Authorization: auth, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!result.ok) throw Error('연동 실패 · HTTP ' + result.status)
  const data = await result.json()
  const items = data.values instanceof Array ? data.values : data.value || data.issues || data
  return items.map((item) => ({
    id: item.key || item.pullRequestId || item.idShort || item.id,
    title: item.fields?.summary || item.name || item.title,
    description: item.description || item.desc || item.fields?.status?.name || '',
    url: item.links?.html?.href || item.url || '',
  }))
}
module.exports = { load, service }
