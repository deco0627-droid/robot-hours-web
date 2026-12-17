// 학점배당표 · 실무 과목 능력단위 탭: curriculum-data.js(엑셀에서 자동 추출)를 병합 셀 그대로 표로 그린다.
(function () {
  const DATA = window.CURRICULUM_DATA;
  const viewTabs = document.querySelectorAll('.view-tab');
  const hoursPane = document.querySelector('#viewHours');
  const curPane = document.querySelector('#viewCurriculum');
  const entryTabs = document.querySelector('#entryTabs');
  const infoBox = document.querySelector('#curriculumInfo');
  const tableEl = document.querySelector('#curriculumTable');
  const sourceEl = document.querySelector('#curriculumSource');
  const hoursOnly = ['#resetBtn', '#csvBtn'].map(s => document.querySelector(s)).filter(Boolean);
  const VIEW_KEY = 'robotHoursView';
  const HEAD_ROWS = 3; // 두 표 모두 머리글이 3줄

  // 주소 끝에 #credit, #unit-2026 처럼 붙이면 그 탭·입학년도로 바로 열림
  const hash = location.hash.slice(1).match(/^(hours|credit|unit)(?:-(\d{4}))?$/);
  let view = hash ? hash[1] : (localStorage.getItem(VIEW_KEY) || 'hours');
  const year = { credit: '', unit: '' };
  if (hash && hash[2]) year[hash[1]] = hash[2];

  viewTabs.forEach(btn => btn.addEventListener('click', () => setView(btn.dataset.view)));
  if (!DATA) { viewTabs.forEach(b => { if (b.dataset.view !== 'hours') b.hidden = true; }); view = 'hours'; }
  setView(view);

  function setView(next) {
    view = ['hours', 'credit', 'unit'].includes(next) ? next : 'hours';
    localStorage.setItem(VIEW_KEY, view);
    viewTabs.forEach(b => b.classList.toggle('active', b.dataset.view === view));
    const isHours = view === 'hours';
    hoursPane.hidden = !isHours;
    curPane.hidden = isHours;
    hoursOnly.forEach(b => { b.hidden = !isHours; });
    document.body.classList.toggle('curriculum-mode', !isHours);
    if (!isHours) render();
  }

  function sheets() { return DATA[view] || []; }

  function render() {
    const list = sheets();
    if (!year[view] || !list.some(s => s.year === year[view])) year[view] = list.length ? list[0].year : '';
    entryTabs.innerHTML = list.map(s => `<button class="year-tab${s.year === year[view] ? ' active' : ''}" data-year="${esc(s.year)}" type="button">${esc(s.year)} 입학생</button>`).join('');
    entryTabs.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { year[view] = b.dataset.year; render(); }));
    const sheet = list.find(s => s.year === year[view]);
    if (!sheet) { infoBox.innerHTML = ''; tableEl.innerHTML = ''; return; }
    sourceEl.textContent = `엑셀 원본: ${DATA.source} · 시트 「${sheet.sheet}」`;
    renderInfo(sheet);
    renderTable(sheet);
  }

  function renderInfo(sheet) {
    const chips = sheet.info.filter(i => i.value).map(i => `<div class="info-chip"><span>${esc(i.label)}</span><b>${esc(i.value)}</b></div>`).join('');
    const checks = (sheet.checks || []).map(c => `<div class="check-chip ${c.result === '적합' ? 'ok' : 'bad'}"><span>${esc(c.label)}</span><b>${esc(c.result)}</b></div>`).join('');
    infoBox.innerHTML = `<h2 class="curriculum-title">${esc(sheet.title)}</h2><div class="info-row">${chips}</div>${checks ? `<div class="info-row">${checks}</div>` : ''}`;
  }

  function renderTable(sheet) {
    const rows = sheet.table.rows;
    const isUnit = view === 'unit';
    const head = rows.slice(0, HEAD_ROWS).map(r => `<tr>${r.cells.map(c => cell(c, 'th')).join('')}</tr>`).join('');
    let totalUntil = 0;
    const body = rows.slice(HEAD_ROWS).map(r => {
      let cls = '';
      if (isUnit) {
        if (r.cells.some(c => c.t === '학습영역 합계')) cls = 'subtotal';
      } else {
        const b = r.cells[0] && /^B\d/.test(r.cells[0].a) ? r.cells[0] : null;
        if (b && /합계|총 이수|창의적체험활동/.test(b.t)) totalUntil = r.r + (b.rs || 1) - 1;
        if (r.r <= totalUntil) cls = 'total';
      }
      return `<tr${cls ? ` class="${cls}"` : ''}>${r.cells.map(c => cell(c, 'td')).join('')}</tr>`;
    }).join('');
    tableEl.className = 'curriculum-table ' + (isUnit ? 'unit-table' : 'credit-table');
    tableEl.innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
    stickHeader();
  }

  // 머리글 3줄을 스크롤해도 위에 붙어 있게: 각 칸의 top 을 실제 위치로 맞춘다
  function stickHeader() {
    const trs = [...tableEl.tHead.rows];
    const base = trs.length ? trs[0].offsetTop : 0;
    trs.forEach(tr => [...tr.cells].forEach(th => { th.style.top = (th.parentElement.offsetTop - base) + 'px'; }));
  }

  function cell(c, tag) {
    const attrs = (c.rs ? ` rowspan="${c.rs}"` : '') + (c.cs ? ` colspan="${c.cs}"` : '');
    const num = /^-?\d+(\.\d+)?$/.test(c.t) ? ' class="num"' : '';
    return `<${tag}${attrs}${num} title="${esc(c.a)}">${esc(c.t)}</${tag}>`;
  }

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
})();
