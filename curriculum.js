// 학점배당표 · 실무 과목 능력단위 탭
//  - 기본 데이터: curriculum-data.js (엑셀에서 자동 추출). '엑셀 업로드'로 같은 형식 파일을 올리면 그 내용으로 바뀜(이 브라우저에 저장).
//  - 능력단위는 실무 과목·능력단위를 추가/수정/삭제 가능. 합계와 이수시간(학점×16)은 자동 계산.
(function () {
  const P = window.CurriculumParse;
  const BASE = window.CURRICULUM_DATA;
  const UPLOAD_KEY = 'robot-curriculum-upload-v1';
  const unitKey = y => `robot-curriculum-unit-${y}-v1`;
  const VIEW_KEY = 'robotHoursView';
  const SEM_LABEL = ['1학년 1학기', '1학년 2학기', '2학년 1학기', '2학년 2학기', '3학년 1학기', '3학년 2학기'];

  const $ = s => document.querySelector(s);
  const viewTabs = document.querySelectorAll('.view-tab');
  const panes = { hours: $('#viewHours'), curriculum: $('#viewCurriculum'), timetable: $('#viewTimetable'), report: $('#viewReport'), suggest: $('#viewSuggest') };
  const entryTabs = $('#entryTabs'), infoBox = $('#curriculumInfo'), tableEl = $('#curriculumTable'), sourceEl = $('#curriculumSource');
  const hoursOnly = ['#resetBtn', '#csvBtn'].map(s => $(s)).filter(Boolean);

  const hash = location.hash.slice(1).match(/^(hours|credit|unit|timetable|report|suggest)(?:-(\d{4}))?$/);
  let view = hash ? hash[1] : (localStorage.getItem(VIEW_KEY) || 'hours');
  const year = { credit: '', unit: '' };
  if (hash && hash[2]) year[hash[1]] = hash[2];
  let editMode = false;

  viewTabs.forEach(btn => btn.addEventListener('click', () => setView(btn.dataset.view)));
  $('#unitEditBtn').addEventListener('click', () => { editMode = !editMode; render(); });
  $('#addCourseBtn').addEventListener('click', () => openCourse(-1));
  $('#uploadXlsxBtn').addEventListener('click', () => $('#uploadXlsxInput').click());
  $('#uploadXlsxInput').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) uploadExcel(f); });
  $('#restoreBaseBtn').addEventListener('click', restoreBase);
  $('#courseForm').addEventListener('submit', saveCourse);
  $('#unitForm').addEventListener('submit', saveUnit);
  $('#courseDeleteBtn').addEventListener('click', deleteCourse);
  $('#unitDeleteBtn').addEventListener('click', deleteUnit);
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
  setView(view);
  window.addEventListener('robot-remote-change', () => { if (view === 'credit' || view === 'unit') render(); }); // 공유 저장소에서 받아 온 내용 반영

  // ── 데이터 ──
  function uploaded() { try { return JSON.parse(localStorage.getItem(UPLOAD_KEY)); } catch (_) { return null; } }
  // 업로드한 학년도는 업로드 내용으로, 나머지 학년도는 기본 데이터 그대로 (최근 입학년도부터)
  function data() {
    const base = BASE || { credit: [], unit: [] }, up = uploaded();
    if (!up) return base;
    const merge = k => {
      const have = new Set((up[k] || []).map(s => s.year));
      return [...(up[k] || []), ...(base[k] || []).filter(s => !have.has(s.year))].sort((a, b) => b.year.localeCompare(a.year));
    };
    return { source: up.source, credit: merge('credit'), unit: merge('unit') };
  }
  function creditSheets() { return data().credit || []; }
  window.CurriculumAPI = { creditSheets: () => creditSheets() }; // 한글 내보내기에서 단위수를 찾을 때 사용
  function unitYears() { return (data().unit || []).map(s => s.year); }
  function loadUnit(y) {
    try { const m = JSON.parse(localStorage.getItem(unitKey(y))); if (m && Array.isArray(m.courses)) return m; } catch (_) {}
    const sheet = (data().unit || []).find(s => s.year === y);
    return sheet ? P.unitModel(JSON.parse(JSON.stringify(sheet))) : null;
  }
  function saveUnitModel(m) { localStorage.setItem(unitKey(m.year), JSON.stringify(m)); }
  function isEdited(y) { return !!localStorage.getItem(unitKey(y)); }

  // ── 화면 전환 ──
  function setView(next) {
    view = ['hours', 'credit', 'unit', 'timetable', 'report', 'suggest'].includes(next) ? next : 'hours';
    localStorage.setItem(VIEW_KEY, view);
    viewTabs.forEach(b => b.classList.toggle('active', b.dataset.view === view));
    const pane = view === 'credit' || view === 'unit' ? 'curriculum' : view;
    Object.entries(panes).forEach(([k, el]) => { if (el) el.hidden = k !== pane; });
    hoursOnly.forEach(b => { b.hidden = view !== 'hours'; });
    document.body.dataset.view = view;
    if (pane === 'curriculum') render();
    window.dispatchEvent(new CustomEvent('robot-view', { detail: view }));
  }

  function render() {
    const years = view === 'credit' ? creditSheets().map(s => s.year) : unitYears();
    if (!years.includes(year[view])) year[view] = years[0] || '';
    entryTabs.innerHTML = years.map(y => `<button class="year-tab${y === year[view] ? ' active' : ''}" data-year="${esc(y)}" type="button">${esc(y)} 입학생</button>`).join('');
    entryTabs.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { year[view] = b.dataset.year; render(); }));
    const up = uploaded();
    $('#restoreBaseBtn').hidden = !up && !unitYears().some(isEdited);
    $('#unitEditBtn').hidden = view !== 'unit';
    $('#addCourseBtn').hidden = view !== 'unit' || !editMode;
    $('#unitEditBtn').textContent = editMode ? '✓ 편집 끝내기' : '✎ 실무 과목 편집';
    $('#unitEditBtn').classList.toggle('active', editMode);
    document.body.classList.toggle('unit-editing', view === 'unit' && editMode);
    if (view === 'credit') renderCredit(); else renderUnit();
  }

  function renderInfo(title, info, checks, note) {
    const chips = info.filter(i => i.value).map(i => `<div class="info-chip"><span>${esc(i.label)}</span><b>${esc(i.value)}</b></div>`).join('');
    const ck = (checks || []).map(c => `<div class="check-chip ${c.result === '적합' ? 'ok' : 'bad'}"><span>${esc(c.label)}</span><b>${esc(c.result)}</b></div>`).join('');
    infoBox.innerHTML = `<h2 class="curriculum-title">${esc(title)}</h2><div class="info-row">${chips}</div>${ck ? `<div class="info-row">${ck}</div>` : ''}${note || ''}`;
  }
  function sourceText(sheet, extra) {
    sourceEl.textContent = `${sheet.src ? '업로드한 엑셀' : '엑셀 원본'}: ${sheet.src || (BASE && BASE.source) || ''} · 시트 「${sheet.sheet}」${extra || ''}`;
  }

  // ── 학점배당표 (원본 셀 그대로) ──
  function renderCredit() {
    const sheet = creditSheets().find(s => s.year === year.credit);
    if (!sheet) { infoBox.innerHTML = '<p class="empty-row">학점배당표 시트가 없습니다. 엑셀을 업로드해 주세요.</p>'; tableEl.innerHTML = ''; return; }
    sourceText(sheet);
    renderInfo(sheet.title, sheet.info, sheet.checks);
    const rows = sheet.table.rows;
    let totalUntil = 0;
    const head = rows.slice(0, 3).map(r => `<tr>${r.cells.map(c => cell(c, 'th')).join('')}</tr>`).join('');
    const body = rows.slice(3).map(r => {
      const b = r.cells[0] && /^B\d/.test(r.cells[0].a) ? r.cells[0] : null;
      if (b && /합계|총 이수|창의적체험활동/.test(b.t)) totalUntil = r.r + (b.rs || 1) - 1;
      return `<tr${r.r <= totalUntil ? ' class="total"' : ''}>${r.cells.map(c => cell(c, 'td')).join('')}</tr>`;
    }).join('');
    tableEl.className = 'curriculum-table credit-table';
    tableEl.innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
    stickHeader();
  }

  // ── 실무 과목 능력단위 (편집 가능) ──
  function renderUnit() {
    const m = loadUnit(year.unit);
    if (!m) { infoBox.innerHTML = '<p class="empty-row">능력단위 시트가 없습니다. 엑셀을 업로드해 주세요.</p>'; tableEl.innerHTML = ''; return; }
    sourceText((data().unit || []).find(s => s.year === m.year) || m, isEdited(m.year) ? ' · 이 브라우저에서 수정함' : '');
    const t = P.unitTable(m);
    const bad = t.body.filter(r => r.mismatch).map(r => m.courses[r.course].name);
    const note = bad.length ? `<p class="unit-warn">⚠ 능력단위 학점 합계가 운영 학점과 다른 과목: ${bad.map(esc).join(', ')}</p>` : '';
    renderInfo(m.title, m.info, null, note);
    const editCol = editMode ? '<th rowspan="3" class="edit-col">편집</th>' : '';
    const head = t.head.map((r, i) => `<tr>${r.map(c => cell(c, 'th')).join('')}${i === 0 ? editCol : ''}</tr>`).join('');
    const body = t.body.map(r => {
      const cells = r.cells.map(c => {
        if (editMode && c.role === 'course') return cell(c, 'td', `<button type="button" class="link-btn" data-course="${c.course}">${esc(c.t)} ✎</button>`);
        return cell(c, 'td');
      }).join('');
      let tools = '';
      if (editMode) tools = r.cls === 'unit'
        ? `<td class="edit-col"><button type="button" class="mini-btn" data-unit="${r.course}:${r.unit}">수정</button></td>`
        : `<td class="edit-col"><button type="button" class="mini-btn add" data-add-unit="${r.course}">＋ 능력단위</button></td>`;
      return `<tr class="${r.cls}${r.mismatch ? ' mismatch' : ''}">${cells}${tools}</tr>`;
    }).join('');
    tableEl.className = 'curriculum-table unit-table';
    tableEl.innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
    tableEl.querySelectorAll('[data-course]').forEach(b => b.addEventListener('click', () => openCourse(+b.dataset.course)));
    tableEl.querySelectorAll('[data-unit]').forEach(b => b.addEventListener('click', () => { const [c, u] = b.dataset.unit.split(':').map(Number); openUnit(c, u); }));
    tableEl.querySelectorAll('[data-add-unit]').forEach(b => b.addEventListener('click', () => openUnit(+b.dataset.addUnit, -1)));
    stickHeader();
  }

  // 과목 대화상자
  function openCourse(ci) {
    const m = loadUnit(year.unit); if (!m) return;
    const c = ci >= 0 ? m.courses[ci] : { name: '', credits: 0, units: [] };
    $('#courseIndex').value = ci;
    $('#courseTitle').textContent = ci >= 0 ? '실무 과목 수정' : '실무 과목 추가';
    $('#courseName').value = c.name;
    $('#courseCredits').value = c.credits;
    $('#coursePos').innerHTML = `<option value="-1">맨 아래</option>` + m.courses.map((x, i) => `<option value="${i}">${esc(x.name)} 앞</option>`).join('');
    $('#coursePosRow').hidden = ci >= 0;
    $('#courseDeleteBtn').hidden = ci < 0;
    $('#courseDialog').showModal();
  }
  function saveCourse(e) {
    e.preventDefault();
    const m = loadUnit(year.unit), ci = +$('#courseIndex').value;
    const name = $('#courseName').value.trim(), credits = Math.max(0, Number($('#courseCredits').value) || 0);
    if (!name) return;
    if (ci >= 0) Object.assign(m.courses[ci], { name, credits });
    else {
      const pos = +$('#coursePos').value, c = { name, credits, units: [] };
      if (pos < 0) m.courses.push(c); else m.courses.splice(pos, 0, c);
    }
    saveUnitModel(m); $('#courseDialog').close(); render();
  }
  function deleteCourse() {
    const m = loadUnit(year.unit), ci = +$('#courseIndex').value;
    if (!confirm(`'${m.courses[ci].name}' 과목과 능력단위 ${m.courses[ci].units.length}개를 삭제할까요?`)) return;
    m.courses.splice(ci, 1); saveUnitModel(m); $('#courseDialog').close(); render();
  }

  // 능력단위 대화상자
  function openUnit(ci, ui) {
    const m = loadUnit(year.unit); if (!m) return;
    const course = m.courses[ci];
    const u = ui >= 0 ? course.units[ui] : { mark: '', name: '', code: '', level: '', std: '', sems: [0, 0, 0, 0, 0, 0] };
    $('#unitCourse').value = ci; $('#unitIndex').value = ui;
    $('#unitTitle').textContent = `${course.name} · ${ui >= 0 ? '능력단위 수정' : '능력단위 추가'}`;
    $('#unitName').value = u.name; $('#unitCode').value = u.code; $('#unitLevel').value = u.level; $('#unitStd').value = u.std; $('#unitMark').value = u.mark || '';
    $('#unitSems').innerHTML = SEM_LABEL.map((l, i) => `<label>${l}<input type="number" min="0" max="40" step="1" data-sem="${i}" value="${Number(u.sems[i]) || 0}"></label>`).join('');
    $('#unitDeleteBtn').hidden = ui < 0;
    $('#unitDialog').showModal();
  }
  function saveUnit(e) {
    e.preventDefault();
    const m = loadUnit(year.unit), ci = +$('#unitCourse').value, ui = +$('#unitIndex').value;
    const u = {
      mark: $('#unitMark').value.trim(), name: $('#unitName').value.trim(), code: $('#unitCode').value.trim(),
      level: $('#unitLevel').value.trim(), std: $('#unitStd').value.trim(),
      sems: [...document.querySelectorAll('#unitSems [data-sem]')].map(i => Math.max(0, Number(i.value) || 0))
    };
    if (!u.name) return;
    if (ui >= 0) m.courses[ci].units[ui] = u; else m.courses[ci].units.push(u);
    saveUnitModel(m); $('#unitDialog').close(); render();
  }
  function deleteUnit() {
    const m = loadUnit(year.unit), ci = +$('#unitCourse').value, ui = +$('#unitIndex').value;
    if (!confirm(`'${m.courses[ci].units[ui].name}' 능력단위를 삭제할까요?`)) return;
    m.courses[ci].units.splice(ui, 1); saveUnitModel(m); $('#unitDialog').close(); render();
  }

  // ── 엑셀 업로드 ──
  function loadXlsxLib() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'vendor/xlsx.mini.min.js';
      s.onload = () => ok(window.XLSX);
      s.onerror = () => fail(new Error('엑셀 읽기 도구를 불러오지 못했어요.'));
      document.head.appendChild(s);
    });
  }
  async function uploadExcel(file) {
    try {
      const X = await loadXlsxLib();
      const wb = X.read(await file.arrayBuffer(), { type: 'array' });
      const out = P.parseWorkbook(X, wb, file.name.replace(/\.xlsx?$/i, ''));
      if (!out.credit.length && !out.unit.length) {
        alert("이 파일에서 '2027 입학생(…)' 또는 '실무 과목 능력단위(…)' 형식의 시트를 찾지 못했어요.\n같은 서식의 엑셀인지 확인해 주세요.");
        return;
      }
      const editedYears = out.unit.map(s => s.year).filter(isEdited);
      const msg = `엑셀에서 읽은 내용\n· 학점배당표: ${out.credit.map(s => s.year).join(', ') || '없음'}\n· 능력단위: ${out.unit.map(s => s.year).join(', ') || '없음'}\n\n이 내용으로 바꿀까요?` +
        (editedYears.length ? `\n(${editedYears.join(', ')} 능력단위는 화면에서 고친 내용 대신 엑셀 값으로 바뀝니다)` : '');
      if (!confirm(msg)) return;
      [...out.credit, ...out.unit].forEach(s => { s.src = out.source || '업로드 파일'; });
      const prev = uploaded();
      if (prev) { // 전에 올린 다른 학년도는 남겨 둠
        ['credit', 'unit'].forEach(k => { const have = new Set(out[k].map(s => s.year)); out[k] = [...out[k], ...(prev[k] || []).filter(s => !have.has(s.year))]; });
      }
      localStorage.setItem(UPLOAD_KEY, JSON.stringify(out));
      out.unit.forEach(s => localStorage.removeItem(unitKey(s.year)));
      if (!out.credit.length) view = 'unit';
      year.credit = ''; year.unit = '';
      setView(view === 'unit' || view === 'credit' ? view : 'credit');
    } catch (err) {
      alert('엑셀을 읽지 못했어요: ' + err.message);
    }
  }
  function restoreBase() {
    if (!confirm('업로드한 엑셀과 능력단위 수정 내용을 모두 지우고, 처음 넣은 엑셀 원본으로 되돌릴까요?')) return;
    const years = new Set([...unitYears(), ...((BASE && BASE.unit) || []).map(s => s.year)]);
    years.forEach(y => localStorage.removeItem(unitKey(y)));
    localStorage.removeItem(UPLOAD_KEY);
    render();
  }

  // ── 공통 ──
  function cell(c, tag, inner) {
    const attrs = (c.rs > 1 ? ` rowspan="${c.rs}"` : '') + (c.cs > 1 ? ` colspan="${c.cs}"` : '');
    const cls = [/^-?\d+(\.\d+)?$/.test(c.t) ? 'num' : '', c.warn ? 'warn' : ''].filter(Boolean).join(' ');
    return `<${tag}${attrs}${cls ? ` class="${cls}"` : ''}${c.a ? ` title="${esc(c.a)}"` : ''}>${inner !== undefined ? inner : esc(c.t)}</${tag}>`;
  }
  function stickHeader() {
    const trs = tableEl.tHead ? [...tableEl.tHead.rows] : [];
    const base = trs.length ? trs[0].offsetTop : 0;
    trs.forEach(tr => [...tr.cells].forEach(th => { th.style.top = (tr.offsetTop - base) + 'px'; }));
  }
  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
})();
