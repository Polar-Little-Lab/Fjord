'use strict'
const tabFamilies = new Map()
const recentClosures = []
function tabSet(path) {
  const family = tabFamilies.get(path)
  return family && !pref.noTabGroups ? tabs.filter((p) => tabFamilies.get(p) === family) : [path]
}
function collectTabs() {
  if (s?.trees.length) {
    const family = s.trees[0].path
    const paths = s.trees.map((t) => t.path)
    for (const [p, main] of tabFamilies) if (main === family && !paths.includes(p)) tabFamilies.delete(p)
    for (const p of paths) tabFamilies.set(p, family)
  }
  if (pref.noTabGroups) return
  const ordered = [],
    groups = new Map()
  for (const path of tabs) {
    const key = tabFamilies.get(path) || path
    if (!groups.has(key)) {
      groups.set(key, [])
      ordered.push(groups.get(key))
    }
    groups.get(key).push(path)
  }
  tabs = ordered.flat()
}
function decorateTabs() {
  const header = $('#tabs')
  const grouped = new Map()
  for (const b of $$('#tabs .tab [data-a=open]')) {
    const path = b.dataset.v,
      family = tabFamilies.get(path)
    if (!family || pref.noTabGroups || tabSet(path).length < 2) continue
    const tab = b.closest('.tab')
    if (!grouped.has(family)) {
      const wrap = document.createElement('div')
      wrap.className = 'treeTabs'
      wrap.dataset.family = family
      const handle = document.createElement('button')
      handle.className = 'treeHandle'
      handle.draggable = true
      handle.title = family + ' · 그룹 이동 / 그룹 메뉴'
      handle.setAttribute('aria-label', handle.title)
      handle.onclick = handle.oncontextmenu = (e) => {
        consume(e)
        const rect = handle.getBoundingClientRect()
        popup(
          [
            ['closeFamily', '그룹 닫기', path],
            ['copy', '대표 저장소 경로 복사', family],
          ],
          rect.left,
          rect.bottom,
        )
      }
      wrap.append(handle)
      header.insertBefore(wrap, tab)
      grouped.set(family, wrap)
    }
    grouped.get(family).append(tab)
  }
  header.querySelector('.tab.current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  if (s) savePref('activeTab', s.root)
}
function rememberClosed(paths) {
  if (!paths.length) return
  recentClosures.unshift({
    paths: paths.map((p) => [p, tabs.indexOf(p)]),
    active: paths.includes(s?.root) ? s.root : paths[0],
  })
  recentClosures.splice(20)
}
async function closeTabs(paths, preferred) {
  if (!paths.length) return
  const remain = tabs.filter((p) => !paths.includes(p))
  const idx = tabs.indexOf(s?.root)
  if (s && paths.includes(s.root) && remain.length) {
    const next = remain.includes(preferred) ? preferred : remain[Math.min(idx, remain.length - 1)]
    const before = s.root
    await openRoot('open', next)
    if (s?.root !== next) return
    rememberClosed(paths)
    recentClosures[0].active = before
  } else rememberClosed(paths)
  tabs = tabs.filter((p) => !paths.includes(p))
  if (s && !tabs.includes(s.root)) return act('home')
  render()
}
async function reopenTabs() {
  const item = recentClosures.find((r) => r.paths.some(([p]) => !tabs.includes(p)))
  if (!item) return toast('다시 열 탭이 없습니다.')
  const missing = item.paths.filter(([p]) => !tabs.includes(p))
  const path = missing.some(([p]) => p === item.active) ? item.active : missing[0][0]
  await openRoot('open', path)
  if (s?.root !== path) return
  tabs = tabs.filter((t) => t !== path)
  for (const [p, i] of missing) if (!tabs.includes(p)) tabs.splice(i, 0, p)
  recentClosures.splice(recentClosures.indexOf(item), 1)
  render()
}
function tabPicker() {
  const rows = []
  for (const t of tabs) {
    const group = tabSet(t)
    const title = pref.aliases[t] || t.split(/[\\/]/).pop()
    const prefix = group.length > 1 ? tabFamilies.get(t).split(/[\\/]/).pop() + '  ›  ' : ''
    rows.push(['open', (t === s?.root ? '✓  ' : '') + prefix + title + '   ·   ' + t, t])
  }
  if (recentClosures.length) rows.push(['reopenTabs', '최근 닫은 탭 다시 열기'])
  options('열린 탭', rows)
}
Object.assign(extra, {
  pickTab: tabPicker,
  reopenTabs,
  toggleTabGroups: () => {
    pref.noTabGroups = !pref.noTabGroups
    persist()
    render()
  },
  closeFamily: (p) => closeTabs(tabSet(p)),
  closeSiblings: (p) =>
    closeTabs(
      tabSet(p).filter((t) => t !== p),
      p,
    ),
  closeOthers: (p) => closeTabs(tabs.filter((t) => t !== p)),
  closeRight: (p) => {
    if (tabs.includes(p)) return closeTabs(tabs.slice(tabs.indexOf(p) + 1), p)
  },
})
let movingTabs
document.addEventListener('dragstart', (e) => {
  const handle = e.target.closest('.treeHandle')
  if (!handle) return
  movingTabs = tabSet(handle.parentElement.querySelector('[data-a=open]').dataset.v)
  e.dataTransfer.setData('text/plain', movingTabs.join('\n'))
})
document.addEventListener('dragend', () => (movingTabs = null))
document.addEventListener('dragover', (e) => {
  if (movingTabs && e.target.closest('#tabs')) e.preventDefault()
})
document.addEventListener(
  'drop',
  (e) => {
    if (!movingTabs || !e.target.closest('#tabs')) return
    consume(e)
    const target = e.target.closest('.treeTabs,.tab')?.querySelector('[data-a=open]')?.dataset.v
    const moving = movingTabs
    movingTabs = null
    if (moving.includes(target)) return
    const index = tabs.indexOf(moving[0]),
      group = target ? tabSet(target) : []
    const after = index < tabs.indexOf(group[0])
    tabs = tabs.filter((t) => !moving.includes(t))
    const dest = !target ? tabs.length : after ? tabs.indexOf(group.at(-1)) + 1 : tabs.indexOf(group[0])
    tabs.splice(dest, 0, ...moving)
    render()
  },
  true,
)
document.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing || waiting || dialog.open || e.target.closest('#terminalPanel')) return
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.code === 'KeyT') {
      consume(e)
      go('reopenTabs')
    }
  },
  true,
)
