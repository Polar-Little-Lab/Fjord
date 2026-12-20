'use strict'
function historySearch(path = '') {
  const root = s.root
  modal(
    '전체 이력 검색',
    `
 <form class="historyForm">
 <div class="historyQuery">
 <select name="field" aria-label="검색 대상"><option value="all">모든 항목</option><option value="message">제목과 본문</option><option value="author">작성자</option><option value="sha">SHA</option></select>
 <input name="term" type="search" placeholder="커밋 메시지, 작성자, 이메일, SHA" aria-label="전체 이력 검색어">
 <button class="primary" type="submit">검색</button>
 </div>
 <div class="historyFields">
 <label>브랜치<select name="scope"><option value="all">전체 이력</option><option value="current">현재 브랜치</option></select></label>
 <label>커밋 유형<select name="kind"><option value="all">전체</option><option value="merge">병합만</option><option value="normal">병합 제외</option></select></label>
 <label>시작일<input name="from" type="date"></label><label>종료일<input name="to" type="date"></label>
 <label>작성자<input name="author" placeholder="이름 또는 이메일"></label>
 <label>파일 또는 폴더<input name="path" placeholder="저장소 상대 경로"></label>
 </div></form>
 <div class="historyResults"></div>
 <div class="historyFooter"><span role="status"></span><button type="button" id="historyReset">초기화</button><button id="historyMore" hidden>더 보기</button></div>`,
    true,
  )
  const form = $('.historyForm'),
    list = $('.historyResults'),
    status = $('.historyFooter span'),
    more = $('#historyMore'),
    term = form.elements.term
  term.value = path ? '' : query
  form.elements.path.value = path
  term.focus()
  term.select()
  let ticket = 0,
    criteria
  const buttons = () => [...list.querySelectorAll('button')]
  function move(e) {
    if (e.isComposing || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
    const rows = buttons()
    if (!rows.length) return
    e.preventDefault()
    const idx = rows.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)
    if (idx < 0) term.focus()
    else rows[Math.min(rows.length - 1, idx)].focus()
  }
  list.onkeydown = term.onkeydown = move
  async function search(append = false) {
    const n = ++ticket
    if (!append) {
      criteria = Object.fromEntries(new FormData(form))
      list.replaceChildren()
    }
    const skip = buttons().length
    status.textContent = '커밋 검색 중…'
    more.hidden = true
    try {
      const { results, more: hasMore } = await api('fullSearch', {
        value: criteria.term,
        filters: { ...criteria, skip },
      })
      if (n !== ticket || !form.isConnected || !dialog.open || root !== s?.root) return
      if (!skip)
        list.innerHTML =
          '<div class="historyHead"><span>커밋 메시지</span><span>작성자</span><span>작성일</span><span>SHA</span></div>'
      for (const [id, name, title, email, date, snippet] of results) {
        const b = document.createElement('button')
        b.type = 'button'
        b.innerHTML =
          '<span class="ell">' +
          esc(title) +
          (snippet ? '<small class="ell">' + esc(snippet) + '</small>' : '') +
          '</span><span class="ell">' +
          esc(name) +
          '</span><time>' +
          esc(date) +
          '</time><code>' +
          esc(id.slice(0, 8)) +
          '</code>'
        b.title = title + ' · ' + email + ' · ' + id
        b.onclick = () => {
          if (s?.root !== root) return
          dialog.close()
          if (!viewState.results?.includes(id)) {
            viewState = { hidden: [], solo: [] }
            query = ''
            graph()
          }
          go('commitRow', id)
        }
        list.append(b)
      }
      more.hidden = !hasMore
      status.textContent = skip + results.length + (hasMore ? '개 이상' : '개') + ' · ↑ ↓ 이동 · Enter 열기'
      if (!results.length && !skip)
        list.insertAdjacentHTML(
          'beforeend',
          '<p class="pad dim">검색 결과가 없습니다. 날짜와 파일 경로를 확인하세요.</p>',
        )
      if (append) buttons()[skip]?.focus()
    } catch (e) {
      if (n === ticket) {
        status.textContent = e.message
        more.hidden = !append
      }
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    search()
  }
  form.oninput = () => {
    ticket++
    more.hidden = true
    status.textContent = 'Enter 또는 검색 버튼으로 변경한 조건을 적용하세요.'
    list.replaceChildren()
  }
  more.onclick = () => search(true)
  $('#historyReset').onclick = () => {
    form.reset()
    term.focus()
    search()
  }
  search()
}
