'use strict'
// Keep unfinished output in memory only, bound to both the index and the original bytes.
const mergeDrafts = new Map()
async function conflict(name) {
  const root = s.root
  const info = await api('conflictInfo', { name })
  if (s?.root !== root) return
  if (info.binary) return sidePicker(name, info)
  const data = await api('conflict', { name }).catch(() => null)
  if (s?.root !== root) return
  if (!data) return sidePicker(name, info)
  const { work, ours, theirs, base, size, current } = data
  const key = JSON.stringify([root, name])
  const draft = mergeDrafts.get(key)
  const restored = draft && draft.current === current && draft.marker === info.marker
  const remaining = s.changes.filter((f) => f.conflict && f.name !== name)
  const rebase = s.progress === 'rebase'
  const titles = rebase
    ? ['기준 이력 · Ours', '재적용할 변경 · Theirs']
    : ['현재 쪽 · Ours', '상대 쪽 · Theirs']
  function pane(i) {
    return (
      '<div class="sourcePane"><strong>' +
      titles[i] +
      '</strong><div class="flex"><button class="take" title="이 파일 전체로 결과 교체">전체 사용</button><button class="insert">선택 삽입</button><button class="selectSide">모두 선택</button></div><textarea aria-label="' +
      titles[i] +
      '" readonly spellcheck="false"></textarea><div class="mergeLines"></div></div>'
    )
  }
  modal(
    '충돌 해결 · ' + name,
    '<div class="mergeTop"><button id="lineMode">줄 선택</button><button id="fileMode">전체 파일</button><button id="original">공통 원본</button>' +
      grow +
      '<span class="dim" id="mergeHint" role="status"></span><button id="undoMerge" title="실행 취소">' +
      icon('Undo2', 15) +
      ' 실행 취소</button><button id="redoMerge">다시 실행</button></div>' +
      '<div class="tri">' +
      pane(0) +
      '<div><strong>병합 결과</strong><textarea id="mergeOut" aria-label="병합 결과" spellcheck="false"></textarea><div class="flex blockActions"><button data-block="prev" title="이전 충돌 · Shift + F7">↑</button><span id="mergePosition"></span><button data-block="next" title="다음 충돌 · F7">↓</button><button data-block="ours">' +
      (rebase ? '기준 쪽' : '현재 쪽') +
      '</button><button data-block="theirs">' +
      (rebase ? '재적용 쪽' : '상대 쪽') +
      '</button><button data-block="both">양쪽 모두</button><button data-block="reverse">역순 병합</button><button id="applyLines">선택 적용</button></div></div>' +
      pane(1) +
      '</div><div class="flex mergeFooter"><small id="remaining" role="status"></small>' +
      grow +
      (remaining.length
        ? '<button id="resolveNext">저장 후 다음 파일 (' + remaining.length + ')</button>'
        : '') +
      '<button class="primary" id="resolve">저장 후 스테이징</button></div>',
    true,
  )
  const [left, out, right] = $$('.tri textarea'),
    sources = [left, right],
    panes = $$('.sourcePane'),
    hint = $('#mergeHint')
  left.value = ours
  right.value = theirs
  out.value = work
  const initial = out.value
  if (restored) out.value = draft.value
  let mode = 'line',
    index = 0,
    blocks = [],
    chosen = [new Set(), new Set()],
    parts = [],
    busy = false
  let history = [initial],
    cursor = 0
  const note = (msg) => {
    hint.textContent = msg
    hint.title = msg
  }
  function numbers(t) {
    const first = Math.floor(t.scrollTop / 24) + 1
    t.parentElement.style.setProperty('--line-offset', -(t.scrollTop % 24) + 'px')
    t.parentElement.dataset.lines = Array.from(
      { length: Math.min(50, Math.max(0, t.value.split('\n').length - first + 1)) },
      (_, i) => first + i,
    ).join('\n')
  }
  for (const t of [left, out, right]) t.onscroll = () => numbers(t)
  function count() {
    const total = chosen[0].size + chosen[1].size
    $('#applyLines').disabled = !total
    $('#applyLines').textContent = total ? '선택 ' + total + '줄 적용' : '선택 적용'
    for (const [side, b] of $$('.selectSide').entries()) {
      b.disabled = !parts[side]?.length
      b.textContent =
        chosen[side].size && chosen[side].size === parts[side].length ? '선택 해제' : '모두 선택'
    }
  }
  function preview(focus = false) {
    const b = blocks[index]
    chosen = [new Set(), new Set()]
    const lines = !!b && mode === 'line'
    for (const [id, m] of [
      ['lineMode', 'line'],
      ['fileMode', 'file'],
      ['original', 'base'],
    ])
      $('#' + id).setAttribute('aria-pressed', String(m === mode))
    $('#lineMode').disabled = !b
    $('#original').disabled = !info.found.includes('1')
    $('.blockActions').hidden = !b
    $('#mergePosition').textContent = b ? index + 1 + ' / ' + blocks.length : ''
    $('#applyLines').hidden = !lines
    left.value = mode === 'base' ? base : ours
    for (const [i, p] of panes.entries()) {
      p.classList.toggle('picking', lines)
      const title = mode === 'base' && !i ? '공통 원본' : titles[i]
      p.querySelector('strong').textContent = title
      sources[i].setAttribute('aria-label', title)
      const list = p.querySelector('.mergeLines')
      const text = b ? (i ? b.theirs : b.ours) : ''
      parts[i] = text.match(/[^\n]*\n|[^\n]+$/g) || []
      list.replaceChildren()
      if (lines) {
        const append = () => {
          const start = list.childElementCount
          for (const [offset, line] of parts[i].slice(start, start + 300).entries()) {
            const n = start + offset,
              label = document.createElement('label')
            label.innerHTML =
              '<input type="checkbox" aria-label="' +
              title +
              ' ' +
              (n + 1) +
              '행"><span>' +
              (n + 1) +
              '</span><code></code>'
            label.lastElementChild.textContent = line.replace(/\n$/, '') || ' '
            const box = label.firstElementChild
            box.checked = chosen[i].has(n)
            box.onchange = () => {
              if (box.checked) chosen[i].add(n)
              else chosen[i].delete(n)
              count()
            }
            list.append(label)
          }
          if (list.childElementCount < parts[i].length) {
            const more = document.createElement('button')
            more.textContent = '다음 300줄 보기'
            more.onclick = () => {
              more.remove()
              append()
            }
            list.append(more)
          }
        }
        if (parts[i].length) append()
        else list.textContent = '이 구간에서 삭제됨'
        list.scrollTop = list.scrollLeft = 0
      }
      numbers(sources[i])
    }
    count()
    if (focus && b) {
      out.setSelectionRange(b.from, b.to)
      out.scrollTop = Math.max(0, (out.value.slice(0, b.from).split('\n').length - 2) * 24)
    }
    numbers(out)
  }
  function update(record = true, focus = false) {
    if (record && history[cursor] !== out.value) {
      history.splice(cursor + 1)
      history.push(out.value)
      if (history.length > 40 || history.length * Math.max(initial.length, out.value.length) > 12000000)
        history.shift()
      cursor = history.length - 1
    }
    $('#undoMerge').disabled = !cursor
    $('#redoMerge').disabled = cursor === history.length - 1
    mergeDrafts.delete(key)
    if (out.value !== initial) {
      mergeDrafts.set(key, { current, marker: info.marker, value: out.value })
      if (mergeDrafts.size > 8) mergeDrafts.delete(mergeDrafts.keys().next().value)
    }
    blocks = conflictBlocks(out.value, size)
    index = blocks.length ? Math.min(index, blocks.length - 1) : 0
    if (!blocks.length && mode === 'line') mode = 'file'
    const invalid = hasMarkers(out.value, size)
    $('#remaining').textContent = blocks.length
      ? '남은 충돌 ' + blocks.length + '개 · F7 / Shift + F7'
      : invalid
        ? '불완전한 충돌 표시를 확인하세요.'
        : '모든 충돌 표시를 정리했습니다.'
    for (const b of $$('#resolve,#resolveNext')) b.disabled = invalid
    note(out.value !== initial ? '임시 보관 중 · 앱 종료 시 삭제' : '')
    preview(focus)
  }
  function move(step) {
    if (!blocks.length) return
    index = (index + step + blocks.length) % blocks.length
    preview(true)
  }
  function undo(step) {
    if (!busy && history[cursor + step] !== undefined) {
      out.value = history[(cursor += step)]
      mode = conflictBlocks(out.value, size).length ? 'line' : 'file'
      update(false, true)
      out.focus({ preventScroll: true })
    }
  }
  $('#undoMerge').onclick = () => undo(-1)
  $('#redoMerge').onclick = () => undo(1)
  dialog.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'F7') {
      e.preventDefault()
      move(e.shiftKey ? -1 : 1)
    }
    if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault()
      undo(e.shiftKey || e.key.toLowerCase() === 'y' ? 1 : -1)
    }
  }
  for (const [id, m] of [
    ['lineMode', 'line'],
    ['fileMode', 'file'],
    ['original', 'base'],
  ])
    $('#' + id).onclick = () => {
      mode = m
      preview(true)
    }
  out.oninput = (e) => {
    if (!e.isComposing) update()
  }
  out.oncompositionend = () => update()
  out.onclick = () => {
    const active = blocks.findIndex((b) => out.selectionStart >= b.from && out.selectionStart < b.to)
    if (active >= 0 && active !== index) {
      index = active
      preview()
    }
  }
  for (const [side, t] of sources.entries()) {
    $$('.selectSide')[side].onclick = () => {
      const set = chosen[side]
      if (set.size === parts[side].length) set.clear()
      else parts[side].forEach((_, i) => set.add(i))
      panes[side].querySelectorAll('input').forEach((el, i) => (el.checked = set.has(i)))
      count()
    }
    $$('.take')[side].onclick = () => {
      if (out.value !== initial && !confirm('편집한 결과 전체를 교체할까요?')) return
      out.value = t.value
      update()
    }
    $$('.insert')[side].onclick = () => {
      if (t.selectionStart === t.selectionEnd) return note('삽입할 텍스트를 먼저 선택하세요.')
      out.setRangeText(
        t.value.slice(t.selectionStart, t.selectionEnd),
        out.selectionStart,
        out.selectionEnd,
        'end',
      )
      update()
    }
  }
  function apply(action) {
    const b = blocks[index]
    if (!b) return
    if (action === 'prev' || action === 'next') return move(action === 'prev' ? -1 : 1)
    const value =
      action === 'picked'
        ? parts.map((part, i) => part.filter((_, n) => chosen[i].has(n)).join('')).join('')
        : action === 'both'
          ? b.ours + b.theirs
          : action === 'reverse'
            ? b.theirs + b.ours
            : b[action]
    out.setRangeText(value, b.from, b.to, 'end')
    update(true, true)
    out.focus({ preventScroll: true })
  }
  for (const b of $$('[data-block]')) b.onclick = () => apply(b.dataset.block)
  $('#applyLines').onclick = () => apply('picked')
  async function save(next) {
    if (busy || waiting || s?.root !== root || hasMarkers(out.value, size)) return
    const value = out.value.replace(/\n/g, work.includes('\r\n') ? '\r\n' : '\n')
    busy = true
    const enabled = $$('dialog button:enabled,dialog input:enabled')
    enabled.forEach((el) => (el.disabled = true))
    out.readOnly = true
    note('저장 중…')
    try {
      await change('resolved', { name, current, previous: work, value })
      mergeDrafts.delete(key)
    } catch (err) {
      busy = false
      out.readOnly = false
      enabled.forEach((el) => (el.disabled = false))
      $('#remaining').textContent = err.message
      note('저장 실패 · 편집 내용 유지')
      return
    }
    if (!out.isConnected || !dialog.open) return
    dialog.close()
    const file = s?.changes.find((f) => f.conflict)
    if (next && file && s.root === root) go('conflict', file.name)
  }
  $('#resolve').onclick = () => save(false)
  if ($('#resolveNext')) $('#resolveNext').onclick = () => save(true)
  update(true, true)
  if (restored) note('임시 보관한 결과를 복원했습니다.')
}

function mergeForecast(single) {
  const { root, head, branch, refs } = s
  const followed = new Set(pref.forecastByRepo?.[root] || [])
  const candidates = refs.filter(
    (r) => ['heads', 'remotes'].includes(r.type) && !r.symbolic && !(r.type === 'heads' && r.name === branch),
  )
  modal(
    '병합 충돌 사전 검사',
    '<div class="reference"><p class="dim">기준 · ' +
      esc(branch) +
      ' (' +
      esc(head.slice(0, 8)) +
      ')　저장된 커밋끼리 비교합니다. 미커밋 변경은 포함되지 않습니다. 자동 검사할 브랜치를 선택하면 커밋 변경 시 사이드바에 결과를 표시합니다.</p>' +
      '<div class="refControls"><input type="search" id="forecastQuery" placeholder="브랜치 또는 충돌 파일 검색" aria-label="브랜치 또는 충돌 파일 검색"><select id="forecastScope" aria-label="검사 범위">' +
      (single ? '<option value="single">선택한 브랜치</option>' : '') +
      '<option value="heads">로컬</option><option value="remotes">원격 추적</option><option value="all">전체</option></select><button id="forecastOnly" aria-pressed="false">충돌만</button></div>' +
      '<div class="refTable" id="forecastRows" tabindex="0"></div><div class="refFooter"><span id="forecastStatus" role="status"></span>' +
      grow +
      '<button id="forecastRun">다시 검사</button></div></div>',
    true,
  )
  const input = $('#forecastQuery'),
    scope = $('#forecastScope'),
    only = $('#forecastOnly'),
    status = $('#forecastStatus'),
    table = $('#forecastRows'),
    run = $('#forecastRun')
  let sequence = 0,
    list = [],
    total = 0,
    active = false,
    problem = ''
  const live = (n) => dialog.open && table.isConnected && s?.root === root && sequence === n
  function draw() {
    const q = input.value.trim().toLowerCase()
    const conflicts = list.filter((r) => r.files?.length).length,
      errors = list.filter((r) => r.error).length
    const subset = list.filter(
      (r) =>
        (only.getAttribute('aria-pressed') !== 'true' || r.files?.length) &&
        [r.name, ...(r.files || [])].some((v) => v.toLowerCase().includes(q)),
    )
    status.textContent =
      problem ||
      list.length + ' / ' + total + '개 검사 · 충돌 ' + conflicts + '개 · 확인 불가 ' + errors + '개'
    run.textContent = active ? '검사 중지' : '다시 검사'
    table.innerHTML = subset.length
      ? '<table><thead><tr><th>자동</th><th>브랜치</th><th>병합 결과</th><th>예상 충돌 파일 · 클릭하여 비교</th></tr></thead><tbody>' +
        subset
          .map(
            (r) =>
              '<tr><td><input type="checkbox" data-follow="' +
              esc(r.name) +
              '" aria-label="' +
              esc(r.name) +
              ' 자동 검사" ' +
              (followed.has(r.name) ? 'checked' : '') +
              '></td><td>' +
              esc(r.name.replace(/^refs\/(heads|remotes)\//, '')) +
              '</td><td>' +
              (r.error
                ? '확인 불가'
                : r.files.length
                  ? '<span class="del">충돌 ' + r.files.length + '개</span>'
                  : '충돌 없음') +
              '</td><td>' +
              (r.files || [])
                .map((name) => btn('forecastFile', 'FileCode2', name, JSON.stringify([r.head, r.id, name])))
                .join('') +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table>'
      : '<p class="emptyOptions">' +
        (active ? '검사 중…' : problem ? '검사에 실패했습니다.' : '표시할 브랜치가 없습니다.') +
        '</p>'
  }
  async function inspect() {
    const n = ++sequence
    const names =
      scope.value === 'single'
        ? [single]
        : candidates
            .filter((r) => scope.value === 'all' || r.type === scope.value)
            .map((r) => 'refs/' + r.type + '/' + r.name)
    list = []
    total = names.length
    active = true
    problem = ''
    draw()
    try {
      for (let i = 0; i < total && live(n); i += 12) {
        const page = await api('predictMany', { head, names: names.slice(i, i + 12) })
        if (!live(n)) return
        list.push(...page)
        draw()
      }
    } catch (e) {
      if (live(n)) problem = e.message
    } finally {
      if (live(n)) {
        active = false
        draw()
      }
    }
  }
  table.onchange = (e) => {
    const name = e.target.dataset.follow
    if (!name || s?.root !== root) return
    if (e.target.checked) followed.add(name)
    else followed.delete(name)
    pref.forecastByRepo ??= {}
    pref.forecastByRepo[root] = [...followed].filter((n) =>
      refs.some((r) => 'refs/' + r.type + '/' + r.name === n),
    )
    persist()
    followForecasts()
  }
  input.oninput = draw
  only.onclick = () => {
    only.setAttribute('aria-pressed', String(only.getAttribute('aria-pressed') !== 'true'))
    draw()
  }
  scope.onchange = inspect
  run.onclick = () => {
    if (!active) return inspect()
    sequence++
    active = false
    draw()
  }
  input.focus()
  inspect()
}

// Opt-in per repository. Only inspect locally available commits, never fetch here.
let forecastCache = { key: '', results: new Map() }
function followForecasts() {
  if (!s?.head || typeof pref === 'undefined') return
  const { root, head, refs, branch } = s
  const tracked = pref.forecastByRepo?.[root] || []
  const targets = tracked.length
    ? refs
        .filter(
          (r) =>
            tracked.includes('refs/' + r.type + '/' + r.name) &&
            !r.symbolic &&
            !(r.type === 'heads' && r.name === branch),
        )
        .map((r) => ['refs/' + r.type + '/' + r.name, r.id])
    : []
  const key = JSON.stringify([root, head, targets])
  function paint() {
    if (s?.root !== root || s.head !== head || forecastCache.key !== key) return
    for (const row of $$('aside .refEntry')) {
      const parent = row.querySelector('[data-a=ref]')
      if (!parent) continue
      parent.querySelector('.forecastBadge')?.remove()
      const result = forecastCache.results.get('refs/' + row.dataset.key)
      if (!result) continue
      const badge = document.createElement('small')
      const count = result.files?.length
      badge.className = 'forecastBadge' + (count ? ' danger' : '')
      badge.textContent = result.error ? '?' : count ? '⚠ ' + count : '✓'
      badge.title = result.error
        ? '충돌 확인 불가'
        : count
          ? '예상 충돌 ' + count + '개 · ' + result.files.slice(0, 3).join(', ')
          : '예상 충돌 없음'
      badge.setAttribute('aria-label', badge.title)
      parent.append(badge)
    }
  }
  if (key === forecastCache.key) {
    if (targets.length) paint()
    return
  }
  const current = (forecastCache = { key, results: new Map() })
  paint()
  if (!targets.length) return
  const names = targets.map((pair) => pair[0])
  async function checkAll() {
    const rows = []
    for (let i = 0; i < names.length; i += 12) {
      if (current !== forecastCache || s?.root !== root || s.head !== head) break
      rows.push(...(await api('predictMany', { root, head, names: names.slice(i, i + 12) })))
    }
    return rows
  }
  checkAll()
    .then(
      (rows) => {
        for (const [name, id] of targets) {
          const row = rows.find((r) => r.name === name)
          current.results.set(name, row?.id === id && row.head === head ? row : { error: true })
        }
      },
      () => {
        for (const name of names) current.results.set(name, { error: true })
      },
    )
    .then(() => {
      if (current === forecastCache) paint()
    })
}
