'use strict'
const repoStatus = new Map()
let homeSection = 'new'
let homeQuery = ''
let returnTab = ''
function repositoryHome() {
  const prefs = typeof pref === 'undefined' ? JSON.parse(localStorage['fjord.prefs'] || '{}') : pref
  const { stars = [], aliases = {}, groups = {}, english = false } = prefs
  const t = (ko, en) => (english ? en : ko)
  const name = (p) => aliases[p] || p.split(/[\\/]/).pop() || p
  const all = [...new Set([...tabs, ...recents, ...stars, ...Object.values(groups).flat()])]
  const categories = [
    ['all', 'LayoutGrid', t('모든 저장소', 'All repositories'), all],
    ['opened', 'FolderOpen', t('열린 저장소', 'Open repositories'), tabs],
    ['stars', 'Bookmark', t('즐겨찾기', 'Favorites'), stars],
    ['recent', 'History', t('최근 저장소', 'Recent repositories'), recents],
    ...Object.entries(groups).map(([key, paths]) => ['group/' + key, 'Layers', key, paths]),
  ]
  const manage = homeSection !== 'new'
  const section = categories.find((c) => c[0] === homeSection) || categories[0]
  const group = section[0].startsWith('group/') ? section[0].slice(6) : ''
  const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)
  const search =
    '<label class="repoSearch">' +
    icon('Search', 17) +
    '<input id="repoSearch" type="search" autocomplete="off" aria-label="' +
    t('저장소 검색', 'Search repositories') +
    '" placeholder="' +
    t('이름, 경로, 브랜치로 검색', 'Search by name, path or branch') +
    '" value="' +
    esc(homeQuery) +
    '"><kbd>' +
    (isMac ? '⌘ ⌥ F' : 'Ctrl Alt F') +
    '</kbd></label>'
  const actions =
    btn('new', 'FolderOpen', t('저장소 열기', 'Open repo')) +
    btn('clone', 'Cloud', t('원격 복제', 'Clone repo')) +
    btn('init', 'FolderPlus', t('새 저장소', 'Init repo'))
  const list = '<div id="repoResults"></div>'
  if (manage) {
    center.innerHTML =
      '<div class="repoManager"><div class="repoRail"><h2>' +
      t('저장소 관리', 'Repository Management') +
      '</h2>' +
      categories
        .map(
          ([id, k, title, paths], i) =>
            (i === 4 ? '<h3>' + t('그룹', 'Groups') + '</h3>' : '') +
            '<button data-a="homeSection" data-v="' +
            esc(id) +
            '" aria-pressed="' +
            (id === section[0]) +
            '">' +
            icon(k) +
            '<span class="ell">' +
            esc(title) +
            '</span><small>' +
            paths.length +
            '</small></button>',
        )
        .join('') +
      '<div class="repoBottom">' +
      btn('workspaces', 'Layers', t('워크스페이스', 'Workspaces')) +
      btn('home', 'Plus', t('새 탭', 'New Tab')) +
      '</div></div>' +
      '<div class="manageMain"><div class="manageActions">' +
      actions +
      grow +
      search +
      '</div><div class="manageTitle"><h2>' +
      esc(section[2]) +
      '</h2>' +
      grow +
      (group
        ? (section[3].length ? btn('openGroup', 'FolderOpen', t('그룹 열기', 'Open group'), group) : '') +
          btn('groupMenu', 'Ellipsis', t('그룹 관리', 'Manage group'), group)
        : btn('createGroup', 'Plus', t('새 그룹', 'New group'))) +
      '</div>' +
      list +
      '</div></div>'
  } else {
    center.innerHTML =
      '<div class="newWorkspace"><div class="repoTasks"><h2>' +
      t('저장소', 'Repositories') +
      '</h2>' +
      actions +
      btn('homeSection', 'LayoutGrid', t('저장소 관리', 'Repository Management'), 'all') +
      '<h2>' +
      t('작업 공간', 'Workspace') +
      '</h2>' +
      btn('workspaces', 'Layers', t('워크스페이스', 'Workspaces')) +
      btn('settings', 'Settings', t('환경설정', 'Preferences')) +
      btn('keys', 'Command', t('키보드 단축키', 'Keyboard shortcuts')) +
      '</div><div class="recentArea">' +
      search +
      list +
      '</div></div>'
  }
  const input = $('#repoSearch'),
    results = $('#repoResults')
  function row(p) {
    const last = repoStatus.get(p)
    const favorite = stars.includes(p)
    const label = favorite ? t('즐겨찾기 해제', 'Remove favorite') : t('즐겨찾기 추가', 'Add favorite')
    return (
      '<div class="repoLine">' +
      '<button data-a="favorite" aria-label="' +
      label +
      '" class="' +
      (favorite ? 'saved' : '') +
      '" data-v="' +
      esc(p) +
      '">' +
      icon('Bookmark') +
      '</button>' +
      '<button data-a="open" data-v="' +
      esc(p) +
      '" title="' +
      esc(p) +
      '">' +
      icon('FolderGit2', 18) +
      '<span class="repoText"><strong class="ell">' +
      esc(name(p)) +
      '</strong><small class="ell">' +
      esc(p) +
      '</small></span>' +
      (last
        ? '<span class="repoState" title="' +
          t('마지막으로 확인한 상태', 'Last known status') +
          '">' +
          icon('GitBranch', 14) +
          '<span class="ell">' +
          esc(last.branch) +
          '</span><small>' +
          esc(last.changes ? last.changes + t('개 변경', ' changed') : t('변경 없음', 'Clean')) +
          '</small></span>'
        : '') +
      (tabs.includes(p) ? '<small class="opened">' + t('열림', 'Open') + '</small>' : '') +
      '</button>' +
      '<button data-a="repoOptions" data-v="' +
      esc(p) +
      '" aria-label="' +
      t('추가 작업', 'More actions') +
      '">' +
      icon('Ellipsis') +
      '</button></div>'
    )
  }
  function filterRepos() {
    homeQuery = input.value
    const q = homeQuery.trim().toLowerCase()
    const matches = (paths) =>
      paths.filter((p) =>
        (name(p) + ' ' + p + ' ' + (repoStatus.get(p)?.branch || '')).toLowerCase().includes(q),
      )
    const block = (title, paths) =>
      '<section>' + (title ? '<h3>' + title + '</h3>' : '') + paths.map(row).join('') + '</section>'
    const visible = matches(manage ? section[3] : all)
    const recent = recents.filter((p) => !stars.includes(p))
    if (!manage && !q && !recent.length && !stars.length) {
      results.innerHTML =
        '<h3>' +
        t('최근 저장소', 'Recent repositories') +
        '</h3><p class="repoEmpty">' +
        t('저장소를 열거나 복제하면 여기에 표시됩니다.', 'Open or clone a repository to see it here.') +
        '</p>' +
        (all.length ? btn('homeSection', 'LayoutGrid', t('모든 저장소', 'All repositories'), 'all') : '')
    } else if (!visible.length)
      results.innerHTML =
        '<p class="repoEmpty">' +
        (q
          ? t('검색 결과가 없습니다.', 'No matching repositories.')
          : t('표시할 저장소가 없습니다.', 'No repositories to show.')) +
        '</p>'
    else if (manage || q) results.innerHTML = block(manage ? '' : t('검색 결과', 'Search results'), visible)
    else
      results.innerHTML =
        (stars.length ? block(t('즐겨찾기', 'Favorites'), stars) : '') +
        (recent.length ? block(t('최근 저장소', 'Recent repositories'), recent) : '')
    for (const b of $$('#repoResults [data-a=favorite]')) {
      b.title = b.getAttribute('aria-label') || ''
      b.setAttribute('aria-pressed', String(stars.includes(b.dataset.v)))
    }
  }
  input.oninput = filterRepos
  input.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault()
      const first = results.querySelector('[data-a=open]')
      if (e.key === 'Enter') first?.click()
      else first?.focus()
    }
    if (e.key === 'Escape') {
      e.stopPropagation()
      homeQuery = input.value = ''
      filterRepos()
    }
  }
  results.onkeydown = (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    const items = $$('#repoResults [data-a=open]')
    const index = items.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)
    ;(items[index] || input).focus()
  }
  filterRepos()
  $('footer').innerHTML =
    icon('FolderGit2', 14) +
    esc(t('저장소 ', 'Repositories ') + all.length) +
    grow +
    btn('keys', 'Command', t('단축키', 'Shortcuts'))
}
