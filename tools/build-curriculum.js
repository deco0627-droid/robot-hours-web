// 엑셀(교육과정 학점 배당표) → curriculum-data.js 변환기 (사이트의 '엑셀 업로드'와 같은 curriculum-parse.js 를 씀)
// 사용: node tools/build-curriculum.js "<엑셀 경로>" ["화면에 보일 원본 이름"]   (npm i xlsx 필요)
const X = require('xlsx');
const fs = require('fs');
const path = require('path');
const { parseWorkbook } = require('../curriculum-parse.js');
const file = process.argv[2];
const out = parseWorkbook(X, X.readFile(file), process.argv[3] || path.basename(file));
out.generated = new Date().toISOString().slice(0, 10);
const dest = path.join(__dirname, '..', 'curriculum-data.js');
fs.writeFileSync(dest, 'window.CURRICULUM_DATA = ' + JSON.stringify(out).replace(/\},\{"r"/g, '},\n{"r"') + ';\n');
console.log('wrote', dest, out.credit.map(s => s.year + ':' + s.table.rows.length), out.unit.map(s => s.year + ':' + s.table.rows.length));
