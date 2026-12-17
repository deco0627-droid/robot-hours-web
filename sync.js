// 공유 저장소 연결 (구글 시트)
//  - 이 페이지의 저장 내용(localStorage 의 robot-… 항목)을 구글 시트와 맞춘다.
//  - 열 때: 이 컴퓨터에 있던 내용으로 먼저 보여 주고, 공유 내용을 받아 오면 바로 바꿔 보여 준다.
//  - 고칠 때: 잠금을 푼 사람(비밀번호로 열쇠를 받은 사람)의 변경만 공유 저장소로 보낸다.
//  - 다른 선생님이 고치면 20초 안에(또는 이 창으로 돌아올 때) 자동으로 반영된다.
//  - ROBOT_SYNC_URL 이 비어 있으면 아무것도 하지 않는다(예전처럼 이 컴퓨터에만 저장).
(function () {
  const URL = (window.ROBOT_SYNC_URL || '').trim();
  const TOKEN_KEY = 'robot-sync-token';          // sessionStorage: 창을 닫으면 잊음
  const BACKUP_KEY = 'robot-sync-backup-v1';      // 처음 연결할 때 이 컴퓨터 내용 보관
  const SEEN_KEY = 'robot-sync-seen-v1';
  const LOCAL_ONLY = new Set(['robot-hours-pw-hash-v1', 'robot-hours-unlocked-v1']);
  const shared = k => typeof k === 'string' && k.indexOf('robot-') === 0 && k.indexOf('robot-sync') !== 0 && !LOCAL_ONLY.has(k);

  const store = window.localStorage;
  const rawSet = Storage.prototype.setItem, rawRemove = Storage.prototype.removeItem;
  const setLocal = (k, v) => rawSet.call(store, k, v);
  const removeLocal = k => rawRemove.call(store, k);

  let known = null;        // 공유 저장소에 있는 값 { key: value }
  let version = -1;        // 공유 저장소 버전
  let ready = false;       // 처음 받아 오기를 마쳤는지
  const pending = {};      // 보내야 할 변경 { key: value | null }
  let timer = null, sending = false, failCount = 0;
  let statusText = '', statusKind = '';

  const api = {
    enabled: !!URL,
    token: () => sessionStorage.getItem(TOKEN_KEY) || '',
    ready: () => ready,
    login, logout, changePw, pushAll, hasBackup: () => !!store.getItem(BACKUP_KEY), restoreBackup,
    status: () => ({ text: statusText, kind: statusKind }),
    pull
  };
  window.RobotSync = api;
  if (!URL) return;

  // ── 이 페이지의 저장을 엿들어서 공유 저장소로 보낼 목록에 담기 ──
  Storage.prototype.setItem = function (k, v) {
    rawSet.call(this, k, v);
    if (this === store && shared(k)) queue(k, String(v));
  };
  Storage.prototype.removeItem = function (k) {
    rawRemove.call(this, k);
    if (this === store && shared(k)) queue(k, null);
  };
  function queue(k, v) {
    if (!ready || !api.token()) return;              // 받아 오기 전(처음 그리기)이나 잠긴 상태의 저장은 보내지 않음
    if (known && (known[k] === undefined ? v === null : known[k] === v)) { delete pending[k]; return; }
    pending[k] = v;
    schedule(700);
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(flush, ms); setStatus('저장 중…', 'busy'); }

  async function post(body) {
    const r = await fetch(URL, { method: 'POST', body: JSON.stringify(body) });
    return r.json();
  }
  async function flush() {
    if (sending) { schedule(400); return; }
    const keys = Object.keys(pending);
    if (!keys.length) { setStatus('공유 저장됨', 'ok'); return; }
    if (!api.token()) { setStatus('잠겨 있어 저장 안 됨', 'warn'); return; }
    const items = {}; keys.forEach(k => { items[k] = pending[k]; });
    sending = true;
    try {
      const res = await post({ action: 'set', token: api.token(), items });
      if (res.status !== 'success') {
        if (res.message === 'bad_token') { dropToken('다른 곳에서 비밀번호가 바뀌어 수정 권한이 닫혔어요. 비밀번호를 다시 입력해 주세요.'); return; }
        throw new Error(res.message);
      }
      keys.forEach(k => {
        if (pending[k] === items[k]) delete pending[k];
        if (items[k] === null) delete known[k]; else known[k] = items[k];
      });
      // 내가 올린 것만 바뀌었으면 다시 받을 필요 없음
      if (res.version === version + 1) version = res.version; else setTimeout(pull, 50);
      failCount = 0;
      setStatus(Object.keys(pending).length ? '저장 중…' : '공유 저장됨', Object.keys(pending).length ? 'busy' : 'ok');
      if (Object.keys(pending).length) schedule(300);
    } catch (e) {
      failCount++;
      setStatus('⚠ 저장 안 됨 · 다시 시도 중', 'bad');
      clearTimeout(timer); timer = setTimeout(flush, Math.min(30000, 2000 * failCount));
    } finally { sending = false; }
  }
  window.addEventListener('beforeunload', e => {
    if (Object.keys(pending).length) { e.preventDefault(); e.returnValue = '아직 공유 저장소에 저장 중이에요.'; }
  });

  // ── 공유 내용 받아 오기 ──
  async function pull() {
    try {
      const r = await fetch(URL + '?action=all&t=' + Date.now());
      const res = await r.json();
      if (res.status !== 'success') throw new Error(res.message);
      apply(res.data || {}, res.version || 0);
      return true;
    } catch (e) {
      if (!ready) { setStatus('⚠ 공유 저장소에 연결 안 됨 (이 컴퓨터 내용 표시 중)', 'bad'); }
      return false;
    }
  }
  function apply(data, ver) {
    const first = !ready;
    const serverEmpty = ver === 0 && !Object.keys(data).length;
    const localKeys = Object.keys(store).filter(shared);
    const changed = [];
    if (!serverEmpty) {
      // 처음 연결하는 컴퓨터에 공유 내용과 다른 것이 있으면 보관해 둠
      if (first && !store.getItem(SEEN_KEY)) {
        const diff = localKeys.filter(k => data[k] !== store.getItem(k));
        if (diff.length) {
          const backup = {}; localKeys.forEach(k => { backup[k] = store.getItem(k); });
          setLocal(BACKUP_KEY, JSON.stringify({ at: new Date().toISOString(), items: backup }));
        }
      }
      Object.keys(data).forEach(k => {
        if (k in pending) return;                    // 아직 보내는 중인 내 변경이 우선
        if (store.getItem(k) !== data[k]) { setLocal(k, data[k]); changed.push(k); }
      });
      localKeys.forEach(k => { if (!(k in data) && !(k in pending)) { removeLocal(k); changed.push(k); } });
      setLocal(SEEN_KEY, '1');
    }
    known = Object.assign({}, data);
    version = ver;
    ready = true;
    if (serverEmpty && first) setStatus('공유 저장소가 비어 있어요 · 잠금을 풀면 이 컴퓨터 내용이 올라가요', 'warn');
    else if (!Object.keys(pending).length) setStatus('공유 저장됨', 'ok');
    if (serverEmpty && api.token()) pushAll(true);
    if (changed.length) {
      window.dispatchEvent(new CustomEvent('robot-remote-change', { detail: { keys: changed, first } }));
      if (!first) toast('다른 선생님이 고친 내용을 불러왔어요.');
    }
  }

  // 다른 선생님 변경 확인: 20초마다(창이 보일 때) + 이 창으로 돌아올 때
  async function check() {
    if (document.hidden || sending || Object.keys(pending).length) return;
    try {
      const r = await fetch(URL + '?action=version&t=' + Date.now());
      const res = await r.json();
      if (res.status === 'success' && res.version !== version) pull();
    } catch (_) {}
  }
  setInterval(check, 20000);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });

  // ── 잠금(비밀번호) ──
  async function login(pw) {
    try {
      const res = await post({ action: 'login', pw });
      if (res.status !== 'success') return { ok: false, message: res.message };
      sessionStorage.setItem(TOKEN_KEY, res.token);
      if (ready && version === 0 && !Object.keys(known || {}).length) pushAll(true);
      return { ok: true };
    } catch (e) { return { ok: false, message: 'network' }; }
  }
  function logout() { sessionStorage.removeItem(TOKEN_KEY); }
  function dropToken(msg) {
    logout();
    window.dispatchEvent(new CustomEvent('robot-lock-change'));
    setStatus('잠겨 있어 저장 안 됨', 'warn');
    if (msg) alert(msg);
  }
  async function changePw(cur, next) {
    try {
      const res = await post({ action: 'setpw', token: api.token(), pw: cur, newPw: next });
      if (res.status !== 'success') {
        if (res.message === 'bad_token') dropToken();
        return { ok: false, message: res.message };
      }
      sessionStorage.setItem(TOKEN_KEY, res.token);
      return { ok: true };
    } catch (e) { return { ok: false, message: 'network' }; }
  }
  // 이 컴퓨터의 내용을 모두 공유 저장소로 (처음 연결할 때 / 직접 올리기)
  function pushAll(auto) {
    if (!api.token()) return false;
    const localKeys = Object.keys(store).filter(shared);
    localKeys.forEach(k => { pending[k] = store.getItem(k); });
    if (!auto && known) Object.keys(known).forEach(k => { if (!localKeys.includes(k)) pending[k] = null; });
    if (auto && localKeys.length) toast('처음 연결이라 이 컴퓨터의 내용을 공유 저장소에 올렸어요.');
    known = known || {};
    schedule(10);
    return true;
  }
  function restoreBackup() {
    let b = null; try { b = JSON.parse(store.getItem(BACKUP_KEY)); } catch (_) {}
    if (!b || !b.items) return false;
    Object.keys(store).filter(shared).forEach(k => { if (!(k in b.items)) removeLocal(k); });
    Object.keys(b.items).forEach(k => setLocal(k, b.items[k]));
    removeLocal(BACKUP_KEY);
    pushAll(false);
    window.dispatchEvent(new CustomEvent('robot-remote-change', { detail: { keys: Object.keys(b.items) } }));
    return true;
  }

  // ── 상태 표시 ──
  function setStatus(text, kind) {
    statusText = text; statusKind = kind;
    const el = document.querySelector('#syncStatus');
    if (!el) return;
    el.hidden = false;
    el.textContent = kind === 'ok' ? '☁ ' + text : text;
    el.className = 'sync-status ' + kind;
  }
  function toast(msg) {
    let t = document.querySelector('#syncToast');
    if (!t) { t = document.createElement('div'); t.id = 'syncToast'; t.className = 'sync-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3500);
  }

  setStatus('공유 내용 불러오는 중…', 'busy');
  pull();
})();
