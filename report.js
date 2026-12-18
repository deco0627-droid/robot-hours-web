// 담당교사·시수표: 한글 서식의 표1(교과별 담당교사)·표2(교사별 시간표)를 화면에서 바로 본다.
//  - hwpx-export.js의 buildModel()이 만드는 데이터(학년별 과목, 교사별 과목)를 그대로 써서
//    .hwpx 파일을 열지 않아도 지금 교과배정·시수 + 학점배당표 내용이 반영된 표를 볼 수 있다.
//  - 탭을 열 때마다(또는 다른 선생님이 고친 내용을 받아 올 때) 새로 그려서 항상 최신 상태를 보여준다.
(function () {
  const $ = s => document.querySelector(s);
  const pane = $('#viewReport');
  if (!pane) return;

  const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  function buildModel() {
    const H = window.HwpxExport, RH = window.RobotHours;
    if (!H || !RH) return null;
    const p = RH.period();
    let notes = {};
    try { notes = JSON.parse(localStorage.getItem(`robot-hours-year-${p.year}-teacher-notes-v1`)) || {}; } catch (_) {}
    return H.buildModel({
      year: p.year, semester: p.semester, items: RH.items(), teachers: RH.teachers(), notes,
      creditSheets: window.CurriculumAPI ? window.CurriculumAPI.creditSheets() : [],
      slots: [], periods: 7
    });
  }

  // 목록을 n행에 나눠 담기: 모자라면 마지막 칸을 늘이고, 없으면 emptyText 한 칸(span 전체)
  function spread(cells, list, n, r, c, toText, emptyText, cls) {
    if (!list.length) { cells.push({ r, c, rs: n, text: emptyText, cls }); return; }
    list.forEach((v, i) => cells.push({ r: r + i, c, rs: i === list.length - 1 ? n - i : 1, text: toText(v), cls }));
  }

  // ── 표1 교과별 담당교사: 모델 → 셀 목록 ──
  function subjectCells(model) {
    const cells = [];
    let r = 0;
    const tot = { th: 0, pr: 0, all: 0, thH: 0, prH: 0 };
    model.grades.forEach(g => {
      const gStart = r;
      const gcls = 'grade-g' + g.grade;
      let prevGroup = null, groupStart = -1, groupCellIdx = -1;
      g.subjects.forEach(s => {
        const n = Math.max(s.th.length, s.pr.length, 1);
        cells.push({ r, c: 1, rs: n, text: s.name, cls: 'subj-name ' + gcls });
        const cr = s.credit, group = cr ? cr.group : null;
        if (group && group === prevGroup && group.indexOf('row') !== 0 && groupCellIdx >= 0) {
          for (let k = 0; k < 3; k++) cells[groupCellIdx + k].rs = r + n - groupStart;
        } else {
          groupStart = r; groupCellIdx = cells.length;
          const th = cr ? cr.th : '', pr = cr ? cr.pr : '';
          cells.push({ r, c: 2, rs: n, text: String(th), cls: 'num ' + gcls });
          cells.push({ r, c: 3, rs: n, text: String(pr), cls: 'num ' + gcls });
          cells.push({ r, c: 4, rs: n, text: cr ? String(th + pr) : '', cls: 'num ' + gcls });
          if (cr) { tot.th += th; tot.pr += pr; tot.all += th + pr; }
        }
        prevGroup = group;
        spread(cells, s.th, n, r, 5, v => String(v.hours), '-', gcls);
        spread(cells, s.th, n, r, 6, v => v.teacher, '-', gcls);
        spread(cells, s.pr, n, r, 7, v => String(v.hours), '-', gcls);
        spread(cells, s.pr, n, r, 8, v => v.teacher, '-', gcls);
        cells.push({ r, c: 9, rs: n, text: s.notes.join(' · ') || '', cls: 'note ' + gcls });
        s.th.forEach(v => { tot.thH += v.hours; }); s.pr.forEach(v => { tot.prH += v.hours; });
        r += n;
      });
      cells.push({ r: gStart, c: 0, rs: r - gStart, text: g.grade + '학년', cls: 'grade-cell ' + gcls });
    });
    const totR = r;
    [[0, ''], [1, '계'], [2, tot.th], [3, tot.pr], [4, tot.all], [5, tot.thH], [6, ''], [7, tot.prH], [8, ''], [9, '']]
      .forEach(([c, v]) => cells.push({ r: totR, c, text: String(v), cls: 'total' }));
    return { rows: totR + 1, cells };
  }
  function subjectHead() {
    return `<thead>
      <tr><th rowspan="2">학년</th><th rowspan="2">과목</th><th colspan="3">단위수</th><th colspan="2">이론</th><th colspan="2">실습</th><th rowspan="2">비고</th></tr>
      <tr><th>이론</th><th>실습</th><th>총계</th><th>수업시수</th><th>담당교사</th><th>수업시수</th><th>담당교사</th></tr>
    </thead>`;
  }

  // ── 표2 교사별 시간표: 모델 → 셀 목록 ──
  function teacherCells(model) {
    const cells = [];
    let r = 0;
    model.teacherRows.forEach(t => {
      const n = Math.max(1, ...t.lists.map(l => l.length));
      cells.push({ r, c: 0, rs: n, text: t.note ? `${t.name} (${t.note})` : t.name, cls: 'teacher-name' });
      cells.push({ r, c: 1, rs: n, text: String(t.th), cls: 'num' });
      cells.push({ r, c: 2, rs: n, text: String(t.pr), cls: 'num' });
      cells.push({ r, c: 3, rs: n, text: String(t.th + t.pr), cls: 'num total-col' });
      t.lists.forEach((list, li) => {
        const c = 4 + li * 2;
        spread(cells, list, n, r, c, v => v.name, '');
        spread(cells, list, n, r, c + 1, v => String(v.hours), '');
      });
      r += n;
    });
    return { rows: r, cells };
  }
  function teacherHead() {
    const grades = ['1학년', '2학년', '3학년'];
    const sub = grades.map(g => `<th>${g} 과목명</th><th>${g} 시수</th>`).join('');
    return `<thead>
      <tr><th rowspan="3">교사</th><th colspan="3">수업시수</th><th colspan="6">이론</th><th colspan="6">실습</th></tr>
      <tr><th rowspan="2">이론</th><th rowspan="2">실습</th><th rowspan="2">합계</th>${grades.map(g => `<th colspan="2">${g}</th>`).join('')}${grades.map(g => `<th colspan="2">${g}</th>`).join('')}</tr>
      <tr>${sub}${sub}</tr>
    </thead>`;
  }

  // ── 셀 목록 → <tbody> ──
  function bodyHtml(cols, rows, cells) {
    const covered = new Set(), byCell = {};
    cells.forEach(cell => {
      byCell[cell.r + ':' + cell.c] = cell;
      for (let k = 1; k < (cell.rs || 1); k++) covered.add((cell.r + k) + ':' + cell.c);
    });
    let html = '<tbody>';
    for (let r = 0; r < rows; r++) {
      html += '<tr>';
      for (let c = 0; c < cols; c++) {
        const key = r + ':' + c;
        if (covered.has(key)) continue;
        const cell = byCell[key];
        if (!cell) { html += '<td></td>'; continue; }
        const rs = cell.rs && cell.rs > 1 ? ` rowspan="${cell.rs}"` : '';
        html += `<td class="${cell.cls || ''}"${rs}>${esc(cell.text)}</td>`;
      }
      html += '</tr>';
    }
    return html + '</tbody>';
  }

  function render() {
    const model = buildModel();
    if (!model) return;
    $('#reportPeriodLabel').textContent = `${model.year}학년도 ${model.semester}학기`;
    const miss = model.grades.flatMap(g => g.subjects.filter(s => !s.credit).map(s => `${g.grade}학년 ${s.name}`));
    $('#reportMiss').textContent = miss.length
      ? `학점배당표에서 단위수를 못 찾은 과목 ${miss.length}개(단위수 칸 빈칸): ${miss.join(', ')}`
      : '';
    const st = subjectCells(model);
    $('#reportSubjectTable').innerHTML = subjectHead() + bodyHtml(10, st.rows, st.cells);
    const tt = teacherCells(model);
    $('#reportTeacherTable').innerHTML = teacherHead() + bodyHtml(16, tt.rows, tt.cells);
  }

  $('#reportHwpxBtn').addEventListener('click', () => { if (window.exportRobotHwpx) window.exportRobotHwpx(); });
  window.addEventListener('robot-view', e => { if (e.detail === 'report') render(); });
  window.addEventListener('robot-hours-change', () => { if (!pane.hidden) render(); });
  window.addEventListener('robot-remote-change', () => { if (!pane.hidden) render(); });
  if (!pane.hidden) render();
})();
