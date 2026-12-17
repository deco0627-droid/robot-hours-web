// 학교 한글 서식(.hwpx 를 푼 폴더) → templates/hwpx-timetable (공개 저장소용: 표 본문 글자를 지우고 머리글·서식만 남김)
// 사용: node tools/make-hwpx-template.js "<푼 폴더>"
const fs = require('fs'), path = require('path');
const src = process.argv[2], dst = path.join(__dirname, '..', 'templates', 'hwpx-timetable');
const { FILES } = require('../hwpx-export.js');
const keepRows = { 'Contents/section0.xml': [[0, 1]], 'Contents/section1.xml': [[0, 1, 2], [0, 1]] };
FILES.forEach(name => {
  let x = fs.readFileSync(path.join(src, name), name === 'mimetype' ? 'latin1' : 'utf8');
  if (keepRows[name]) {
    let ti = 0;
    x = x.replace(/<hp:tbl [\s\S]*?<\/hp:tbl>/g, tbl => {
      const keep = keepRows[name][ti++] || [];
      return tbl.replace(/<hp:tc [\s\S]*?<\/hp:tc>/g, tc => {
        const r = +tc.match(/rowAddr="(\d+)"/)[1];
        return keep.includes(r) ? tc : tc.replace(/<hp:t>[^<]*<\/hp:t>/g, '<hp:t></hp:t>');
      });
    });
  }
  if (name === 'Preview/PrvText.txt') x = '로봇전기과 시간표';
  if (name === 'Contents/content.hpf') x = x.replace(/(<opf:meta name="(creator|lastsaveby)" content="text">)[^<]*/g, '$1');
  fs.mkdirSync(path.dirname(path.join(dst, name)), { recursive: true });
  fs.writeFileSync(path.join(dst, name), x, name === 'mimetype' ? 'latin1' : 'utf8');
});
console.log('template written to', dst);
