'use strict'
function bindBlocks(out) {
  let i = 0
  const tools = document.createElement('div')
  tools.className = 'flex blockActions'
  tools.innerHTML =
    '<button type="button" data-block="prev">‹</button><span></span><button type="button" data-block="next">›</button><button type="button" data-block="ours">현재 쪽</button><button type="button" data-block="theirs">상대 쪽</button><button type="button" data-block="both">두 변경 모두</button>'
  out.parentElement.querySelector('.flex').prepend(tools)
  function update(focus) {
    const blocks = conflictBlocks(out.value)
    tools.hidden = !blocks.length
    if (!blocks.length) return
    i = (i + blocks.length) % blocks.length
    tools.querySelector('span').textContent = i + 1 + ' / ' + blocks.length
    if (focus) {
      const b = blocks[i]
      out.focus()
      out.setSelectionRange(b.from, b.to)
      out.scrollTop = Math.max(0, (out.value.slice(0, b.from).split('\n').length - 2) * 24)
    }
  }
  tools.onclick = (e) => {
    const action = e.target.dataset.block
    if (!action) return
    if (action === 'prev' || action === 'next') i += action === 'prev' ? -1 : 1
    else {
      const b = conflictBlocks(out.value)[i]
      if (!b) return
      out.setRangeText(action === 'both' ? b.ours + b.theirs : b[action], b.from, b.to, 'end')
      out.dispatchEvent(new Event('input'))
    }
    update(true)
  }
  out.addEventListener('input', () => update(false))
  update(false)
}
function columnMenu(x, y) {
  const keys = ['브랜치 / 태그', '그래프', '커밋 메시지', '작성자', '날짜', 'SHA']
  popup(
    [
      ...keys.map((n, i) => ['toggleColumn', ((pref.off || []).includes(i) ? '○ ' : '✓ ') + n, i]),
      ['resetColumns', '열 기본값 복원'],
    ],
    x,
    y,
  )
}
function applyWidths() {
  const widths = pref.widths || {},
    off = pref.off || []
  const order = [0, 1, 2, ...(pref.order || [3, 4, 5])]
  const base = ['var(--ref)', 'var(--lanes)', 'minmax(150px,1fr)', '102px', '78px', '68px']
  const sheet = $('#customColumns') || document.createElement('style')
  sheet.id = 'customColumns'
  sheet.textContent =
    '@media(min-width:1251px){body:not(.compact) #scroll .row{grid-template-columns:' +
    order.map((i) => (off.includes(i) ? '0' : widths[i] ? widths[i] + 'px' : base[i])).join(' ') +
    '}' +
    off
      .map(
        (i) =>
          'body:not(.compact) #scroll .row>*:nth-child(' +
          (i + 1) +
          '){visibility:hidden;overflow:hidden;padding:0}',
      )
      .join('') +
    '}'
  if (!sheet.isConnected) document.head.append(sheet)
}
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('.cols')) {
    e.preventDefault()
    columnMenu(e.clientX, e.clientY)
  }
})
document.addEventListener('pointerdown', (e) => {
  const col = e.target.closest('[data-col]')
  if (!col || e.button !== 0) return
  const rect = col.getBoundingClientRect()
  if (rect.right - e.clientX > 8) return
  e.preventDefault()
  col.draggable = false
  const start = e.clientX
  const resize = (ev) => {
    pref.widths ??= {}
    pref.widths[col.dataset.col] = Math.max(50, Math.min(700, Math.round(rect.width + ev.clientX - start)))
    applyWidths()
  }
  document.addEventListener('pointermove', resize)
  const stop = () => {
    document.removeEventListener('pointermove', resize)
    col.draggable = true
    persist()
  }
  document.addEventListener('pointerup', stop, { once: true })
})
Object.assign(extra, {
  toggleColumn: (v) => {
    const off = pref.off || []
    if (off.length >= 5 && !off.includes(+v)) return
    pref.off = off.includes(+v) ? off.filter((n) => n !== +v) : off.concat(+v)
    persist()
    applyWidths()
  },
  resetColumns: () => {
    pref.widths = {}
    pref.off = []
    pref.order = [3, 4, 5]
    persist()
    columns()
    applyWidths()
  },
  columnMenu: (_, x, y) => columnMenu(x, y),
  shellOptions: () =>
    options(
      '새 터미널 셸',
      ['default', 'bash', 'zsh', 'sh', 'powershell.exe', 'pwsh.exe', 'cmd.exe', 'wsl.exe'].map((n) => [
        'chooseShell',
        n,
        n,
      ]),
    ),
  chooseShell: (v) => {
    pref.shell = v
    persist()
    toast('새 터미널 · ' + v)
  },
  sparse: async () => {
    const current = s
    const paths = await api('sparsePaths')
    if (current !== s) return
    modal(
      'Sparse Checkout',
      '<p>유지할 폴더를 한 줄에 하나씩 입력하세요.</p><textarea id="dirs" aria-label="유지할 폴더" placeholder="src"></textarea><button class="primary" id="applyDirs">적용</button>',
    )
    $('#dirs').value = paths.join('\n')
    $('#dirs').oninput = () => ($('#applyDirs').disabled = !$('#dirs').value.trim())
    $('#dirs').oninput()
    $('#dirs').focus()
    $('#applyDirs').onclick = () => {
      const value = $('#dirs').value.trim()
      if (!value) return
      dialog.close()
      change('sparse', { value }, '다른 경로의 추적 파일은 작업 폴더에서 숨겨집니다. 적용할까요?').catch(
        (e) => toast(e.message),
      )
    }
  },
  version: () =>
    simple(
      'Fjord · 개발판',
      '버전 0.3.1-dev.6\nGitHub Releases · Polar-Little-Lab/Fjord\n실기기 검증은 테스트용 복제본에서 먼저 사용하세요.',
    ),
})
applyWidths()
function commitText() {
  const body = $('#description').value
  return $('#message').value + (body ? '\n\n' + body : '')
}
Object.assign(extra, {
  clearBackups: () =>
    change('clearBackups', {}, '이 저장소의 파일 복구본을 모두 삭제할까요? 되돌릴 수 없습니다.'),
  releaseFlow: () =>
    ask(
      'Gitflow 마무리',
      [
        ['value', '대상', 'main'],
        ['tag', '태그', s.branch.split('/').slice(1).join('/')],
        ['back', '역병합 대상', 'develop'],
      ],
      (d) =>
        change(
          'flowFinish',
          { name: s.branch, ...d },
          s.branch +
            ' → ' +
            d.value +
            '에 병합하고 ' +
            d.tag +
            ' 태그 생성 후 ' +
            d.back +
            '에 역병합합니다. 충돌 시 완료한 단계는 유지됩니다. 계속할까요?',
        ),
    ),
})
for (const [kind, label] of Object.entries({
  approve: '리뷰 승인',
  closeIssue: '이슈 닫기',
  reopenIssue: '이슈 다시 열기',
})) {
  extra[kind] = async (number) => {
    const provider = localStorage.fjordProvider || 'github'
    if (confirm(s.root + ' · ' + provider + ' #' + number + ' · ' + label + ' 작업을 진행할까요?'))
      simple(label, await api('publish', { kind, provider, number }))
  }
}
