// 엑셀(교육과정 학점 배당표) → curriculum-data.js 변환기
// 사용: node tools/build-curriculum.js "<엑셀 경로>" ["화면에 보일 원본 이름"]   (npm i xlsx 필요)
// 셀 값은 엑셀에 저장된 표시값을 그대로 옮기고, 병합 셀도 그대로 재현한다. 담당자 연락처(전화번호)는 공개 페이지라 넣지 않는다.
const X = require('xlsx');
const fs = require('fs');
const path = require('path');
const file = process.argv[2];
const wb = X.readFile(file);
const enc = (r, c) => X.utils.encode_cell({ r, c });
const col = s => X.utils.decode_col(s);

function text(ws, r, c) {
  const cell = ws[enc(r, c)];
  if (!cell || cell.v === undefined || cell.v === null) return '';
  return String(cell.w !== undefined ? cell.w : cell.v).replace(/\s+/g, ' ').trim();
}

// 표 영역(r0..r1, c0..c1, 0-based)을 병합 정보와 함께 행 배열로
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
      const t = s ? text(ws, s.src[0], s.src[1]) : text(ws, r, c);
      const o = { t };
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
  const ref = X.utils.decode_range(ws['!ref']);
  for (let r = ref.e.r; r >= 0; r--) for (let c = c0; c <= c1; c++) if (text(ws, r, c)) return r;
  return 0;
}

const out = { source: process.argv[3] || path.basename(file), generated: new Date().toISOString().slice(0, 10), credit: [], unit: [] };
wb.SheetNames.forEach(name => {
  const ws = wb.Sheets[name];
  const hidden = (wb.Workbook.Sheets.find(s => s.name === name) || {}).Hidden;
  if (hidden) return;
  let m;
  if ((m = name.match(/^(\d{4}) 입학생/))) {
    // 학점배당표: 학교 정보 B3:Z5, 표 B7:Z(마지막), 검사 결과 AB 열
    const year = text(ws, 1, col('X')) || m[1];
    const info = [];
    [['B', 'B'], ['C', 'C'], ['F', 'F'], ['H', 'H'], ['K', 'K'], ['P', 'P'], ['T', 'T'], ['W', 'W']].forEach(([a]) => {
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
    // A 열에 표시(예: '과')가 있으면 A 열도 함께 보여 준다
    let c0 = col('B');
    for (let r = 5; r <= end; r++) if (text(ws, r, 0)) { c0 = 0; break; }
    const info = ['N', 'Q', 'T'].map(a => ({ label: text(ws, 2, col(a)), value: text(ws, 3, col(a)) }));
    out.unit.push({ sheet: name, year: m[1], title: text(ws, 1, col('B')), info, table: table(ws, 5, end, c0, col('U')) });
  }
});
const dest = path.join(__dirname, '..', 'curriculum-data.js');
fs.writeFileSync(dest, 'window.CURRICULUM_DATA = ' + JSON.stringify(out, null, 0).replace(/\},\{"r"/g, '},\n{"r"') + ';\n');
console.log('wrote', dest, out.credit.map(s => s.year + ':' + s.table.rows.length), out.unit.map(s => s.year + ':' + s.table.rows.length));
