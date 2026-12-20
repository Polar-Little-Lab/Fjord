'use strict'
const termTabs = new Map()
let activeTerm
const termPanel = document.createElement('div')
termPanel.id = 'terminalPanel'
termPanel.hidden = true
document.body.append(termPanel)
termPanel.innerHTML =
  '<div id="termGrip" role="separator" aria-label="터미널 높이" aria-orientation="horizontal" aria-valuemin="22" aria-valuemax="78" tabindex="0"></div><div class="flex" id="termTabs"></div><div id="consoles"></div>'
const grip = $('#termGrip')
function sizeTerminal(percent, save = false) {
  const height = Math.max(22, Math.min(78, percent))
  termPanel.style.setProperty('--terminal-height', height + 'vh')
  grip.setAttribute('aria-valuenow', String(Math.round(height)))
  if (save) {
    pref.termHeight = height
    persist()
  }
  if (!termPanel.hidden) termTabs.get(activeTerm)?.fit.fit()
}
sizeTerminal(pref.termHeight || 38)
grip.ondblclick = () => sizeTerminal(38, true)
grip.onkeydown = (e) => {
  if (!['ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return
  e.preventDefault()
  sizeTerminal(
    e.key === 'Home' ? 38 : Number(grip.getAttribute('aria-valuenow')) + (e.key === 'ArrowUp' ? 5 : -5),
    true,
  )
}
grip.onpointerdown = (e) => {
  if (e.button !== 0) return
  grip.setPointerCapture(e.pointerId)
  const base = termPanel.offsetHeight,
    start = e.clientY
  grip.onpointermove = (ev) => sizeTerminal(((base + start - ev.clientY) * 100) / innerHeight)
  grip.onlostpointercapture = () => {
    grip.onpointermove = null
    sizeTerminal(Number(grip.getAttribute('aria-valuenow')), true)
  }
}
function drawTermTabs() {
  $('#termTabs').innerHTML =
    [...termTabs]
      .map(
        ([id, t]) =>
          btn('termTab', 'SquareTerminal', t.title, id, id === activeTerm ? 'active' : '') +
          btn('termClose', 'X', '', id),
      )
      .join('') +
    btn('termNew', 'Plus') +
    grow +
    btn('termHide', 'PanelBottom')
  for (const [id, item] of termTabs) item.el.hidden = id !== activeTerm
  $('#termTabs .active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  const current = termTabs.get(activeTerm)
  current?.fit.fit()
  current?.term.focus()
}
async function newTerm(auth = false) {
  const root = s.root,
    title = s.name
  if (!window.nativeTerminal)
    return simple('내장 터미널', '데스크톱 앱에서 사용할 수 있습니다. npm run desktop으로 실행하세요.')
  if (!window.Terminal || !window.FitAddon) throw Error('터미널 패키지를 확인하세요.')
  termPanel.hidden = false
  const el = document.createElement('div')
  $('#consoles').append(el)
  const term = new Terminal({ fontSize: 13, cursorBlink: true, theme: { background: '#161921' } }),
    fit = new FitAddon.FitAddon()
  term.loadAddon(fit)
  term.open(el)
  fit.fit()
  let id
  try {
    id = await nativeTerminal.open(
      root,
      term.cols,
      term.rows,
      pref.shell || 'default',
      auth === true ? pref.cliByRepo?.[root] : undefined,
    )
  } finally {
    if (!id) {
      el.remove()
      term.dispose()
      if (!termTabs.size) termPanel.hidden = true
    }
  }
  if (!id) return
  termTabs.set(id, { term, fit, el, title, root })
  term.onData((text) => nativeTerminal.input(id, text))
  term.onResize(({ cols, rows }) => nativeTerminal.resize(id, cols, rows))
  activeTerm = id
  drawTermTabs()
  return id
}
window.nativeTerminal?.listen((id, text) => termTabs.get(id)?.term.write(text))
window.addEventListener('resize', () => {
  if (!termPanel.hidden) termTabs.get(activeTerm)?.fit.fit()
})
Object.assign(extra, {
  terminal: () => {
    if (!termPanel.hidden) return extra.termHide()
    if (!termTabs.size) return newTerm()
    termPanel.hidden = false
    drawTermTabs()
  },
  termNew: newTerm,
  termHide: () => {
    termPanel.hidden = true
  },
  termTab: (id) => {
    activeTerm = id
    drawTermTabs()
  },
  termClose: (id) => {
    const item = termTabs.get(id)
    if (!item || !confirm('터미널 세션을 종료할까요?')) return
    nativeTerminal.close(id)
    item.term.dispose()
    item.el.remove()
    termTabs.delete(id)
    activeTerm = [...termTabs.keys()].at(-1)
    termPanel.hidden = !termTabs.size
    drawTermTabs()
  },
})
