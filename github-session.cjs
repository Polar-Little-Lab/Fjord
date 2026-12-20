'use strict'
// Secrets live only in the desktop main process, until disconnect or exit.
const sessions = new Map()
function githubEnv(bin, profile) {
  const env = require('./cli-profile.cjs')(profile)
  const token = sessions.get(profile || '')
  if (bin === 'gh' && token) {
    delete env.GITHUB_TOKEN
    env.GH_HOST = 'github.com'
    env.GH_TOKEN = token
  }
  return { ...env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' }
}
async function githubPost(endpoint, body) {
  const res = await fetch('https://github.com/login/' + endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw Error('GitHub 인증 요청에 실패했습니다.')
  return res.json()
}
function deviceFlow({ post = githubPost, now = Date.now } = {}) {
  let pending
  return async function request(action, profile = '', client = '') {
    require('./cli-profile.cjs')(profile)
    if (action === 'status') return { connected: sessions.has(profile) }
    if (action === 'disconnect' || action === 'cancel') {
      if (pending?.profile === profile) pending = null
      if (action === 'disconnect') sessions.delete(profile)
      return
    }
    if (action === 'begin') {
      if (!/^[a-zA-Z0-9_-]{8,64}$/.test(client)) throw Error('OAuth 앱의 Client ID를 확인하세요.')
      const state = (pending = { profile, client })
      const data = await post('device/code', { client_id: client, scope: 'repo read:org' })
      if (pending !== state) return
      if (!data.device_code || !data.user_code || !Number.isFinite(data.expires_in))
        throw Error('GitHub 앱에서 Device Flow 사용을 허용했는지 확인하세요.')
      state.secret = data.device_code
      state.interval = Math.max(5, Number(data.interval) || 5) * 1000
      state.end = now() + 1000 * data.expires_in
      state.next = now() + state.interval
      return { code: data.user_code, delay: state.interval }
    }
    const state = pending
    if (action !== 'poll' || !state?.secret || state.profile !== profile || now() >= state.end)
      throw Error('인증 시간이 만료됐습니다. 다시 연결하세요.')
    if (state.busy || now() < state.next) return { delay: Math.max(1000, state.next - now()) }
    state.busy = true
    let data
    try {
      data = await post('oauth/access_token', {
        client_id: state.client,
        device_code: state.secret,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      })
    } finally {
      state.busy = false
      state.next = now() + state.interval
    }
    if (pending !== state) return
    if (data.error === 'slow_down') {
      state.interval += 5000
      state.next = now() + state.interval
    }
    if (['authorization_pending', 'slow_down'].includes(data.error)) return { delay: state.interval }
    pending = null
    if (!data.access_token) throw Error('GitHub에서 인증이 완료되지 않았습니다.')
    sessions.set(profile, data.access_token)
    return { connected: true }
  }
}
module.exports = { githubEnv, deviceFlow }
