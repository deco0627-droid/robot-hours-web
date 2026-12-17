// 시간표 · 실습실 배정
//  - 교과배정·시수 탭에서 고른 학년도·학기의 과목(교사·시수·실습실)을 그대로 가져와 요일×교시 칸에 배치한다.
//  - 칸을 드래그해 블록으로 고른 뒤 '넣기'(Enter), '비우기'(Delete), '복사'(Ctrl+C)·'붙여넣기'(Ctrl+V). '월3-4, 수5-7' 처럼 글로도 넣을 수 있다.
//  - 같은 시간에 같은 교사 / 같은 실습실이 겹치면 충돌을 알려 주고, 확인하면 그대로 반영한다(칸은 빨간색으로 표시).
//  - 인쇄: 지금 보는 시간표 또는 전체(교사·학년·실습실별)를 A4 한 장에 모아 찍는다.
(function () {
  const API = () => window.RobotHours;
  const DAYS = ['월', '화', '수', '목', '금'];
  const $ = s => document.querySelector(s);
  const pane = $('#viewTimetable');
  if (!pane) return;

  let mode = 'grade';      // grade | teacher | room
  let target = '1학년';
  let brush = null;         // { itemId, room }
  let sel = null;           // { d0, p0, d1, p1 }
  let drag = null;
  let clip = null;          // 복사한 블록 { w, h, cells: [{ dd, dp, itemId, room }] }
  let state = null;

  const key = () => { const p = API().period(); return `robot-timetable-${p.year}-${p.semester}-v1`; };
  function load() {
    try { const s = JSON.parse(localStorage.getItem(key())); if (s && Array.isArray(s.slots)) return s; } catch (_) {}
    return { periods: 7, slots: [] };
  }
  function save() { localStorage.setItem(key(), JSON.stringify(state)); }
  const items = () => API().items();
  const itemMap = () => Object.fromEntries(items().map(i => [i.id, i]));

  // ── 이벤트 ──
  $('#ttMode').addEventListener('change', e => { mode = e.target.value; target = ''; sel = null; render(); });
  $('#ttTarget').addEventListener('change', e => { target = e.target.value; sel = null; render(); });
  $('#ttPeriods').addEventListener('change', e => { state.periods = +e.target.value; save(); sel = null; render(); });
  $('#ttSearch').addEventListener('input', renderPalette);
  $('#ttBrushRoom').addEventListener('change', e => { if (brush) brush.room = e.target.value.trim(); });
  $('#ttFillBtn').addEventListener('click', fillSelection);
  $('#ttClearBtn').addEventListener('click', clearSelection);
  $('#ttCopyBtn').addEventListener('click', copySelection);
  $('#ttPasteBtn').addEventListener('click', pasteAtSelection);
  $('#ttQuickBtn').addEventListener('click', quickInput);
  $('#ttQuick').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); quickInput(); } });
  $('#ttPrintOne').addEventListener('click', () => printTimetable(false));
  $('#ttPrintAll').addEventListener('click', () => printTimetable(true));
  $('#ttResetBtn').addEventListener('click', () => {
    if (!confirm('이 학기 시간표 배치를 모두 지울까요?')) return;
    state.slots = []; save(); render();
  });
  // 위쪽 '인쇄' 버튼도 시간표 탭에서는 A4 한 장 인쇄로
  document.addEventListener('click', e => {
    if (!pane.hidden && e.target.closest && e.target.closest('#printBtn')) { e.preventDefault(); e.stopPropagation(); printTimetable(false); }
  }, true);
  document.addEventListener('mouseup', () => { drag = null; });
  document.addEventListener('keydown', e => {
    if (pane.hidden || document.querySelector('dialog[open]')) return;
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const k = e.key.toLowerCase();
    const editing = ((e.ctrlKey || e.metaKey) && k === 'v') || k === 'enter' || k === 'delete' || k === 'backspace';
    if (editing && sel && window.RobotLock && !window.RobotLock.ok()) { e.preventDefault(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'c' && sel) { e.preventDefault(); copySelection(); }
    else if ((e.ctrlKey || e.metaKey) && k === 'v' && sel) { e.preventDefault(); pasteAtSelection(); }
    else if (k === 'enter' && sel) { e.preventDefault(); fillSelection(); }
    else if ((k === 'delete' || k === 'backspace') && sel) { e.preventDefault(); clearSelection(); }
    else if (k === 'escape') { sel = null; renderGrid(); }
  });
  window.addEventListener('robot-view', e => { if (e.detail === 'timetable') { state = load(); render(); } });
  window.addEventListener('robot-hours-change', () => { if (!pane.hidden) { state = load(); render(); } });

  // ── 목록 ──
  function rooms() {
    const set = new Set();
    document.querySelectorAll('#practiceRoomOptions option').forEach(o => o.value && set.add(o.value));
    items().forEach(i => i.location && set.add(i.location));
    (state ? state.slots : []).forEach(s => s.room && set.add(s.room));
    return [...set];
  }
  function targets() {
    if (mode === 'grade') return ['1학년', '2학년', '3학년'];
    if (mode === 'teacher') return API().teachers();
    return rooms();
  }
  const visible = (slot, map) => {
    const it = map[slot.itemId];
    if (mode === 'room') return slot.room === target;
    if (!it) return mode === 'grade' && slot.grade === target;
    return mode === 'grade' ? it.grade === target : it.teacher === target;
  };

  // ── 충돌 ──
  function conflictsOf(slots, map) {
    const out = [], byCell = {};
    slots.forEach(s => { (byCell[s.day + ':' + s.period] = byCell[s.day + ':' + s.period] || []).push(s); });
    Object.values(byCell).forEach(list => {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], A = map[a.itemId], B = map[b.itemId];
        if (!A || !B || a.itemId === b.itemId) continue;
        if (A.teacher && A.teacher === B.teacher) out.push({ type: '교사', who: A.teacher, a, b });
        if (a.room && a.room === b.room) out.push({ type: '실습실', who: a.room, a, b });
      }
    });
    return out;
  }
  const label = (s, map) => { const i = map[s.itemId]; return i ? `${i.subject}(${i.grade}${i.teacher ? '·' + i.teacher : ''})` : '(삭제된 과목)'; };
  const where = s => `${DAYS[s.day]} ${s.period + 1}교시`;
  const ckey = c => [c.type, c.who, c.a.day, c.a.period, [c.a.itemId, c.b.itemId].sort().join('|')].join(':');

  // 바꾼 뒤 상태(next)를 미리 검사해서, 새로 생기는 충돌·시수 초과가 있으면 물어보고 반영
  function commit(next, what) {
    const map = itemMap();
    const before = new Set(conflictsOf(state.slots, map).map(ckey));
    const fresh = conflictsOf(next, map).filter(c => !before.has(ckey(c)));
    const over = [];
    const count = {};
    next.forEach(s => { count[s.itemId] = (count[s.itemId] || 0) + 1; });
    Object.entries(count).forEach(([id, n]) => {
      const it = map[id], was = state.slots.filter(s => s.itemId === id).length;
      if (it && n > (Number(it.hours) || 0) && n > was) over.push(`${it.subject}(${it.grade}) ${n}시간 배치 / 시수 ${it.hours}시간`);
    });
    if (fresh.length || over.length) {
      const lines = [
        ...fresh.slice(0, 12).map(c => `· ${where(c.a)} ${c.type} 충돌 [${c.who}]: ${label(c.a, map)} ↔ ${label(c.b, map)}`),
        ...(fresh.length > 12 ? [`· …외 ${fresh.length - 12}건`] : []),
        ...over.map(t => `· 시수 초과: ${t}`)
      ];
      if (!confirm(`${what} 하면 아래 문제가 생겨요.\n\n${lines.join('\n')}\n\n그래도 반영할까요? (충돌 칸은 빨간색으로 표시됩니다)`)) return false;
    }
    state.slots = next; save(); render();
    return true;
  }

  // ── 동작 ──
  function selCells() {
    if (!sel) return [];
    const out = [];
    for (let d = Math.min(sel.d0, sel.d1); d <= Math.max(sel.d0, sel.d1); d++)
      for (let p = Math.min(sel.p0, sel.p1); p <= Math.max(sel.p0, sel.p1); p++) out.push({ d, p });
    return out;
  }
  function place(next, itemId, room, d, p) {
    if (d < 0 || d > 4 || p < 0 || p >= state.periods) return;
    if (next.some(s => s.itemId === itemId && s.day === d && s.period === p)) return; // 같은 과목 중복 방지
    const it = itemMap()[itemId];
    next.push({ id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), itemId, day: d, period: p, room: room || '', grade: it ? it.grade : '' });
  }
  function brushRoom() {
    if (mode === 'room' && target) return target;
    return brush ? brush.room : '';
  }
  function fillSelection() {
    if (!brush) { alert('왼쪽 목록에서 넣을 과목을 먼저 눌러 주세요.'); return; }
    const cells = selCells(); if (!cells.length) { alert('시간표에서 칸을 드래그해 골라 주세요.'); return; }
    const next = state.slots.slice();
    cells.forEach(c => place(next, brush.itemId, brushRoom(), c.d, c.p));
    commit(next, '넣기를');
  }
  function clearSelection() {
    const cells = selCells(); if (!cells.length) return;
    const map = itemMap(), hit = new Set(cells.map(c => c.d + ':' + c.p));
    state.slots = state.slots.filter(s => !(hit.has(s.day + ':' + s.period) && visible(s, map)));
    save(); render();
  }
  function copySelection() {
    const cells = selCells(); if (!cells.length) return;
    const map = itemMap(), d0 = Math.min(sel.d0, sel.d1), p0 = Math.min(sel.p0, sel.p1), hit = new Set(cells.map(c => c.d + ':' + c.p));
    const list = state.slots.filter(s => hit.has(s.day + ':' + s.period) && visible(s, map));
    clip = { w: Math.abs(sel.d1 - sel.d0) + 1, h: Math.abs(sel.p1 - sel.p0) + 1, cells: list.map(s => ({ dd: s.day - d0, dp: s.period - p0, itemId: s.itemId, room: s.room })) };
    flash(`${clip.cells.length}칸 복사했어요. 붙여 넣을 칸(왼쪽 위)을 누르고 Ctrl+V 또는 '붙여넣기'.`);
  }
  function pasteAtSelection() {
    if (!clip || !clip.cells.length) { alert('먼저 블록을 골라 복사(Ctrl+C)해 주세요.'); return; }
    if (!sel) return;
    const d0 = Math.min(sel.d0, sel.d1), p0 = Math.min(sel.p0, sel.p1);
    const next = state.slots.slice();
    clip.cells.forEach(c => place(next, c.itemId, mode === 'room' && target ? target : c.room, d0 + c.dd, p0 + c.dp));
    if (commit(next, '붙여넣기를')) { sel = { d0, p0, d1: Math.min(4, d0 + clip.w - 1), p1: Math.min(state.periods - 1, p0 + clip.h - 1) }; renderGrid(); }
  }
  // '월3-4, 수5-7, 금1' → 칸 목록
  function parseQuick(text) {
    const out = [], bad = [];
    String(text).split(/[,\s]+/).filter(Boolean).forEach(tok => {
      const m = tok.match(/^([월화수목금])(\d{1,2})(?:[-~](\d{1,2}))?(?:교시)?$/);
      if (!m) { bad.push(tok); return; }
      const d = DAYS.indexOf(m[1]), a = +m[2], b = +(m[3] || m[2]);
      for (let p = Math.min(a, b); p <= Math.max(a, b); p++) out.push({ d, p: p - 1 });
    });
    return { out, bad };
  }
  function quickInput() {
    if (!brush) { alert('왼쪽 목록에서 넣을 과목을 먼저 눌러 주세요.'); return; }
    const { out, bad } = parseQuick($('#ttQuick').value);
    if (bad.length) { alert(`이해하지 못한 부분: ${bad.join(', ')}\n예: 월3-4, 수5-7, 금1`); return; }
    if (!out.length) return;
    const tooLate = out.filter(c => c.p >= state.periods || c.p < 0);
    if (tooLate.length) { alert(`${state.periods}교시까지만 있어요. 교시 수를 늘리거나 다시 적어 주세요.`); return; }
    const next = state.slots.slice();
    out.forEach(c => place(next, brush.itemId, brushRoom(), c.d, c.p));
    if (commit(next, '넣기를')) $('#ttQuick').value = '';
  }
  function removeSlot(id) { state.slots = state.slots.filter(s => s.id !== id); save(); render(); }
  function flash(msg) { const el = $('#ttHint'); el.textContent = msg; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1200); }

  // ── 그리기 ──
  function render() {
    if (!API()) return;
    if (!state) state = load();
    const p = API().period();
    $('#ttPeriodLabel').textContent = `${p.year}학년도 ${p.semester}학기`;
    $('#ttMode').value = mode;
    $('#ttPeriods').value = String(state.periods);
    const list = targets();
    if (!list.includes(target)) target = list[0] || '';
    $('#ttTarget').innerHTML = list.length ? list.map(t => `<option${t === target ? ' selected' : ''}>${esc(t)}</option>`).join('')
      : '<option value="">(실습실을 먼저 정해 주세요)</option>';
    renderPalette();
    renderGrid();
  }

  function renderPalette() {
    const map = itemMap(), q = $('#ttSearch').value.trim().toLowerCase();
    const count = {};
    state.slots.forEach(s => { count[s.itemId] = (count[s.itemId] || 0) + 1; });
    const mine = i => (mode === 'grade' && i.grade === target) || (mode === 'teacher' && i.teacher === target) || (mode === 'room' && i.location === target);
    const list = items().filter(i => !q || `${i.subject} ${i.teacher} ${i.grade} ${i.location}`.toLowerCase().includes(q))
      .sort((a, b) => (mine(b) - mine(a)) || a.grade.localeCompare(b.grade) || (a.kind === b.kind ? 0 : a.kind === 'theory' ? -1 : 1));
    $('#ttPalette').innerHTML = list.map(i => {
      const n = count[i.id] || 0, h = Number(i.hours) || 0;
      const st = n === h ? 'done' : n > h ? 'over' : '';
      return `<button type="button" class="tt-item ${i.kind}${brush && brush.itemId === i.id ? ' active' : ''}${mine(i) ? '' : ' dim'}" data-item="${esc(i.id)}">
        <span class="tt-item-name">${esc(i.subject)}</span>
        <span class="tt-item-meta">${esc(i.grade)} · ${esc(i.teacher || '미배정')}${i.location ? ' · ' + esc(i.location) : ''}</span>
        <span class="tt-count ${st}">${n}/${h}</span></button>`;
    }).join('') || '<p class="empty-row">과목이 없습니다.</p>';
    $('#ttPalette').querySelectorAll('[data-item]').forEach(b => b.addEventListener('click', () => pick(b.dataset.item)));
    void map;
  }
  function pick(itemId) {
    const it = itemMap()[itemId];
    brush = { itemId, room: it && it.location ? it.location : '' };
    $('#ttBrushName').textContent = it ? `${it.subject} (${it.grade} · ${it.teacher || '미배정'})` : '';
    $('#ttBrushRoom').value = brush.room;
    $('#ttBrushBox').hidden = false;
    renderPalette();
  }

  function gridHtml(md, tg, slots, map, conflictIds, interactive) {
    const cellSlots = {};
    slots.forEach(s => {
      const it = map[s.itemId];
      const show = md === 'room' ? s.room === tg : it ? (md === 'grade' ? it.grade === tg : it.teacher === tg) : (md === 'grade' && s.grade === tg);
      if (show) (cellSlots[s.day + ':' + s.period] = cellSlots[s.day + ':' + s.period] || []).push(s);
    });
    let html = `<table class="tt-grid"><thead><tr><th class="tt-corner"></th>${DAYS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>`;
    for (let p = 0; p < state.periods; p++) {
      html += `<tr><th>${p + 1}</th>`;
      for (let d = 0; d < 5; d++) {
        const list = cellSlots[d + ':' + p] || [];
        const inSel = interactive && sel && d >= Math.min(sel.d0, sel.d1) && d <= Math.max(sel.d0, sel.d1) && p >= Math.min(sel.p0, sel.p1) && p <= Math.max(sel.p0, sel.p1);
        const bad = list.some(s => conflictIds.has(s.id));
        html += `<td class="${inSel ? 'sel ' : ''}${bad ? 'conflict' : ''}" data-d="${d}" data-p="${p}">` + list.map(s => {
          const it = map[s.itemId];
          const sub = it ? (md === 'teacher' ? `${it.grade}${s.room ? ' · ' + s.room : ''}` : md === 'room' ? `${it.grade} · ${it.teacher || '미배정'}` : `${it.teacher || '미배정'}${s.room ? ' · ' + s.room : ''}`) : '';
          return `<div class="tt-chip ${it ? it.kind : 'gone'}${conflictIds.has(s.id) ? ' bad' : ''}" data-slot="${s.id}" data-item="${esc(s.itemId)}">
            <b>${esc(it ? it.subject : '(삭제된 과목)')}</b><small>${esc(sub)}</small>${interactive ? `<button type="button" class="tt-x" data-del="${s.id}" title="빼기">×</button>` : ''}</div>`;
        }).join('') + '</td>';
      }
      html += '</tr>';
    }
    return html + '</tbody></table>';
  }

  function renderGrid() {
    const map = itemMap();
    const conflicts = conflictsOf(state.slots, map);
    const ids = new Set(); conflicts.forEach(c => { ids.add(c.a.id); ids.add(c.b.id); });
    $('#ttGrid').innerHTML = target ? gridHtml(mode, target, state.slots, map, ids, true) : '<p class="empty-row">실습실 이름이 아직 없어요. 과목에 실습실을 정하거나 왼쪽에서 과목을 고른 뒤 실습실을 적어 주세요.</p>';
    const cb = $('#ttConflicts');
    cb.innerHTML = conflicts.length
      ? `<b>⚠ 충돌 ${conflicts.length}건</b>` + conflicts.slice(0, 30).map(c => `<div>${where(c.a)} · ${c.type} <b>${esc(c.who)}</b>: ${esc(label(c.a, map))} ↔ ${esc(label(c.b, map))}</div>`).join('')
      : '<span class="ok">충돌 없음</span>';
    cb.classList.toggle('has', conflicts.length > 0);
    const g = $('#ttGrid');
    g.querySelectorAll('td[data-d]').forEach(td => {
      td.addEventListener('mousedown', e => {
        if (e.target.closest('.tt-x')) return;
        e.preventDefault();
        const d = +td.dataset.d, p = +td.dataset.p;
        if (e.shiftKey && sel) sel = { ...sel, d1: d, p1: p };
        else sel = { d0: d, p0: p, d1: d, p1: p };
        drag = true; paintSel();
      });
      td.addEventListener('mouseenter', () => { if (!drag || !sel) return; sel = { ...sel, d1: +td.dataset.d, p1: +td.dataset.p }; paintSel(); });
    });
    g.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); removeSlot(b.dataset.del); }));
    g.querySelectorAll('.tt-chip').forEach(ch => ch.addEventListener('dblclick', () => pick(ch.dataset.item)));
  }
  function paintSel() {
    $('#ttGrid').querySelectorAll('td[data-d]').forEach(td => {
      const d = +td.dataset.d, p = +td.dataset.p;
      td.classList.toggle('sel', !!sel && d >= Math.min(sel.d0, sel.d1) && d <= Math.max(sel.d0, sel.d1) && p >= Math.min(sel.p0, sel.p1) && p <= Math.max(sel.p0, sel.p1));
    });
    const n = selCells().length;
    $('#ttHint').textContent = n ? `${n}칸 선택됨 · Enter 넣기 · Delete 비우기 · Ctrl+C 복사 · Ctrl+V 붙여넣기` : '칸을 드래그해서 블록으로 고르세요 (Shift+클릭으로 넓히기)';
  }

  // ── A4 한 장 인쇄 ──
  function printTimetable(all) {
    const map = itemMap(), p = API().period();
    const conflicts = conflictsOf(state.slots, map);
    const ids = new Set(); conflicts.forEach(c => { ids.add(c.a.id); ids.add(c.b.id); });
    const modeName = { grade: '학년별', teacher: '교사별', room: '실습실별' }[mode];
    const list = all ? targets() : [target];
    const box = $('#ttPrint');
    const cols = list.length <= 1 ? 1 : list.length <= 2 ? 2 : list.length <= 6 ? 3 : list.length <= 12 ? 4 : 5;
    box.style.setProperty('--tt-cols', cols);
    box.innerHTML = `<h1>${esc(p.year)}학년도 ${esc(p.semester)}학기 로봇전기과 시간표 · ${modeName}${all ? ' (전체)' : ' · ' + esc(target)}</h1>
      <div class="tt-print-grid">${list.map(t => `<section><h2>${esc(t)}</h2>${gridHtml(mode, t, state.slots, map, ids, false)}</section>`).join('')}</div>`;
    box.classList.toggle('single', list.length === 1);
    // A4 가로(297×210mm, 여백 8mm) 한 장에 들어가도록 줄이기
    box.style.zoom = 1;
    box.hidden = false;
    document.body.classList.add('print-tt');
    const mm = 96 / 25.4, maxW = (297 - 16) * mm, maxH = (210 - 16) * mm;
    box.style.width = maxW + 'px';
    // 남는 세로 공간이 있으면 칸 높이를 늘려 한 장을 꽉 채움
    const tds = [...box.querySelectorAll('.tt-grid td')];
    tds.forEach(td => { td.style.height = ''; });
    if (tds.length && box.scrollHeight < maxH) {
      const gridRows = Math.ceil(list.length / cols);
      let h = tds[0].getBoundingClientRect().height;
      for (let i = 0; i < 6; i++) { // 넘치면 줄이고 남으면 늘리며 맞춤
        const diff = maxH - 4 - box.scrollHeight;
        if (Math.abs(diff) < 3) break;
        h = Math.max(14, h + diff / (gridRows * state.periods));
        tds.forEach(td => { td.style.height = h + 'px'; });
      }
    }
    const z = Math.min(1, maxH / box.scrollHeight, maxW / box.scrollWidth);
    box.style.zoom = z;
    const style = document.createElement('style');
    style.id = 'ttPageStyle';
    style.textContent = '@page { size: A4 landscape; margin: 8mm; }';
    document.head.appendChild(style);
    const done = () => { document.body.classList.remove('print-tt'); box.hidden = true; style.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  // 처음 열 때 시간표 탭이면 그리기
  if (!pane.hidden) { state = load(); render(); }
})();
