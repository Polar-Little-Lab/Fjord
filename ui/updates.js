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
      (window.openFjordRelease
        ? btn('openRelease', null, 'GitHub에서 열기', update?.tagName || '', 'primary')
        : '') +
      '</div>',
  )
}
extra.openRelease = (tag) => window.openFjordRelease(tag)
