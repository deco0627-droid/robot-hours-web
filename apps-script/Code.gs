// 로봇전기과 시수·시간표 — 공유 저장소(구글 앱스 스크립트 서버 코드)
//
// [하는 일]
// - 웹페이지의 교과배정·시수, 학점배당표 수정, 시간표·실습실 배정을 이 구글 시트에 저장해서
//   모든 선생님이 같은 내용을 보게 한다.
// - 보기는 누구나 된다. 고치기(저장)는 비밀번호를 맞혀 받은 "열쇠(토큰)"가 있어야만 된다.
// - 비밀번호는 이 서버에만 (암호화된 모양으로) 저장된다. 처음 비밀번호는 2280.
//   웹페이지의 '🔓 수정 가능 → 비밀번호 바꾸기'로 바꾸면 모든 선생님에게 똑같이 적용된다.
// - 비밀번호를 연속 10번 틀리면 30분 동안 잠긴다.
// - 학생 개인정보는 없다. (과목·교사 이름·시수·시간표만 저장)
// - '제안' 탭: 비밀번호 없이 누구나 올리고 볼 수 있다. 지우기만 비밀번호가 필요하다. (suggestions 시트)
//
// [설치] 저장소의 apps-script/설치안내.md 를 보세요.
// [비밀번호를 잊었을 때] 위쪽 함수 선택 칸에서 resetPassword 를 골라 ▶ 실행 → 비밀번호가 2280으로 돌아감.

var SHEET_NAME = 'data';
var SUGGEST_SHEET_NAME = 'suggestions';
var CHUNK = 45000;            // 시트 한 칸에 넣을 글자 수 (한 칸 최대 50,000자)
var TOKEN_DAYS = 7;           // 비밀번호를 한 번 넣으면 이 기간 동안 유효 (웹페이지는 창을 닫으면 잊음)
var MAX_FAILS = 10;
var LOCK_SECONDS = 1800;
var DEFAULT_PW = '2280';

function hash_(s) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'robot-hours|' + s, Utilities.Charset.UTF_8));
}
function props_() { return PropertiesService.getScriptProperties(); }
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, 4).setValues([['key', 'updated', 'chunks', 'value…']]);
    sh.setFrozenRows(1);
  }
  return sh;
}
function version_() { return Number(props_().getProperty('version') || 0); }
function pwHash_() { return props_().getProperty('PW_HASH') || hash_(DEFAULT_PW); }

// 처음 한 번 실행해도 되고 안 해도 됨 (시트·권한 준비)
function setup() {
  sheet_();
  Logger.log('준비 완료. 이제 배포 → 새 배포 → 웹 앱 으로 배포하세요.');
}
function resetPassword() {
  props_().deleteProperty('PW_HASH');
  dropTokens_();
  CacheService.getScriptCache().remove('pw_fail');
  Logger.log('비밀번호를 처음 값(2280)으로 되돌렸습니다.');
}

function readAll_() {
  var sh = sheet_();
  var last = sh.getLastRow();
  var out = {};
  if (last < 2) return out;
  var width = Math.max(4, sh.getLastColumn());
  var rows = sh.getRange(2, 1, last - 1, width).getValues();
  rows.forEach(function (r) {
    if (!r[0]) return;
    var n = Number(r[2]) || 1;
    out[String(r[0])] = r.slice(3, 3 + n).join('');
  });
  return out;
}

function writeItems_(items) {
  var sh = sheet_();
  var last = sh.getLastRow();
  var keys = last >= 2 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var now = new Date().toISOString();
  var toDelete = [];
  Object.keys(items).forEach(function (k) {
    var v = items[k];
    var idx = keys.indexOf(k);
    if (v === null || v === undefined) {
      if (idx >= 0) toDelete.push(idx + 2);
      return;
    }
    v = String(v);
    var parts = [];
    for (var i = 0; i < v.length; i += CHUNK) parts.push(v.substring(i, i + CHUNK));
    if (!parts.length) parts.push('');
    var row = [k, now, parts.length].concat(parts);
    var rowNo;
    if (idx >= 0) {
      rowNo = idx + 2;
      var oldWidth = sh.getLastColumn();
      if (oldWidth > row.length) sh.getRange(rowNo, row.length + 1, 1, oldWidth - row.length).clearContent();
    } else {
      rowNo = sh.getLastRow() + 1;
      keys.push(k);
    }
    // 글자로 저장 (숫자·날짜로 바뀌지 않게)
    var range = sh.getRange(rowNo, 1, 1, row.length);
    range.setNumberFormat('@');
    range.setValues([row]);
  });
  toDelete.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
}

// ── 제안함: 비밀번호 없이 누구나 올릴 수 있고(쓰기), 보는 것도 누구나(읽기). 지우기만 비밀번호 필요 ──
function suggestSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SUGGEST_SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SUGGEST_SHEET_NAME);
    sh.getRange(1, 1, 1, 4).setValues([['시간', '이름', '제안', 'id']]);
    sh.setFrozenRows(1);
  }
  return sh;
}
function readSuggestions_() {
  var sh = suggestSheet_();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var rows = sh.getRange(2, 1, last - 1, 4).getValues();
  var out = rows.map(function (r) {
    return { at: r[0] instanceof Date ? r[0].toISOString() : String(r[0]), name: String(r[1] || ''), text: String(r[2] || ''), id: String(r[3] || '') };
  });
  return out.reverse(); // 최신이 먼저
}
function addSuggestion_(name, text) {
  text = String(text || '').trim().slice(0, 1000);
  if (!text) return '';
  name = String(name || '').trim().slice(0, 40) || '익명';
  var id = Utilities.getUuid();
  suggestSheet_().appendRow([new Date().toISOString(), name, text, id]);
  return id;
}
function deleteSuggestion_(id) {
  var sh = suggestSheet_();
  var last = sh.getLastRow();
  if (last < 2) return false;
  var ids = sh.getRange(2, 4, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) { sh.deleteRow(i + 2); return true; }
  }
  return false;
}

function dropTokens_() {
  var p = props_();
  var all = p.getProperties();
  Object.keys(all).forEach(function (k) { if (k.indexOf('tok_') === 0) p.deleteProperty(k); });
}
function newToken_() {
  var token = Utilities.getUuid() + Utilities.getUuid();
  props_().setProperty('tok_' + hash_(token), String(Date.now() + TOKEN_DAYS * 86400000));
  // 오래된 열쇠 정리
  var p = props_(), all = p.getProperties(), now = Date.now();
  Object.keys(all).forEach(function (k) { if (k.indexOf('tok_') === 0 && Number(all[k]) < now) p.deleteProperty(k); });
  return token;
}
function validToken_(token) {
  if (!token) return false;
  var exp = Number(props_().getProperty('tok_' + hash_(token)) || 0);
  return exp > Date.now();
}
function checkPw_(pw) {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('pw_fail') || 0);
  if (fails >= MAX_FAILS) return 'locked';
  if (hash_(String(pw || '')) !== pwHash_()) {
    cache.put('pw_fail', String(fails + 1), LOCK_SECONDS);
    return 'wrong_pw';
  }
  cache.remove('pw_fail');
  return '';
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'all';
  if (action === 'version') return json_({ status: 'success', version: version_() });
  if (action === 'suggestions') return json_({ status: 'success', items: readSuggestions_() });
  return json_({ status: 'success', version: version_(), data: readAll_() });
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ status: 'error', message: 'bad_request' }); }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (req.action === 'login') {
      var bad = checkPw_(req.pw);
      if (bad) return json_({ status: 'error', message: bad });
      return json_({ status: 'success', token: newToken_(), version: version_() });
    }
    if (req.action === 'suggest') {
      var sid = addSuggestion_(req.name, req.text);
      return json_(sid ? { status: 'success', id: sid } : { status: 'error', message: 'empty' });
    }
    if (!validToken_(req.token)) return json_({ status: 'error', message: 'bad_token' });
    if (req.action === 'set') {
      var items = req.items || {};
      if (!Object.keys(items).length) return json_({ status: 'success', version: version_() });
      writeItems_(items);
      var v = version_() + 1;
      props_().setProperty('version', String(v));
      return json_({ status: 'success', version: v });
    }
    if (req.action === 'setpw') {
      var bad2 = checkPw_(req.pw);
      if (bad2) return json_({ status: 'error', message: bad2 });
      var np = String(req.newPw || '');
      if (np.length < 4) return json_({ status: 'error', message: 'short_pw' });
      props_().setProperty('PW_HASH', hash_(np));
      dropTokens_(); // 다른 컴퓨터에서 열어 둔 수정 권한은 모두 닫힘
      return json_({ status: 'success', token: newToken_() });
    }
    if (req.action === 'suggestDelete') {
      var del = deleteSuggestion_(req.id);
      return json_(del ? { status: 'success' } : { status: 'error', message: 'not_found' });
    }
    return json_({ status: 'error', message: 'unknown_action' });
  } finally {
    lock.releaseLock();
  }
}
