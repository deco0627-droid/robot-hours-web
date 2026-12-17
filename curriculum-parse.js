// 교육과정 학점 배당표 엑셀 → 화면용 데이터. 브라우저(엑셀 업로드)와 tools/build-curriculum.js 가 같이 쓴다.
// 셀 값은 엑셀에 보이는 표시값 그대로, 병합 셀도 그대로. 담당자 연락처(전화번호)는 넣지 않는다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CurriculumParse = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function parseWorkbook(X, wb, sourceName) {
    const enc = (r, c) => X.utils.encode_cell({ r, c });
    const col = s => X.utils.decode_col(s);
    const text = (ws, r, c) => {
      const cell = ws[enc(r, c)];
      if (!cell || cell.v === undefined || cell.v === null) return '';
      return String(cell.w !== undefined ? cell.w : cell.v).replace(/\s+/g, ' ').trim();
    };
    function table(ws, r0, r1, c0, c1) {
      const merges = (ws['!merges'] || []).filter(m => m.s.r <= r1 && m.e.r >= r0 && m.s.c <= c1 && m.e.c >= c0);
      const covered = new Set(), span = {};
      merges.forEach(m => {
        const sr = Math.max(m.s.r, r0), sc = Math.max(m.s.c, c0), er = Math.min(m.e.r, r1), ec = Math.min(m.e.c, c1);
        span[sr + ',' + sc] = { rs: er - sr + 1, cs: ec - sc + 1, src: [m.s.r, m.s.c] };
        for (let r = sr; r <= er; r++) for (let c = sc; c <= ec; c++) if (r !== sr || c !== sc) covered.add(r + ',' + c);
      });
      const rows = [];
      for (let r = r0; r <= r1; r++) {
        const cells = [];
        for (let c = c0; c <= c1; c++) {
          if (covered.has(r + ',' + c)) continue;
          const s = span[r + ',' + c];
          const o = { t: s ? text(ws, s.src[0], s.src[1]) : text(ws, r, c) };
          if (s && s.rs > 1) o.rs = s.rs;
          if (s && s.cs > 1) o.cs = s.cs;
          o.a = X.utils.encode_col(c) + (r + 1);
          cells.push(o);
        }
        rows.push({ r: r + 1, cells });
      }
      return { cols: c1 - c0 + 1, firstCol: X.utils.encode_col(c0), rows };
    }
    function lastRow(ws, c0, c1) {
      const ref = X.utils.decode_range(ws['!ref'] || 'A1');
      for (let r = ref.e.r; r >= 0; r--) for (let c = c0; c <= c1; c++) if (text(ws, r, c)) return r;
      return 0;
    }
    const out = { source: sourceName || '', credit: [], unit: [] };
    wb.SheetNames.forEach(name => {
      const ws = wb.Sheets[name];
      const meta = ((wb.Workbook || {}).Sheets || []).find(s => s.name === name) || {};
      if (meta.Hidden) return;
      let m;
      if ((m = name.match(/^(\d{4}) 입학생/))) {
        const year = text(ws, 1, col('X')) || m[1];
        const info = [];
        ['B', 'C', 'F', 'H', 'K', 'P', 'T', 'W'].forEach(a => {
          const label = text(ws, 3, col(a)) || text(ws, 2, col(a)), value = text(ws, 4, col(a));
          if (label || value) info.push({ label, value });
        });
        const end = lastRow(ws, col('B'), col('Z'));
        const checks = [];
        for (let r = 7; r <= end; r++) {
          const label = text(ws, r, col('AB')), result = text(ws, r + 1, col('AB'));
          if (label && /학점|비율/.test(label) && result) { checks.push({ label, result }); r++; }
        }
        out.credit.push({ sheet: name, year, title: text(ws, 1, col('B')), info, checks, table: table(ws, 6, end, col('B'), col('Z')) });
      } else if ((m = name.match(/^실무 과목 능력단위\((\d{4}) 입학생/))) {
        const end = lastRow(ws, col('B'), col('U'));
        let c0 = col('B'); // A 열에 표시(예: '과')가 있으면 A 열도 함께
        for (let r = 5; r <= end; r++) if (text(ws, r, 0)) { c0 = 0; break; }
        const info = ['N', 'Q', 'T'].map(a => ({ label: text(ws, 2, col(a)), value: text(ws, 3, col(a)) }));
        out.unit.push({ sheet: name, year: m[1], title: text(ws, 1, col('B')), info, table: table(ws, 5, end, c0, col('U')) });
      }
    });
    return out;
  }

  // 능력단위 표(원본 셀) → 편집 가능한 구조 { courses: [{ name, credits, mark, units: [{ mark, name, code, level, std, sems[6] }] }] }
  const SEM_COLS = ['H', 'J', 'L', 'N', 'P', 'R'];
  function unitModel(sheet) {
    const g = {};
    sheet.table.rows.forEach(row => row.cells.forEach(c => {
      const m = c.a.match(/^([A-Z]+)(\d+)$/);
      g[c.a] = c;
      c._r = +m[2]; c._c = m[1];
    }));
    const get = (c, r) => (g[c + r] ? g[c + r].t : '');
    const rows = sheet.table.rows.slice(3).map(r => r.r);
    const courses = [];
    let cur = null;
    rows.forEach(r => {
      const b = g['B' + r];
      if (b && b.t) {
        cur = { name: b.t, credits: Number(get('C', r)) || 0, units: [] };
        courses.push(cur);
      }
      const d = get('D', r);
      if (!cur || !d || d === '학습영역 합계') return;
      cur.units.push({
        mark: get('A', r), name: d, code: get('E', r), level: get('F', r), std: get('G', r),
        sems: SEM_COLS.map(c => Number(get(c, r)) || 0)
      });
    });
    return { year: sheet.year, title: sheet.title, info: sheet.info, sheet: sheet.sheet, courses };
  }

  // 구조 → 엑셀과 같은 모양의 표(머리글 3줄 + 과목별 능력단위 + 학습영역 합계). 합계·시간(학점×16)은 계산해서 넣는다.
  function unitTable(model) {
    const withMark = model.courses.some(c => c.units.some(u => u.mark));
    const head = [
      [...(withMark ? [{ t: '', rs: 3 }] : []), { t: '실무 과목', rs: 3 }, { t: '운영 학점', rs: 3 }, { t: '학습영역(능력단위)', rs: 3 }, { t: '능력단위코드', rs: 3 },
        { t: '능력단위 수준', rs: 3 }, { t: '표준 훈련시간', rs: 3 }, { t: '1학년', cs: 4 }, { t: '2학년', cs: 4 }, { t: '3학년', cs: 4 }, { t: '이수 학점 합계', rs: 3 }, { t: '이수 시간 합계', rs: 3 }],
      [1, 2, 3, 4, 5, 6].map(i => ({ t: i % 2 ? '1학기' : '2학기', cs: 2 })),
      [].concat(...[1, 2, 3, 4, 5, 6].map(() => [{ t: '이수학점' }, { t: '이수시간' }]))
    ];
    const show = v => (v ? String(v) : '');
    const body = [];
    model.courses.forEach((course, ci) => {
      const n = course.units.length;
      const tot = [0, 0, 0, 0, 0, 0];
      course.units.forEach((u, ui) => {
        const sum = u.sems.reduce((a, b) => a + (Number(b) || 0), 0);
        u.sems.forEach((v, i) => { tot[i] += Number(v) || 0; });
        const cells = [];
        if (withMark) cells.push({ t: u.mark || '' });
        if (ui === 0) {
          cells.push({ t: course.name, rs: n + 1, course: ci, role: 'course' });
          cells.push({ t: String(course.credits), rs: n + 1, course: ci, role: 'credits' });
        }
        cells.push({ t: u.name, role: 'unit' }, { t: u.code }, { t: String(u.level || '') }, { t: String(u.std || '') });
        u.sems.forEach(v => { cells.push({ t: show(v) }, { t: show((Number(v) || 0) * 16) }); });
        cells.push({ t: String(sum) }, { t: String(sum * 16) });
        body.push({ cls: 'unit', course: ci, unit: ui, cells });
      });
      const cells = [];
      if (withMark) cells.push({ t: '' });
      if (n === 0) {
        cells.push({ t: course.name, course: ci, role: 'course' }, { t: String(course.credits), course: ci, role: 'credits' });
      }
      cells.push({ t: '학습영역 합계', cs: 4 });
      tot.forEach(v => { cells.push({ t: String(v) }, { t: String(v * 16) }); });
      const all = tot.reduce((a, b) => a + b, 0);
      cells.push({ t: String(all), warn: all !== Number(course.credits) }, { t: String(all * 16) });
      body.push({ cls: 'subtotal', course: ci, cells, mismatch: all !== Number(course.credits) });
    });
    return { head, body, withMark };
  }

  return { parseWorkbook, unitModel, unitTable, SEM_COLS };
});
