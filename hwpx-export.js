// 한글(.hwpx) 내보내기: 학교 서식(templates/hwpx-timetable)의 표 3개를 사이트 데이터로 다시 채운다.
//  표1 교과별 담당교사 / 표2 교사별 시수 / 표3 실습실 시간표. 글꼴·테두리·색은 서식의 셀을 그대로 본떠 쓴다.
//  브라우저와 node(검증용) 모두에서 쓸 수 있게 만든다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HwpxExport = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const FILES = ['mimetype', 'version.xml', 'Contents/header.xml', 'Contents/section0.xml', 'Contents/section1.xml',
    'Preview/PrvText.txt', 'settings.xml', 'META-INF/container.rdf', 'Contents/content.hpf', 'META-INF/container.xml', 'META-INF/manifest.xml'];
  const DAYS = ['월', '화', '수', '목', '금'];
  const TEMPLATE_ROOMS = ['전기회로', '전자기기개발', '로봇하드웨어', '전기기기', '전기설비', '내선공사'];

  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // ── 이름 정리 ──
  const cleanName = s => String(s || '').replace(/\(선택\)\s*/g, '').replace(/^NCS[_\s]*/, '').trim();
  const baseName = s => cleanName(s).split(' · ')[0].trim();
  const suffixOf = s => { const p = cleanName(s).split(' · '); return p.length > 1 ? p.slice(1).join(' · ') : ''; };
  const norm = s => baseName(s).replace(/[\s·ㆍ・_\-()]/g, '');
  const roomNorm = s => String(s || '').replace(/\s/g, '').replace(/(실습실|실습장|실|장)$/, '');

  // ── 학점배당표에서 단위수(이론/실습) 찾기 ──
  function creditIndex(sheet, grade, semester) {
    if (!sheet) return [];
    const colN = a => [...a].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
    const g = {};
    sheet.table.rows.forEach(row => row.cells.forEach(c => {
      const m = c.a.match(/^([A-Z]+)(\d+)$/), c0 = colN(m[1]), r0 = +m[2];
      for (let r = r0; r < r0 + (c.rs || 1); r++) for (let k = c0; k < c0 + (c.cs || 1); k++) g[k + ':' + r] = { t: c.t, a: c.a };
    }));
    const idx = (grade - 1) * 2 + (semester - 1);
    const TH = ['K', 'M', 'O', 'Q', 'S', 'U'][idx], PR = ['L', 'N', 'P', 'R', 'T', 'V'][idx];
    const out = [], groups = {};
    sheet.table.rows.slice(3).forEach(row => {
      const r = row.r, name = (g[colN('F') + ':' + r] || {}).t;
      if (!name) return;
      const b = g[colN('B') + ':' + r] || {};
      const group = /^코스형/.test(b.t || '') ? b.a : 'row' + r;
      const th = g[colN(TH) + ':' + r], pr = g[colN(PR) + ':' + r];
      const same = th && pr && th.a === pr.a; // 보통교과처럼 이론·실습 칸이 합쳐진 경우
      const v = { name, key: name.replace(/[\s·ㆍ・_\-()]/g, ''), row: r, group,
        th: th && th.t !== '' ? Number(th.t) || 0 : 0, pr: !same && pr && pr.t !== '' ? Number(pr.t) || 0 : 0,
        hasJ: (g[colN('J') + ':' + r] || {}).t !== '' && (g[colN('J') + ':' + r] || {}).t !== undefined };
      if (!groups[group] && (v.th || v.pr || v.hasJ)) groups[group] = v;
      out.push(v);
    });
    // 코스형(택1) 대안 과목은 묶음 첫 줄의 학점을 같이 씀
    out.forEach(v => { const lead = groups[v.group]; if (lead && v.group.indexOf('row') !== 0) { v.th = lead.th; v.pr = lead.pr; } });
    return out;
  }
  function findCredit(list, subject) {
    const k = norm(subject);
    const hit = findCreditRaw(list, k);
    return hit && (hit.th || hit.pr) ? hit : null; // 이 학기에 학점이 없으면 빈칸
  }
  function findCreditRaw(list, k) {
    return list.find(v => v.key === k) || list.find(v => v.key === k.replace(/실습$/, '')) ||
      list.find(v => k.length >= 3 && (v.key.indexOf(k) === 0 || k.indexOf(v.key) === 0)) || null;
  }

  // ── 사이트 데이터 → 표 내용 ──
  function buildModel(input) {
    const { year, semester, items, teachers, notes, creditSheets, slots, periods } = input;
    const sem = Number(semester);
    // 표1: 학년별 과목 묶음
    const grades = [1, 2, 3].map(grade => {
      const sheet = (creditSheets || []).find(s => String(s.year) === String(Number(year) - grade + 1));
      const credits = creditIndex(sheet, grade, sem);
      const subjects = [];
      items.filter(i => i.grade === grade + '학년').forEach(i => {
        const key = norm(i.subject);
        let s = subjects.find(x => x.key === key);
        if (!s) {
          const cr = findCredit(credits, i.subject);
          s = { key, name: baseName(i.subject), credit: cr, th: [], pr: [], notes: [] };
          subjects.push(s);
        }
        (i.kind === 'theory' ? s.th : s.pr).push({ hours: Number(i.hours) || 0, teacher: i.teacher || '미배정' });
        const note = [i.subjectNote, suffixOf(i.subject)].filter(Boolean).join(' ');
        if (note && !s.notes.includes(note)) s.notes.push(note);
      });
      subjects.sort((a, b) => (a.credit ? a.credit.row : 9999) - (b.credit ? b.credit.row : 9999));
      return { grade, subjects, sheetFound: !!sheet };
    }).filter(g => g.subjects.length);
    // 표2: 교사별
    const teacherRows = teachers.map(name => {
      const mine = items.filter(i => i.teacher === name);
      const lists = [];
      ['theory', 'practice'].forEach(kind => [1, 2, 3].forEach(gr => {
        lists.push(mine.filter(i => i.kind === kind && i.grade === gr + '학년').map(i => ({
          name: cleanName(i.subject).replace(' · ', ' '), hours: Number(i.hours) || 0 })));
      }));
      const th = mine.filter(i => i.kind === 'theory').reduce((a, i) => a + (Number(i.hours) || 0), 0);
      const pr = mine.filter(i => i.kind !== 'theory').reduce((a, i) => a + (Number(i.hours) || 0), 0);
      return { name, note: (notes && notes[name]) || '', th, pr, lists };
    });
    // 표3: 실습실 시간표
    const map = Object.fromEntries(items.map(i => [i.id, i]));
    const rooms = (input.rooms && input.rooms.length ? input.rooms : TEMPLATE_ROOMS).slice();
    (slots || []).forEach(s => {
      if (!s.room) return;
      if (!rooms.some(r => roomNorm(r) === roomNorm(s.room) || roomNorm(r).includes(roomNorm(s.room)) || roomNorm(s.room).includes(roomNorm(r)))) rooms.push(s.room);
    });
    const roomOf = name => rooms.findIndex(r => roomNorm(r) === roomNorm(name)) >= 0
      ? rooms.findIndex(r => roomNorm(r) === roomNorm(name))
      : rooms.findIndex(r => roomNorm(r).includes(roomNorm(name)) || roomNorm(name).includes(roomNorm(r)));
    const grid = {}; // day:room:period → [slot]
    (slots || []).forEach(s => {
      if (!s.room || !map[s.itemId]) return;
      const r = roomOf(s.room); if (r < 0) return;
      (grid[s.day + ':' + r + ':' + s.period] = grid[s.day + ':' + r + ':' + s.period] || []).push(s);
    });
    return { year, semester: sem, grades, teacherRows, rooms, grid, map, periods: periods || 7 };
  }

  // ── 표 XML 만들기 ──
  function tables(xml) { return [...xml.matchAll(/<hp:tbl [\s\S]*?<\/hp:tbl>/g)].map(m => ({ xml: m[0], index: m.index })); }
  function protoFinder(tbl) {
    const cells = {};
    (tbl.match(/<hp:tc [\s\S]*?<\/hp:tc>/g) || []).forEach(c => {
      const a = c.match(/<hp:cellAddr colAddr="(\d+)" rowAddr="(\d+)"/);
      cells[a[2] + ':' + a[1]] = c;
    });
    return (r, c) => { const x = cells[r + ':' + c]; if (!x) throw new Error('서식 셀 없음 ' + r + ':' + c); return x; };
  }
  function cellXml(proto, o) {
    const open = proto.match(/^<hp:tc [^>]*>/)[0];
    const subOpen = proto.match(/<hp:subList [^>]*>/)[0];
    const margin = (proto.match(/<hp:cellMargin [^>]*\/>/) || [''])[0];
    let paras;
    let open2 = open;
    if (o.margin != null) open2 = open2.replace(/hasMargin="\d"/, 'hasMargin="1"');
    if (o.keep) paras = proto.slice(proto.indexOf(subOpen) + subOpen.length, proto.indexOf('</hp:subList>'));
    else {
      let pOpen = proto.match(/<hp:p [^>]*>/)[0];
      if (o.para) pOpen = pOpen.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${o.para}"`);
      const ch = o.charPr || (proto.match(/charPrIDRef="(\d+)"/) || [0, '0'])[1];
      const lines = o.lines && o.lines.length ? o.lines : [''];
      paras = lines.map(l => `${pOpen}${l === '' ? `<hp:run charPrIDRef="${ch}"/>` : `<hp:run charPrIDRef="${ch}"><hp:t>${esc(l)}</hp:t></hp:run>`}</hp:p>`).join('');
    }
    const mg = o.margin != null ? `<hp:cellMargin left="${o.margin}" right="${o.margin}" top="${o.margin}" bottom="${o.margin}"/>` : margin;
    return `${open2}${subOpen}${paras}</hp:subList><hp:cellAddr colAddr="${o.c}" rowAddr="${o.r}"/><hp:cellSpan colSpan="${o.cs || 1}" rowSpan="${o.rs || 1}"/><hp:cellSz width="${o.w}" height="${o.h}"/>${mg}</hp:tc>`;
  }
  // cells: [{ r, c, rs, cs, proto, lines | keep }]  widths: 열 너비  heights: 행 높이
  function tableXml(tbl, widths, heights, cells) {
    const sum = (a, s, n) => a.slice(s, s + n).reduce((x, y) => x + y, 0);
    const head = tbl.slice(0, tbl.indexOf('<hp:tr>'))
      .replace(/rowCnt="\d+"/, `rowCnt="${heights.length}"`).replace(/colCnt="\d+"/, `colCnt="${widths.length}"`)
      .replace(/<hp:sz width="\d+"([^>]*?)height="\d+"/, `<hp:sz width="${sum(widths, 0, widths.length)}"$1height="${sum(heights, 0, heights.length)}"`);
    const rows = heights.map((_, r) => cells.filter(c => c.r === r).sort((a, b) => a.c - b.c)
      .map(c => cellXml(c.proto, { ...c, w: sum(widths, c.c, c.cs || 1), h: sum(heights, c.r, c.rs || 1) })).join(''));
    rows.forEach((x, r) => { if (!x) throw new Error('빈 행 ' + r); });
    return head + rows.map(x => `<hp:tr>${x}</hp:tr>`).join('') + '</hp:tbl>';
  }
  function keepCells(P, tbl, rowsKeep) {
    const out = [];
    (tbl.match(/<hp:tc [\s\S]*?<\/hp:tc>/g) || []).forEach(c => {
      const a = c.match(/<hp:cellAddr colAddr="(\d+)" rowAddr="(\d+)"/), sp = c.match(/<hp:cellSpan colSpan="(\d+)" rowSpan="(\d+)"/);
      if (rowsKeep.includes(+a[2])) out.push({ r: +a[2], c: +a[1], cs: +sp[1], rs: +sp[2], proto: c, keep: true });
    });
    return out;
  }
  // 목록을 n칸에 나눠 넣기: 모자라면 마지막 칸을 늘이고, 없으면 '-' 한 칸
  function spread(list, n, r0, c, proto, toLines, emptyText) {
    const out = [];
    if (!list.length) { out.push({ r: r0, c, rs: n, proto, lines: [emptyText] }); return out; }
    list.forEach((v, i) => out.push({ r: r0 + i, c, rs: i === list.length - 1 ? n - i : 1, proto, lines: toLines(v) }));
    return out;
  }

  // 표1 교과별 담당교사
  function buildSubjectTable(tbl, model) {
    const P = protoFinder(tbl);
    const widths = [3315, 10107, 3315, 3315, 3315, 4802, 5934, 4802, 6500, 5013];
    const heights = [2898, 5552];
    const cells = keepCells(P, tbl, [0, 1]);
    const styleRow = { 1: 2, 2: 3, 3: 10 };
    let r = 2, tot = { th: 0, pr: 0, all: 0, thH: 0, prH: 0 };
    model.grades.forEach(g => {
      const sr = styleRow[g.grade];
      const gStart = r;
      let prevGroup = null, groupStart = -1, groupCellIdx = -1;
      g.subjects.forEach(s => {
        const n = Math.max(s.th.length, s.pr.length, 1);
        for (let i = 0; i < n; i++) heights.push(2315);
        cells.push({ r, c: 1, rs: n, proto: P(sr, 1), lines: [s.name] });
        // 단위수: 같은 코스형 묶음은 한 칸으로
        const cr = s.credit, group = cr ? cr.group : null;
        if (group && group === prevGroup && group.indexOf('row') !== 0 && groupCellIdx >= 0) {
          for (let k = 0; k < 3; k++) cells[groupCellIdx + k].rs = r + n - groupStart;
        } else {
          groupStart = r; groupCellIdx = cells.length;
          const th = cr ? cr.th : '', pr = cr ? cr.pr : '';
          cells.push({ r, c: 2, rs: n, proto: P(sr, 2), lines: [String(th)] });
          cells.push({ r, c: 3, rs: n, proto: P(sr, 3), lines: [String(pr)] });
          cells.push({ r, c: 4, rs: n, proto: P(sr, 4), lines: [cr ? String(th + pr) : ''] });
          if (cr) { tot.th += th; tot.pr += pr; tot.all += th + pr; }
        }
        prevGroup = group;
        cells.push(...spread(s.th, n, r, 5, P(sr, 5), v => [String(v.hours)], '-'));
        cells.push(...spread(s.th, n, r, 6, P(sr, 6), v => [v.teacher], '-'));
        cells.push(...spread(s.pr, n, r, 7, P(sr, 7), v => [String(v.hours)], '-'));
        cells.push(...spread(s.pr, n, r, 8, P(sr, 8), v => [v.teacher], '-'));
        cells.push({ r, c: 9, rs: n, proto: P(sr, 9), lines: s.notes.length ? s.notes : [''] });
        s.th.forEach(v => { tot.thH += v.hours; }); s.pr.forEach(v => { tot.prH += v.hours; });
        r += n;
      });
      cells.push({ r: gStart, c: 0, rs: r - gStart, proto: P(sr, 0), lines: [String(g.grade)] });
    });
    heights.push(2132);
    const T = 28;
    [['', 0], ['계', 1], [tot.th, 2], [tot.pr, 3], [tot.all, 4], [tot.thH, 5], ['', 6], [tot.prH, 7], ['', 8], ['', 9]]
      .forEach(([v, c]) => cells.push({ r, c, proto: P(T, c), lines: [String(v)] }));
    return tableXml(tbl, widths, heights, cells);
  }

  // 표2 교사별 시수
  function buildTeacherTable(tbl, model) {
    const P = protoFinder(tbl);
    const widths = [3279, 2124, 2124, 2124, 8773, 2264, 8773, 2264, 8773, 2264, 8773, 2264, 8773, 2264, 8773, 2264];
    const heights = [1777, 2060, 1777];
    const cells = keepCells(P, tbl, [0, 1, 2]);
    let r = 3;
    model.teacherRows.forEach(t => {
      const n = Math.max(1, ...t.lists.map(l => l.length));
      for (let i = 0; i < n; i++) heights.push(2233);
      cells.push({ r, c: 0, rs: n, proto: P(3, 0), lines: t.note ? [t.name, `(${t.note})`] : [t.name] });
      cells.push({ r, c: 1, rs: n, proto: P(3, 1), lines: [String(t.th)] });
      cells.push({ r, c: 2, rs: n, proto: P(3, 2), lines: [String(t.pr)] });
      cells.push({ r, c: 3, rs: n, proto: P(3, 3), lines: [String(t.th + t.pr)] });
      t.lists.forEach((list, li) => {
        const c = 4 + li * 2;
        cells.push(...spread(list, n, r, c, P(3, c), v => [v.name], '').map(x => ({ ...x, para: '13' })));
        cells.push(...spread(list, n, r, c + 1, P(3, c + 1), v => [String(v.hours)], '').map(x => ({ ...x, para: '13' })));
      });
      r += n;
    });
    return tableXml(tbl, widths, heights, cells);
  }

  // 표3 실습실 시간표
  function buildRoomTable(tbl, model) {
    const P = protoFinder(tbl);
    const R = model.rooms.length;
    // 요일 폭은 서식과 같게(14943). 실습실이 6곳이 넘으면 칸을 똑같이 나누고 글자를 작게·여백을 줄임
    const DAY_W = 14943, small = R > 6;
    let roomW = model.rooms.map(n => (roomNorm(n).indexOf('내선공사') === 0 ? 4982 : 2491));
    const rw = roomW.reduce((a, b) => a + b, 0);
    if (small || rw !== DAY_W) roomW = small ? model.rooms.map((_, i) => Math.floor(DAY_W / R) + (i === R - 1 ? DAY_W % R : 0)) : roomW.map(w => Math.round(w * DAY_W / rw));
    const widths = [2152]; for (let d = 0; d < 5; d++) widths.push(...roomW);
    const fit = small ? { charPr: '14', margin: 57 } : {};
    const heights = [3178, 4903];
    const cells = [];
    cells.push({ r: 0, c: 0, proto: P(0, 0), keep: true });
    cells.push({ r: 1, c: 0, proto: P(1, 0), keep: true });
    DAYS.forEach((day, d) => {
      cells.push({ r: 0, c: 1 + d * R, cs: R, proto: P(0, 1), lines: [day] });
      model.rooms.forEach((room, k) => cells.push({ r: 1, c: 1 + d * R + k, proto: P(1, k === 0 ? 1 : 2), lines: String(room).replace(/\s/g, '').match(/.{1,2}/g) || [''], ...fit }));
    });
    for (let p = 0; p < model.periods; p++) {
      heights.push(5385);
      cells.push({ r: 2 + p, c: 0, proto: P(7, 0), lines: [String(p + 1)] });
    }
    const sig = list => (list || []).map(s => s.itemId).sort().join('|');
    for (let d = 0; d < 5; d++) for (let k = 0; k < R; k++) {
      let p = 0;
      while (p < model.periods) {
        const list = model.grid[d + ':' + k + ':' + p];
        let q = p + 1;
        if (list && list.length) while (q < model.periods && sig(model.grid[d + ':' + k + ':' + q]) === sig(list)) q++;
        const c = 1 + d * R + k;
        if (list && list.length) {
          const lines = [];
          list.forEach((s, i) => {
            const it = model.map[s.itemId];
            if (i) lines.push('');
            lines.push(it.grade, cleanName(it.subject), it.teacher || '미배정');
          });
          cells.push({ r: 2 + p, c, rs: q - p, proto: P(2, 10), lines, ...fit });
        } else {
          cells.push({ r: 2 + p, c, proto: P(7, k === 0 ? 1 : 9), lines: [''] });
        }
        p = q;
      }
    }
    return tableXml(tbl, widths, heights, cells);
  }

  // ── 전체 ──
  function build(tpl, model) {
    const out = Object.assign({}, tpl);
    const ys = `${model.year}년 ${model.semester}학기`;
    const retitle = x => x.replace(/\d{4}년 [12]학기 로봇전기과/g, `${ys} 로봇전기과`);
    let s0 = tpl['Contents/section0.xml'];
    const t0 = tables(s0);
    s0 = s0.slice(0, t0[0].index) + buildSubjectTable(t0[0].xml, model) + s0.slice(t0[0].index + t0[0].xml.length);
    let s1 = tpl['Contents/section1.xml'];
    const t1 = tables(s1);
    const nb = buildTeacherTable(t1[0].xml, model), nr = buildRoomTable(t1[1].xml, model);
    s1 = s1.slice(0, t1[0].index) + nb + s1.slice(t1[0].index + t1[0].xml.length, t1[1].index) + nr + s1.slice(t1[1].index + t1[1].xml.length);
    out['Contents/section0.xml'] = retitle(s0);
    out['Contents/section1.xml'] = retitle(s1);
    out['Preview/PrvText.txt'] = `${ys} 로봇전기과 교과별 담당교사 · 교사별 시간표 · 실습실 시간표`;
    out['Contents/content.hpf'] = tpl['Contents/content.hpf'].replace(/<opf:title>[^<]*<\/opf:title>/, `<opf:title>${esc(ys)} 로봇전기과 시간표</opf:title>`);
    return out;
  }

  // ── zip (압축 없이 저장. mimetype 이 맨 앞) ──
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0;
    FILES.filter(n => files[n] !== undefined).forEach(name => {
      const data = typeof files[name] === 'string' ? enc.encode(files[name]) : files[name];
      const nm = enc.encode(name), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true);
      h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nm, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true);
      c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), nm);
      offset += 30 + nm.length + data.length;
    });
    const csize = central.reduce((a, b) => a + b.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, central.length / 2, true); e.setUint16(10, central.length / 2, true);
    e.setUint32(12, csize, true); e.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)];
    const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0; all.forEach(b => { out.set(b, p); p += b.length; });
    return out;
  }

  return { FILES, buildModel, build, zip, creditIndex, findCredit, cleanName, norm, TEMPLATE_ROOMS };
});
