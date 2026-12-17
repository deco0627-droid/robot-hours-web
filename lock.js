// 수정 잠금: 보기는 누구나, 고치려면 비밀번호(처음 2280). 한 번 풀면 이 창을 닫을 때까지 유지.
// ※ 정적 사이트라 브라우저 안에서만 막는 간단한 잠금입니다(보안 장치가 아니라 실수·무단 수정 방지용).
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
    '#ttFillBtn', '#ttClearBtn', '#ttPasteBtn', '#ttQuickBtn', '#ttResetBtn', '#ttPeriods', '#ttBrushRoom', '#ttQuick', '.tt-x'
  ].join(',');

  let defaultHash = '';
  let pending = null; // 잠금 해제 뒤 이어서 할 일

  async function sha(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('robot-hours:' + text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const currentHash = () => localStorage.getItem(HASH_KEY) || defaultHash;
  const unlocked = () => sessionStorage.getItem(OPEN_KEY) === currentHash() && !!currentHash();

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
    $('#lockMenu').showModal();
  });
  $('#lockForm').addEventListener('submit', async e => {
    e.preventDefault();
    if ((await sha($('#lockPw').value.trim())) !== currentHash()) {
      $('#lockMsg').textContent = '비밀번호가 맞지 않아요.';
      $('#lockPw').select();
      return;
    }
    sessionStorage.setItem(OPEN_KEY, currentHash());
    $('#lockDialog').close();
    paint();
    const next = pending; pending = null;
    if (next) next();
  });
  $('#lockNowBtn').addEventListener('click', () => {
    sessionStorage.removeItem(OPEN_KEY);
    $('#lockMenu').close();
    paint();
  });
  $('#pwChangeForm').addEventListener('submit', async e => {
    e.preventDefault();
    const cur = $('#pwCurrent').value.trim(), a = $('#pwNew').value.trim(), b = $('#pwNew2').value.trim();
    const msg = $('#pwMsg');
    if ((await sha(cur)) !== currentHash()) { msg.textContent = '지금 비밀번호가 맞지 않아요.'; return; }
    if (a.length < 4) { msg.textContent = '새 비밀번호는 4자 이상으로 적어 주세요.'; return; }
    if (a !== b) { msg.textContent = '새 비밀번호 두 칸이 서로 달라요.'; return; }
    const h = await sha(a);
    localStorage.setItem(HASH_KEY, h);
    sessionStorage.setItem(OPEN_KEY, h);
    ['#pwCurrent', '#pwNew', '#pwNew2'].forEach(s => { $(s).value = ''; });
    msg.textContent = '';
    $('#lockMenu').close();
    paint();
    alert('비밀번호를 바꿨어요.');
  });
  document.querySelectorAll('[data-close]').forEach(b => {
    if (!b.closest('#lockDialog, #lockMenu')) return;
    b.addEventListener('click', () => { pending = null; b.closest('dialog').close(); });
  });

  init();
})();
