import * as fm from '../core/frontmatter.js';
import { HABITS, JOURNAL, KINDS, LONG_READ, THANKS, WEEKLY, appendTo, boxNames, buildLink, buildRecord, calendarLink, dailyPath, findReference, nightOf, parseWhen, readClipping, readWeekly, referenceEntry, saveDaily, saveWeekly, splitLink, suggestKind, weekDue, weeklyPath } from '../core/records.js';
import { addDays, baseName, bytesToBase64, clock, isoWeek, koreanDate, titleFrom, today, withRo } from '../core/util.js';
import { field, html, list, noteHref, noteRow, options } from '../html.js';
import { shrink } from '../images.js';

// 저장하기 전까지 쓴 글을 이 기기에 남겨 둔다. 화면을 옮기거나 닫아도 이어서 쓸 수 있다.
const DRAFT = 'jmos_inbox_draft_v1';
function draft() {
  try { return JSON.parse(localStorage.getItem(DRAFT) || '{}') || {}; } catch (_) { return {}; }
}
function keep(patch) {
  try { localStorage.setItem(DRAFT, JSON.stringify({ ...draft(), ...patch })); } catch (_) { /* 입력칸에는 남아 있다 */ }
}
// 칸이 나뉘어 있던 때 쓰다 만 링크·책 메모를 한 칸으로 모은다
const OLD = ['url', 'linkTitle', 'linkNote', 'linkBody', 'refPoint', 'refThought'];
{
  const d = draft();
  const found = OLD.map((k) => String(d[k] || '').trim()).filter(Boolean);
  if (found.length) keep({ text: [String(d.text || '').trim(), ...found].filter(Boolean).join('\n\n'), ...Object.fromEntries(OLD.map((k) => [k, ''])) });
}

// ---------- 한 칸에 담기: 글, 링크, 사진, MD 파일 ----------

let photos = []; // { file, url }
let files = []; // MD 파일
let last = null;
let journalDay = '';
const ARTICLE = '웹 글';
const isPhoto = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic)$/i.test(f.name);
const isText = (f) => /\.(md|markdown|txt)$/i.test(f.name);
const kindLabel = (k) => KINDS[k]?.label || k;

function reading() {
  const d = draft();
  const text = d.text || '';
  const link = splitLink(text);
  const source = (d.refSource || '').trim();
  const auto = source ? '참고' : link && link.rest.length >= LONG_READ && !photos.length ? ARTICLE : suggestKind(text);
  const kind = KINDS[d.kind] || d.kind === ARTICLE ? d.kind : auto;
  const when = ['할일', '일정'].includes(kind) ? parseWhen(text) : { date: '', time: '' };
  return { text, kind, link, source, date: d.date || when.date, time: d.time || when.time, box: d.box || '' };
}

function preview() {
  const r = reading();
  const parts = [];
  if (r.text.trim() || photos.length) {
    const what = r.kind === ARTICLE ? '웹 글 원본' : r.kind === '메모' && r.link ? '링크 메모' : kindLabel(r.kind);
    parts.push(`${withRo(what)} 저장${r.date ? ` · ${koreanDate(r.date)}${r.time ? ` ${r.time}` : ''}` : ''}${photos.length ? ` · 사진 ${photos.length}장` : ''}`);
  }
  if (files.length) parts.push(`파일 ${files.length}개는 클리핑 원본으로 보관`);
  return parts.join(' / ');
}

export function memoForm(app) {
  const d = draft();
  const sources = d.refSource || photos.length ? [...new Set(app.vault.list((n) => n.folder === '6. Resources/References').map((n) => String(n.props.source || n.name)))].slice(0, 80) : [];
  const chosen = d.kind || d.date || d.time || d.box || d.refSource;
  return html`<form data-act="save" data-kept class="catch ${photos.length || files.length ? 'has-files' : ''}">
        <label class="sr" for="memo">기록 내용</label>
        <textarea id="memo" name="text" rows="3" placeholder="떠오른 것, 할 일, 링크를 그대로 적으세요">${d.text || ''}</textarea>
        ${photos.length ? html`<ul class="thumbs">${photos.map((p, i) => html`<li><img src="${p.url}" alt="${p.file.name}"><button type="button" class="plain" data-act="dropPhoto" data-arg="${i}">빼기</button></li>`)}</ul>` : ''}
        ${files.length ? html`<ul class="list">${files.map((f, i) => html`<li class="row"><span class="row__title">${f.name}</span><button type="button" class="plain" data-act="dropFile" data-arg="${i}">빼기</button></li>`)}</ul>` : ''}
        <div class="catch__more"><p class="hint" id="preview" aria-live="polite">${preview()}</p>
        <details id="detail" ${chosen ? html`open` : ''}><summary>종류, 날짜, 출처 바꾸기</summary><div class="grid">
          ${field('종류', html`<select name="kind">${options([['', '자동 추천'], ...Object.keys(KINDS).map((k) => [k, kindLabel(k)]), [ARTICLE, '웹 글 원본']], d.kind || '')}</select>`)}
          ${field('박스', html`<select name="box">${options([['', '없음'], ...boxNames(app.vault).map((b) => [b, b])], d.box || '')}</select>`)}
          ${field('날짜', html`<input type="date" name="date" value="${d.date || ''}">`)}
          ${field('시각', html`<input type="time" name="time" value="${d.time || ''}">`)}</div>
          ${field('책이나 영상 제목', html`<input name="refSource" value="${d.refSource || ''}" list="sources" autocomplete="off">`, '적으면 그 제목의 참고 노트에 이어 적습니다.')}
          <datalist id="sources">${sources.map((s) => html`<option value="${s}"></option>`)}</datalist></details></div>
        <div class="catch__bar"><label class="button plain">사진·파일<input type="file" id="pick" accept="image/*,.md,.markdown,.txt" multiple data-act="pick" class="sr"></label><span class="hint catch__tip">끌어다 놓거나 붙여 넣어도 됩니다</span><button type="submit" class="primary">저장</button></div>
      </form>${last && Date.now() - last.when < 120000 ? html`<p class="notice saved">${last.text} <a href="${noteHref(last.path)}">열기</a>${last.calendar ? html` · <a href="${last.calendar}" target="_blank" rel="noopener noreferrer">구글 캘린더에 추가</a>` : ''}</p>` : ''}`;
}

/** 최근에 적은 것 */
export function recent(app) {
  const notes = app.vault.list((n) => String(n.props.source || '').startsWith('J·MOS') || n.top === '0. Inbox')
    .sort((a, b) => String(b.props.captured || b.ctime).localeCompare(String(a.props.captured || a.ctime))).slice(0, 5);
  return notes.length ? html`<section class="block"><details id="recent"><summary>최근 기록</summary>${list(notes.map((n) => noteRow(n, String(n.props.captured || n.ctime || '').slice(5, 10).replace('-', '/'))), '')}</details></section>` : '';
}

/** 고르거나 끌어 놓거나 붙여 넣은 파일을 입력칸에 담는다. 저장을 눌러야 올라간다. */
function take(app, list) {
  const no = [];
  for (const file of list) {
    if (isPhoto(file)) photos.push({ file, url: URL.createObjectURL(file) });
    else if (isText(file)) files.push(file);
    else no.push(file.name);
  }
  app.redraw();
  if (no.length) app.toast(`사진과 MD·TXT 파일만 담을 수 있습니다: ${no.join(', ')}`, { bad: true });
}

/** 끌어 놓은 것. 파일이 아니면 주소나 글을 입력칸 끝에 붙인다. */
export function dropped(app, data) {
  if (data.files.length) { take(app, data.files); return; }
  const text = (data.getData('text/uri-list').split(/\r?\n/).find((l) => l && !l.startsWith('#')) || data.getData('text/plain')).trim();
  if (!text) return;
  keep({ text: [String(draft().text || '').trimEnd(), text].filter(Boolean).join('\n') });
  app.redraw();
}

// ---------- 저널과 주간 회고 ----------

export const still = true; // 쓰는 중에는 저절로 다시 그리지 않는다
export const tab = 'today';
export const hasPage = (arg) => Object.hasOwn(PAGES, arg);
export const render = (app, arg) => ({ back: true, ...PAGES[arg](app) });

const area = (name, label, value, rows = 3, hint = '') => field(label, html`<textarea name="${name}" rows="${rows}">${value || ''}</textarea>`, hint);

const PAGES = {
  journal(app) {
    const date = journalDay || today();
    const saved = app.vault.get(dailyPath(date))?.props || {};
    const d = draft().journal?.day === date ? draft().journal.fields : {};
    const value = (k) => d[k] ?? saved[k] ?? '';
    return {
      title: '저널', lead: koreanDate(date),
      body: html`<form data-act="saveJournal" class="stack">
        ${field('날짜', html`<input type="date" value="${date}" max="${today()}" data-act="journalDay">`)}
        ${JOURNAL.map(([k, label]) => area(k, label, value(k), 2))}
        <fieldset class="toggles"><legend>습관</legend>${HABITS.map(([k, label]) => html`<label class="toggle"><input type="checkbox" name="${k}" ${value(k) === true ? html`checked` : ''}><span>${label}</span></label>`)}</fieldset>
        ${field('에너지', html`<select name="energy">${options([['', '고르지 않음'], ...[1, 2, 3, 4, 5].map((n) => [String(n), `${n}`])], String(value('energy')))}</select>`, '1은 낮음, 5는 높음')}
        <button type="submit" class="primary">저장</button></form>
        <p class="week"><a href="#record/weekly">주간 회고 쓰기</a></p>`,
    };
  },
  thanks(app) {
    const date = nightOf();
    const words = { ...app.vault.get(dailyPath(date))?.props, ...(draft().thanks?.day === date ? draft().thanks.words : {}) };
    return {
      title: '오늘의 감사', lead: koreanDate(date),
      body: html`<form data-act="saveThanks" data-arg="${date}" class="stack">
        ${THANKS.map(([k, who]) => area(k, who, words[k] ?? '', 2))}
        <p class="hint">칸을 누르고 키보드의 마이크로 말해도 됩니다.</p>
        <button type="submit" class="primary">저장</button></form>`,
    };
  },
  weekly(app) {
    const week = weekDue() || isoWeek(today());
    const other = isoWeek(addDays(today(), -7));
    const chosen = draft().weekly?.week === other ? other : week;
    const answers = { ...readWeekly(app.vault.get(weeklyPath(chosen))?.body), ...(draft().weekly?.week === chosen ? draft().weekly.answers : {}) };
    return {
      title: '주간 회고', lead: `${chosen.slice(0, 4)}년 ${Number(chosen.slice(6))}주`,
      body: html`<form data-act="saveWeek" data-arg="${chosen}" class="stack">
        ${other !== week ? html`<button type="button" class="plain" data-act="otherWeek" data-arg="${chosen === other ? week : other}">${chosen === other ? '이번 주 쓰기' : '지난주 쓰기'}</button>` : ''}
        ${WEEKLY.map(([k, q]) => area(k, q, answers[k], 2))}
        <button type="submit" class="primary">저장</button></form>`,
    };
  },
};

export function input(app, el) {
  const { name, value } = el;
  const form = el.closest('form');
  if (!form || !name) return;
  if (form.dataset.act === 'saveJournal') {
    const date = journalDay || today();
    const old = draft().journal?.day === date ? draft().journal.fields : {};
    keep({ journal: { day: date, fields: { ...old, [name]: el.type === 'checkbox' ? el.checked : name === 'energy' ? Number(value) || '' : value.trim() } } });
  } else if (form.dataset.act === 'saveThanks') {
    const day = form.dataset.arg;
    keep({ thanks: { day, words: { ...(draft().thanks?.day === day ? draft().thanks.words : {}), [name]: value } } });
  } else if (form.dataset.act === 'saveWeek') {
    const week = form.dataset.arg;
    keep({ weekly: { week, answers: { ...(draft().weekly?.week === week ? draft().weekly.answers : {}), [name]: value } } });
  } else {
    keep({ [name]: value });
    const line = form.querySelector('#preview');
    if (line) line.textContent = preview();
  }
}

const clear = (...keys) => keep(Object.fromEntries(keys.map((k) => [k, ''])));
const placeOf = (r) => (r.state === 'saved' ? '저장했습니다' : '이 기기에 보관했습니다');

/** 저장이 끝나면(또는 이 기기에 안전하게 보관되면) 입력칸을 비우고 오늘 화면으로 간다 */
async function finish(app, promise, keys, extra = {}) {
  const result = await app.save(promise, null);
  clear(...keys);
  last = { path: result.path, text: `${placeOf(result)}: ${baseName(result.path)}`, when: Date.now(), ...extra };
  if (['', 'today'].includes(location.hash.slice(1))) app.redraw(); else app.go('#today');
}

/** MD 파일을 하나씩 보관한다. 실패한 파일은 입력칸에 남긴다. */
async function saveFiles(app) {
  const failed = [];
  for (const file of [...files]) {
    try {
      const rec = await readClipping(file);
      const old = app.vault.get(rec.path);
      const same = old && !old.truncated && old.body.trim() === fm.parse(rec.raw).body.trim();
      const result = same ? { state: 'saved', path: rec.path } : await app.save(app.vault.create(rec.path, rec.raw, `feat(clippings): upload ${file.name} via J·MOS`), null);
      files.splice(files.indexOf(file), 1);
      last = { path: result.path, text: `${same ? '이미 있는 글입니다' : placeOf(result)}: ${baseName(result.path)}`, when: Date.now() };
    } catch (err) { failed.push(`${file.name}: ${err.message}`); }
  }
  return failed;
}

const addEntry = (raw, entry) => fm.editBody(fm.patch(raw, { updated: today() }), (body) => appendTo(body, '## 메모', entry));

/** 사진과 글을 한 커밋으로 올린다. 출처가 있으면 그 참고 노트에 이어 적는다. */
async function savePhotos(app, r, target) {
  const { vault } = app;
  app.toast('사진을 저장하는 중입니다.');
  const encoded = [];
  for (const p of photos) encoded.push(bytesToBase64(await shrink(p.file)));
  const stamp = `${today().replace(/-/g, '')}-${clock().slice(0, 5).replace(':', '')}`;
  const folder = '6. Resources/References/attachments';
  let path = '';
  await vault.commit(`docs(${r.source ? 'reference' : 'inbox'}): ${r.source || '사진'} 기록 via J·MOS`, async (read, meta) => {
    const names = [];
    for (let i = 1; names.length < encoded.length; i += 1) if (!(await meta(`${folder}/${stamp}-${i}.jpg`))) names.push(`${stamp}-${i}.jpg`);
    const images = names.map((n, i) => ({ path: `${folder}/${n}`, base64: encoded[i] }));
    const entry = referenceEntry({ thought: r.text, images: names });
    const old = target && await read(target.path);
    if (old) { path = target.path; return [...images, { path, text: addEntry(old.text, entry) }]; }
    const rec = r.source ? buildRecord({ ...r, kind: '참고', title: r.source, text: entry })
      : buildRecord({ ...r, title: r.text.trim() ? titleFrom(r.text) : `사진 ${stamp}`, text: [r.text.trim(), ...names.map((n) => `![[${n}]]`)].filter(Boolean).join('\n\n') });
    path = await vault.freePath(rec.path, meta);
    return [...images, { path, text: rec.raw }];
  });
  photos.forEach((p) => URL.revokeObjectURL(p.url));
  photos = [];
  return { state: 'saved', path };
}

const MEMO = ['text', 'kind', 'date', 'time', 'box', 'refSource'];

export const actions = {
  pick(app, el) { const picked = [...el.files]; el.value = ''; take(app, picked); },
  dropFile(app, el) { files.splice(Number(el.dataset.arg), 1); app.redraw(); },
  dropPhoto(app, el) {
    const [gone] = photos.splice(Number(el.dataset.arg), 1);
    URL.revokeObjectURL(gone.url);
    app.redraw();
  },
  async save(app, form) {
    const r = reading();
    const { vault } = app;
    const memo = Boolean(r.text.trim() || photos.length);
    if (!memo && !files.length) { form.elements.text.focus(); throw new Error('적거나 담은 것이 없습니다.'); }
    // 하나라도 저장하기 전에 막힐 일을 먼저 확인한다
    if (memo && r.kind === '일정' && !r.date) { form.querySelector('details').open = true; form.elements.date.focus(); throw new Error('일정은 날짜가 필요합니다.'); }
    if (memo && r.kind === ARTICLE && (!r.link?.rest || photos.length)) throw new Error('웹 글은 첫 줄에 주소, 그 아래에 본문을 넣어 주세요. 사진은 따로 저장해 주세요.');
    const target = memo && r.source ? findReference(vault, r.source) : null;
    if (photos.length && !app.connected) throw new Error('사진은 볼트에 연결한 뒤 저장할 수 있습니다. 적은 글은 남아 있습니다.');
    if (photos.length && target && vault.queue.get(target.path)) throw new Error(`'${target.name}'에 아직 볼트에 저장되지 않은 수정이 있습니다. 먼저 저장을 마쳐 주세요.`);

    const failed = await saveFiles(app);
    if (memo) {
      const message = `feat(inbox): ${r.kind} 기록 via J·MOS`;
      const create = (rec) => vault.create(rec.path, rec.raw, message);
      const calendar = r.kind === '일정' ? calendarLink({ title: titleFrom(r.text), date: r.date, time: r.time }) : '';
      let job;
      if (photos.length) job = savePhotos(app, r, target);
      else if (r.source) {
        const entry = referenceEntry({ thought: r.text });
        job = target ? vault.rewrite(target.path, (raw) => addEntry(raw, entry)) : create(buildRecord({ ...r, kind: '참고', title: r.source, text: entry }));
      } else if (r.kind === ARTICLE) job = create(buildLink({ url: r.link.url, body: r.link.rest }));
      else if (r.kind === '메모' && r.link) job = create(buildLink({ url: r.link.url, note: r.link.rest }));
      else job = create(buildRecord(r));
      await finish(app, job, MEMO, { calendar });
    } else app.redraw();
    if (failed.length) throw new Error(failed.join(' / '));
  },
  journalDay(app, el) { journalDay = el.value > today() ? '' : el.value; app.redraw(); },
  async saveJournal(app) {
    const date = journalDay || today();
    const fields = draft().journal?.day === date ? draft().journal.fields : {};
    if (!Object.keys(fields).length) throw new Error('바뀐 내용이 없습니다.');
    await finish(app, saveDaily(app.vault, date, fields), ['journal']);
  },
  otherWeek(app, el) { keep({ weekly: { week: el.dataset.arg, answers: {} } }); app.redraw(); },
  async saveThanks(app, form) {
    const date = form.dataset.arg;
    const words = Object.fromEntries(THANKS.map(([k]) => [k, form.elements[k].value.trim()]));
    const before = app.vault.get(dailyPath(date))?.props || {};
    if (!THANKS.some(([k]) => before[k]) && !Object.values(words).some(Boolean)) throw new Error('한마디라도 적어 주세요.');
    await finish(app, saveDaily(app.vault, date, words), ['thanks']);
  },
  async saveWeek(app, form) {
    const week = form.dataset.arg;
    const answers = Object.fromEntries(WEEKLY.map(([k]) => [k, form.elements[k].value]));
    if (!Object.values(answers).some((v) => v.trim())) throw new Error('한 가지 이상 적어 주세요.');
    await finish(app, saveWeekly(app.vault, week, answers), ['weekly']);
  },
};
