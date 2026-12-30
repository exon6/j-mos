import * as fm from '../core/frontmatter.js';
import { HABITS, JOURNAL, KINDS, WEEKLY, appendTo, boxNames, buildLink, buildRecord, calendarLink, dailyPath, findReference, parseWhen, readClipping, readWeekly, referenceEntry, saveDaily, saveWeekly, suggestKind, weekDue, weeklyPath } from '../core/records.js';
import { addDays, baseName, bytesToBase64, clock, isoWeek, koreanDate, titleFrom, today, withRo } from '../core/util.js';
import { field, html, list, noteHref, noteRow, options, row, section } from '../html.js';
import { shrink } from '../images.js';

export const still = true; // 쓰는 중에는 저절로 다시 그리지 않는다

// 저장하기 전까지 쓴 글을 이 기기에 남겨 둔다. 화면을 옮기거나 닫아도 이어서 쓸 수 있다.
const DRAFT = 'jmos_inbox_draft_v1';
function draft() {
  try { return JSON.parse(localStorage.getItem(DRAFT) || '{}') || {}; } catch (_) { return {}; }
}
function keep(patch) {
  try { localStorage.setItem(DRAFT, JSON.stringify({ ...draft(), ...patch })); } catch (_) { /* 입력칸에는 남아 있다 */ }
}

let photos = [];
let last = null;
let journalDay = '';
const kindLabel = (k) => KINDS[k]?.label || k;

function reading() {
  const d = draft();
  const text = d.text || '';
  const kind = KINDS[d.kind] ? d.kind : suggestKind(text);
  const when = ['할일', '일정'].includes(kind) ? parseWhen(text) : { date: '', time: '' };
  return { text, kind, date: d.date || when.date, time: d.time || when.time, box: d.box || '' };
}

function preview() {
  const r = reading();
  if (!r.text.trim()) return '적으면 종류와 날짜를 추천합니다.';
  return `${withRo(kindLabel(r.kind))} 저장${r.date ? ` · ${koreanDate(r.date)}${r.time ? ` ${r.time}` : ''}` : ''}`;
}

/** 적는 칸. 오늘 화면과 기록 화면이 같은 초안을 쓴다. */
export function memoForm(app, { rows = 5, compact = false } = {}) {
  const d = draft();
  return html`<form data-act="save" data-kept class="stack ${compact ? 'quick' : ''}">
        <label class="sr" for="memo">기록 내용</label>
        <textarea id="memo" name="text" rows="${rows}" placeholder="떠오른 것, 할 일, 약속을 그대로 적으세요">${d.text || ''}</textarea>
        <p class="hint" id="preview" aria-live="polite">${preview()}</p>
        <details id="detail" ${d.kind || d.date || d.time || d.box ? html`open` : ''}><summary>종류와 날짜 바꾸기</summary><div class="grid">
          ${field('종류', html`<select name="kind">${options([['', '자동 추천'], ...Object.keys(KINDS).map((k) => [k, kindLabel(k)])], d.kind || '')}</select>`)}
          ${field('박스', html`<select name="box">${options([['', '없음'], ...boxNames(app.vault).map((b) => [b, b])], d.box || '')}</select>`)}
          ${field('날짜', html`<input type="date" name="date" value="${d.date || ''}">`)}
          ${field('시각', html`<input type="time" name="time" value="${d.time || ''}">`)}</div></details>
        <button type="submit" class="primary">저장</button>
      </form>${savedNote()}`;
}

/** 방금 저장한 기록. 저장한 화면에서 2분 동안만 보인다. */
const savedNote = () => (last && last.at === screenNow() && Date.now() - last.when < 120000 ? html`<p class="notice saved">${last.text} <a href="${noteHref(last.path)}">열기</a>${last.calendar ? html` · <a href="${last.calendar}" target="_blank" rel="noopener noreferrer">구글 캘린더에 추가</a>` : ''}</p>` : '');
const screenNow = () => (['', 'today'].includes(location.hash.slice(1)) ? 'today' : 'record');

export function render(app, arg) {
  const page = PAGES[arg];
  if (page) return { back: true, ...page(app) };
  const recent = app.vault.list((n) => String(n.props.source || '').startsWith('J·MOS') || n.top === '0. Inbox')
    .sort((a, b) => String(b.props.captured || b.ctime).localeCompare(String(a.props.captured || a.ctime))).slice(0, 5);
  return {
    title: '기록', wide: true,
    body: html`<div class="cols"><div>${memoForm(app)}</div><div>
      ${section('다른 방법', list([
        row({ title: '사진·책 메모', href: '#record/photo' }), row({ title: '링크와 웹 글', href: '#record/link' }),
        row({ title: '오늘 저널', href: '#record/journal' }), row({ title: '주간 회고', href: '#record/weekly' }), row({ title: 'MD 파일 올리기', href: '#record/file' }),
      ], ''))}
      ${section('최근 기록', list(recent.map((n) => noteRow(n, String(n.props.captured || n.ctime || '').slice(5, 10).replace('-', '/'))), '아직 기록이 없습니다.'))}</div></div>`,
  };
}

const area = (name, label, value, rows = 3, hint = '') => field(label, html`<textarea name="${name}" rows="${rows}">${value || ''}</textarea>`, hint);

const PAGES = {
  photo(app) {
    const d = draft();
    const sources = [...new Set(app.vault.list((n) => n.folder === '6. Resources/References').map((n) => String(n.props.source || n.name)))].slice(0, 80);
    return {
      title: '사진·책 메모',
      body: html`<form data-act="savePhoto" class="stack">
        <label class="drop">사진 고르기<input type="file" accept="image/*" multiple data-act="pickPhotos" class="sr"></label>
        ${photos.length ? html`<ul class="thumbs">${photos.map((p, i) => html`<li><img src="${p.url}" alt="${p.file.name}"><button type="button" data-act="dropPhoto" data-arg="${i}">빼기</button></li>`)}</ul>` : ''}
        ${field('출처', html`<input name="refSource" value="${d.refSource || ''}" list="sources" placeholder="책, 영상, 글 제목">`, '같은 출처가 있으면 그 노트에 이어 적습니다.')}
        <datalist id="sources">${sources.map((s) => html`<option value="${s}"></option>`)}</datalist>
        ${area('refPoint', '인상 깊은 내용', d.refPoint)}${area('refThought', '내 생각', d.refThought)}
        <button type="submit" class="primary">저장</button></form>`,
    };
  },
  link() {
    const d = draft();
    return {
      title: '링크와 웹 글',
      body: html`<form data-act="saveLink" class="stack">
        ${field('주소', html`<input name="url" type="url" inputmode="url" value="${d.url || ''}" placeholder="https://" required>`)}
        ${field('제목', html`<input name="linkTitle" value="${d.linkTitle || ''}">`, '비워 두면 메모나 주소로 정합니다.')}
        ${area('linkNote', '내 메모', d.linkNote, 2)}
        ${area('linkBody', '글 본문', d.linkBody, 6, '본문을 붙여 넣으면 원본 클리핑으로 보관합니다.')}
        <button type="submit" class="primary">저장</button></form>`,
    };
  },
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
  file: () => ({
    title: 'MD 파일 올리기',
    body: html`<div class="stack"><p>웹 클리퍼로 받은 MD 파일을 클리핑 원본으로 보관합니다. 내용은 바꾸지 않습니다.</p>
      <label class="drop">파일 고르기<input type="file" accept=".md,.markdown,.txt" multiple data-act="upload" class="sr"></label></div>`,
  }),
};

export function input(app, el) {
  const { name, value } = el;
  const form = el.closest('form');
  if (!form || !name) return;
  if (form.dataset.act === 'saveJournal') {
    const date = journalDay || today();
    const old = draft().journal?.day === date ? draft().journal.fields : {};
    keep({ journal: { day: date, fields: { ...old, [name]: el.type === 'checkbox' ? el.checked : name === 'energy' ? Number(value) || '' : value.trim() } } });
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

/** 저장이 끝나면(또는 이 기기에 안전하게 보관되면) 입력칸을 비운다 */
async function finish(app, promise, keys, extra = {}) {
  const result = await app.save(promise, null);
  clear(...keys);
  last = { path: result.path, text: `${placeOf(result)}: ${baseName(result.path)}`, at: screenNow(), when: Date.now(), ...extra };
  if (['', 'today', 'record'].includes(location.hash.slice(1))) app.redraw(); else app.go('#record');
}

export const actions = {
  async save(app, form) {
    const r = reading();
    if (!r.text.trim()) { form.elements.text.focus(); throw new Error('내용을 적어 주세요.'); }
    if (r.kind === '일정' && !r.date) { form.querySelector('details').open = true; form.elements.date.focus(); throw new Error('일정은 날짜가 필요합니다.'); }
    const rec = buildRecord(r);
    const calendar = r.kind === '일정' ? calendarLink({ title: titleFrom(r.text), date: r.date, time: r.time }) : '';
    await finish(app, app.vault.create(rec.path, rec.raw, `feat(inbox): ${r.kind} 기록 via J·MOS`), ['text', 'kind', 'date', 'time', 'box'], { calendar });
  },
  async saveLink(app) {
    const d = draft();
    const url = (d.url || '').trim();
    if (!/^https?:\/\/\S+$/i.test(url)) throw new Error('http로 시작하는 주소를 넣어 주세요.');
    const rec = buildLink({ url, title: (d.linkTitle || '').trim(), note: d.linkNote, body: d.linkBody });
    await finish(app, app.vault.create(rec.path, rec.raw), ['url', 'linkTitle', 'linkNote', 'linkBody']);
  },
  pickPhotos(app, el) {
    for (const file of el.files) if (/^image\//.test(file.type) || /\.(jpe?g|png|webp|gif|heic)$/i.test(file.name)) photos.push({ file, url: URL.createObjectURL(file) });
    app.redraw();
  },
  dropPhoto(app, el) {
    const [gone] = photos.splice(Number(el.dataset.arg), 1);
    URL.revokeObjectURL(gone.url);
    app.redraw();
  },
  async savePhoto(app) {
    const d = draft();
    const source = (d.refSource || '').trim();
    const point = d.refPoint || '';
    const thought = d.refThought || '';
    const keys = ['refSource', 'refPoint', 'refThought'];
    if (!photos.length && !point.trim() && !thought.trim()) throw new Error('사진이나 내용을 넣어 주세요.');
    if (!photos.length && !source) throw new Error('출처를 적어 주세요.');
    const { vault } = app;
    const target = findReference(vault, source);
    const addEntry = (raw, entry) => fm.editBody(fm.patch(raw, { updated: today() }), (body) => appendTo(body, '## 메모', entry));
    if (!photos.length) {
      const entry = referenceEntry({ point, thought });
      if (target) await finish(app, vault.rewrite(target.path, (raw) => addEntry(raw, entry)), keys);
      else { const rec = buildRecord({ kind: '참고', title: source, text: entry, source }); await finish(app, vault.create(rec.path, rec.raw), keys); }
      return;
    }
    if (!app.connected) throw new Error('사진은 볼트에 연결한 뒤 저장할 수 있습니다. 적은 내용은 남아 있습니다.');
    if (target && vault.queue.get(target.path)) throw new Error(`'${target.name}'에 아직 볼트에 저장되지 않은 수정이 있습니다. 먼저 저장을 마쳐 주세요.`);
    app.toast('사진을 저장하는 중입니다.');
    const encoded = [];
    for (const p of photos) encoded.push(bytesToBase64(await shrink(p.file)));
    const stamp = `${today().replace(/-/g, '')}-${clock().slice(0, 5).replace(':', '')}`;
    const folder = '6. Resources/References/attachments';
    let path = '';
    await vault.commit(`docs(reference): ${source || '사진'} 기록 via J·MOS`, async (read, meta) => {
      const used = new Set();
      for (let i = 1; used.size < encoded.length; i += 1) if (!(await meta(`${folder}/${stamp}-${i}.jpg`))) used.add(`${stamp}-${i}.jpg`);
      const names = [...used];
      const entry = referenceEntry({ point, thought, images: names });
      const images = names.map((n, i) => ({ path: `${folder}/${n}`, base64: encoded[i] }));
      const old = target && await read(target.path);
      if (old) { path = target.path; return [...images, { path, text: addEntry(old.text, entry) }]; }
      const rec = source ? buildRecord({ kind: '참고', title: source, text: entry, source }) : buildRecord({ kind: '메모', title: titleFrom(thought || point || `사진 ${stamp}`), text: entry });
      path = await vault.freePath(rec.path, meta);
      return [...images, { path, text: rec.raw }];
    });
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    photos = [];
    await finish(app, { state: 'saved', path }, keys);
  },
  journalDay(app, el) { journalDay = el.value > today() ? '' : el.value; app.redraw(); },
  async saveJournal(app) {
    const date = journalDay || today();
    const fields = draft().journal?.day === date ? draft().journal.fields : {};
    if (!Object.keys(fields).length) throw new Error('바뀐 내용이 없습니다.');
    await finish(app, saveDaily(app.vault, date, fields), ['journal']);
  },
  otherWeek(app, el) { keep({ weekly: { week: el.dataset.arg, answers: {} } }); app.redraw(); },
  async saveWeek(app, form) {
    const week = form.dataset.arg;
    const answers = Object.fromEntries(WEEKLY.map(([k]) => [k, form.elements[k].value]));
    if (!Object.values(answers).some((v) => v.trim())) throw new Error('한 가지 이상 적어 주세요.');
    await finish(app, saveWeekly(app.vault, week, answers), ['weekly']);
  },
  async upload(app, el) {
    const results = [];
    for (const file of el.files) {
      try {
        const rec = await readClipping(file);
        const same = app.vault.get(rec.path);
        if (same && !same.truncated && same.body.trim() === fm.parse(rec.raw).body.trim()) { results.push(`${file.name}: 이미 있음`); continue; }
        await app.save(app.vault.create(rec.path, rec.raw, `feat(clippings): upload ${file.name} via J·MOS`), null);
        results.push(`${file.name}: 보관함`);
      } catch (err) { results.push(`${file.name}: ${err.message}`); }
    }
    el.value = '';
    app.toast(results.join(' / '));
  },
};
