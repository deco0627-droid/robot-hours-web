// 수정 잠금: 보기는 누구나, 고치려면 비밀번호(처음 2280). 한 번 풀면 이 창을 닫을 때까지 유지.
// ※ 공유 저장소(sync.js)가 연결돼 있으면 비밀번호는 서버에서 확인하고, 모든 선생님이 같은 비밀번호를 씁니다.
//   연결 전에는 이 브라우저 안에서만 막는 간단한 잠금입니다.
(function () {
  const HASH_KEY = 'robot-hours-pw-hash-v1';
  const OPEN_KEY = 'robot-hours-unlocked-v1';
  const $ = s => document.querySelector(s);

  // 수정에 해당하는 버튼·입력칸 (잠겨 있으면 누를 때 비밀번호를 물어봄)
  const EDIT = [
    '#resetBtn', '#addYearBtn', '#addSubjectBtn', '#addTeacherBtn', '#deleteModeBtn',
    '.edit-button', '.assignment-delete', '.summary-edit', '.summary-delete',
    '.teacher-select', '.subject-location', '.subject-note', '[data-note-teacher]',
    '#unitEditBtn', '#addCourseBtn', '#uploadXlsxBtn', '#restoreBaseBtn',
    '#ttFillBtn', '#ttClearBtn', '#ttPasteBtn', '#ttQuickBtn', '#ttResetBtn', '#ttPeriods', '#ttBrushRoom', '#ttQuick', '.tt-x',
    '.suggest-del'
  ].join(',');

  let defaultHash = '';
  let pending = null; // 잠금 해제 뒤 이어서 할 일

  async function sha(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('robot-hours:' + text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const currentHash = () => localStorage.getItem(HASH_KEY) || defaultHash;
  const SYNC = () => window.RobotSync && window.RobotSync.enabled ? window.RobotSync : null;
  const unlocked = () => SYNC() ? !!SYNC().token() : (sessionStorage.getItem(OPEN_KEY) === currentHash() && !!currentHash());
  const SERVER_MSG = { wrong_pw: '비밀번호가 맞지 않아요.', locked: '여러 번 틀려서 30분 동안 잠겼어요. 잠시 뒤에 다시 해 주세요.', network: '공유 저장소에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.', short_pw: '새 비밀번호는 4자 이상으로 적어 주세요.', bad_token: '수정 권한이 닫혔어요. 비밀번호를 다시 입력해 주세요.' };

  function paint() {
    const open = unlocked();
    document.body.classList.toggle('locked', !open);
    const btn = $('#lockBtn');
    btn.textContent = open ? '🔓 수정 가능' : '🔒 보기 전용';
    btn.title = open ? '눌러서 잠그기 / 비밀번호 바꾸기' : '눌러서 비밀번호 입력 후 수정하기';
  }

  function askUnlock(then) {
    pending = then || null;
    $('#lockPw').value = '';
    $('#lockMsg').textContent = '';
    $('#lockDialog').showModal();
    setTimeout(() => $('#lockPw').focus(), 30);
  }

  // 잠겨 있으면 비밀번호를 묻고 false. 풀려 있으면 true. (다른 스크립트에서 단축키 등에 사용)
  window.RobotLock = {
    ok(then) { if (unlocked()) return true; askUnlock(then); return false; },
    isUnlocked: unlocked
  };

  // 잠겨 있을 때 수정 동작 가로채기 (클릭·포커스·키보드)
  function guard(e) {
    if (unlocked()) return;
    const el = e.target.closest && e.target.closest(EDIT);
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'focusin') el.blur();
    if (!$('#lockDialog').open) askUnlock(() => { if (el.matches('button')) el.click(); else if (el.focus) el.focus(); });
  }
  ['pointerdown', 'click', 'focusin'].forEach(t => document.addEventListener(t, guard, true));

  async function init() {
    defaultHash = await sha('2280');
    paint();
  }

  $('#lockBtn').addEventListener('click', () => {
    if (!unlocked()) { askUnlock(); return; }
    const sy = SYNC();
    $('#syncTools').hidden = !sy;
    if (sy) $('#syncRestoreBtn').hidden = !sy.hasBackup();
    $('#lockMenu').showModal();
  });
  $('#lockForm').addEventListener('submit', async e => {
    e.preventDefault();
    const sy = SYNC();
    if (sy) {
      const btn = $('#lockForm button[type=submit]');
      btn.disabled = true; $('#lockMsg').textContent = '확인 중…';
      const r = await sy.login($('#lockPw').value.trim());
      btn.disabled = false;
      if (!r.ok) { $('#lockMsg').textContent = SERVER_MSG[r.message] || ('오류: ' + r.message); $('#lockPw').select(); return; }
    } else if ((await sha($('#lockPw').value.trim())) !== currentHash()) {
      $('#lockMsg').textContent = '비밀번호가 맞지 않아요.';
      $('#lockPw').select();
      return;
    }
    if (!sy) sessionStorage.setItem(OPEN_KEY, currentHash());
    $('#lockMsg').textContent = '';
    $('#lockDialog').close();
    paint();
    const next = pending; pending = null;
    if (next) next();
  });
  $('#lockNowBtn').addEventListener('click', () => {
    sessionStorage.removeItem(OPEN_KEY);
    if (SYNC()) SYNC().logout();
    $('#lockMenu').close();
    paint();
  });
  $('#pwChangeForm').addEventListener('submit', async e => {
    e.preventDefault();
    const cur = $('#pwCurrent').value.trim(), a = $('#pwNew').value.trim(), b = $('#pwNew2').value.trim();
    const msg = $('#pwMsg');
    const sy = SYNC();
    if (!sy && (await sha(cur)) !== currentHash()) { msg.textContent = '지금 비밀번호가 맞지 않아요.'; return; }
    if (a.length < 4) { msg.textContent = '새 비밀번호는 4자 이상으로 적어 주세요.'; return; }
    if (a !== b) { msg.textContent = '새 비밀번호 두 칸이 서로 달라요.'; return; }
    if (sy) {
      msg.textContent = '바꾸는 중…';
      const r = await sy.changePw(cur, a);
      if (!r.ok) { msg.textContent = r.message === 'wrong_pw' ? '지금 비밀번호가 맞지 않아요.' : (SERVER_MSG[r.message] || ('오류: ' + r.message)); paint(); return; }
    } else {
      const h = await sha(a);
      localStorage.setItem(HASH_KEY, h);
      sessionStorage.setItem(OPEN_KEY, h);
    }
    ['#pwCurrent', '#pwNew', '#pwNew2'].forEach(s => { $(s).value = ''; });
    msg.textContent = '';
    $('#lockMenu').close();
    paint();
    alert(sy ? '비밀번호를 바꿨어요. 모든 선생님에게 같은 새 비밀번호가 적용돼요.' : '비밀번호를 바꿨어요.');
  });
  document.querySelectorAll('[data-close]').forEach(b => {
    if (!b.closest('#lockDialog, #lockMenu')) return;
    b.addEventListener('click', () => { pending = null; b.closest('dialog').close(); });
  });

  // 공유 저장소 도구
  window.addEventListener('robot-lock-change', paint);
  $('#syncPushBtn').addEventListener('click', () => {
    if (!confirm('이 컴퓨터에 있는 내용으로 공유 저장소를 덮어씁니다.\n다른 선생님들이 보는 내용도 모두 이것으로 바뀌어요. 계속할까요?')) return;
    if (SYNC().pushAll(false)) { $('#lockMenu').close(); }
  });
  $('#syncRestoreBtn').addEventListener('click', () => {
    if (!confirm('공유 저장소에 처음 연결할 때 보관해 둔 이 컴퓨터의 예전 내용을 되살려 공유 저장소에 올립니다. 계속할까요?')) return;
    if (SYNC().restoreBackup()) { $('#lockMenu').close(); }
  });

  init();
})();
