'use strict'
function releaseKey(tag) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-(dev|alpha|beta|rc)\.(\d+))?$/.exec(tag)
  if (!m) return
  return [+m[1], +m[2], +m[3], m[4] ? ['dev', 'alpha', 'beta', 'rc'].indexOf(m[4]) : 4, Number(m[5] || 0)]
}
function compareTags(a, b) {
  const left = releaseKey(a),
    right = releaseKey(b)
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return left[i] - right[i]
  return 0
}
function availableUpdate(data, preview) {
  if (!releaseKey(data.version)) return
  return data.releases
    .filter(
      (r) =>
        releaseKey(r.tagName) &&
        (preview || (!r.isPrerelease && !r.tagName.includes('-'))) &&
        compareTags(r.tagName, data.version) > 0,
    )
    .sort((a, b) => compareTags(b.tagName, a.tagName))[0]
}
let updatePending = false,
  retryUpdate = 0
async function notifyUpdate() {
  if (
    !pref.autoUpdateCheck ||
    !s ||
    waiting ||
    document.hidden ||
    updatePending ||
    Date.now() < retryUpdate ||
    Date.now() - (pref.lastUpdateCheck || 0) < 86400000
  )
    return
  updatePending = true
  try {
    const data = await api('updates')
    pref.lastUpdateCheck = Date.now()
    persist()
    const update = availableUpdate(data, pref.previewReleases)
    if (update && pref.autoUpdateCheck) toast('Fjord ' + update.tagName + ' 출시 · 환경설정에서 확인하세요.')
  } catch {
    retryUpdate = Date.now() + 3600000
  } finally {
    updatePending = false
  }
}
setInterval(notifyUpdate, 60000)
extra.checkUpdate = async () => {
  if (!s) return simple('Fjord 업데이트', '저장소를 연 후 로그인된 GitHub CLI로 확인하세요.')
  const root = s.root
  modal('Fjord 업데이트', '<p id="checkingRelease">GitHub Releases 확인 중…</p>')
  const checking = $('#checkingRelease')
  let result
  try {
    result = await api('updates')
  } catch (e) {
    if (checking.isConnected && dialog.open) checking.textContent = e.message
    return
  }
  if (!dialog.open || !checking.isConnected || s?.root !== root) return
  const update = availableUpdate(result, pref.previewReleases)
  const url = 'https://github.com/Polar-Little-Lab/Fjord/releases' + (update ? '/tag/' + update.tagName : '')
  modal(
    'Fjord 업데이트',
    '<p>설치 버전 ' +
      esc(result.version) +
      ' · ' +
      (pref.previewReleases ? '사전 배포 포함' : '정식 버전만') +
      '</p><p class="pad">' +
      (update
        ? '새 버전 ' + esc(update.tagName) + '을 받을 수 있습니다.'
        : '조회한 릴리스에 더 새로운 버전이 없습니다.') +
      '</p><div class="stackList">' +
      result.releases
        .slice(0, 8)
        .map(
          (r) =>
            '<div class="stackItem"><b>' +
            esc(r.tagName) +
            '</b><small>' +
            esc(r.publishedAt?.slice(0, 10)) +
            (r.isPrerelease ? ' · 사전 배포' : '') +
            '</small></div>',
        )
        .join('') +
      '</div><div class="flex formActions">' +
      grow +
      btn('copy', 'Copy', '릴리스 주소 복사', url) +
      (update && window.fetchFjord && /^v[0-9.]+(?:-rc\.\d+)?$/.test(update.tagName)
        ? btn('downloadUpdate', 'ArrowDownToLine', '다운로드 및 검증', update.tagName)
        : '') +
      (window.openFjordRelease
        ? btn('openRelease', null, 'GitHub에서 열기', update?.tagName || '', 'primary')
        : '') +
      '</div>',
  )
}
extra.openRelease = (tag) => window.openFjordRelease(tag)
const activeProfile = () => pref.cliByRepo?.[s?.root] || ''
extra.downloadUpdate = async (tag) => {
  modal(
    'Fjord 업데이트',
    '<p id="updateProgress">설치 파일을 받고 SHA-256 체크섬을 확인합니다. 다운로드 후 직접 설치하세요.</p>',
  )
  const progress = $('#updateProgress')
  try {
    const file = await window.fetchFjord(tag, activeProfile())
    if (progress.isConnected)
      progress.textContent = file
        ? file + ' · 확인 완료. 다운로드 폴더에서 설치 파일을 열어 주세요.'
        : '다운로드를 취소했습니다.'
  } catch (e) {
    if (progress.isConnected) progress.textContent = e.message
  }
}
extra.organizationSSO = () =>
  ask('GitHub 조직 로그인', [['org', '조직 이름']], ({ org }) =>
    window.fjordAccount('sso', activeProfile(), org.trim()),
  )
extra.deviceLogin = async () => {
  const profile = activeProfile(),
    root = s.root
  const status = await window.fjordAccount('status', profile)
  if (s?.root !== root) return
  if (status.connected) {
    modal(
      'GitHub OAuth',
      '<p>현재 프로필에 연결되어 있습니다. 연결을 해제하면 로컬 CLI 계정으로 돌아갑니다. GitHub에 부여한 권한은 GitHub 설정에서 관리하세요.</p><div class="modalTools">' +
        btn('accountInfo', 'User', '활성 계정 확인', 'github') +
        btn('disconnectDevice', 'X', '이 세션 연결 해제') +
        '</div>',
    )
    return
  }
  const data = await form(
    'GitHub 기기 인증',
    [['client', 'Device Flow를 활성화한 GitHub OAuth 앱의 공개 Client ID', pref.clientID || '']],
    '인증 코드 받기',
  )
  if (!data || s?.root !== root) return
  const client = data.client.trim()
  modal(
    'GitHub 기기 인증',
    '<p id="deviceState">인증 코드를 요청하고 있습니다…</p><div id="deviceActions" class="modalTools"></div>',
  )
  const label = $('#deviceState'),
    actions = $('#deviceActions')
  const active = () => dialog.open && label.isConnected && s?.root === root
  let timer
  const stop = () => {
    clearTimeout(timer)
    window.fjordAccount('cancel', profile).catch(() => {})
  }
  dialog.onclose = () => {
    if (!active()) stop()
  }
  async function poll() {
    if (!active()) return stop()
    try {
      const result = await window.fjordAccount('poll', profile)
      if (!active() || !result) return
      if (result.connected) {
        pref.clientID = client
        persist()
        label.textContent = '연결 완료 · 앱을 종료하면 인증 세션이 끝납니다. Git 전송 인증은 별도입니다.'
        actions.innerHTML = btn('accountInfo', 'User', '계정 확인', 'github')
      } else timer = setTimeout(poll, result.delay)
    } catch (e) {
      label.textContent = e.message
      actions.replaceChildren()
    }
  }
  try {
    const result = await window.fjordAccount('begin', profile, client)
    if (!active() || !result) return
    label.textContent =
      'GitHub에서 아래 코드를 입력하세요. 저장소 접근과 조직 읽기 권한을 요청합니다. GitHub CLI 연동에 사용하며 앱 종료 시 연결이 해제됩니다.'
    actions.innerHTML =
      '<strong class="pairCode">' +
      esc(result.code) +
      '</strong><button class="primary" id="deviceOpen">코드 복사 후 GitHub 열기</button>'
    $('#deviceOpen').onclick = async () => {
      await navigator.clipboard.writeText(result.code)
      await window.fjordAccount('browser', profile)
    }
    timer = setTimeout(poll, result.delay)
  } catch (e) {
    label.textContent = e.message
  }
}
extra.disconnectDevice = async () => {
  await window.fjordAccount('disconnect', activeProfile())
  toast('GitHub 기기 인증 연결 해제 완료')
}
