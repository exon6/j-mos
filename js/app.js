// J·MOS 시작점: 화면 전환, 연결, 저장 결과 알림, 배경.

import { GitHub, cleanToken } from './core/github.js';
import { Queue } from './core/queue.js';
import { INDEX_PATH, Vault } from './core/vault.js';
import * as invest from './core/invest.js';
import { monthOf } from './core/ledger.js';
import { base64ToText, baseName, day, today } from './core/util.js';
import { html, icon } from './html.js';
import { indexCache } from './cache.js';
import { fillImages } from './images.js';
import * as todayScreen from './screens/today.js';
import * as record from './screens/record.js';
import * as sort from './screens/sort.js';
import { think, weave } from './screens/thoughts.js';
import * as find from './screens/find.js';
import * as investScreen from './screens/invest.js';
import * as stock from './screens/stock.js';
import * as ledger from './screens/ledger.js';
import * as note from './screens/note.js';
import * as settings from './screens/settings.js';

const PUBLIC_DATA = './data';
const DEFAULT_REPO = 'exon6/j-mos-vault';
const KEYS = { token: 'sigma_web_pat', locked: 'sigma_web_pat_enc', expires: 'sigma_web_pat_expiry', repo: 'sigma_web_repo', recent: 'jmos_recent_writes_v1', theme: 'sigma_web_theme_v2', motion: 'jmos_background_v1' };
const SCREENS = { today: todayScreen, record, sort, think, weave, find, invest: investScreen, stock, ledger, note, edit: note.editor, view: find.view, settings };
const TABS = [['today', '오늘', 'sun'], ['sort', '생각', 'bulb'], ['find', '찾기', 'search'], ['invest', '투자', 'chart'], ['ledger', '가계부', 'book']];

const $ = (id) => document.getElementById(id);
const main = $('main');

if (localStorage.getItem(KEYS.repo) === 'exon6/obsidian-vault') localStorage.setItem(KEYS.repo, DEFAULT_REPO);

const vault = new Vault({ queue: new Queue(localStorage), storage: localStorage, onChange: () => schedule() });

/** 화면들이 함께 쓰는 도구 */
export const app = {
  vault,
  market: null,
  link: { state: 'loading', message: '' }, // loading | private | public | none
  get connected() { return Boolean(vault.github); },
  get repo() { return localStorage.getItem(KEYS.repo) || DEFAULT_REPO; },
  get expires() { return day(localStorage.getItem(KEYS.expires)); },
  get hasLockedToken() { return Boolean(localStorage.getItem(KEYS.locked)); },
  go(hash) { if (location.hash === hash) draw(true); else location.hash = hash; },
  redraw: () => draw(false),
  refresh: () => schedule(), // 입력 중이면 기다린다
  toast, sheet, ask, save, settle, connect, unlock, disconnect, flush, reload, loadMarket, theme, motion,
};

// ---------- 화면 전환 ----------

let current = { name: '', arg: '' };

function route() {
  const [name, ...rest] = location.hash.slice(1).split('/');
  // 기록 탭은 오늘 화면에 합쳤다
  if (name === 'record' && !record.hasPage(rest[0])) { history.replaceState(null, '', '#today'); return { name: 'today', arg: '' }; }
  const month = name === 'note' && monthOf(rest.map(decodeURIComponent).join('/')); // 월별 내역은 가계부 화면에서 본다
  if (month) { history.replaceState(null, '', `#ledger/${month}`); return { name: 'ledger', arg: month }; }
  return { name: SCREENS[name] ? name : 'today', arg: rest.map(decodeURIComponent).join('/') };
}

// 띄워 둔 트레이딩뷰는 자리를 옮기면 처음부터 다시 불러온다. 같은 화면이면 그대로 두고 앞뒤만 바꾼다.
function paint(content, same) {
  const kept = same ? [...main.children].find((el) => el.querySelector('[data-tv] iframe')) : null;
  const next = document.createElement('template');
  next.innerHTML = String(content);
  const spot = kept && [...next.content.children].find((el) => el.querySelector('[data-tv]'));
  if (!spot) { main.replaceChildren(next.content); return; }
  for (const node of [...main.childNodes]) if (node !== kept) node.remove();
  const nodes = [...next.content.childNodes];
  kept.before(...nodes.slice(0, nodes.indexOf(spot)));
  kept.after(...nodes.slice(nodes.indexOf(spot) + 1));
}

function draw(entering) {
  const next = route();
  const screen = SCREENS[next.name];
  const same = !entering && next.name === current.name && next.arg === current.arg;
  const focus = same && main.contains(document.activeElement) ? document.activeElement.id : '';
  const open = same ? [...main.querySelectorAll('details[open][id]')].map((d) => d.id) : [];
  current = next;
  typed = false;
  const view = screen.render(app, next.arg);
  document.body.classList.toggle('is-wide', Boolean(view.wide ?? screen.wide));
  $('title').textContent = view.title;
  document.title = `${view.title} - J·MOS`;
  $('lead').textContent = view.lead || '';
  $('back').hidden = !view.back;
  paint(html`${linkNotice()}${view.body}`, same);
  open.forEach((id) => { const d = $(id); if (d) d.open = true; });
  if (focus) $(focus)?.focus({ preventScroll: true });
  if (!same) scrollTo(0, 0);
  const tab = screen.tab || next.name;
  document.querySelectorAll('[data-tab]').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  screen.ready?.(app, main, !same);
  fillImages(app, main);
  drawStatus();
}

// 볼트가 바뀌면 다시 그린다. 글을 쓰는 화면은 건드리지 않는다.
let waiting = false;
let missed = false; // 쓰는 중이라 미룬 그리기가 있다
// 초안이 남는 칸(data-kept)은 그 안에 있거나 저장하는 동안만 다시 그리지 않는다
const writing = () => Boolean(main.querySelector('[data-kept][data-busy]') || document.activeElement?.closest('[data-kept]'));
let typed = false; // 저장하지 않은 입력칸이 있다
function schedule() {
  if (waiting) return;
  waiting = true;
  queueMicrotask(() => {
    waiting = false;
    missed = SCREENS[current.name]?.still || typed || !current.name || writing();
    if (missed) drawStatus(); else draw(false);
  });
}

function linkNotice() {
  const { state, message } = app.link;
  if (current.name === 'settings' || state === 'private' || state === 'loading') return '';
  return html`<p class="notice">${message || '볼트에 연결하지 않았습니다. 기록은 이 기기에 보관됩니다.'} <a href="#settings">${app.connected ? '설정 보기' : '연결하기'}</a></p>`;
}

const STATUS = { saved: '저장됨', sending: '저장 중', kept: '이 기기에 보관 중', check: '확인 필요' };
function drawStatus() {
  const { state, count } = vault.status();
  const label = app.link.state === 'loading' ? '불러오는 중' : !app.connected && !count ? '연결 안 됨' : `${STATUS[state]}${count && state !== 'sending' ? ` ${count}건` : ''}`;
  const el = $('status');
  el.textContent = label;
  el.dataset.state = state;
  if (navigator.setAppBadge && state !== 'sending') (count ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {});
}

// ---------- 누르기와 쓰기 ----------

async function run(name, el, event) {
  const screen = SCREENS[current.name];
  const action = screen.actions?.[name] || shared[name];
  if (!action || el.dataset.busy) return;
  el.dataset.busy = '1';
  try {
    await action(app, el, event);
    if (el.tagName === 'FORM' && typed) { typed = false; schedule(); }
  } catch (err) {
    toast(err.message, { bad: true });
    if (el.type === 'checkbox') draw(false);
  } finally {
    delete el.dataset.busy;
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.matches('form, select, input:not([type=checkbox]), textarea')) return;
  run(el.dataset.act, el, e);
});
document.addEventListener('submit', (e) => {
  if (!e.target.dataset.act) return;
  e.preventDefault();
  run(e.target.dataset.act, e.target, e);
});
document.addEventListener('input', (e) => {
  if (!main.contains(e.target)) return;
  if (e.target.form && !e.target.closest('[data-kept]')) typed = true;
  SCREENS[current.name].input?.(app, e.target);
});
// 끌어 놓기와 붙여 넣기. 받는 화면이 아니면 파일이 브라우저에서 열려 앱이 사라지지 않게만 막는다.
const marking = (on) => main.querySelector('.catch')?.classList.toggle('is-over', on);
document.addEventListener('dragover', (e) => {
  const mine = e.dataTransfer.types.includes('Files');
  if (!mine && !e.target.closest?.('.catch')) return;
  if (!mine && e.target.matches('textarea')) return;
  e.preventDefault();
  marking(true);
});
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) marking(false); });
document.addEventListener('dragend', () => marking(false));
document.addEventListener('drop', (e) => {
  marking(false);
  const hasFiles = e.dataTransfer.types.includes('Files');
  if (!hasFiles && (!e.target.closest?.('.catch') || e.target.matches('textarea'))) return;
  e.preventDefault();
  const screen = SCREENS[current.name];
  if (screen.dropped && !document.querySelector('dialog[open]')) screen.dropped(app, e.dataTransfer); else toast('사진과 파일은 오늘 화면에 놓아 주세요.');
});
document.addEventListener('paste', (e) => {
  const data = e.clipboardData;
  // 글을 함께 복사했으면 글을 그대로 붙여 넣는다
  if (!data?.files.length || data.types.includes('text/plain') || !SCREENS[current.name].dropped || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  SCREENS[current.name].dropped(app, data);
});
main.addEventListener('focusout', () => setTimeout(() => { if (missed) schedule(); }, 400)); // 누르던 단추가 사라지지 않게 조금 기다린다
document.addEventListener('change', (e) => {
  if (e.target.matches('select[data-act], input[type=month][data-act], input[type=date][data-act], input[type=time][data-act], input[type=file][data-act]')) run(e.target.dataset.act, e.target, e);
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') e.target.closest('form')?.requestSubmit();
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); app.go('#find'); $('q')?.focus(); }
});

const shared = {
  back: () => (history.length > 1 ? history.back() : app.go('#today')),
  async toggleTask(_, el) {
    const path = el.dataset.arg;
    const done = el.checked;
    const set = (value) => vault.patch(path, { done: value }, `docs(task): ${value ? '완료' : '다시 열기'} ${baseName(path)}`);
    toast(done ? '완료했습니다.' : '다시 열었습니다.', { action: '되돌리기', run: () => save(set(!done)) });
    await save(set(done), null);
  },
};

// ---------- 저장 결과 ----------

/** 저장 결과를 세 가지 말로만 알린다. okText가 null이면 잘 됐을 때 조용하다. */
async function save(promise, okText = '저장했습니다.') {
  const result = await promise;
  if (result.state === 'saved') { if (okText) toast(okText); else if ($('toast').classList.contains('is-bad')) $('toast').hidden = true; }
  else if (result.state === 'kept') toast(app.connected ? `이 기기에 보관했습니다. ${result.message || ''}` : '이 기기에 보관했습니다. 연결하면 볼트에 저장됩니다.');
  else await settle(result);
  return result;
}

/** 다른 기기와 겹친 저장을 어떻게 할지 묻는다. 고르지 않으면 이 기기에 그대로 둔다. */
async function settle({ path, kind, message }) {
  const gone = kind === 'gone';
  const choice = await ask({
    title: '확인이 필요합니다',
    message: `'${baseName(path)}': ${message} 내가 쓴 내용은 이 기기에 그대로 있습니다.`,
    choices: gone
      ? [['mine', '내 내용으로 다시 만들기'], ['theirs', '내 수정 버리기']]
      : [['copy', '둘 다 남기기'], ['mine', '내 것으로 바꾸기'], ['theirs', '내 수정 버리기']],
  });
  if (!choice) return;
  if (choice === 'theirs' && (await ask({ title: '내 수정을 버릴까요?', message: '버린 내용은 되돌릴 수 없습니다.', choices: [['yes', '버리기']] })) !== 'yes') return;
  const done = await vault.resolve(path, choice);
  toast(choice === 'copy' ? `내 내용을 '${baseName(done.path)}'(으)로 따로 저장했습니다.` : '정리했습니다.');
}

let flushing = false;
async function flush({ quiet = false } = {}) {
  if (!app.connected || flushing || !vault.queue.all().length) return;
  flushing = true;
  try {
    const { saved, left } = await vault.flush();
    if (saved && !left) toast(`보관 중이던 기록 ${saved}건을 볼트에 저장했습니다.`);
    else if (!quiet) toast(saved ? `${saved}건 저장, ${left}건은 이 기기에 남아 있습니다.` : `아직 저장하지 못했습니다. ${left}건이 이 기기에 남아 있습니다.`, { bad: true });
  } finally {
    flushing = false;
  }
}

// ---------- 알림과 대화상자 ----------

let toastTimer;
function toast(text, { bad = false, action, run: onAction } = {}) {
  const el = $('toast');
  el.innerHTML = String(html`<span>${text}</span>${action ? html`<button type="button">${action}</button>` : ''}`);
  el.className = bad ? 'is-bad' : '';
  el.hidden = false;
  el.querySelector('button')?.addEventListener('click', () => { el.hidden = true; Promise.resolve(onAction()).catch((err) => toast(err.message, { bad: true })); });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, bad || action ? 7000 : 3200);
}

/** 아래에서 올라오는 창. onSubmit이 false를 돌려주면 닫지 않는다. */
function sheet({ title, body, submit, onSubmit, onClick }) {
  return new Promise((resolve) => {
    const box = document.createElement('dialog');
    box.setAttribute('aria-label', title);
    box.innerHTML = String(html`<form method="dialog"><h2>${title}</h2>${body}<div class="actions">
      ${submit ? html`<button type="submit" class="primary">${submit}</button>` : ''}<button type="button" class="plain" data-close>닫기</button></div></form>`);
    let result = null;
    const form = box.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!onSubmit || form.dataset.busy) return;
      form.dataset.busy = '1';
      try {
        const out = await onSubmit(form);
        if (out !== false) { result = out; box.close(); }
      } catch (err) {
        toast(err.message, { bad: true });
      } finally { delete form.dataset.busy; }
    });
    box.addEventListener('click', (e) => {
      if (e.target === box || e.target.closest('[data-close]')) box.close();
      else if (e.target.closest('a[href^="#"]')) box.close();
      else if (onClick) { const out = onClick(e.target, form); if (out !== undefined) { result = out; box.close(); } }
    });
    box.addEventListener('close', () => { box.remove(); resolve(result); });
    document.body.append(box);
    box.showModal();
  });
}

function ask({ title, message, choices }) {
  return sheet({
    title,
    body: html`<p>${message}</p><div class="choices">${choices.map(([id, label], i) => html`<button type="button" class="${i ? '' : 'primary'}" data-choice="${id}">${label}</button>`)}</div>`,
    onClick: (t) => t.closest('[data-choice]')?.dataset.choice,
  });
}

// ---------- 연결 ----------

const storedToken = () => sessionStorage.getItem(KEYS.token) || localStorage.getItem(KEYS.token) || '';

async function connect({ token, repo, remember }) {
  const github = new GitHub({ repo: repo || DEFAULT_REPO, token });
  const { expires } = await github.check();
  localStorage.setItem(KEYS.repo, github.repo);
  sessionStorage.setItem(KEYS.token, github.token);
  if (remember) localStorage.setItem(KEYS.token, github.token); else localStorage.removeItem(KEYS.token);
  if (expires) localStorage.setItem(KEYS.expires, expires);
  vault.github = github;
  await reload();
}

// 이전 앱에서 비밀번호로 잠가 둔 토큰을 푼다
async function unlock(password) {
  const { salt, iv, ct } = JSON.parse(localStorage.getItem(KEYS.locked));
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: bytes(salt), iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let token;
  try {
    token = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv) }, key, bytes(ct)));
  } catch (_) {
    throw new Error('비밀번호가 맞지 않습니다.');
  }
  await connect({ token, repo: app.repo, remember: true });
}

/** 연결 정보와 볼트 사본을 이 기기에서 지운다. 아직 저장되지 않은 기록은 지우지 않는다. */
async function disconnect() {
  sessionStorage.removeItem(KEYS.token);
  [KEYS.token, KEYS.locked, KEYS.expires, KEYS.recent].forEach((k) => localStorage.removeItem(k));
  await indexCache.clear();
  vault.github = null;
  vault.problems.clear();
  await reload();
}

let loadedAt = 0;
async function reload() {
  loadedAt = Date.now();
  if (vault.github) {
    const cached = await indexCache.get(vault.github.repo);
    if (cached && app.link.state !== 'private') {
      app.link = { state: 'private', message: '' };
      vault.setIndex(cached.index);
    }
    try {
      const file = await vault.github.meta(INDEX_PATH);
      if (!file) throw new Error('볼트에서 노트 목록을 찾지 못했습니다. 저장소 이름을 확인해 주세요.');
      app.link = { state: 'private', message: '' };
      if (!cached || cached.sha !== file.sha || !vault.notes.size) {
        const index = JSON.parse(base64ToText(await vault.github.content(file)));
        vault.setIndex(index);
        await indexCache.set(vault.github.repo, { sha: file.sha, index });
      } else schedule();
      flush({ quiet: true });
      return;
    } catch (err) {
      if (cached) {
        toast(`${err.message} 마지막으로 받은 노트를 보여 드립니다.`, { bad: true });
        schedule();
        return;
      }
      app.link = { state: 'public', message: err.message };
    }
  }
  const failed = vault.github ? app.link.message : '';
  try {
    const res = await fetch(`${PUBLIC_DATA}/vault-index.json`);
    if (!res.ok) throw new Error();
    app.link = { state: 'public', message: failed };
    vault.setIndex(await res.json());
  } catch (_) {
    app.link = { state: 'none', message: failed || '노트 목록을 불러오지 못했습니다. 기록은 이 기기에 보관됩니다.' };
    vault.setIndex({ notes: [] });
  }
}

async function loadMarket() {
  if (app.market && Date.now() - app.market.at < 600000) return app.market;
  app.market = { ...(app.market || {}), at: Date.now(), loading: true };
  app.market = { ...(await invest.loadMarket(`${PUBLIC_DATA}/jmos-backtest.json`)), at: Date.now() };
  schedule();
  return app.market;
}

// ---------- 모양 ----------

const darkSystem = matchMedia('(prefers-color-scheme: dark)');
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
let engine = null;

function theme(value) {
  if (value !== undefined) { if (value) localStorage.setItem(KEYS.theme, value); else localStorage.removeItem(KEYS.theme); }
  const saved = localStorage.getItem(KEYS.theme);
  const chosen = ['light', 'dark'].includes(saved) ? saved : '';
  const actual = chosen || (darkSystem.matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = actual;
  document.querySelector('meta[name=theme-color]').content = actual === 'dark' ? '#111016' : '#ffffff';
  if (value !== undefined || engine) background();
  return chosen;
}

/** 움직이는 배경. 기본은 켜짐이고, 기기에서 '동작 줄이기'를 켰으면 멈춘다. */
function motion(on) {
  if (on !== undefined) { localStorage.setItem(KEYS.motion, on ? 'on' : 'off'); background(); }
  return localStorage.getItem(KEYS.motion) !== 'off';
}

async function background() {
  engine?.destroy();
  engine = null;
  document.querySelectorAll('#tl-gl-canvas, #tl-white-canvas').forEach((c) => c.remove());
  if (!motion() || lessMotion.matches) return;
  if (!window.TruthlineBgEngine) {
    await new Promise((done) => {
      const script = document.createElement('script');
      script.src = './theme/nebula-engine.js';
      script.onload = done;
      script.onerror = done;
      document.head.append(script);
    });
  }
  try {
    if (window.TruthlineBgEngine && !engine) engine = new window.TruthlineBgEngine({ theme: document.documentElement.dataset.theme });
  } catch (_) { /* 배경이 없어도 앱은 그대로 쓸 수 있다 */ }
}

// ---------- 시작 ----------

$('tabs').innerHTML = String(html`${TABS.map(([id, label, name]) => html`<a href="#${id}" data-tab="${id}">${icon(name)}<span>${label}</span></a>`)}`);
theme();
darkSystem.addEventListener('change', () => theme());
lessMotion.addEventListener('change', background);
addEventListener('hashchange', () => draw(true));
addEventListener('online', () => flush({ quiet: true }));
addEventListener('storage', (e) => { if (e.key === 'jmos_vault_sync_queue_v1') schedule(); });
let shownDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (shownDay !== today()) { shownDay = today(); schedule(); }
  if (Date.now() - loadedAt > 300000) reload(); else flush({ quiet: true });
});

if (cleanToken(storedToken())) vault.github = new GitHub({ repo: app.repo, token: storedToken() });
draw(true);
background();
await reload();
// 쓰는 화면은 저절로 다시 그리지 않으므로, 노트 목록이 온 뒤 한 번만 새로 그린다
if (current.name === 'record' && !main.contains(document.activeElement)) draw(false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
