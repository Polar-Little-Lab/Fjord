'use strict'
const readPref = (key, fallback) => JSON.parse(localStorage.getItem('fjord.' + key) || 'null') ?? fallback
const savePref = (key, v) => localStorage.setItem('fjord.' + key, JSON.stringify(v))
const feedAlerts = new Map()
const pref = readPref('prefs', { aliases: {}, groups: {}, stars: [], profiles: [], fetch: 0 })
const persist = () => savePref('prefs', pref)
function extendMenu(items, a, v) {
  if (a === 'commitRow' && (query || viewState.author || viewState.solo.length || viewState.hidden.length))
    items.unshift(['expandPath', '숨긴 부모 경로 펼치기', v])
  if (a === 'ref') {
    const r = s.refs.find((r) => r.type + '/' + r.name === v)
    items.push(
      ['pin', (pref.pins || []).includes(v) ? '고정 해제' : '상단 고정', v],
      ['solo', viewState.solo.includes(v) ? '단독 표시 해제' : '단독 표시', v],
      ['hideRef', viewState.hidden.includes(v) ? '다시 표시' : '그래프에서 숨기기', v],
    )
    if (r.type === 'heads')
      items.push(
        ['manualStack', '로컬 스택 재배치…', r.name],
        ['track', '추적 브랜치 설정', r.name],
        ['predict', '병합 충돌 사전 확인', r.name],
      )
    if (r.type === 'remotes')
      items.push(['remoteSwitch', '추적 브랜치로 전환', r.name], ['remoteDrop', '원격 브랜치 삭제', r.name])
    if (r.type === 'tags') items.push(['tagDrop', '원격 태그 삭제', r.name])
  }
  if (a === 'remoteItem') items.push(...refGroupMenu('remotes', v))
  if (a === 'submodule') items.push(['modulePointer', '포인터 SHA 스테이징', v])
  if (a === 'tree') items.push(['treeGroup', '모든 워크트리를 탭 그룹으로 열기'])
  if (a === 'past') items.push(['binaryView', '바이트 비교', JSON.stringify([v, a])])
  if (a === 'stored') {
    const id = s.stash.find(([name]) => name === v)?.[2]
    if (id)
      items.push(
        ['solo', viewState.solo.includes('stash/' + id) ? '단독 표시 해제' : '단독 표시', 'stash/' + id],
        [
          'hideRef',
          viewState.hidden.includes('stash/' + id) ? '다시 표시' : '그래프에서 숨기기',
          'stash/' + id,
        ],
      )
  }
  if (a === 'stored') items.push(['stashFiles', '파일별 복원', v], ['stashRename', '메시지 변경', v])
  if (a === 'open')
    items.push(['alias', '별칭 설정', v], ['favorite', '즐겨찾기 전환', v], ['groupRepo', '그룹에 추가', v])
  if (['working', 'cached'].includes(a)) {
    if (s.changes.some((f) => f.name === v && f.conflict)) items.unshift(['conflict', '충돌 편집기', v])
    items.push(
      ['externalDiff', '외부 비교 도구', v],
      ['externalEditor', '외부 편집기', v],
      ['edit', '파일 편집', v],
      ['binaryView', '바이트 비교', JSON.stringify([v, a])],
      ['filePatch', '패치 내보내기', v],
    )
    if (a === 'working' && s.changes.some((f) => f.name === v && f.x !== '?' && !f.conflict))
      items.push(['discard', '작업본 변경 폐기', v])
  }
  if (a === 'remoteItem') items.push(['remoteEdit', 'URL 변경', v], ['remoteDelete', '연결 제거', v])
  return items
}
function modal(title, body, wide = false) {
  if (dialog.open) dialog.close()
  dialog.onclose = null
  dialog.onkeydown = null
  dialog.classList.toggle('wide', wide)
  dialog.setAttribute('aria-label', title)
  dialog.innerHTML =
    '<div class="flex"><h3 title="' +
    esc(title) +
    '">' +
    esc(title) +
    '</h3>' +
    grow +
    btn('cancel', 'X') +
    '</div>' +
    body
  dialog.showModal()
}
dialog.addEventListener('close', () => {
  if (!dialog.open) dialog.classList.remove('wide')
})
dialog.addEventListener('click', (e) => {
  const rect = dialog.getBoundingClientRect()
  if (
    e.target === dialog &&
    (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
  )
    dialog.close()
})
function options(title, items) {
  modal(title, '<input id="findOption" placeholder="검색" style="width:100%"><div id="choices"></div>')
  const input = $('#findOption')
  input.setAttribute('aria-label', title + ' 검색')
  const list = $('#choices')
  input.oninput = () => {
    const q = input.value.trim().toLowerCase()
    const matches = items.filter(([a, t]) => (t + ' ' + a).toLowerCase().includes(q))
    let count = 0
    function append() {
      const page = matches.slice(count, count + 300)
      list.querySelector('.loadOptions')?.remove()
      list.insertAdjacentHTML('beforeend', page.map(([a, t, v]) => btn(a, null, t, v, 'choice')).join(''))
      count += page.length
      if (count < matches.length) {
        const more = document.createElement('button')
        more.className = 'loadOptions'
        more.textContent = '더 보기 · ' + count + ' / ' + matches.length
        more.onclick = () => {
          const next = count
          append()
          list.querySelectorAll('.choice')[next]?.focus()
        }
        list.append(more)
      }
    }
    list.innerHTML = matches.length
      ? ''
      : '<p class="emptyOptions" role="status">' +
        (q ? '검색 결과가 없습니다.' : '표시할 항목이 없습니다.') +
        '</p>'
    append()
    list.scrollTop = 0
  }
  input.oninput()
  dialog.onkeydown = (e) => {
    if (!input.isConnected || e.isComposing) return
    const choices = $$('#choices button'),
      i = choices.indexOf(document.activeElement)
    if (e.key === 'Escape' && input.value) {
      e.preventDefault()
      input.value = ''
      input.oninput()
      input.focus()
      return
    }
    if (e.key === 'Enter' && e.target === input) {
      e.preventDefault()
      choices[0]?.click()
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault()
      const next = i < 0 && e.key === 'ArrowUp' ? choices.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1)
      ;(choices[next] || input).focus()
    }
  }
  input.focus()
}
function simple(title, text) {
  modal(title, '<pre style="white-space:pre-wrap">' + esc(text) + '</pre>', true)
}
function ask(title, fields, fn) {
  return form(title, fields).then((d) => d && fn(d))
}
function download(text, name) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text]))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}
async function editor(name, create = false, charset = 'auto') {
  let previous = ''
  if (!create)
    try {
      if (charset === 'auto') {
        const detected = await api('readAuto', { name })
        charset = detected.charset
        previous = detected.text
      } else previous = await api('read', { name, charset })
    } catch (e) {
      return options(e.message, [
        ...['utf8', 'cp949', 'shift_jis', 'utf16le', 'utf16be', 'windows1252'].map((c) => [
          'encodedEdit',
          c,
          JSON.stringify([name, c]),
        ]),
        ['binaryView', '바이트 비교', JSON.stringify([name, 'working'])],
      ])
    }
  modal(
    name,
    (create ? '' : btn('changeCharset', 'FileCode2', '인코딩 · ' + charset, name)) +
      '<textarea class="codeEdit" spellcheck="false"></textarea><button class="primary" id="saveEdit">저장</button>',
    true,
  )
  $('.codeEdit').value = previous
  if (!create) $('.codeEdit').oninput = () => ($('[data-a=changeCharset]').disabled = true)
  $('#saveEdit').onclick = () => {
    const value = $('.codeEdit').value.replace(/\n/g, previous.includes('\r\n') ? '\r\n' : '\n')
    dialog.close()
    change(create ? 'create' : 'save', { name, value, previous, charset }).catch((e) => toast(e.message))
  }
}
async function conflict(name) {
  const info = await api('conflictInfo', { name })
  if (info.binary) return sidePicker(name, info)
  let versions
  try {
    versions = await api('conflict', { name })
  } catch {
    return sidePicker(name, info)
  }
  const { ours, theirs, work, base } = versions
  modal(
    '충돌 해결 · ' + name,
    '<div class="tri">' +
      ['현재 쪽 · Ours', '병합 결과', '상대 쪽 · Theirs']
        .map(
          (t, i) =>
            '<div><strong>' +
            t +
            '</strong><textarea spellcheck="false" ' +
            (i === 1 ? '' : 'readonly') +
            '></textarea><div class="flex">' +
            (i === 1
              ? '<button id="original">원본 보기</button>'
              : '<button class="take">전체 사용</button><button class="insert">선택 삽입</button>') +
            '</div></div>',
        )
        .join('') +
      '</div><div class="flex"><small id="remaining"></small>' +
      grow +
      '<button class="primary" id="resolve">저장 후 스테이징</button></div>',
    true,
  )
  const [left, out, right] = $$('.tri textarea')
  left.value = ours
  right.value = theirs
  out.value = work
  for (const t of [left, out, right]) {
    const nums = () => {
      const first = Math.floor(t.scrollTop / 24) + 1
      t.parentElement.style.setProperty('--line-offset', -(t.scrollTop % 24) + 'px')
      t.parentElement.dataset.lines = Array.from(
        { length: Math.min(50, Math.max(0, t.value.split('\n').length - first + 1)) },
        (_, i) => first + i,
      ).join('\n')
    }
    t.onscroll = nums
    t.addEventListener('input', nums)
    nums()
  }
  const update = () => {
    $('#remaining').textContent = '남은 충돌 표시 ' + (out.value.match(/^<{7,}/gm) || []).length + '개'
  }
  bindBlocks(out)
  out.oninput = update
  update()
  $('#original').onclick = () => {
    left.value = left.value === base ? ours : base
    left.onscroll()
    $('.tri strong').textContent = left.value === base ? '공통 원본' : '현재 쪽 · Ours'
  }
  ;[left, right].forEach((input, i) => {
    $$('.take')[i].onclick = () => {
      out.value = input.value
      update()
    }
    $$('.insert')[i].onclick = () => {
      out.setRangeText(
        input.value.slice(input.selectionStart, input.selectionEnd),
        out.selectionStart,
        out.selectionEnd,
        'end',
      )
      update()
    }
  })
  $('#resolve').onclick = () => {
    if (/^(<{7,}|={7,}$|>{7,})/m.test(out.value)) {
      alert('충돌 표시를 먼저 제거하세요.')
      return
    }
    const value = out.value.replace(/\n/g, work.includes('\r\n') ? '\r\n' : '\n')
    dialog.close()
    change('resolved', { name, previous: work, value }).catch((e) => toast(e.message))
  }
}
function settings() {
  const groups = [
    [
      'LayoutGrid',
      '화면 및 동작',
      [
        ['theme', '밝은 테마', !!pref.light],
        ['language', '주 화면 언어', pref.english ? 'English' : '한국어'],
        ['zoom', '화면 배율', (pref.zoom || 100) + '%'],
        ['graphDepth', '처음 불러올 커밋 수', (pref.graphDepth || 2000).toLocaleString() + '개'],
        ['density', '그래프 행 간격', (pref.density || 32) + ' px'],
        ['toggleTabGroups', '워크트리 탭 자동 그룹화', !pref.noTabGroups],
        ['restoreTabs', '시작 시 탭 복원', !!pref.restore],
        ['toggleWatch', '외부 변경 감지', !pref.noWatch],
        ['fetchInterval', '자동 Fetch', pref.fetch ? pref.fetch + '분마다' : '사용 안 함'],
        ['left', '왼쪽 패널 표시', !document.body.classList.contains('leftoff')],
        ['right', '오른쪽 패널 표시', !document.body.classList.contains('rightoff')],
        ['compact', '그래프 열 간소화', document.body.classList.contains('compact')],
      ],
    ],
    [
      'Command',
      '키보드 및 터미널',
      [
        ['keys', '키보드 단축키', '동작 및 키 검색'],
        ['shortcuts', '추가 단축키 설정'],
        ['shellOptions', '터미널 셸', pref.shell || '기본값'],
      ],
    ],
    [
      'Cloud',
      '계정 및 연동',
      [
        ['profiles', '작성자 프로필 관리'],
        ['integrations', '외부 서비스 연동'],
        ...(s
          ? [
              ['accountCenter', 'GitHub · GitLab 계정'],
              ['orgs', 'GitHub 조직 및 팀'],
              [
                'chooseCLI',
                '저장소별 GitHub · GitLab CLI 설정',
                pref.cliProfiles?.find((p) => p.id === pref.cliByRepo?.[s.root])?.label || '시스템 기본값',
              ],
              ['prStacks', 'PR 스택 관리'],
            ]
          : []),
      ],
    ],
    [
      'FolderGit2',
      '현재 저장소',
      s
        ? [
            ['user.name', '저장소 작성자 이름'],
            ['user.email', '저장소 이메일'],
            ['template', '커밋 메시지 템플릿'],
            ['hooks', 'Git 훅 관리 · 실행 기록'],
            ['predictMany', '여러 브랜치 충돌 검사'],
            ['treeGroup', '워크트리 탭 그룹 열기'],
            ['sparse', 'Sparse Checkout 경로'],
            ['sparseOff', 'Sparse Checkout 해제'],
            ['backups', '파일 복구본'],
          ]
        : [],
    ],
    [
      'Settings',
      '서명 및 SSH',
      s
        ? [
            ['commit.gpgsign', '커밋 서명 설정'],
            ['signkey', '서명 키 지정'],
            ['ssh', 'SSH 키 경로 지정'],
            ['sshReset', 'SSH 기본값 복원'],
          ]
        : [],
    ],
    [
      'CircleDot',
      'Fjord 정보',
      [
        ['version', 'Fjord 버전 정보', document.body.dataset.version],
        ['toggleUpdateCheck', 'GitHub CLI로 하루 한 번 업데이트 확인', !!pref.autoUpdateCheck],
        ['togglePreview', '업데이트 알림에 사전 배포 포함', !!pref.previewReleases],
        ['checkUpdate', '릴리스 내역 및 업데이트 확인'],
        ['diagnostics', '시스템 정보'],
      ],
    ],
  ]
  modal(
    '환경설정',
    '<div class="settingsGrid"><div class="settingsRail"><input type="search" id="findOption" aria-label="전체 설정 검색" placeholder="설정 검색">' +
      groups
        .map(([k, label], i) => '<button data-category="' + i + '">' + icon(k) + esc(label) + '</button>')
        .join('') +
      '</div><div id="settingsBody"></div></div>',
  )
  const input = $('#findOption'),
    body = $('#settingsBody'),
    categories = $$('.settingsRail button')
  let current = 0
  const draw = () => {
    const q = input.value.trim().toLowerCase()
    categories.forEach((b, i) => b.setAttribute('aria-pressed', String(!q && current === i)))
    body.innerHTML =
      groups
        .map(([, label, items], i) => {
          if (!q && i !== current) return ''
          const visible = items.filter(([action, title, value]) =>
            [action, title, label, typeof value === 'string' ? value : '']
              .join(' ')
              .toLowerCase()
              .includes(q),
          )
          if (q && !visible.length) return ''
          const note = !items.length ? '저장소를 열면 설정할 수 있습니다.' : i === 3 || i === 4 ? s.root : ''
          return (
            '<section><h3>' +
            esc(label) +
            '</h3>' +
            (note ? '<p>' + esc(note) + '</p>' : '') +
            visible
              .map(([action, title, value]) => {
                const toggle = typeof value === 'boolean'
                return (
                  '<button data-a="' +
                  action +
                  '" ' +
                  (toggle ? 'role="switch" aria-checked="' + value + '"' : '') +
                  '><span>' +
                  esc(title) +
                  '</span>' +
                  (toggle
                    ? '<i></i>'
                    : '<small class="ell">' + esc(value) + '</small>' + icon('ChevronRight')) +
                  '</button>'
                )
              })
              .join('') +
            '</section>'
          )
        })
        .join('') || '<p role="status">일치하는 설정이 없습니다.</p>'
    body.scrollTop = 0
  }
  categories.forEach(
    (b, i) =>
      (b.onclick = () => {
        current = i
        input.value = ''
        draw()
      }),
  )
  body.onkeydown = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const rows = [...body.querySelectorAll('button')]
    const next = rows.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)
    if (next < 0) input.focus()
    else rows[next]?.focus()
  }
  body.onclick = (e) => {
    const button = e.target.closest('[role=switch]')
    if (!button) return
    e.stopPropagation()
    const a = button.dataset.a
    if (a === 'theme') extra.theme()
    else if (a === 'restoreTabs') extra.restoreTabs()
    else if (a === 'toggleTabGroups') extra.toggleTabGroups()
    else if (a === 'toggleUpdateCheck') {
      pref.autoUpdateCheck = !pref.autoUpdateCheck
      persist()
      if (pref.autoUpdateCheck) notifyUpdate()
    } else if (a === 'togglePreview') {
      pref.previewReleases = !pref.previewReleases
      pref.lastUpdateCheck = 0
      persist()
    } else if (a === 'toggleWatch') {
      pref.noWatch = !pref.noWatch
      observeWorkspace()
      persist()
    } else toggleLayout(a)
    const item = groups.flatMap((g) => g[2]).find((row) => row[0] === a)
    item[2] = !item[2]
    button.setAttribute('aria-checked', String(item[2]))
  }
  input.oninput = draw
  input.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Escape' && input.value) {
      e.preventDefault()
      input.value = ''
      draw()
    }
    if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault()
      body.querySelector('button')?.focus()
    }
  }
  draw()
  input.focus()
}
function updateMembership(path, add) {
  const key = homeSection.slice(6)
  if (!homeSection.startsWith('group/') || !Object.hasOwn(pref.groups, key) || pref.autoTrees?.includes(key))
    return
  const members = new Set(pref.groups[key])
  if (add) members.add(path)
  else members.delete(path)
  pref.groups[key] = [...members]
  persist()
  render()
}
async function editGroupName(previous) {
  const d = await form(previous ? '그룹 이름 변경' : '새 그룹', [['group', '그룹 이름', previous || '']])
  if (!d) return
  const key = d.group.trim()
  if (key === previous) return
  if (!key || key in pref.groups) return toast('사용할 수 없거나 이미 존재하는 그룹 이름입니다.')
  if (previous && pref.autoTrees?.includes(previous)) return
  pref.groups[key] = previous ? pref.groups[previous] : []
  if (previous) delete pref.groups[previous]
  persist()
  return act('homeSection', 'group/' + key)
}
const extra = {
  backTab: () => tabs.length && openRoot('open', tabs.includes(returnTab) ? returnTab : tabs.at(-1)),
  createGroup: () => editGroupName(),
  renameGroup: (v) => editGroupName(v),
  groupMenu: (v, x, y) =>
    popup(
      [
        ['addMember', '저장소 추가', v],
        ['renameGroup', '이름 변경', v],
        ['exportGroup', '그룹 내보내기', v],
        ['removeGroup', '그룹 삭제', v],
      ].filter(([a]) => !pref.autoTrees?.includes(v) || ['exportGroup', 'removeGroup'].includes(a)),
      x,
      y,
    ),
  addMember: (v) => {
    const paths = [
      ...new Set([...tabs, ...recents, ...pref.stars, ...Object.values(pref.groups).flat()]),
    ].filter((p) => !pref.groups[v].includes(p))
    if (!paths.length) return toast('추가할 저장소를 먼저 열어 주세요.')
    options(
      '추가할 저장소',
      paths.map((p) => ['joinGroup', p, p]),
    )
  },
  joinGroup: (v) => updateMembership(v, true),
  removeMember: (v) => updateMembership(v, false),
  removeGroup: (v) => {
    if (
      !Object.hasOwn(pref.groups, v) ||
      !confirm(v + ' 그룹을 목록에서 삭제할까요? 로컬 저장소와 파일은 유지됩니다.')
    )
      return
    delete pref.groups[v]
    pref.autoTrees = (pref.autoTrees || []).filter((k) => k !== v)
    persist()
    return act('homeSection', 'all')
  },
  repoOptions: (v, x, y) =>
    popup(
      [
        ['open', '저장소 열기', v],
        ['alias', '별칭 설정', v],
        ['groupRepo', '그룹에 추가', v],
        homeSection.startsWith('group/') &&
          !pref.autoTrees?.includes(homeSection.slice(6)) && ['removeMember', '이 그룹에서 제외', v],
        ['copy', '경로 복사', v],
        recents.includes(v) && ['forgetRecent', '최근 목록에서 제거', v],
      ],
      x,
      y,
    ),
  forgetRecent: (v) => {
    recents = recents.filter((p) => p !== v)
    localStorage.fjordRecent = JSON.stringify(recents)
    render()
  },
  settings,
  conflict,
  workspaces: () =>
    options('워크스페이스', [
      ['new', '저장소 열기'],
      ['clone', '복제'],
      ['init', '초기화'],
      ['shareGroup', '그룹 내보내기'],
      ['importGroup', '그룹 가져오기'],
      ...Object.keys(pref.groups).map((k) => ['openGroup', '그룹 · ' + k, k]),
      ...recents
        .slice()
        .sort((a, b) => +pref.stars.includes(b) - +pref.stars.includes(a))
        .map((t) => ['open', (pref.stars.includes(t) ? '★ ' : '') + (pref.aliases[t] || t), t]),
    ]),
  alias: (v) =>
    ask('탭 별칭', [['alias', '표시할 이름']], (d) => {
      pref.aliases[v] = d.alias
      persist()
      render()
    }),
  favorite: (v) => {
    pref.stars = pref.stars.includes(v) ? pref.stars.filter((t) => t !== v) : [...pref.stars, v]
    persist()
    if (!s) render()
    toast('즐겨찾기 변경 완료')
  },
  groupRepo: (v) =>
    ask('그룹', [['group', '그룹 이름']], ({ group }) => {
      if (group in Object.prototype) return
      if (pref.autoTrees?.includes(group)) return toast('워크트리 자동 그룹입니다. 다른 이름을 선택하세요.')
      pref.groups[group] = [...new Set([...(pref.groups[group] || []), v])]
      persist()
      if (!s) render()
    }),
  openGroup: async (v) => {
    if (pref.autoTrees?.includes(v)) {
      await openRoot('open', pref.groups[v][0])
      tabs = [...new Set([...tabs, ...pref.groups[v]])]
      return render()
    }
    for (const t of pref.groups[v]) await openRoot('open', t)
  },
  solo: (v) => applyRefGroup(viewState.solo.includes(v) ? 'remove' : 'solo', [v]),
  hideRef: (v) => applyRefGroup(viewState.hidden.includes(v) ? 'show' : 'hide', [v]),
  refGroup: (v) => {
    const [action, type, remote] = JSON.parse(v)
    applyRefGroup(action, refKeys(type, remote))
  },
  predict: async (name) => simple('병합 사전 확인 · ' + name, await api('predict', { name })),
  cherries: () =>
    change(
      'cherries',
      {
        ids: s.log
          .filter((c) => marked.has(c.id))
          .map((c) => c.id)
          .reverse(),
      },
      '오래된 커밋 순으로 선택 항목을 적용할까요?',
    ),
  remoteItem: (v) =>
    options(v, [
      ['fetch', '전체 Fetch'],
      ['remoteEdit', 'URL 변경', v],
      ['remoteDelete', '연결 제거', v],
    ]),
  remoteEdit: (name) =>
    ask('원격 주소 변경', [['value', '새 URL']], (d) => change('remoteEdit', { name, ...d })),
  remoteDelete: (name) => change('remoteDelete', { name }, name + ' 로컬 원격 설정을 제거할까요?'),
  track: (name) => ask('추적 대상 설정', [['value', '원격/브랜치']], (d) => change('track', { name, ...d })),
  remoteDrop: (v) => {
    const [name, ...rest] = v.split('/')
    return change('remoteDrop', { name, value: rest.join('/') }, v + ' 원격 브랜치를 삭제할까요?')
  },
  tagDrop: (value) =>
    ask('원격 태그 삭제', [['name', '원격', s.remotes[0]]], (d) =>
      change('tagDrop', { value, ...d }, value + ' 원격 태그를 삭제할까요?'),
    ),
  stashRename: (name) =>
    ask('보관 메시지 변경', [['value', '새 설명']], (d) => change('stashRename', { name, ...d })),
  stashFiles: async (name) =>
    options(
      '파일 복원',
      (await api('stashFiles', { name })).map((n) => ['stashRestore', n, JSON.stringify([name, n])]),
    ),
  stashRestore: (v) => {
    const [name, value] = JSON.parse(v)
    return change('stashRestore', { name, value }, value + ' 작업본을 덮어쓸까요?')
  },
  addModule: () =>
    ask(
      '서브모듈 추가',
      [
        ['value', '원격 URL'],
        ['name', '상대 경로'],
      ],
      (d) => change('moduleAdd', d),
    ),
  locks: async () => simple('LFS 잠금', await api('lfsMore', { mode: 'locks' })),
  lfsLock: () => ask('파일 잠금', [['name', '경로']], (d) => change('lfsMore', { ...d, mode: 'lock' })),
  lfsUnlock: () => ask('잠금 해제', [['name', '경로']], (d) => change('lfsMore', { ...d, mode: 'unlock' })),
  files: async () =>
    options('파일 탐색기', [
      ['create', '＋ 새 파일'],
      ['backups', '복구본 열기'],
      ...(await api('files')).map((n) => ['edit', n, n]),
    ]),
  create: () => ask('파일 만들기', [['name', '저장소 상대 경로']], (d) => editor(d.name, true)),
  edit: (v) => editor(v),
  discard: async (name) =>
    change(
      'discard',
      { name, previous: await api('read', { name }) },
      name + ' 변경을 임시 백업하고 폐기할까요?',
    ),
  backups: async () =>
    options(
      '세션 복구본 · 별도 파일로 저장',
      (await api('backups'))
        .map((b) => ['recoverFile', b.name + ' · ' + new Date(b.time).toLocaleString(), b.id])
        .concat([['clearBackups', '이 저장소 복구본 모두 삭제']]),
    ),
  recoverFile: (id) => change('recoverFile', { id }),
  patches: () =>
    options('패치', [
      ['exportPatch', '작업본 내보내기'],
      ['exportPatch', '스테이징 내보내기', 'cached'],
      ['importPatch', '패치 적용'],
    ]),
  exportPatch: async (v) => download(await api('patch', { cached: !!v }), 'fjord.patch'),
  filePatch: async (name) => download(await api('patch', { cached: staged, name }), 'file.patch'),
  importPatch: () => {
    modal(
      '패치 적용',
      '<p>적용할 패치 파일을 선택하세요. 적용 전에 저장소와 브랜치를 확인합니다.</p><input id="patchFile" aria-label="패치 파일" type="file"><button class="primary" disabled id="applyPatch">검사 후 적용</button>',
    )
    $('#patchFile').onchange = () => ($('#applyPatch').disabled = !$('#patchFile').files.length)
    $('#applyPatch').onclick = async () => {
      const f = $('#patchFile').files[0]
      if (!f) return
      dialog.close()
      change('patchApply', { value: await f.text() }, '저장소에 패치를 적용할까요?').catch((e) =>
        toast(e.message),
      )
    }
  },
  flow: () =>
    options('Gitflow', [
      ['flowStart', '기능 시작', 'feature'],
      ['flowStart', '릴리스 시작', 'release'],
      ['flowStart', '긴급 수정 시작', 'hotfix'],
      ['flowFinish', '현재 브랜치 병합'],
      ...(/^(release|hotfix)\//.test(s.branch) ? [['releaseFlow', '병합 · 태그 · 역병합']] : []),
    ]),
  flowStart: (mode) =>
    ask(
      mode,
      [
        ['name', '이름'],
        ['value', '기준 브랜치', mode === 'hotfix' ? 'main' : 'develop'],
      ],
      (d) => change('flowStart', { mode, ...d }),
    ),
  flowFinish: () =>
    ask('병합', [['value', '대상 브랜치', s.branch.startsWith('feature/') ? 'develop' : 'main']], (d) =>
      change(
        'flowFinish',
        { name: s.branch, ...d },
        s.branch + ' → ' + d.value + ' 병합 후 원본을 유지할까요?',
      ),
    ),
  theme: () => {
    pref.light = !pref.light
    document.body.classList.toggle('light', pref.light)
    persist()
  },
  zoom: () =>
    ask('화면 배율', [['z', '80~150%', pref.zoom || 100, 'number']], (d) => {
      pref.zoom = Math.max(80, Math.min(150, +d.z))
      persist()
      document.body.style.zoom = pref.zoom + '%'
    }),
  fetchInterval: () =>
    ask('자동 Fetch', [['n', '0~60분, 0은 끔', pref.fetch, 'number']], (d) => {
      pref.fetch = Math.max(0, Math.min(60, +d.n))
      persist()
    }),
  restoreTabs: () => {
    pref.restore = !pref.restore
    persist()
    toast(pref.restore ? '탭 복원 켜짐' : '탭 복원 꺼짐')
  },
  profiles: () =>
    options('작성자 프로필', [
      ['newProfile', '프로필 추가'],
      ...pref.profiles.map((p, i) => ['applyProfile', p.name + ' · ' + p.value, i]),
    ]),
  newProfile: () =>
    ask(
      '프로필 추가',
      [
        ['name', '이름'],
        ['value', '이메일'],
      ],
      (d) => {
        pref.profiles.push(d)
        persist()
      },
    ),
  applyProfile: (i) => change('identity', pref.profiles[i], '저장소 작성자 정보를 바꿀까요?'),
  signkey: () =>
    ask('서명 키', [['value', '키 ID']], (d) => change('config', { name: 'user.signingkey', ...d })),
  template: async () => {
    const v = await api('template')
    modal(
      '커밋 템플릿',
      '<textarea id="tpl" aria-label="커밋 템플릿" placeholder="제목과 본문을 입력하세요"></textarea><button class="primary" id="setTpl">저장</button>',
    )
    $('#tpl').value = v.trimEnd()
    $('#setTpl').onclick = () => {
      const value = $('#tpl').value
      dialog.close()
      change('setTemplate', { value }).catch((e) => toast(e.message))
    }
  },
  hooks: async () => simple('저장소 훅', await api('hooks')),
  diagnostics: () => diagnosticsSheet(),
  sparse: () =>
    ask('Sparse Checkout', [['value', '표시할 디렉터리 경로']], (d) =>
      change('sparse', d, '경로 밖의 추적 파일은 작업 폴더에서 숨겨집니다. 적용할까요?'),
    ),
  sparseOff: () => change('sparse', { mode: 'disable' }, '전체 파일을 가져올까요?'),
  keys: () => shortcutSheet(),
  allSearch: async () => {
    if (!query.trim()) return toast('검색어를 입력하세요.')
    options(
      '전체 이력 검색 · 최대 300건',
      (await api('fullSearch', { value: query })).map(([id, a, t]) => [
        'commitRow',
        id.slice(0, 7) + ' · ' + a + ' · ' + t,
        id,
      ]),
    )
  },
}
function startup() {
  document.body.classList.toggle('light', !!pref.light)
  if (pref.zoom) document.body.style.zoom = pref.zoom + '%'
  const previous = readPref('tabs', [])
  if (pref.restore && previous.length) {
    const restore = async () => {
      tabs = previous.slice()
      for (const path of new Set(
        [readPref('activeTab', ''), ...previous.slice().reverse()].filter((p) => previous.includes(p)),
      )) {
        try {
          await openRoot('open', path)
          return
        } catch {}
      }
      tabs = []
      toast('이전 저장소를 찾을 수 없습니다.')
    }
    restore()
  }
  for (const bar of $$('.grip')) {
    const left = bar.classList.contains('left'),
      key = left ? 'left' : 'right'
    function resize(px) {
      const size = Math.max(left ? 150 : 244, Math.min(innerWidth * 0.37, px))
      document.documentElement.style.setProperty('--' + key, size + 'px')
      pref[key] = size
    }
    if (pref[key]) resize(pref[key])
    bar.onpointerdown = (e) => {
      bar.setPointerCapture(e.pointerId)
      bar.onpointermove = (e) => resize(left ? e.clientX : innerWidth - e.clientX)
    }
    bar.onlostpointercapture = () => {
      bar.onpointermove = null
      persist()
    }
  }
  let tick = 0
  setInterval(async () => {
    if (!pref.fetch || ++tick < pref.fetch || !s || !s.remotes.length || waiting) return
    tick = 0
    try {
      await api('fetch')
      toast('자동 Fetch 완료')
    } catch (e) {
      toast(e.message)
    }
  }, 60000)
}
let drag
document.addEventListener('dragstart', (e) => {
  const t = e.target.closest('[data-a=open],[data-a=ref],[data-col]')
  if (t) {
    drag = t.dataset
    e.dataTransfer.setData('text/plain', t.dataset.v || t.dataset.col)
  }
})
document.addEventListener('dragend', () => (drag = null))
document.addEventListener('dragover', (e) => {
  if (drag) e.preventDefault()
})
document.addEventListener('drop', (e) => {
  if (!drag) return
  const b = e.target.closest('[data-a=open],[data-a=ref],[data-col]')
  if (!b) return
  e.preventDefault()
  if (drag.a === 'open' && b.dataset.a === 'open') {
    const i = tabs.indexOf(drag.v),
      j = tabs.indexOf(b.dataset.v)
    if (i >= 0 && j >= 0) {
      tabs.splice(j, 0, tabs.splice(i, 1)[0])
      render()
    }
  } else if (drag.a === 'ref' && b.dataset.a === 'ref' && drag.v !== b.dataset.v) {
    branchDrop(drag.v, b.dataset.v, e.clientX, e.clientY)
  } else if (drag.col && b.dataset.col && +drag.col > 2 && +b.dataset.col > 2) {
    const o = pref.order || [3, 4, 5],
      i = o.indexOf(+drag.col),
      j = o.indexOf(+b.dataset.col)
    ;[o[i], o[j]] = [o[j], o[i]]
    pref.order = o
    persist()
    columns()
  }
  drag = null
})
function columns() {
  const o = pref.order || [3, 4, 5]
  const style = $('#columnOrder') || document.createElement('style')
  style.id = 'columnOrder'
  style.textContent =
    '@media(min-width:1251px){' +
    o.map((n, i) => '.row>*:nth-child(' + (n + 1) + '){order:' + (i + 1) + '}').join('') +
    '}'
  document.head.append(style)
  if (typeof applyWidths === 'function') applyWidths()
}
function observeWorkspace() {
  window.workspaceEvents?.observe(s && !pref.noWatch ? s.root : null)
}
function onDraw() {
  if (s) paintFeedAlert()
  observeWorkspace()
  savePref('tabs', tabs)
  $$('[data-a=open],[data-a=ref]').forEach((b) => {
    b.draggable = true
    if (b.dataset.a === 'ref' && typeof refHint === 'function')
      b.title = refHint({ name: b.textContent, type: b.dataset.v.split('/')[0] })
    if (b.dataset.a === 'open') b.title = b.dataset.v
    if (b.dataset.a === 'open' && !b.closest('#repoResults') && pref.aliases[b.dataset.v])
      b.querySelector('span').textContent = pref.aliases[b.dataset.v]
  })
}
startup()
columns()
async function launchpad() {
  const gitlab = localStorage.fjordProvider === 'gitlab'
  const provider = gitlab ? 'gitlab' : 'github'
  const review = gitlab ? 'Merge Requests' : 'Pull Requests'
  modal(
    'Launchpad · ' + (gitlab ? 'GitLab' : 'GitHub'),
    '<div class="launchBody"><div class="modalTools">' +
      btn('writeReview', 'GitPullRequest', gitlab ? '새 MR' : '새 PR') +
      btn('writeIssue', 'CircleDot', '새 이슈') +
      btn('team', 'Users', '팀 작업 현황') +
      '</div><input type="search" id="launchFilter" aria-label="제목, 작성자, 번호 검색" placeholder="제목, 작성자, 번호 검색"><div id="launchItems" aria-live="polite" aria-busy="true">불러오는 중…</div></div>',
  )
  const target = $('#launchItems'),
    filter = $('#launchFilter')
  filter.focus()
  const response = await Promise.allSettled(
    ['reviews', 'issues'].map((kind) => api('hosting', { provider, kind })),
  )
  if (!target.isConnected || !dialog.open) return
  const errorBox = (error) =>
    '<div class="launchNotice"><p>' +
    esc(error.message) +
    '</p><div class="modalTools">' +
    btn('accountCenter', 'Settings', '계정 설정') +
    btn('launch', 'RefreshCw', '다시 시도') +
    '</div></div>'
  target.setAttribute('aria-busy', 'false')
  if (response.every((r) => r.status === 'rejected' && r.reason.message === response[0].reason.message)) {
    filter.hidden = true
    target.innerHTML = errorBox(response[0].reason)
    target.querySelector('button').focus({ preventScroll: true })
    return
  }
  filter.oninput = () => {
    const query = filter.value.trim().toLowerCase()
    target.innerHTML = response
      .map((r, i) => {
        const title = i ? '이슈' : review
        const rows =
          r.status === 'fulfilled'
            ? r.value.filter((a) => [a.title, a.author, '#' + a.id].join(' ').toLowerCase().includes(query))
            : null
        const head = '<h4>' + title + (rows ? ' <span>' + rows.length + '</span>' : '') + '</h4>'
        const content = rows
          ? rows
              .map((a) =>
                btn(
                  i ? 'issuesItem' : 'reviewsItem',
                  i ? 'CircleDot' : 'GitPullRequest',
                  '#' + a.id + ' · ' + a.title + (a.author ? ' · ' + a.author : ''),
                  a.id,
                  'choice',
                ),
              )
              .join('') || '<p>' + (query ? '검색 결과가 없습니다.' : '열린 항목이 없습니다.') + '</p>'
          : errorBox(r.reason)
        return '<section>' + head + content + '</section>'
      })
      .join('')
    target.scrollTop = 0
  }
  filter.oninput()
}
function publish(kind, number) {
  const provider = localStorage.fjordProvider || 'github'
  const fields = kind === 'comment' ? [] : [['title', '제목']]
  if (kind === 'review') fields.push(['base', '대상 브랜치', 'main'])
  fields.push(['body', '본문', '', 'textarea'])
  const pending = ask(
    (provider === 'github' ? 'GitHub' : 'GitLab') +
      ' · ' +
      { comment: '댓글', review: provider === 'github' ? 'PR 생성' : 'MR 생성', issue: '이슈 생성' }[kind],
    fields,
    async (data) => {
      if (kind === 'review' && data.base === s.branch) throw Error('다른 대상 브랜치를 선택하세요.')
      if (
        !confirm(
          provider +
            (data.base ? ' · ' + s.branch + ' → ' + data.base + ' ' : '') +
            '에 ' +
            (data.title || data.body) +
            ' 내용을 게시할까요?',
        )
      )
        return
      simple('게시 결과', await api('publish', { kind, provider, number, ...data }))
    },
  )
  if (kind === 'review' && provider === 'github') stackComposer()
  return pending
}
Object.assign(extra, {
  launch: launchpad,
  writeReview: () => publish('review'),
  writeIssue: () => publish('issue'),
  comment: (v) => publish('comment', v),
  team: () => {
    const grouped = new Map()
    for (const c of s.log) {
      const item = grouped.get(c.author) || { count: 0, last: c }
      item.count++
      grouped.set(c.author, item)
    }
    options(
      '팀 작업 현황 · 로드된 커밋 기준',
      [...grouped].map(([author, item]) => [
        'commitRow',
        author + ' · ' + item.count + '개 · ' + item.last.title,
        item.last.id,
      ]),
    )
  },
  prevChange: () => moveChange(-1),
  nextChange: () => moveChange(1),
  findDiff: () =>
    ask('변경 내용 찾기', [['q', '검색어']], ({ q }) => {
      const lines = $$($('.split') ? '.split>div>span' : '#center pre .line')
      let found
      for (const el of lines) {
        const match = el.textContent.toLowerCase().includes(q.toLowerCase())
        el.classList.toggle('hit', match)
        if (match && !found) found = el
      }
      if (found) found.scrollIntoView({ block: 'center' })
      else toast('일치하는 내용 없음')
    }),
  annotateDiff: async () => {
    const host = $('pre'),
      v = viewer
    if (!v || !host) return
    const tokens = await api('highlight', { value: v.source, name: v.data.name })
    if (v !== viewer) return
    const lines = $$('pre>.line,pre>.hunk')
    tokens.forEach((parts, i) => {
      const line = lines[i]
      if (!line || line.matches('.hunk')) return
      const check = line.querySelector('input')
      line.replaceChildren()
      if (check) line.append(check)
      for (const [text, cls] of parts) {
        const span = document.createElement('span')
        span.className = cls
        span.textContent = text
        line.append(span)
      }
    })
  },
})
function moveChange(direction) {
  const hunks = $$($('.split') ? '.split .changeAnchor' : '#center pre .hunk,#center pre .changeAnchor')
  if (!hunks.length) return
  viewer.index = ((viewer.index ?? (direction === 1 ? -1 : 0)) + direction + hunks.length) % hunks.length
  hunks[viewer.index].scrollIntoView({ block: 'center' })
}
document.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing || dialog.open || e.target.closest('#terminalPanel') || waiting) return
    const mod = e.metaKey || e.ctrlKey,
      k = e.key.toLowerCase()
    let a
    if (mod && k === ',') a = 'settings'
    if (mod && k === '/') a = 'keys'
    if (!s && mod && k === 'f') {
      e.preventDefault()
      $('#repoSearch')?.select()
      return
    }
    if (!s && mod && k === 'w' && tabs.length) {
      e.preventDefault()
      go('backTab')
      return
    }
    if (mod && k === 'w' && s) {
      e.preventDefault()
      go('close', s.root)
      return
    }
    if (mod && k === 'f' && viewer && $('pre')) a = 'findDiff'
    if (mod && e.altKey && (k === 'f' || e.code === 'KeyF') && s) a = 'branches'
    if (mod && e.shiftKey && k === 'h' && s) a = 'files'
    if (mod && k === 'enter' && e.shiftKey && $('#message') && s) {
      e.stopImmediatePropagation()
      e.preventDefault()
      if (fileQuery || s.changes.some((f) => f.conflict) || $('#amend').checked)
        return toast('필터, 충돌 또는 마지막 커밋 수정 상태를 먼저 확인하세요.')
      const message = commitText()
      if (message.trim() && confirm('모든 파일을 스테이징하고 커밋할까요?'))
        change('stage', { all: true })
          .then(() => change('commit', { value: message }))
          .catch((e) => toast(e.message))
      return
    }
    if (mod && /^[1-9]$/.test(k) && tabs[+k - 1]) {
      e.preventDefault()
      go('open', tabs[+k - 1])
      return
    }
    if (e.ctrlKey && k === 'tab' && tabs.length) {
      e.preventDefault()
      go('open', tabs[(tabs.indexOf(s?.root) + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length])
      return
    }
    if (a) {
      e.stopImmediatePropagation()
      e.preventDefault()
      go(a)
    }
  },
  true,
)
Object.assign(extra, {
  integrations: () =>
    options('외부 서비스', [
      ['provider', 'GitHub / GitLab 기본 설정'],
      ['service', 'Bitbucket Cloud PR', 'bitbucket'],
      ['service', 'Azure DevOps PR', 'azure'],
      ['service', 'Jira Cloud 이슈', 'jira'],
      ['service', 'Trello 카드', 'trello'],
    ]),
  service: async (kind) => {
    const list = await api('service', { kind })
    options(
      kind,
      list.map((item) => ['serviceItem', item.id + ' · ' + item.title, JSON.stringify(item)]),
    )
  },
  serviceItem: (data) => {
    const item = JSON.parse(data)
    simple(item.title, item.description + '\n' + item.url)
  },
  shareGroup: () =>
    options(
      '공유할 그룹',
      Object.keys(pref.groups).map((group) => ['exportGroup', group, group]),
    ),
  exportGroup: (v) => {
    if (confirm('그룹에 포함된 로컬 경로가 파일에 기록됩니다. 내보낼까요?'))
      download(JSON.stringify({ name: v, paths: pref.groups[v] }, null, 2), 'fjord-workspace.json')
  },
  importGroup: () => {
    modal(
      '워크스페이스 가져오기',
      '<p>그룹 이름과 저장소 경로가 담긴 JSON 파일을 선택하세요.</p><input aria-label="워크스페이스 파일" type="file" id="groupFile" accept=".json">',
    )
    $('#groupFile').onchange = async (e) => {
      const f = e.target.files[0]
      if (!f) return
      try {
        const { name, paths } = JSON.parse(await f.text())
        if (
          !name ||
          typeof name !== 'string' ||
          name in Object.prototype ||
          !Array.isArray(paths) ||
          paths.length > 50 ||
          !paths.every((p) => typeof p === 'string')
        )
          throw Error()
        if (confirm(name + ' 그룹을 저장할까요? 기존 동명 그룹을 대체합니다.\n' + paths.join('\n'))) {
          pref.autoTrees = (pref.autoTrees || []).filter((k) => k !== name)
          pref.groups[name] = [...new Set(paths)]
          persist()
          if (!s) render()
        }
        dialog.close()
      } catch {
        alert('그룹 파일을 확인하세요.')
      }
    }
  },
  externalDiff: async (name) => {
    if (confirm('Git에 설정된 외부 비교 도구를 실행할까요?'))
      await api('externalDiff', { name, cached: staged })
  },
  externalEditor: async (name) => {
    if (confirm('시스템 기본 편집기로 열까요?')) await api('externalEditor', { name })
  },
  ssh: () =>
    ask('저장소 SSH 키', [['name', '로컬 개인 키 절대 경로']], (d) =>
      change('ssh', d, '이 저장소의 core.sshCommand 설정을 변경할까요?'),
    ),
  sshReset: () => change('sshReset', {}, '이 저장소의 SSH 명령 설정을 제거할까요?'),
})
async function cloneWithProgress(data, op = 'clone') {
  const job = crypto.randomUUID()
  modal(
    op === 'clone' ? '저장소 복제' : 'Git · ' + op,
    '<p id="cloneStatus">연결 중…</p><progress id="cloneBar" max="100"></progress><button id="stopClone">작업 중단</button>',
  )
  const status = $('#cloneStatus'),
    bar = $('#cloneBar')
  $('#stopClone').onclick = async () => {
    await api('cancelClone', { job })
    status.textContent = '중단 중…'
  }
  const timer = setInterval(async () => {
    const line = await api('cloneStatus', { job }).catch(() => '')
    if (!line) return
    status.textContent = line
    const match = line.match(/(\d+)%/)
    if (match) bar.value = +match[1]
  }, 400)
  try {
    return await api(op, { ...data, job })
  } catch (e) {
    if (status.isConnected) dialog.close()
    if (op === 'fetch' && !/중단/.test(e.message) && confirm(e.message + '\nFetch를 다시 시도할까요?'))
      return cloneWithProgress(data, op)
    throw e
  } finally {
    clearInterval(timer)
    if (status.isConnected) dialog.close()
  }
}
const channelFor = () => pref.channels?.[s.root]
function exchangeSettings() {
  const current = channelFor()
  return ask(
    '팀 공유 채널',
    [
      ['remote', '공유용 원격 이름', current?.remote || s.remotes[0]],
      ['channel', '채널', current?.channel || 'team'],
    ],
    (d) => {
      pref.channels ??= {}
      feedAlerts.delete(s.root)
      paintFeedAlert()
      pref.channels[s.root] = d
      persist()
      toast('설정을 저장했습니다. 게시할 때만 내용이 전송됩니다.')
    },
  )
}
function paintFeedAlert() {
  const badge = $('aside [data-a=exchange]')
  if (!badge) return
  const unread = !!feedAlerts.get(s?.root)?.unread
  badge.classList.toggle('hasFeedUpdate', unread)
  badge.setAttribute('aria-label', unread ? '팀 공유 · 새 항목' : '팀 공유')
}
async function pollFeedAlert() {
  if (!s || document.hidden || waiting || dialog.open) return
  const root = s.root,
    alert = feedAlerts.get(root)
  if (!alert || alert.pending || Date.now() < alert.retry) return
  alert.pending = true
  const started = alert.version
  try {
    const head = await api('feedHead', { remote: alert.remote, channel: alert.channel })
    if (s?.root !== root || feedAlerts.get(root) !== alert || dialog.open || alert.version !== started) return
    alert.retry = 0
    if (head && head !== alert.head) {
      alert.unread = true
      paintFeedAlert()
      toast('팀 공유 · ' + alert.channel + '에 변경이 있습니다.')
    }
    alert.head = head
  } catch {
    alert.retry = Date.now() + 60000
  } finally {
    alert.pending = false
  }
}
setInterval(pollFeedAlert, 15000)
async function exchangeView() {
  if (!channelFor()) return exchangeSettings()
  const root = s.root,
    channel = { ...channelFor() }
  modal(
    '팀 공유 · ' + channel.channel,
    '<div class="modalTools">' +
      btn('channelSettings', 'Settings', '채널') +
      btn('sharePatch', 'FileText', '스테이징 패치 공유') +
      btn('shareStatus', 'GitBranch', '작업 상태 공유') +
      btn('shareWorkspace', 'Layers', '그룹 공유') +
      '</div>' +
      '<div class="feedControls"><input type="search" id="feedSearch" placeholder="제목, 작성자 검색" aria-label="공유 항목 검색"><select id="feedKind" aria-label="항목 종류"><option value="">모든 항목</option><option value="patch">패치</option><option value="status">작업 상태</option><option value="workspace">그룹</option></select><button id="feedRefresh">새로 고침</button><button id="feedWatch" aria-pressed="false">자동 동기화</button></div><label class="feedAlertOption"><input type="checkbox" id="feedAlert" disabled>목록을 닫아도 이 저장소에서 새 항목 확인 · 15초마다, 앱 종료 전까지</label><p class="dim" role="status" id="feedStatus"></p><div id="feed"></div>',
    true,
  )
  const feed = $('#feed'),
    watch = $('#feedWatch'),
    status = $('#feedStatus'),
    refresh = $('#feedRefresh'),
    search = $('#feedSearch'),
    kind = $('#feedKind')
  let items = [],
    running = false,
    interval = null
  const alertToggle = $('#feedAlert')
  alertToggle.checked = feedAlerts.has(root)
  alertToggle.disabled = !alertToggle.checked
  alertToggle.onchange = () => {
    if (alertToggle.checked)
      feedAlerts.set(root, {
        remote: channel.remote,
        channel: channel.channel,
        head: items[0]?.id || '',
        version: 0,
      })
    else feedAlerts.delete(root)
    paintFeedAlert()
  }
  const active = () => dialog.open && feed.isConnected && s?.root === root
  function stop() {
    clearInterval(interval)
    interval = null
    watch.setAttribute('aria-pressed', 'false')
    watch.textContent = '자동 동기화'
  }
  function draw() {
    const q = search.value.trim().toLowerCase()
    const list = items.filter(
      (item) =>
        (!kind.value || item.kind === kind.value) &&
        [item.title, item.author].join(' ').toLowerCase().includes(q),
    )
    feed.replaceChildren()
    if (!list.length)
      feed.textContent = items.length ? '일치하는 항목이 없습니다.' : '공유된 항목이 없습니다.'
    for (const item of list) {
      const b = document.createElement('button')
      b.className = 'choice'
      const label = { patch: '패치', status: '작업 상태', workspace: '그룹' }[item.kind]
      b.innerHTML =
        '<span class="feedBadge">' +
        esc(label) +
        '</span><span class="ell">' +
        esc(item.title) +
        '</span>' +
        grow +
        '<small>' +
        esc(item.author) +
        ' · ' +
        esc(String(item.date).slice(0, 10)) +
        '</small>'
      b.onclick = () => {
        stop()
        modal(
          item.title,
          '<pre style="max-height:55vh;white-space:pre-wrap">' +
            esc(item.body) +
            '</pre><div class="flex formActions">' +
            btn('exchange', null, '목록으로') +
            grow +
            '<button id="saveShared">파일로 저장</button></div>',
          true,
        )
        $('#saveShared').onclick = () =>
          download(item.body, 'fjord-' + item.id.slice(0, 8) + (item.kind === 'patch' ? '.patch' : '.json'))
      }
      feed.append(b)
    }
  }
  async function sync() {
    if (!active()) {
      stop()
      return
    }
    if (running || waiting) return
    running = refresh.disabled = true
    status.textContent = '공유 항목을 확인하고 있습니다…'
    try {
      const latest = await api('feed', { ...channel, since: items[0]?.id })
      if (!active()) return
      if (latest !== null) {
        items = latest
        draw()
        alertToggle.disabled = false
        const alert = feedAlerts.get(root)
        if (alert) {
          alert.version++
          alert.unread = false
          alert.head = items[0]?.id || ''
          paintFeedAlert()
        }
      }
      status.textContent =
        channel.remote + ' · 최근 ' + items.length + '건 · ' + new Date().toLocaleTimeString() + ' 확인'
    } catch (e) {
      if (active()) status.textContent = '동기화 실패 · ' + e.message
    } finally {
      running = refresh.disabled = false
    }
  }
  search.oninput = kind.onchange = draw
  refresh.onclick = sync
  watch.onclick = () => {
    if (interval) return stop()
    watch.setAttribute('aria-pressed', 'true')
    watch.textContent = '15초 동기화 중지'
    interval = setInterval(() => {
      if (!active()) stop()
      else if (!document.hidden) sync()
    }, 15000)
    sync()
  }
  dialog.addEventListener(
    'close',
    () => {
      if (!active()) stop()
    },
    { once: true },
  )
  await sync()
}
function sendEntry(kind, body) {
  if (!body) return toast('공유할 내용이 없습니다.')
  const c = channelFor()
  modal(
    '게시 전 검토',
    '<p>' +
      esc(c.remote) +
      ' · refs/heads/fjord-share/' +
      esc(c.channel) +
      '</p><p class="mod">저장소 접근자에게 공개되며 Git 이력에 남습니다. 인증 정보와 민감한 내용이 없는지 확인하세요.</p><input id="entryName" placeholder="제목"><pre style="max-height:42vh;white-space:pre-wrap">' +
      esc(body) +
      '</pre><button class="primary" id="sendEntry">원격 브랜치에 게시</button>',
    true,
  )
  $('#sendEntry').onclick = () => {
    const title = $('#entryName').value.trim()
    if (!title) return $('#entryName').focus()
    dialog.close()
    change('sendEntry', { ...c, kind, body, title }).catch((e) => toast(e.message))
  }
}
Object.assign(extra, {
  channelSettings: exchangeSettings,
  exchange: exchangeView,
  sharePatch: async () => sendEntry('patch', await api('patch', { cached: true })),
  shareStatus: () =>
    sendEntry(
      'status',
      JSON.stringify(
        { repository: s.name, branch: s.branch, head: s.head, paths: s.changes.map((f) => f.name) },
        null,
        2,
      ),
    ),
  shareWorkspace: () =>
    options(
      '그룹 선택',
      Object.keys(pref.groups).map((k) => ['shareEntry', k, k]),
    ),
  shareEntry: (k) => sendEntry('workspace', JSON.stringify({ name: k, paths: pref.groups[k] }, null, 2)),
})
const english = {
  저장소: 'Repository',
  '현재 브랜치': 'Current Branch',
  로컬: 'LOCAL',
  원격: 'REMOTE',
  협업: 'COLLABORATION',
  태그: 'TAGS',
  스태시: 'STASHES',
  워크트리: 'WORKTREES',
  서브모듈: 'SUBMODULES',
  도구: 'TOOLS',
  '팀 공유': 'Team sharing',
  '외부 서비스': 'Integrations',
  이슈: 'Issues',
  '파일 탐색기': 'File explorer',
  패치: 'Patches',
  설정: 'Preferences',
  '공동 작성자': 'Co-author',
  '마지막 커밋 수정': 'Amend last commit',
  커밋: 'Commit',
  '전체 해제': 'Unstage all',
  '전체 추가': 'Stage all',
  '참조 필터': 'Filter references',
  '커밋 메시지, 작성자, SHA 검색': 'Search commits, authors, SHA',
  '전체 이력': 'All history',
  '브랜치 / 태그': 'Branch / Tag',
  그래프: 'Graph',
  '커밋 메시지': 'Commit Message',
  작성자: 'Author',
  날짜: 'Date',
  '작업 변경': 'Working directory',
  '작업 폴더와 비교': 'Compare with working directory',
  '저장소 열기': 'Open repository',
  '새 저장소': 'Init repository',
  '원격 복제': 'Clone repository',
  '최근 저장소': 'Recent repositories',
  '저장소에서 시작하기': 'Open a repository',
  확인: 'OK',
  취소: 'Cancel',
  저장: 'Save',
  '작업 검색': 'Command palette',
  환경설정: 'Preferences',
  검색: 'Search',
  이전: 'Previous',
  다음: 'Next',
  '좌우 비교': 'Split',
  '통합 보기': 'Inline',
}
function translateWorkspace() {
  if (!pref.english) return
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (
      !node.parentElement.closest(
        'script,style,pre,textarea,.file,.pill,.author,.tab,.split,.row[data-a=commitRow],button[data-a=ref],button[data-a=edit],button[data-a=stored],button[data-a=open]',
      )
    )
      nodes.push(node)
  }
  for (const node of nodes) {
    const original = node.nodeValue.trim()
    const value = Object.hasOwn(english, original)
      ? english[original]
      : original
          .replace(/^변경 파일 (· )?(\d+)$/, 'Unstaged $2')
          .replace(/^커밋 · (\d+)개 파일$/, 'Commit · $1 files')
          .replace(/^스테이징됨 · (\d+)$/, 'Staged $1')
          .replace(/^\/\/ WIP\s+(\d+)개 변경$/, '// WIP   $1 changes')
    if (value !== original) node.nodeValue = node.nodeValue.replace(original, value)
  }
  for (const input of $$('input[placeholder],textarea[placeholder]'))
    if (Object.hasOwn(english, input.placeholder)) input.placeholder = english[input.placeholder]
}
{
  if (pref.english) document.documentElement.lang = 'en'
  const observer = new MutationObserver(translateWorkspace)
  observer.observe(document.body, { subtree: true, childList: true })
  translateWorkspace()
}
extra.language = () => {
  pref.english = !pref.english
  persist()
  render()
  document.documentElement.lang = pref.english ? 'en' : 'ko'
}
extra.pin = (v) => {
  const keys = pref.pins || []
  pref.pins = keys.includes(v) ? keys.filter((k) => k !== v) : keys.concat(v)
  persist()
  sidebar()
  onDraw()
}
