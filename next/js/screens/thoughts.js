import * as fm from '../core/frontmatter.js';
import { PARTS, STAGES, addToStructure, draftNote, garden, glimpse, growPrompt, inStage, isWriting, parseGrown, readThought, related, revisit, seenDays, sprout, structureNote, toggleWriting, topics, topicsOf, writeThought } from '../core/thoughts.js';
import { ageOf } from '../core/records.js';
import { baseName, day, today } from '../core/util.js';
import { isOriginal } from '../core/vault.js';
import { field, html, list, nameOf, noteHref, options, section } from '../html.js';
import { rendered } from '../markdown.js';

export const encode = (path) => path.split('/').map(encodeURIComponent).join('/');
export const thinkHref = (path) => `#think/${encode(path)}`;
const pathNow = () => location.hash.split('/').slice(1).map(decodeURIComponent).join('/');
const stageName = (n) => STAGES.find(([, , test]) => test(n))?.[1] || '';

/** 요약이 함께 보이는 목록 */
export const ideas = (notes, empty, meta = (n) => String(day(n.mtime)).slice(5).replace('-', '/')) => (notes.length
  ? html`<ul class="list">${notes.map((n) => html`<li><a class="row row--result" href="${noteHref(n.path)}"><span class="row__title">${nameOf(n)}</span><small>${meta(n)}</small>${glimpse(n) ? html`<span class="row__text">${glimpse(n)}</span>` : ''}</a></li>`)}</ul>` : html`<p class="empty">${empty}</p>`);

// ---------- 정리 화면의 곁칸 ----------

export const flow = (app) => {
  const all = garden(app.vault);
  return html`<ol class="flow">${STAGES.slice(0, 5).map(([id, label]) => html`<li><a href="#sort/all/${id}"><b>${inStage(all, id).length}</b><span>${label}</span></a></li>`)}</ol>`;
};

const skipped = new Set();
export function memory(app) {
  const note = revisit(garden(app.vault), skipped);
  if (!note) return '';
  const { claim, original } = readThought(note.body);
  const text = claim || note.props.summary || original;
  return section('다시 볼 생각', html`<article class="memory"><h3><a href="${noteHref(note.path)}">${nameOf(note)}</a></h3>${text ? html`<div class="prose">${rendered(text.slice(0, 400), app.vault, note)}</div>` : ''}<p class="hint">${seenDays(note) === null ? '아직 다시 본 적이 없습니다.' : `${seenDays(note)}일 동안 안 봤습니다.`}</p>
    <div class="actions"><button type="button" data-act="seen" data-arg="${note.path}">지금도 그렇다</button><a class="button" href="${thinkHref(note.path)}">고쳐 쓰기</a><button type="button" class="plain" data-act="skip" data-arg="${note.path}">다른 생각</button></div></article>`);
}

// ---------- 모아 보기 ----------

const view = { stage: '', topic: '', query: '', order: 'new' };
const ORDERS = { new: ['최근에 고친 순', (a, b) => String(b.mtime).localeCompare(String(a.mtime))], old: ['오래된 순', (a, b) => ageOf(b) - ageOf(a)], links: ['많이 이어진 순', null] };

function chosen(app) {
  const q = view.query.trim().toLowerCase();
  const notes = inStage(garden(app.vault), view.stage).filter((n) => (!view.topic || topicsOf(app.vault, n).includes(view.topic)) && (!q || `${n.name} ${n.props.summary || ''} ${n.body}`.toLowerCase().includes(q)));
  if (view.order !== 'links') return notes.sort(ORDERS[view.order][1]);
  const count = new Map(notes.map((n) => [n, app.vault.backlinks(n).length]));
  return notes.sort((a, b) => count.get(b) - count.get(a));
}
const chosenList = (app) => { const notes = chosen(app); return html`<p class="hint">${notes.length}건</p>${ideas(notes, '해당하는 노트가 없습니다.', (n) => (view.order === 'links' ? `${app.vault.backlinks(n).length}곳에서 가리킴` : [!view.stage && stageName(n), view.stage === 'raw' ? `${ageOf(n)}일째` : String(day(n.mtime)).slice(5).replace('-', '/')].filter(Boolean).join(' · ')))}`; };

export function browse(app, stage) {
  view.stage = STAGES.some(([id]) => id === stage) ? stage : '';
  const all = garden(app.vault);
  const found = topics(app.vault, inStage(all, view.stage)).slice(0, 12);
  if (view.topic && !found.some((t) => t.name === view.topic)) view.topic = '';
  return html`<div class="links picks">${[['', '전체'], ...STAGES].map(([id, label]) => html`<a class="button pick" href="#sort/all${id ? `/${id}` : ''}" ${id === view.stage ? html`aria-current="true"` : ''}>${label} ${id ? inStage(all, id).length : all.length}</a>`)}</div>
    <div class="grid">${found.length ? field('주제', html`<select data-act="topic">${options([['', '모든 주제'], ...found.map((t) => [t.name, `${t.name} (${t.notes.length})`])], view.topic)}</select>`) : ''}
      ${field('순서', html`<select data-act="order">${options(Object.entries(ORDERS).map(([k, [label]]) => [k, label]), view.order)}</select>`)}
      ${field('이 안에서 찾기', html`<input id="idea-q" type="search" value="${view.query}" autocomplete="off">`)}</div>
    <div id="ideas">${chosenList(app)}</div>`;
}
export function filterInput(app, el) {
  if (el.id !== 'idea-q') return;
  view.query = el.value;
  document.getElementById('ideas').innerHTML = String(chosenList(app));
}

// ---------- 글쓰기 ----------

export function writing(app) {
  const all = garden(app.vault);
  const maps = inStage(all, 'map');
  const groups = topics(app.vault, all.filter((n) => n.props.kind !== '구조'), 3).slice(0, 6);
  return html`<div class="cols"><div>
    ${section('묶을 만한 생각', html`<p>같은 주제로 모인 생각을 순서대로 엮으면 글의 목차가 됩니다.</p>
      ${groups.length ? html`<ul class="list">${groups.map((g) => html`<li><a class="row row--result" href="#weave/${encodeURIComponent(g.name)}"><span class="row__title">${g.name}</span><small>${g.notes.length}건</small><span class="row__text">${g.notes.slice(0, 3).map(nameOf).join(', ')}</span></a></li>`)}</ul>` : html`<p class="empty">세 건 넘게 모인 주제가 아직 없습니다.</p>`}
      <div class="actions"><a class="button" href="#weave">직접 골라 엮기</a></div>`)}</div>
    <div>${section('구조 노트', ideas(maps, '아직 없습니다. 생각을 엮으면 여기에 모입니다.'))}
    ${section('글감과 초안', ideas(inStage(all, 'write').filter((n) => n.props.kind !== '구조'), '아직 없습니다. 노트의 더보기에서 글감으로 표시할 수 있습니다.', (n) => (n.folder.endsWith('Drafts') ? '초안' : stageName(n))))}</div></div>`;
}

// ---------- 생각 다듬기 ----------

const DRAFT = 'jmos_think_draft_v1';
const readDraft = (path) => { try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); return d?.path === path ? d : null; } catch (_) { return null; } };
const keepDraft = () => { try { localStorage.setItem(DRAFT, JSON.stringify(work)); } catch (_) { /* 입력칸에는 남아 있다 */ } };
let work = null; // { path, opened, parts, summary, ripe, ai: [칸], restored }

export const think = {
  tab: 'sort', still: true, wide: true,
  render(app, path) {
    const note = app.vault.get(path);
    const top = { title: note ? nameOf(note) : baseName(path), lead: '생각 다듬기', back: true };
    if (work?.path !== path) return { ...top, body: html`<p class="empty" id="think-wait">최신 내용을 불러오는 중입니다.</p>` };
    const near = related(app.vault, note);
    const { original } = readThought(fm.split(work.opened.raw).body);
    return {
      ...top,
      body: html`${work.restored ? html`<p class="notice">쓰던 글을 이어서 엽니다. <button type="button" class="plain" data-act="discard">버리고 새로 열기</button></p>` : ''}
        <div class="cols"><form data-act="saveThought" class="stack">
          ${PARTS.map(([k, name,, hint], i) => field(name, html`<textarea id="part-${k}" name="${k}" rows="${i === 1 ? 6 : 3}" placeholder="${hint}">${work.parts[k]}</textarea>`))}
          ${field('한 줄 요약', html`<input id="think-summary" name="summary" value="${work.summary}">`, '목록에서 제목 아래에 보입니다.')}
          <label class="inline"><input type="checkbox" id="think-ripe" name="ripe" ${work.ripe ? html`checked` : ''}> 다듬은 생각으로 옮기기</label>
          <div class="actions stick"><button type="submit" class="primary">저장</button><button type="button" class="plain" data-act="back">나가기</button></div></form>
        <div>${section('원래 메모', html`${original ? html`<div class="prose original" id="original">${rendered(original, app.vault, note)}</div>` : html`<p class="empty">따로 남긴 원문이 없습니다.</p>`}<p class="hint">처음 적은 글은 저장해도 바뀌지 않습니다.</p>
            <div class="actions"><button type="button" data-act="split" data-arg="${path}">일부를 새 생각으로 떼기</button></div>`)}
          ${near.length ? section('이어질 만한 노트', html`<ul class="list">${near.map((x) => html`<li class="row"><a class="row__link" href="${noteHref(x.note.path)}"><span class="row__title">${nameOf(x.note)}<small class="under">${x.why}</small></span></a><button type="button" data-act="connect" data-arg="${x.note.name}">잇기</button></li>`)}</ul>`) : ''}
          ${section('AI와 함께 키우기', html`<div class="stack"><p>글을 복사해 쓰던 AI에 붙여 넣고, 답을 아래에 가져오면 네 칸에 나눠 담습니다.</p><div class="actions"><button type="button" data-act="copyGrow">AI에 물을 글 복사</button></div>
            ${field('AI 답 붙여넣기', html`<textarea id="grown" rows="3"></textarea>`)}</div>`)}</div></div>`,
    };
  },
  ready(app, main, entered) {
    const path = pathNow();
    if (!entered || work?.path === path && work.fresh) { if (work) delete work.fresh; return; }
    work = null;
    if (isOriginal(path)) { app.go(noteHref(path)); return; }
    openWork(app, path).catch((err) => { const el = document.getElementById('think-wait'); if (el) el.textContent = err.message; });
  },
  input(app, el) {
    if (!work) return;
    if (el.id === 'grown') {
      const found = parseGrown(el.value);
      if (!found) return;
      for (const [k, v] of Object.entries(found)) {
        // 이미 적은 글은 지우지 않고 아래에 붙인다
        work.parts[k] = work.parts[k] && !work.parts[k].includes(v) ? `${work.parts[k]}\n\n${v}` : work.parts[k] || v;
        document.getElementById(`part-${k}`).value = work.parts[k];
        if (!work.ai.includes(k)) work.ai.push(k);
      }
      el.value = '';
      app.toast(`${Object.keys(found).length}개 칸에 담았습니다. 읽어 보고 저장해 주세요.`);
    } else if (el.name === 'ripe') work.ripe = el.checked;
    else if (el.name === 'summary') work.summary = el.value;
    else if (el.name in work.parts) work.parts[el.name] = el.value;
    else return;
    keepDraft();
  },
};

async function openWork(app, path) {
  // 새로 열었을 때는 볼트가 준비될 때까지 기다린다
  for (let i = 0; app.link.state === 'loading' && i < 100; i += 1) await new Promise((r) => { setTimeout(r, 100); });
  const kept = readDraft(path);
  let next = kept && { ...kept, restored: true };
  if (!next) {
    const opened = await app.vault.open(path);
    const { claim, why, counter, next: more } = readThought(fm.split(opened.raw).body);
    const { props } = app.vault.get(path) || { props: {} };
    next = { path, opened, parts: { claim, why, counter, next: more }, summary: String(props.summary ?? ''), ripe: props.stage === '영구', ai: [] };
  }
  if (pathNow() !== path) return;
  if (!app.vault.get(path)) throw new Error('노트를 찾지 못했습니다. 옮겨졌거나 지워졌을 수 있습니다.');
  work = next;
  app.redraw();
}

think.actions = {
  async saveThought(app) {
    const { path, opened, parts, summary, ripe, ai } = work;
    const before = readThought(fm.split(opened.raw).body);
    const { props } = app.vault.get(path);
    const changes = Object.fromEntries(PARTS.map(([k]) => [k, parts[k]]).filter(([k, v]) => v.trim() !== before[k]));
    const patch = { ...(props.kind === '생각' && { stage: ripe ? '영구' : '임시' }), ...(summary.trim() !== String(props.summary ?? '') && { summary: summary.trim() }), reviewed: today(), updated: today() };
    let raw = fm.patch(opened.raw, patch);
    if (Object.keys(changes).length) raw = fm.editBody(raw, (body) => writeThought(body, changes, new Set(ai.filter((k) => k !== 'claim'))));
    const result = await app.vault.edit(path, raw, opened, `docs(thought): 다듬기 ${baseName(path)}`);
    localStorage.removeItem(DRAFT);
    work = null;
    app.go(noteHref(result.path));
    await app.save(result, ripe && props.stage !== '영구' ? '다듬은 생각으로 옮겼습니다.' : undefined);
  },
  async discard(app) { localStorage.removeItem(DRAFT); work = null; await openWork(app, pathNow()); },
  connect(app, el) {
    const box = document.getElementById('part-why');
    const link = `- [[${el.dataset.arg}]]: `;
    if (!box.value.includes(`[[${el.dataset.arg}]]`)) box.value = `${box.value.trimEnd()}${box.value.trim() ? '\n' : ''}${link}`;
    work.parts.why = box.value;
    keepDraft();
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
    app.toast('근거 칸에 이었습니다. 왜 이었는지 한 줄 적어 주세요.');
  },
  async copyGrow(app) {
    const note = app.vault.get(work.path);
    await navigator.clipboard.writeText(growPrompt(note, { ...work.parts, original: readThought(fm.split(work.opened.raw).body).original }, related(app.vault, note)));
    app.toast('복사했습니다. AI에 붙여 넣고 답을 가져오세요.');
  },
  split,
};

/** 고른 글을 새 생각으로 만든다. 원래 노트는 그대로다. */
export async function split(app, el) {
  const from = app.vault.get(el.dataset.arg);
  const picked = String(getSelection()).trim();
  const made = await app.sheet({
    title: '새 생각으로 떼기', submit: '만들기',
    body: html`${field('제목', html`<input name="title" required autocomplete="off">`, '주장 한 문장이면 나중에 찾기 쉽습니다.')}${field('떼어 낼 글', html`<textarea name="text" rows="7" required>${picked || readThought(from.body).original || from.body.trim()}</textarea>`, picked ? '' : '필요한 부분만 남기고 지워 주세요. 원래 노트는 바뀌지 않습니다.')}`,
    onSubmit(form) {
      const { path, raw } = sprout(from, form.elements.title.value.trim(), form.elements.text.value);
      return app.save(app.vault.create(path, raw, `feat(thought): ${from.name}에서 새 생각`), '새 생각을 만들었습니다.');
    },
  });
  return made;
}

// ---------- 엮기 ----------

let basket = []; // 고른 순서가 글의 순서다
let weaving = null; // { title, about, into }

export const weave = {
  tab: 'sort', wide: true,
  render(app, topic) {
    if (!weaving) weaving = { title: '', about: '', into: '' };
    const all = garden(app.vault).filter((n) => n.props.kind !== '구조' && !n.folder.endsWith('Drafts'));
    const first = topic ? all.filter((n) => topicsOf(app.vault, n).includes(topic)) : inStage(all, 'ripe');
    const rest = all.filter((n) => !first.includes(n));
    const maps = inStage(garden(app.vault), 'map');
    const pick = (n) => html`<li><label class="row weave__row"><input type="checkbox" id="w-${n.path}" data-act="choose" data-arg="${n.path}" ${basket.includes(n.path) ? html`checked` : ''}><span class="row__title">${nameOf(n)}<small class="under">${[stageName(n), glimpse(n).slice(0, 80)].filter(Boolean).join('. ')}</small></span><b class="num" data-order="${n.path}">${basket.indexOf(n.path) + 1 || ''}</b></label></li>`;
    return {
      title: '생각 엮기', lead: topic, back: true,
      body: html`<p>글에 나올 순서대로 고르세요. 숫자가 순서입니다.</p><form data-act="saveWeave"><div class="cols"><div>
          <ul class="list">${first.map(pick)}</ul>${rest.length ? html`<details id="weave-rest" ${first.length ? '' : html`open`}><summary>다른 노트 ${rest.length}건</summary><ul class="list">${rest.map(pick)}</ul></details>` : ''}</div>
        <div class="stack">${maps.length ? field('어디에 담을까', html`<select id="weave-into" name="into" data-act="into">${options([['', '새 구조 노트'], ...maps.map((n) => [n.path, `${nameOf(n)}에 더하기`])], weaving.into)}</select>`) : ''}
          ${weaving.into ? '' : html`${field('제목', html`<input id="weave-title" name="title" value="${weaving.title}" required autocomplete="off">`, `'${topic || '투자'}'처럼 넓은 말보다 글의 주제가 될 문장이 좋습니다.`)}${field('다루는 것', html`<textarea id="weave-about" name="about" rows="2">${weaving.about}</textarea>`)}`}
          <div class="actions"><button type="submit" class="primary">엮기</button></div></div></div></form>`,
    };
  },
  ready(app, main, entered) { if (entered) { basket = []; weaving = null; app.redraw(); } },
  input(app, el) { if (weaving && el.name in weaving) weaving[el.name] = el.value; },
  actions: {
    choose(app, el) {
      basket = el.checked ? [...basket, el.dataset.arg] : basket.filter((p) => p !== el.dataset.arg);
      document.querySelectorAll('[data-order]').forEach((b) => { b.textContent = basket.indexOf(b.dataset.order) + 1 || ''; });
    },
    into(app, el) { weaving.into = el.value; app.redraw(); },
    async saveWeave(app) {
      const { title, about, into } = weaving;
      if (basket.length < (into ? 1 : 2)) throw new Error(into ? '더할 노트를 골라 주세요.' : '노트를 둘 이상 골라 주세요.');
      const notes = await whole(app, basket.map((p) => app.vault.get(p)).filter(Boolean));
      const made = structureNote(title.trim(), about.trim(), notes);
      const result = await app.save(into ? app.vault.rewrite(into, (raw) => addToStructure(raw, notes), `docs(thought): ${baseName(into)}에 생각 더하기`) : app.vault.create(made.path, made.raw, `feat(thought): 구조 노트 ${title.trim()}`), into ? '더했습니다.' : '구조 노트를 만들었습니다.');
      app.go(noteHref(result.path));
    },
  },
};

/** 앞부분만 받은 노트는 전체를 받는다. 못 받으면 잘린 글로 만들지 않는다. */
async function whole(app, notes) {
  for (const n of notes) if (n.truncated) await app.vault.open(n.path);
  return notes.map((n) => app.vault.get(n.path));
}

export async function draft(app, el) {
  const [note] = await whole(app, [app.vault.get(el.dataset.arg)]);
  if (note.props.kind === '구조') await whole(app, app.vault.linksOf(note).map((l) => app.vault.find(l)).filter((n) => n && !isOriginal(n.path)));
  const { path, raw } = draftNote(app.vault, note);
  const result = await app.save(app.vault.create(path, raw, `feat(writing): ${note.name} 초안`), '초안을 만들었습니다. 공개는 꺼져 있습니다.');
  app.go(noteHref(result.path));
}
export const markWriting = (app, path) => {
  const note = app.vault.get(path);
  return app.save(app.vault.patch(path, { tags: toggleWriting(note) }, `docs(writing): 글감 ${baseName(path)}`), isWriting(note) ? '글감에서 뺐습니다.' : '글감에 넣었습니다.');
};

export const actions = {
  topic(app, el) { view.topic = el.value; app.redraw(); },
  order(app, el) { view.order = el.value; app.redraw(); },
  skip(app, el) { skipped.add(el.dataset.arg); app.redraw(); },
  seen: (app, el) => app.save(app.vault.patch(el.dataset.arg, { reviewed: today() }, `docs(thought): 다시 봄 ${baseName(el.dataset.arg)}`), '다시 봤다고 적었습니다.'),
};
