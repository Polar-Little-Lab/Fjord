'use strict'

function returnSettings(category) {
  return btn('settingsSection', 'Settings', '환경설정', String(category))
}
extra.settingsSection = (category) => {
  settings()
  const tab = $$('.settingsRail button')[Number(category)]
  tab?.click()
  tab?.focus()
}
const isAppleKeyboard = /mac/i.test(navigator.platform)
function shortcutGroups() {
  const m = isAppleKeyboard ? '⌘' : 'Ctrl',
    alt = isAppleKeyboard ? 'Option' : 'Alt'
  const terminal = isAppleKeyboard ? '⌘+Option+' : 'Ctrl+Shift+'
  return [
    [
      '탭 및 창',
      [
        ['새 탭', m + '+T'],
        ['탭 닫기', m + '+W'],
        ['닫은 탭 또는 그룹 복원', m + '+Shift+T'],
        ['다음 탭', 'Ctrl+Tab'],
        ['이전 탭', 'Ctrl+Shift+Tab'],
        ['번호로 탭 선택', m + '+1–9'],
        ['왼쪽 패널 전환', m + '+J'],
        ['오른쪽 패널 전환', m + '+K'],
        ['환경설정', m + '+,'],
        ['단축키 보기', m + '+/'],
      ],
    ],
    [
      '검색 및 탐색',
      [
        ['명령 검색', m + '+P'],
        ['커밋 또는 Diff 검색', m + '+F'],
        ['전체 이력 상세 검색', m + '+Shift+F'],
        ['다음 · 이전 충돌', 'F7 / Shift+F7'],
        ['다음 검색 결과', 'Enter'],
        ['이전 검색 결과', 'Shift+Enter'],
        ['참조 필터', m + '+' + alt + '+F'],
        ['파일 탐색기', m + '+Shift+H'],
        ['다음 커밋', 'J'],
        ['이전 커밋', 'K'],
      ],
    ],
    [
      '브랜치 및 Git',
      [
        ['브랜치 전환', m + '+Shift+B'],
        ['브랜치 생성', m + '+B'],
        ['로컬 브랜치 이름 변경', 'F2'],
        ['Fetch', m + '+L'],
        ['실행 취소', m + '+Z'],
        ['다시 실행', m + '+Shift+Z'],
        ['다시 실행', m + '+Y'],
      ],
    ],
    [
      '변경 및 커밋',
      [
        ['선택 파일 스테이징', 'S'],
        ['선택 파일 스테이징 해제', 'U'],
        ['전체 스테이징', m + '+Shift+S'],
        ['전체 스테이징 해제', m + '+Shift+U'],
        ['커밋 메시지 입력', m + '+Shift+M'],
        ['커밋', m + '+Enter'],
        ['전체 스테이징 후 커밋', m + '+Shift+Enter'],
      ],
    ],
    [
      '선택 및 메뉴',
      [
        ['개별 선택', m + '+클릭'],
        ['범위 선택', 'Shift+클릭'],
        ['위로 범위 확장', 'Shift+↑'],
        ['아래로 범위 확장', 'Shift+↓'],
        ['현재 목록 전체 선택', m + '+A'],
        ['컨텍스트 메뉴', 'Shift+F10'],
        ['메뉴 닫기 또는 선택 해제', 'Esc'],
      ],
    ],
    [
      '터미널',
      [
        ['세션 추가', terminal + 'N'],
        ['세션 닫기', terminal + 'W'],
        ['번호로 세션 전환', terminal + '1–9'],
        ['이전 세션', isAppleKeyboard ? '⌘+Option+←' : 'Ctrl+Page Up'],
        ['다음 세션', isAppleKeyboard ? '⌘+Option+→' : 'Ctrl+Page Down'],
      ],
    ],
    [
      '사용자 지정',
      Object.entries(bindingNames).map(([action, name]) => [
        name,
        shortcutLabel(pref.bindings?.[action]),
        action,
      ]),
    ],
  ]
}
function keycaps(keys) {
  return keys
    ? '<span class="chord">' +
        keys
          .split('+')
          .map((k) => '<kbd>' + esc(k) + '</kbd>')
          .join('<span>+</span>') +
        '</span>'
    : '<span class="dim">미지정</span>'
}
function shortcutSheet(custom = false) {
  modal(
    '키보드 단축키',
    '<div class="reference"><div class="refControls"><input type="search" id="keySearch" aria-label="단축키 검색" placeholder="동작 또는 키 조합 검색"><select id="keyScope" aria-label="단축키 분류"><option value="">전체 분류</option>' +
      shortcutGroups()
        .map(([group]) => '<option>' + group + '</option>')
        .join('') +
      '</select></div>' +
      '<div class="refTable" tabindex="0"><table aria-label="키보드 단축키"><thead><tr><th>분류</th><th>동작</th><th>단축키</th></tr></thead><tbody id="keyRows"></tbody></table></div>' +
      '<div class="refFooter">' +
      returnSettings(1) +
      grow +
      '<span class="dim" id="keyCount" role="status"></span><button id="resetKeys" hidden>초기화</button><button id="customKeys"></button></div></div>',
    true,
  )
  const search = $('#keySearch'),
    scope = $('#keyScope'),
    body = $('#keyRows'),
    toggle = $('#customKeys')
  if (custom) scope.value = '사용자 지정'
  const normalize = (t) =>
    t
      .toLowerCase()
      .replace(/command|cmd|⌘/g, 'meta')
      .replace(/control/g, 'ctrl')
      .replace(/[+\s]/g, '')
  function draw() {
    const q = normalize(search.value)
    let count = 0
    body.innerHTML =
      shortcutGroups()
        .map(([group, items]) => {
          if (scope.value && scope.value !== group) return ''
          const matches = items.filter(
            ([name, keys, action]) =>
              (keys || scope.value === '사용자 지정') &&
              (search.value.includes('+')
                ? search.value
                    .split('+')
                    .every((token) =>
                      keys.split('+').some((k) => !token.trim() || normalize(k) === normalize(token)),
                    )
                : [group, name, keys, action || ''].some((t) => normalize(t).includes(q))),
          )
          count += matches.length
          return matches
            .map(
              ([name, keys, action], i) =>
                '<tr>' +
                (i ? '' : '<th scope="rowgroup" rowspan="' + matches.length + '">' + group + '</th>') +
                '<td>' +
                esc(name) +
                '</td><td>' +
                (action
                  ? '<button data-edit="' +
                    action +
                    '" aria-label="' +
                    esc(name) +
                    ' 변경">' +
                    keycaps(keys) +
                    icon('ChevronRight', 14) +
                    '</button>'
                  : keycaps(keys)) +
                '</td></tr>',
            )
            .join('')
        })
        .join('') || '<tr><td colspan="3" class="emptyRef">일치하는 단축키가 없습니다.</td></tr>'
    body.closest('.refTable').scrollTop = 0
    $('#keyCount').textContent = count + '개 동작'
    $('#resetKeys').hidden = scope.value !== '사용자 지정' || !Object.keys(pref.bindings || {}).length
    toggle.textContent = scope.value === '사용자 지정' ? '전체 보기' : '단축키 지정'
  }
  $('#resetKeys').onclick = () => {
    if (confirm('추가 단축키를 모두 해제할까요?')) {
      pref.bindings = {}
      persist()
      draw()
    }
  }
  toggle.onclick = () => {
    scope.value = scope.value === '사용자 지정' ? '' : '사용자 지정'
    search.value = ''
    draw()
    search.focus()
  }
  search.oninput = scope.onchange = draw
  dialog.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Escape' && search.value) {
      e.preventDefault()
      search.value = ''
      draw()
      search.focus()
    }
  }
  body.onclick = (e) => {
    const b = e.target.closest('[data-edit]')
    if (!b) return
    const key = b.dataset.edit
    if (!Object.hasOwn(bindingNames, key)) return
    if (body.querySelector('.keyEdit')) {
      draw()
      return body.querySelector('[data-edit="' + key + '"]')?.click()
    }
    const old = pref.bindings?.[key]
    const editor = document.createElement('div')
    editor.className = 'keyEdit'
    editor.innerHTML =
      '<input aria-label="새 단축키" placeholder="키 조합 입력" autocomplete="off"><button>저장</button>' +
      (old ? '<button>해제</button>' : '') +
      '<button>취소</button><small role="alert"></small>'
    b.replaceWith(editor)
    const input = editor.querySelector('input')
    let recorded = shortcutId(old)
    input.value = shortcutLabel(old)
    input.oninput = () => {
      recorded = /^[a-z]$/i.test(input.value) ? 'Alt+Shift+Key' + input.value.toUpperCase() : ''
    }
    const help = document.createElement('span')
    help.className = 'keyHelp dim'
    help.textContent = isAppleKeyboard
      ? 'Option, Option+Shift, ⌘+Shift 또는 기능 키'
      : 'Alt, Alt+Shift, Ctrl+Shift 또는 기능 키'
    editor.append(help)
    input.select()
    function finish(code) {
      pref.bindings ??= {}
      if (code) pref.bindings[key] = code
      else delete pref.bindings[key]
      persist()
      draw()
      body.querySelector('[data-edit="' + key + '"]')?.focus()
    }
    const save = () => {
      const code = recorded
      const duplicate =
        code && Object.keys(bindingNames).find((k) => k !== key && shortcutId(pref.bindings?.[k]) === code)
      if (!code || duplicate || reservedShortcut(code)) {
        editor.querySelector('small').textContent = duplicate
          ? bindingNames[duplicate] + '에 이미 지정됨'
          : reservedShortcut(code)
            ? '기본 단축키로 사용 중입니다.'
            : '조합 키와 영문·숫자 또는 기능 키를 누르세요.'
        return input.select()
      }
      finish(code)
    }
    const buttons = editor.querySelectorAll('button')
    buttons[0].onclick = save
    if (old) buttons[1].onclick = () => finish('')
    buttons[buttons.length - 1].onclick = draw
    input.onkeydown = (e) => {
      if (['Escape', 'Enter'].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Enter') save()
        else {
          draw()
          body.querySelector('[data-edit="' + key + '"]')?.focus()
        }
        return
      }
      if (e.key === 'Tab' || e.isComposing || ['Alt', 'Control', 'Meta', 'Shift'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      recorded = readShortcut(e)
      input.value = shortcutLabel(recorded)
      editor.querySelector('small').textContent = reservedShortcut(recorded)
        ? '기본 단축키로 사용 중입니다.'
        : recorded
          ? ''
          : '다른 키 조합을 선택하세요.'
    }
  }
  draw()
  search.focus()
}
function releaseBadge(label, active = false) {
  return '<span class="releaseBadge' + (active ? ' activeBadge' : '') + '">' + esc(label) + '</span>'
}
function appIdentity(version, detail) {
  return (
    '<div class="appIdentity"><img src="mark.png" width="48" height="48" alt=""><div><strong>Fjord</strong> ' +
    releaseBadge(version) +
    '<div class="dim">' +
    esc(detail) +
    '</div></div></div>'
  )
}
function versionSheet() {
  const v = document.body.dataset.version
  modal(
    '버전 정보',
    '<div class="reference">' +
      appIdentity(v, v.includes('-dev.') ? '개발 버전' : v.includes('-') ? '사전 배포' : '정식 배포') +
      '<div class="refTable"><table aria-label="버전 정보"><tbody><tr><th>프로젝트</th><td>Polar-Little-Lab / Fjord</td></tr><tr><th>업데이트 채널</th><td>' +
      (pref.previewReleases ? '정식 및 사전 배포' : '정식 배포만') +
      '</td></tr><tr><th>업데이트 확인</th><td>' +
      (pref.autoUpdateCheck ? '하루 한 번' : '수동') +
      '</td></tr></tbody></table></div><div class="refFooter">' +
      returnSettings(5) +
      grow +
      btn('checkUpdate', 'History', '릴리스 내역', '', 'primary') +
      '</div></div>',
  )
}
function releaseSheet(result, update, url) {
  const rows = result.releases
    .filter((r) => releaseKey(r.tagName))
    .sort((a, b) => compareTags(b.tagName, a.tagName))
  const current = releaseKey(result.version)
  modal(
    '릴리스 및 업데이트',
    '<div class="reference">' +
      appIdentity(
        result.version,
        update
          ? '새 버전 ' + update.tagName + ' 사용 가능'
          : (pref.previewReleases ? '정식 및 사전 배포' : '정식 배포') + ' 기준으로 새 업데이트가 없습니다.',
      ) +
      '<div class="refControls"><b>릴리스 내역</b>' +
      grow +
      '<select id="releaseChannel" aria-label="릴리스 목록 필터"><option value="">전체 채널</option><option value="stable">정식 배포</option><option value="preview">사전 배포</option></select></div>' +
      '<div class="refTable" tabindex="0"><table aria-label="릴리스 내역"><thead><tr><th>버전</th><th>배포일</th><th>채널</th><th>상태</th></tr></thead><tbody id="releaseRows"></tbody></table></div>' +
      '<div class="refFooter">' +
      returnSettings(5) +
      grow +
      btn('copy', 'Copy', '주소 복사', url) +
      (update && window.fetchFjord && /^v[0-9.]+(?:-rc\.\d+)?$/.test(update.tagName)
        ? btn('downloadUpdate', 'ArrowDownToLine', '다운로드 및 검증', update.tagName)
        : '') +
      (window.openFjordRelease
        ? btn('openRelease', null, 'GitHub에서 열기', update?.tagName || '', 'primary')
        : '') +
      '</div></div>',
    true,
  )
  const channel = $('#releaseChannel')
  channel.onchange = () => {
    $('#releaseRows').innerHTML =
      rows
        .filter((r) => !channel.value || !!r.isPrerelease === (channel.value === 'preview'))
        .map((r) => {
          const installed = current && compareTags(r.tagName, result.version) === 0
          const date = new Date(r.publishedAt)
          const day = Number.isFinite(+date) ? date.toLocaleDateString('sv-SE') : '—'
          return (
            '<tr><td>' +
            ('<button class="readNotes" aria-expanded="false" title="변경 내역 보기">' +
              icon('ChevronRight', 14) +
              esc(r.tagName) +
              '</button>') +
            '</td><td>' +
            esc(day) +
            '</td><td>' +
            releaseBadge(r.isPrerelease ? '사전 배포' : '정식') +
            '</td><td>' +
            (installed ? releaseBadge('설치됨', true) : r === update ? releaseBadge('업데이트', true) : '') +
            '</td></tr>'
          )
        })
        .join('') || '<tr><td colspan="4" class="emptyRef">해당 채널에 릴리스가 없습니다.</td></tr>'
    $('#releaseRows').closest('.refTable').scrollTop = 0
  }
  channel.onchange()
  const body = $('#releaseRows')
  body.onclick = async (e) => {
    const b = e.target.closest('.readNotes')
    if (!b) return
    const expanded = b.getAttribute('aria-expanded') === 'true'
    body.querySelector('.noteDetail')?.remove()
    body.querySelector('[aria-expanded=true]')?.setAttribute('aria-expanded', 'false')
    if (expanded) return
    const tag = b.textContent.trim()
    const row = body.insertRow(b.closest('tr').sectionRowIndex + 1)
    row.className = 'noteDetail'
    b.setAttribute('aria-expanded', 'true')
    const cell = row.insertCell()
    cell.colSpan = 4
    cell.textContent = '릴리스 노트를 불러오는 중…'
    b.scrollIntoView({ block: 'start' })
    try {
      const result = await api('releaseNotes', { value: tag })
      if (!cell.isConnected) return
      cell.innerHTML =
        renderReleaseNotes(result.body || '') +
        (window.openFjordRelease ? btn('openRelease', null, 'GitHub에서 원문 보기', tag) : '')
      b.scrollIntoView({ block: 'start' })
    } catch (err) {
      cell.textContent = err.message
    }
  }
}
function renderReleaseNotes(markdown) {
  const lines = markdown.trim().split(/\r?\n/)
  let html = ''
  const text = (t) => esc(t.replace(/\[([^\]]+)\]\(https?:[^)]+\)/g, '$1').replace(/\*\*/g, ''))
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    if (/^#{1,4} /.test(line)) html += '<h4>' + text(line.replace(/^#+ /, '')) + '</h4>'
    else if (line.startsWith('|') && /^\|[-: |]+\|$/.test(lines[i + 1] || '')) {
      const columns = (l) =>
        l
          .trim()
          .slice(1, -1)
          .split('|')
          .map((v) => text(v.trim()))
      html += '<table><thead><tr><th>' + columns(line).join('</th><th>') + '</th></tr></thead><tbody>'
      i++
      while (lines[i + 1]?.startsWith('|'))
        html += '<tr><td>' + columns(lines[++i]).join('</td><td>') + '</td></tr>'
      html += '</tbody></table>'
    } else html += '<p>' + text(line) + '</p>'
  }
  return html || '<p>등록된 변경 내역이 없습니다.</p>'
}
document.addEventListener('keydown', (e) => {
  if (!dialog.open || e.isComposing || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'f') return
  const field = $('dialog #keySearch,dialog #findOption')
  if (field) {
    e.preventDefault()
    field.select()
  }
})
async function diagnosticsSheet() {
  if (!s) return simple('시스템 정보', '저장소를 여세요.')
  const data = await api('diagnostics')
  const [platform, arch, node, git, ...objects] = data.split('\n')
  const labels = {
    count: '개별 객체',
    size: '개별 객체 용량 (KiB)',
    'in-pack': '팩 내부 객체',
    packs: '팩 파일',
    'size-pack': '팩 용량 (KiB)',
    'prune-packable': '정리 가능한 객체',
    garbage: '불필요한 파일',
    'size-garbage': '불필요한 파일 용량 (KiB)',
  }
  const rows = [
    ['운영체제', platform],
    ['아키텍처', arch],
    ['Node.js', node],
    ['Git', git.replace(/^git version /, '')],
    ...objects.map((line) => {
      const [k, v] = line.split(': ')
      return [Object.hasOwn(labels, k) ? labels[k] : k, v]
    }),
  ]
  modal(
    '시스템 정보',
    '<div class="reference"><div class="refTable" tabindex="0"><table aria-label="시스템 정보"><thead><tr><th>항목</th><th>값</th></tr></thead><tbody>' +
      rows.map(([k, v]) => '<tr><td>' + esc(k) + '</td><td>' + esc(v) + '</td></tr>').join('') +
      '</tbody></table></div><div class="refFooter">' +
      returnSettings(5) +
      grow +
      btn('copy', 'Copy', '정보 복사', data) +
      '</div></div>',
  )
}
