'use strict'
let pickedFiles = new Set(),
  fileAnchor,
  commitAnchor = '',
  transfer,
  menuOrigin
const fileButton = 'article .group button.file'
function fileRows(group) {
  return [...group.querySelectorAll('button.file')].filter((b) => !b.closest('details:not([open])'))
}
function paintFiles() {
  for (const group of $$('article .group')) {
    const rows = fileRows(group)
    let count = 0
    for (const b of rows) {
      const yes = pickedFiles.has(b)
      b.classList.toggle('picked', yes)
      b.setAttribute('aria-pressed', String(yes))
      if (yes) count++
    }
    const all = group.querySelector('.bar button')
    if (!all) continue
    const cached = group.dataset.side === 'cached'
    if (count === 1 && !fileQuery) count = 0
    const mixed = !cached && s?.changes.some((f) => f.conflict)
    const label = (count ? count + '개' : mixed ? '충돌 제외' : '전체') + (cached ? ' 해제' : ' 추가')
    all.querySelector('span').textContent = label
    all.title = count ? label : fileQuery ? '전체 작업은 필터를 지운 후 사용할 수 있습니다.' : label
    all.setAttribute('aria-label', label)
    const blocked =
      mixed &&
      (count
        ? rows.some((b) => pickedFiles.has(b) && b.parentElement.querySelector('[data-a=conflict]'))
        : !s.changes.some((f) => f.y !== ' ' && !f.conflict))
    all.disabled = blocked || (!count && (!rows.length || !!fileQuery))
    all.classList.toggle('applyPicked', !!count)
  }
}
function clearFiles() {
  if (pickedFiles.size) currentFile = null
  pickedFiles.clear()
  fileAnchor = null
  paintFiles()
}
function selectFiles(b, range = false, add = false) {
  const group = b.closest('.group'),
    rows = fileRows(group)
  if (!group.contains(fileAnchor)) {
    fileAnchor = b
    pickedFiles.clear()
  }
  if (!add) pickedFiles.clear()
  if (range && rows.includes(fileAnchor)) {
    const i = rows.indexOf(fileAnchor),
      j = rows.indexOf(b)
    for (const f of rows.slice(Math.min(i, j), Math.max(i, j) + 1)) pickedFiles.add(f)
  } else {
    if (add && pickedFiles.has(b)) pickedFiles.delete(b)
    else pickedFiles.add(b)
    fileAnchor = b
  }
  currentFile = pickedFiles.has(b) ? b.dataset.v : null
  staged = b.dataset.a === 'cached'
  paintFiles()
}
function pickedPaths() {
  return [...pickedFiles]
    .filter((b) => b.isConnected && !b.closest('details:not([open])'))
    .map((b) => b.dataset.v)
}
async function applyPicked() {
  const names = pickedPaths()
  if (!names.length) return
  const cached = fileAnchor.dataset.a === 'cached'
  await change(cached ? 'unstageFiles' : 'stageFiles', { names, snapshot: s.snapshot })
  toast(names.length + '개 파일 ' + (cached ? '스테이징 해제' : '스테이징 완료'))
}
function multiSelect(id, range) {
  const ids = viewState.results || []
  if (!ids.includes(id)) return
  if (!marked.size && ids.includes(selected)) marked.add(selected)
  const i = ids.indexOf(ids.includes(commitAnchor) ? commitAnchor : selected),
    j = ids.indexOf(id)
  if (range && i >= 0) marked = new Set(ids.slice(Math.min(i, j), Math.max(i, j) + 1))
  else {
    if (marked.has(id)) marked.delete(id)
    else marked.add(id)
    commitAnchor = id
  }
  paintCommits()
}
function paintCommits() {
  for (const b of $$('#scroll .row[data-a=commitRow]')) b.classList.toggle('marked', marked.has(b.dataset.v))
  const badge = $('#commitSelection')
  if (badge) {
    badge.hidden = !marked.size
    badge.textContent = marked.size + '개 선택'
  }
}
function commitActions(x, y) {
  const ids = viewState.results.filter((id) => marked.has(id))
  if (!ids.length) return
  popup(
    [
      ids.length > 1 && ['compareRefs', '선택 양 끝 커밋 비교', JSON.stringify([ids.at(-1), ids[0]])],
      ['copyCommits', ids.length + '개 SHA 복사'],
      ['copySubjects', '커밋 메시지 목록 복사'],
      ['cherries', ids.length + '개 Cherry-pick'],
      ['clearMarks', '선택 해제'],
    ],
    x,
    y,
  )
}
Object.assign(extra, {
  applyPicked,
  selectionPatch: async () => {
    const bytes = await api('selectionPatch', {
      names: pickedPaths(),
      cached: fileAnchor.dataset.a === 'cached',
      snapshot: s.snapshot,
    })
    download(
      Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)),
      'selection.patch',
    )
  },
  stashSelected: async () => {
    const current = s,
      names = pickedPaths(),
      cached = fileAnchor.dataset.a === 'cached'
    const data = await form(
      names.length + '개 파일 보관',
      [['value', '스테이징 및 작업 변경을 함께 보관합니다. 이름을 입력하세요.']],
      '보관',
    )
    if (data && current === s && data.value.trim())
      await change('stashFilesSelected', { ...data, names, cached, snapshot: s.snapshot })
  },
  copyPaths: () => go('copy', pickedPaths().join('\n')),
  clearMarks: () => {
    marked.clear()
    commitAnchor = ''
    paintCommits()
  },
  copyCommits: () => go('copy', viewState.results.filter((id) => marked.has(id)).join('\n')),
  copySubjects: () =>
    go(
      'copy',
      s.log
        .filter((c) => marked.has(c.id))
        .map((c) => c.title)
        .join('\n'),
    ),
  commitActions,
  ignoreOptions: (name) => {
    const base = name.split('/').pop(),
      dot = base.lastIndexOf('.'),
      slash = name.lastIndexOf('/')
    const rows = [['ignore', '이 파일만 · ' + name, name]]
    if (dot > 0 && dot < base.length - 1)
      rows.push([
        'ignoreRule',
        '확장자 · *' + base.slice(dot),
        JSON.stringify([name, 'extension', '*' + base.slice(dot)]),
      ])
    if (slash > 0)
      rows.push([
        'ignoreRule',
        '폴더 전체 · ' + name.slice(0, slash + 1),
        JSON.stringify([name, 'folder', '/' + name.slice(0, slash + 1)]),
      ])
    options('무시 규칙 · 추적 중인 파일은 유지', rows)
  },
  ignoreRule: (value) => {
    const [name, mode, rule] = JSON.parse(value)
    return change('ignore', { name, mode }, rule + ' 규칙을 .gitignore에 추가할까요?')
  },
})
function consume(e) {
  e.preventDefault()
  e.stopImmediatePropagation()
}
document.addEventListener(
  'click',
  (e) => {
    if (!s || waiting || dialog.open) return
    const b = e.target.closest(fileButton)
    const a = e.target.closest('article .group button')
    if (b) {
      const multi = e.ctrlKey || e.metaKey || e.shiftKey
      selectFiles(b, e.shiftKey, e.ctrlKey || e.metaKey)
      if (multi) {
        consume(e)
        menu.hidden = true
      }
    } else if (
      a &&
      a.dataset.a !== 'conflict' &&
      (a.classList.contains('applyPicked') ||
        (pickedFiles.size > 1 && pickedFiles.has(a.parentElement.querySelector('.file'))))
    ) {
      consume(e)
      menu.hidden = true
      go('applyPicked')
    }
  },
  true,
)
document.addEventListener(
  'toggle',
  (e) => {
    if (e.target.matches('details.folder') && !e.target.open) {
      for (const b of pickedFiles) if (e.target.contains(b)) pickedFiles.delete(b)
      if (e.target.contains(fileAnchor)) fileAnchor = [...pickedFiles][0]
      currentFile = null
      paintFiles()
    }
  },
  true,
)
document.addEventListener(
  'contextmenu',
  (e) => {
    if (dialog.open || waiting) return
    menuOrigin = e.target.closest('button')
    const header = e.target.closest('aside summary')
    if (header) {
      const type = { 로컬: 'heads', 원격: 'remotes', 태그: 'tags', 스태시: 'stash' }[
        header.parentElement.dataset.key
      ]
      const items = type && refGroupMenu(type)
      if (items?.length) {
        consume(e)
        menuOrigin = header
        popup(items, e.clientX, e.clientY)
      }
      return
    }
    const tab = e.target.closest('#tabs .tab')?.querySelector('[data-a=open]')
    if (tab) {
      consume(e)
      const path = tab.dataset.v
      popup(
        [
          ['close', '닫기', path],
          tabSet(path).length > 1 && ['closeFamily', '워크트리 그룹 닫기', path],
          tabSet(path).length > 1 && ['closeSiblings', '그룹에서 다른 탭 닫기', path],
          recentClosures.length && ['reopenTabs', '최근 닫은 탭 다시 열기'],
          tabs.length > 1 && ['closeOthers', '다른 탭 닫기', path],
          tabs.at(-1) !== path && ['closeRight', '오른쪽 탭 닫기', path],
          ['copy', '저장소 경로 복사', path],
          ['alias', '별칭 설정', path],
          ['favorite', '즐겨찾기 전환', path],
        ],
        e.clientX,
        e.clientY,
      )
      return
    }
    const b = e.target.closest(fileButton)
    if (!b) return
    if (!pickedFiles.has(b)) selectFiles(b)
    if (pickedFiles.size > 1) {
      consume(e)
      const left = b.closest('article').getBoundingClientRect().left
      const names = new Set(pickedPaths())
      const canExport = !s.changes.some((f) => names.has(f.name) && (f.x === '?' || f.conflict))
      popup(
        [
          [
            'applyPicked',
            pickedFiles.size + '개 파일 ' + (b.dataset.a === 'cached' ? '스테이징 해제' : '스테이징'),
          ],
          ['stashSelected', '선택 파일 보관…'],
          canExport && ['selectionPatch', '선택 파일 패치 내보내기'],
          ['copyPaths', '선택 경로 복사'],
          ['clearPicked', '선택 해제'],
        ],
        left - 270,
        e.clientY,
      )
    }
  },
  true,
)
extra.clearPicked = () => {
  clearFiles()
  currentFile = null
}
function resetTransfer() {
  transfer = null
  for (const b of $$('.dropHere')) b.classList.remove('dropHere')
}
document.addEventListener('dragstart', (e) => {
  if (!s || waiting || e.target.closest('[data-a=ref]')) return
  const b = e.target.closest(fileButton + ',#scroll [data-a=commitRow]')
  if (!b) return
  if (b.matches('.file')) {
    if (!pickedFiles.has(b)) selectFiles(b)
    transfer = { state: s, side: b.dataset.a }
    e.dataTransfer.setData('text/plain', pickedPaths().join('\n'))
  } else {
    if (!marked.has(b.dataset.v)) {
      marked = new Set([b.dataset.v])
      paintCommits()
    }
    transfer = { state: s, side: 'commit' }
    e.dataTransfer.setData('text/plain', b.dataset.v)
  }
  e.dataTransfer.effectAllowed = 'copyMove'
})
function dropTarget(e) {
  if (!transfer || transfer.state !== s || waiting) return
  if (transfer.side === 'commit') {
    const row = e.target.closest('#scroll [data-a=commitRow]')
    if (row && !e.target.closest('[data-a=ref]') && marked.size === 1 && !marked.has(row.dataset.v))
      return row
    const ref = e.target.closest('[data-a=ref]')
    if (ref?.dataset.v === 'heads/' + s.branch && !s.detached && !s.progress) return ref
    if (!s.detached && !s.progress) return e.target.closest('#scroll [data-a=wip]')
    return
  }
  const group = e.target.closest('article .group')
  if (group && group.dataset.side !== transfer.side) return group
}
document.addEventListener('dragover', (e) => {
  if (!transfer) return
  const target = dropTarget(e)
  for (const b of $$('.dropHere')) if (b !== target) b.classList.remove('dropHere')
  if (!target) return
  e.preventDefault()
  target.classList.add('dropHere')
  e.dataTransfer.dropEffect = transfer.side === 'commit' ? 'copy' : 'move'
})
document.addEventListener(
  'drop',
  (e) => {
    if (!transfer) return
    const target = dropTarget(e),
      side = transfer.side
    resetTransfer()
    if (!target) return
    consume(e)
    if (target.dataset.a === 'commitRow')
      popup(
        [['compareRefs', '두 커밋 비교', JSON.stringify([target.dataset.v, [...marked][0]])]],
        e.clientX,
        e.clientY,
      )
    else if (side === 'commit')
      popup([['cherries', marked.size + '개 → ' + s.branch + ' Cherry-pick']], e.clientX, e.clientY)
    else go('applyPicked')
  },
  true,
)
document.addEventListener('dragend', resetTransfer)
document.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing || dialog.open || waiting || e.target.closest('#terminalPanel')) return
    const k = e.key.toLowerCase(),
      mod = e.ctrlKey || e.metaKey
    if (!menu.hidden) {
      const buttons = [...menu.querySelectorAll('button:not(:disabled)')]
      const i = buttons.indexOf(document.activeElement)
      if (k === 'escape') {
        consume(e)
        menu.hidden = true
        menuOrigin?.focus({ preventScroll: true })
        return
      }
      if (['arrowup', 'arrowdown', 'home', 'end', 'tab'].includes(k)) {
        consume(e)
        const up = k === 'arrowup' || (k === 'tab' && e.shiftKey)
        buttons[
          k === 'home'
            ? 0
            : k === 'end'
              ? buttons.length - 1
              : i < 0
                ? up
                  ? buttons.length - 1
                  : 0
                : (i + (up ? -1 : 1) + buttons.length) % buttons.length
        ]?.focus()
        return
      }
      if (k === 'enter' && i < 0) {
        consume(e)
        buttons[0]?.focus()
        return
      }
      if (i >= 0) return
    }
    if (!s || e.target.closest('input,textarea,select,[contenteditable]')) return
    if (mod && k === 'c' && !window.getSelection()?.toString()) {
      if (pickedFiles.size) {
        consume(e)
        go('copyPaths')
        return
      }
      if (marked.size) {
        consume(e)
        go('copyCommits')
        return
      }
    }
    const f = e.target.closest(fileButton)
    if (k === 'escape' && (pickedFiles.size > 1 || marked.size)) {
      consume(e)
      extra.clearPicked()
      extra.clearMarks()
      return
    }
    if ((k === 'f10' && e.shiftKey) || k === 'contextmenu') {
      const b =
        f ||
        e.target.closest(
          'article .folder summary,aside summary,[data-a=ref],#tabs .tab button,#scroll .row',
        ) ||
        $('#scroll .row.marked') ||
        $('#scroll .row.selected')
      if (!b) return
      consume(e)
      const rect = b.getBoundingClientRect()
      b.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: rect.left + 20,
          clientY: rect.bottom,
        }),
      )
      if (!menu.hidden) menu.querySelector('button')?.focus()
      return
    }
    const folder = e.target.closest('article summary')
    if (folder && !mod && ['arrowleft', 'arrowright'].includes(k)) {
      consume(e)
      const el = folder.parentElement
      if (k === 'arrowleft' && !el.open) el.parentElement.closest('details')?.firstElementChild?.focus()
      else if (k === 'arrowright' && el.open) el.querySelector('details summary,button.file')?.focus()
      else el.open = k === 'arrowright'
      return
    }
    if (f && !mod && k === 'arrowleft' && f.closest('details.folder')) {
      consume(e)
      f.closest('details.folder').firstElementChild.focus()
      return
    }
    if (f) {
      const group = f.closest('.group'),
        rows = fileRows(group)
      if (mod && k === 'a') {
        consume(e)
        pickedFiles = new Set(rows)
        fileAnchor = f
        paintFiles()
        return
      }
      if (!mod && ['arrowup', 'arrowdown', 'home', 'end'].includes(k)) {
        consume(e)
        const next =
          rows[
            k === 'home' ? 0 : k === 'end' ? rows.length - 1 : rows.indexOf(f) + (k === 'arrowdown' ? 1 : -1)
          ]
        if (next) {
          if (!group.contains(fileAnchor)) fileAnchor = f
          selectFiles(next, e.shiftKey)
          next.focus()
        }
        return
      }
    }
    if (mod && k === 'a' && e.target.closest('#scroll') && viewState.results.length) {
      consume(e)
      marked = new Set(viewState.results)
      paintCommits()
      return
    }
    if (!mod && !e.altKey && !e.shiftKey && ['s', 'u'].includes(k) && (f || pickedFiles.size)) {
      consume(e)
      if (f && !pickedFiles.has(f)) selectFiles(f)
      if (fileAnchor?.dataset.a === (k === 's' ? 'working' : 'cached')) go('applyPicked')
      return
    }
    if (!mod && e.shiftKey && ['arrowdown', 'arrowup', 'j', 'k'].includes(k) && $('#scroll')) {
      consume(e)
      const down = k === 'j' || k === 'arrowdown',
        id = selected || s.head
      const next = down
        ? s.log.find((c) => c.id === id)?.parents[0]
        : s.log.find((c) => c.parents[0] === id)?.id
      if (next) go('commitRow', next)
      return
    }
  },
  true,
)
