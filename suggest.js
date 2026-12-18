// 제안함: 비밀번호 없이 누구나 올리고 볼 수 있다(잠금과 무관). 지우기만 수정 잠금이 걸린다.
(function () {
  const $ = s => document.querySelector(s);
  const pane = $('#viewSuggest');
  if (!pane) return;
  const URL = (window.ROBOT_SYNC_URL || '').trim();

  const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  function fmtTime(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return String(iso);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  async function post(body) {
    const r = await fetch(URL, { method: 'POST', body: JSON.stringify(body) });
    return r.json();
  }

  async function load() {
    const list = $('#suggestList');
    if (!URL) { list.innerHTML = '<p class="empty-row">공유 저장소 연결 후 쓸 수 있어요. (apps-script/설치안내.md 참고)</p>'; return; }
    list.innerHTML = '<p class="empty-row">불러오는 중…</p>';
    try {
      const r = await fetch(URL + '?action=suggestions&t=' + Date.now());
      const res = await r.json();
      if (res.status !== 'success') throw new Error(res.message);
      render(res.items || []);
    } catch (e) {
      list.innerHTML = '<p class="empty-row">불러오지 못했어요. 새로고침해 보세요.</p>';
    }
  }
  function render(items) {
    $('#suggestList').innerHTML = items.length ? items.map(it => `
      <div class="suggest-item">
        <div class="suggest-item-head">
          <b>${esc(it.name || '익명')}</b><span>${esc(fmtTime(it.at))}</span>
          <button type="button" class="suggest-del" data-id="${esc(it.id)}" title="삭제">×</button>
        </div>
        <p>${esc(it.text)}</p>
      </div>`).join('') : '<p class="empty-row">아직 올라온 제안이 없어요.</p>';
    $('#suggestList').querySelectorAll('.suggest-del').forEach(b => b.addEventListener('click', () => removeOne(b.dataset.id)));
  }
  async function removeOne(id) {
    try {
      const res = await post({ action: 'suggestDelete', token: window.RobotSync ? window.RobotSync.token() : '', id });
      if (res.status === 'success') load();
      else alert('지우지 못했어요: ' + (res.message || ''));
    } catch (e) { alert('지우지 못했어요(네트워크 오류).'); }
  }

  $('#suggestForm').addEventListener('submit', async e => {
    e.preventDefault();
    const text = $('#suggestText').value.trim();
    const msg = $('#suggestMsg');
    if (!text) return;
    if (!URL) { msg.textContent = '공유 저장소 연결 후 보낼 수 있어요.'; return; }
    const btn = $('#suggestForm button[type=submit]');
    btn.disabled = true; msg.textContent = '보내는 중…';
    try {
      const res = await post({ action: 'suggest', name: $('#suggestName').value.trim(), text });
      if (res.status !== 'success') throw new Error(res.message || '오류');
      $('#suggestText').value = '';
      msg.textContent = '보냈어요. 고마워요!';
      load();
    } catch (err) {
      msg.textContent = '보내지 못했어요: ' + err.message;
    } finally { btn.disabled = false; }
  });

  window.addEventListener('robot-view', e => { if (e.detail === 'suggest') load(); });
  if (!pane.hidden) load();
})();
