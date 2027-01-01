/* =========================================================================
   J·MOS 알림 — 볼트 데이터로 지금 확인할 일을 모아 헤더의 종에 보여 준다.
   앱이 열려 있을 때만 동작한다. 앱을 닫아도 울려야 하는 일정은 구글 캘린더에 등록한다.
========================================================================= */
(function () {
  'use strict';

  const V = () => window.__JMOS_VAULT__ || null;
  const B = () => window.JMOS_BASES;
  const X = () => window.JMOS_INBOX;
  const esc = (s) => V().esc(s);
  const today = () => V().todayStr();
  const HIDE_KEY = 'jmos_alerts_hidden_v1';
  const NOTIFY_KEY = 'jmos_alerts_notify_v1';
  const SENT_KEY = 'jmos_alerts_sent_v1';
  const THOUGHT_DAYS = 7;

  function readLS(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || 'null');
      return v === null ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }
  function writeLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) { /* 저장 공간이 없으면 이번 화면에서만 유지 */ }
  }

  /* 지금 확인할 일. urgent만 종의 숫자에 센다. */
  function compute() {
    const st = V().getState();
    const out = [];
    const add = (id, title, urgent, items, action) => { if (items.length) out.push({ id, title, urgent, items, action }); };
    const noteItem = (n, detail) => ({ path: n.path, label: n.name, detail });

    const queue = V().readSyncQueueLS();
    const errors = (window.JMOS && window.JMOS._internal && window.JMOS._internal.JSTATE.syncErrors) || {};
    add('sync', '아직 볼트에 저장되지 않은 기록', true, queue.map((q) => ({ label: q.path, detail: errors[q.path] || (st.token ? '재동기화 대기' : '볼트 미연결') })), st.token ? 'flush' : 'auth');

    if (st.patExpiry) {
      const left = V().daysBetween(st.patExpiry, today());
      if (left !== null && left <= 7) add('token', 'GitHub 토큰 만료', true, [{ label: left < 0 ? `${-left}일 전에 만료됨` : left === 0 ? '오늘 만료' : `${left}일 남음`, detail: st.patExpiry }], 'auth');
    }
    // 읽기 전용(공개 번들)에서는 개인 할 일 알림을 만들지 않는다
    if (st.isPublicReadonly || !st.notes.length) return out;

    add('late', '지연된 할 일', true, B().rows('tasks', '지연').map((n) => noteItem(n, `${-B().daysUntil(n.props.do_date)}일 지남`)));
    add('today', '오늘 할 일', true, B().rows('tasks', '오늘').filter((n) => n.props.done !== true).map((n) => noteItem(n, n.props.planned_time || n.props.type || '')));
    add('stocks', '종목 점검일', true, B().rows('stocks', '점검 필요').map((n) => noteItem(n, B().day(n.props.next_review) || '점검일 없음')));
    add('trades', '매매 복기일', true, B().rows('trades', '복기 도래').map((n) => noteItem(n, B().day(n.props.review_date))));
    add('projects', '마감이 가깝거나 지난 프로젝트', true, B().rows('projects', '진행 현황').map((n) => ({ n, d: B().daysUntil(n.props.end) })).filter((x) => x.d !== '' && x.d <= 3).map(({ n, d }) => noteItem(n, d < 0 ? `마감 ${-d}일 지남` : d === 0 ? '오늘 마감' : `${d}일 남음`)));
    const week = X().weekDue();
    if (week && !X().weekWritten(week)) add('weekly', '주간 회고', true, [{ label: `${week} 회고를 아직 쓰지 않았습니다` }], 'weekly');

    add('pending', '분류 대기 메모', false, B().rows('inbox', '수집함').map((n) => noteItem(n, n.ctime)), 'pending');
    add('misplaced', '폴더로 옮길 노트', false, X().misplaced().map((n) => noteItem(n, X().homeFolder(n))), 'misplaced');
    add('thoughts', `${THOUGHT_DAYS}일 넘게 다듬지 않은 생각`, false, B().rows('resources', '다듬을 생각').filter((n) => X().thoughtAge(n) >= THOUGHT_DAYS).map((n) => noteItem(n, `${X().thoughtAge(n)}일째`)), 'thoughts');
    return out;
  }

  // '오늘은 숨기기'는 그날 하루만 간다. 저장 실패와 토큰 만료는 숨기지 않는다.
  const CANNOT_HIDE = ['sync', 'token'];
  const hiddenToday = () => {
    const h = readLS(HIDE_KEY, {});
    return h.day === today() && Array.isArray(h.ids) ? h.ids.filter((id) => !CANNOT_HIDE.includes(id)) : [];
  };
  const visible = () => { const h = hiddenToday(); return compute().filter((a) => !h.includes(a.id)); };
  const urgentCount = (list) => list.filter((a) => a.urgent).reduce((n, a) => n + a.items.length, 0);

  const ACTIONS = {
    flush: ['지금 재동기화', () => window.JMOS && window.JMOS.flushSyncQueue()],
    auth: ['볼트 연결 열기', () => V().openAuthModal()],
    weekly: ['회고 쓰기', () => X().openInbox({ mode: 'weekly' })],
    pending: ['분류하기', () => X().openInbox({ list: 'pending' })],
    misplaced: ['옮기기', () => X().openInbox({ list: 'misplaced' })],
    thoughts: ['다듬기', () => X().openInbox({ list: 'thoughts' })],
  };

  function panelHTML() {
    const list = visible();
    const hidden = hiddenToday().length;
    const on = readLS(NOTIFY_KEY, false) && typeof Notification !== 'undefined' && Notification.permission === 'granted';
    return `
      <div class="jmos-pop-head"><strong>알림</strong><button type="button" class="jmos-pop-close" data-alert-close aria-label="닫기">✕</button></div>
      <div class="jmos-alert-list">
        ${list.length ? list.map((a) => `
          <section class="jmos-alert ${a.urgent ? 'is-urgent' : ''}">
            <div class="jmos-alert__head"><strong>${esc(a.title)}</strong><span class="ob-badge">${a.items.length}</span></div>
            <ul>${a.items.slice(0, 5).map((i) => `<li>${i.path ? `<a class="wikilink" data-note-path="${esc(i.path)}">${esc(i.label)}</a>` : esc(i.label)}${i.detail ? ` <span>${esc(i.detail)}</span>` : ''}</li>`).join('')}${a.items.length > 5 ? `<li><span>외 ${a.items.length - 5}건</span></li>` : ''}</ul>
            <div class="jmos-alert__foot">
              ${a.action ? `<button type="button" class="ob-btn ob-btn--xs ob-btn--primary" data-alert-action="${a.action}">${ACTIONS[a.action][0]}</button>` : ''}
              ${CANNOT_HIDE.includes(a.id) ? '' : `<button type="button" class="ob-btn ob-btn--xs" data-alert-hide="${a.id}">오늘은 숨기기</button>`}
            </div>
          </section>`).join('') : '<p style="font-size:13px;color:var(--muted);margin:8px 2px;">지금 확인할 일이 없습니다.</p>'}
      </div>
      <div class="jmos-alert__settings">
        ${hidden ? `<button type="button" class="ob-btn ob-btn--xs" data-alert-unhide>숨긴 알림 ${hidden}개 다시 보기</button>` : ''}
        <button type="button" class="ob-btn ob-btn--xs ${on ? 'ob-btn--primary' : ''}" data-alert-notify aria-pressed="${on}">브라우저 알림 ${on ? '켜짐' : '꺼짐'}</button>
        <p>브라우저 알림은 J·MOS를 열어 둔 동안만 울립니다. 앱을 닫아도 받아야 할 일정은 수집함에서 구글 캘린더에 추가하세요.</p>
      </div>`;
  }

  function redrawPanel() {
    const panel = document.getElementById('jmos-alerts-panel');
    if (panel && panel.classList.contains('open')) panel.innerHTML = panelHTML();
  }

  function refreshBadge() {
    const badge = document.getElementById('jmos-alerts-count');
    if (!badge || !B() || !X()) return;
    const n = urgentCount(visible());
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.hidden = n === 0;
    document.getElementById('btn-jmos-alerts')?.setAttribute('aria-label', n ? `알림 ${n}건` : '알림 없음');
    if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
    redrawPanel();
  }

  function toggle(open) {
    const panel = document.getElementById('jmos-alerts-panel');
    const btn = document.getElementById('btn-jmos-alerts');
    if (!panel || !btn) return;
    const next = open === undefined ? !panel.classList.contains('open') : open;
    panel.classList.toggle('open', next);
    btn.setAttribute('aria-expanded', String(next));
    if (next) {
      document.getElementById('jmos-settings-popover')?.classList.remove('open');
      panel.innerHTML = panelHTML();
    }
  }

  // ---------- 브라우저 알림 ----------
  async function notify(tag, title, body) {
    const sent = readLS(SENT_KEY, {});
    const key = `${today()}|${tag}`;
    if (sent[key]) return;
    // 지난 날짜의 기록은 버린다
    writeLS(SENT_KEY, { ...Object.fromEntries(Object.entries(sent).filter(([k]) => k.startsWith(today()))), [key]: 1 });
    const opts = { body, tag, icon: '../assets/jmos-icon-192.png' };
    try {
      const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
      if (reg) await reg.showNotification(title, opts);
      else new Notification(title, opts);
    } catch (_) { /* 브라우저가 막으면 종의 목록만 쓴다 */ }
  }

  // 시각이 있는 오늘 할 일은 10분 전부터, 나머지는 하루 한 번 묶어서 알린다
  function dueSoon(now = new Date()) {
    const mins = now.getHours() * 60 + now.getMinutes();
    return B().rows('tasks', '오늘').filter((n) => {
      const m = n.props.done !== true && String(n.props.planned_time || '').match(/^(\d{1,2}):(\d{2})/);
      if (!m) return false;
      const left = +m[1] * 60 + +m[2] - mins;
      return left >= 0 && left <= 10;
    });
  }

  function tick() {
    if (!V() || !B() || !X()) return;
    refreshBadge();
    if (!readLS(NOTIFY_KEY, false) || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (V().getState().isPublicReadonly) return;
    const list = visible().filter((a) => a.urgent);
    if (list.length) notify('daily', 'J·MOS 오늘 확인할 일', list.map((a) => `${a.title} ${a.items.length}건`).join(', '));
    for (const n of dueSoon()) notify(`task|${n.path}`, n.name, `${n.props.planned_time} 예정`);
  }

  async function toggleNotify() {
    if (readLS(NOTIFY_KEY, false) && Notification.permission === 'granted') {
      writeLS(NOTIFY_KEY, false);
      redrawPanel();
      return;
    }
    if (typeof Notification === 'undefined') {
      V().showToast('이 브라우저는 알림을 지원하지 않습니다. 아이폰은 홈 화면에 추가한 앱에서만 됩니다.');
      return;
    }
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm !== 'granted') {
      V().showToast('브라우저 설정에서 이 사이트의 알림을 허용해 주세요.');
      return;
    }
    writeLS(NOTIFY_KEY, true);
    redrawPanel();
    tick();
  }

  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    if (t.closest('#btn-jmos-alerts')) { toggle(); return; }
    const panel = t.closest('#jmos-alerts-panel');
    if (!panel) {
      // 목록을 다시 그리며 사라진 버튼을 누른 경우는 바깥 클릭이 아니다
      if (document.contains(t)) toggle(false);
      return;
    }
    const btn = t.closest('button,a');
    if (!btn) return;
    if (btn.hasAttribute('data-alert-close') || btn.hasAttribute('data-note-path')) toggle(false);
    else if (btn.hasAttribute('data-alert-action')) { toggle(false); ACTIONS[btn.getAttribute('data-alert-action')][1](); }
    else if (btn.hasAttribute('data-alert-hide')) { writeLS(HIDE_KEY, { day: today(), ids: [...hiddenToday(), btn.getAttribute('data-alert-hide')] }); refreshBadge(); }
    else if (btn.hasAttribute('data-alert-unhide')) { writeLS(HIDE_KEY, {}); refreshBadge(); }
    else if (btn.hasAttribute('data-alert-notify')) toggleNotify();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggle(false); });
  if (typeof setInterval === 'function') setInterval(tick, 60000);

  window.JMOS_ALERTS = { compute, visible, urgentCount, refreshBadge, toggle, tick, dueSoon };
})();
