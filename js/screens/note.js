import * as fm from '../core/frontmatter.js';
import { TASK_TYPES, calendarLink } from '../core/records.js';
import { addDays, asList, baseName, day, folderOf, isEmpty, koreanDate, linkNames, safeTitle, today } from '../core/util.js';
import { isOriginal } from '../core/vault.js';
import { field, html, list, nameOf, noteHref, noteRow, options, section } from '../html.js';
import { rendered } from '../markdown.js';
import { isWriting } from '../core/thoughts.js';
import { draft, markWriting, split, thinkHref } from './thoughts.js';

export const tab = 'find';
const HIDDEN = new Set(['entity', 'done', 'publish', 'status', 'generated_by', 'needs_ai_triage', 'ai_auto_category', 'aliases', 'pinned', 'updated', 'title', 'date', 'journal']);
const NAMES = { kind: '종류', stage: '단계', importance: '중요도', type: '구분', do_date: '날짜', planned_time: '시각', box: '박스', project: '프로젝트', source: '출처', captured: '적은 날', summary: '요약', tags: '태그', ticker: '티커', tickers: '티커', position: '상태', next_review: '다음 점검', question: '판단할 질문', thesis: '투자 논리', one_thing: '오늘의 한 가지', learned: '배운 것', win: '해낸 것', miss: '놓친 것', tomorrow: '내일 바꿀 것', energy: '에너지', start: '시작', end: '마감', goal: '목표', problem: '문제', best: '가장 큰 성과', next_focus: '다음 집중', themes: '주제', priority: '우선순위', author: '저자', market: '시장', sector: '섹터', review_cycle_days: '점검 주기(일)', created: '만든 날', reviewed: '살펴본 날', auto_sorted: '자동 정리한 날', review_question: '확인할 것', thanks: '감사(나)', thanks_with: '감사(함께한 사람)' };

const isTaskNote = (n) => n.props.entity === '할일';
const shownValue = (vault, v) => asList(v).map((x) => { const target = String(x).startsWith('[[') && vault.find(x); return target ? html`<a href="${noteHref(target.path)}">${nameOf(target)}</a> ` : /^https?:\/\//.test(x) ? html`<a href="${x}" target="_blank" rel="noopener noreferrer">원문 보기</a>` : html`${x} `; });

const propList = (vault, props) => html`<dl class="props">${props.map(([k, v]) => html`<div><dt>${NAMES[k] || k}</dt><dd>${shownValue(vault, v)}</dd></div>`)}</dl>`;

export function render(app, path) {
  const { vault } = app;
  const note = vault.get(path);
  if (!note) return { title: baseName(path || '노트'), back: true, body: html`<p class="empty">${app.link.state === 'loading' ? '불러오는 중입니다.' : '노트를 찾지 못했습니다. 옮겨졌거나 지워졌을 수 있습니다.'}</p>` };
  const p = note.props;
  const props = Object.entries(p).filter(([k, v]) => !HIDDEN.has(k) && !k.startsWith('habit_') && !isEmpty(v) && !(isTaskNote(note) && ['type', 'do_date', 'planned_time'].includes(k)));
  const back = vault.backlinks(note);
  const hasSide = isTaskNote(note) || props.length > 0;
  const side = html`${isTaskNote(note) ? html`<div class="grid task">
        <label class="inline"><input type="checkbox" id="task-done" data-act="toggleTask" data-arg="${path}" ${p.done === true ? html`checked` : ''}> 끝냄</label>
        ${field('구분', html`<select id="task-type" data-act="setProp" data-arg="type">${options([...new Set([p.type || '일반', ...TASK_TYPES, '일정'])].map((t) => [t, t]), p.type || '일반')}</select>`)}
        ${field('날짜', html`<input id="task-date" type="date" value="${day(p.do_date)}" data-act="setProp" data-arg="do_date">`)}
        ${field('시각', html`<input id="task-time" type="time" value="${p.planned_time || ''}" data-act="setProp" data-arg="planned_time">`)}</div>` : ''}
      ${props.length ? propList(vault, props.slice(0, 3)) : ''}
      ${props.length > 3 ? html`<details id="props"><summary>속성 ${props.length - 3}개 더 보기</summary>${propList(vault, props.slice(3))}</details>` : ''}`;
  const text = html`<div class="prose">${rendered(note.body, vault, note)}</div>
      ${note.truncated ? html`<p class="hint">${app.connected ? '나머지를 불러오는 중입니다.' : '앞부분만 보입니다. 볼트에 연결하면 전체가 보입니다.'}</p>` : ''}
      ${back.length ? section(`이 노트를 가리키는 노트 ${back.length}`, list(back.map((n) => noteRow(n, linkNames(n.props.box)[0] || n.folder.split('/').pop())), '')) : ''}`;
  return {
    title: nameOf(note), lead: note.folder.replace(/\//g, ' / '), back: true, wide: true,
    body: html`
      ${isOriginal(path) ? html`<p class="hint">클리핑 원본이라 고치지 않습니다.</p>` : html`<div class="actions"><a class="button primary" href="#edit/${path.split('/').map(encodeURIComponent).join('/')}">편집</a>${quick(note)}<button type="button" class="plain" data-act="more" data-arg="${path}">더보기</button></div>`}
      ${hasSide ? html`<div class="cols cols--note"><div>${side}</div><div>${text}</div></div>` : text}`,
  };
}

function quick(note) {
  const p = note.props;
  if (p.kind === '생각') return html`<a class="button" href="${thinkHref(note.path)}">다듬기</a>${p.stage === '영구' ? html`<button type="button" data-act="draft" data-arg="${note.path}">초안 만들기</button>` : html`<button type="button" data-act="ripen" data-arg="${note.path}">다듬기 끝</button>`}`;
  if (p.kind === '구조') return html`<button type="button" data-act="draft" data-arg="${note.path}">초안 만들기</button>`;
  if (p.kind === '종목') return html`<button type="button" data-act="reviewed" data-arg="${note.path}">점검 완료</button>`;
  if (isTaskNote(note) && day(p.do_date)) return html`<a class="button" href="${calendarLink({ title: note.name, date: day(p.do_date), time: p.planned_time })}" target="_blank" rel="noopener noreferrer">구글 캘린더에 추가</a>`;
  return '';
}

let asked = '';
export function ready(app) {
  const path = pathNow();
  if (!app.vault.get(path)?.truncated || !app.connected || asked === path) return;
  asked = path;
  app.vault.open(path).then(() => { if (pathNow() === path) app.redraw(); }).catch((err) => app.toast(err.message, { bad: true }));
}
const pathNow = () => location.hash.split('/').slice(1).map(decodeURIComponent).join('/');

export const actions = {
  draft,
  async setProp(app, el) {
    const path = pathNow();
    await app.save(app.vault.patch(path, { [el.dataset.arg]: el.value }, `docs(task): ${el.dataset.arg} ${baseName(path)}`));
  },
  ripen: (app, el) => app.save(app.vault.patch(el.dataset.arg, { stage: '영구', reviewed: today() }, `docs(thought): 다듬기 끝 ${baseName(el.dataset.arg)}`), '다듬은 생각으로 옮겼습니다.'),
  reviewed(app, el) {
    const path = el.dataset.arg;
    const cycle = Number(app.vault.get(path).props.review_cycle_days) || 30;
    const next = addDays(today(), cycle);
    return app.save(app.vault.patch(path, { next_review: next, updated: today(), review_cycle_days: cycle }, `chore(stocks): review done ${baseName(path)}`), `다음 점검은 ${koreanDate(next)}입니다.`);
  },
  async more(app, el) {
    const path = el.dataset.arg;
    const choice = await app.ask({ title: baseName(path), message: folderOf(path), choices: [...(app.vault.get(path).props.entity === '자료' ? [['split', '일부를 새 생각으로 떼기'], ['writing', isWriting(app.vault.get(path)) ? '글감에서 빼기' : '글감으로 표시하기']] : []), ['move', '이름과 폴더 바꾸기'], ['trash', '휴지통으로 옮기기'], ['github', 'GitHub에서 보기']] });
    if (choice === 'move') await move(app, path);
    else if (choice === 'split') await split(app, el);
    else if (choice === 'writing') await markWriting(app, path);
    else if (choice === 'github') open(`https://github.com/${app.repo}/blob/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`, '_blank', 'noopener');
    else if (choice === 'trash') {
      const n = app.vault.backlinks(app.vault.get(path)).length;
      if (!(await app.ask({ title: '휴지통으로 옮길까요?', message: `찾기 화면의 휴지통에서 되돌릴 수 있습니다.${n ? ` 이 노트를 가리키는 노트가 ${n}개 있습니다.` : ''}`, choices: [['yes', '휴지통으로 옮기기']] }))) return;
      await app.vault.trash(path);
      app.toast('휴지통으로 옮겼습니다.');
      app.go('#find');
    }
  },
};

async function move(app, path) {
  const folders = [...new Set(app.vault.list((n) => !isOriginal(n.path)).map((n) => n.folder))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  const to = await app.sheet({
    title: '이름과 폴더 바꾸기', submit: '바꾸기',
    body: html`${field('이름', html`<input name="name" value="${baseName(path)}" required>`)}${field('폴더', html`<select name="folder">${options(folders.map((f) => [f, f]), folderOf(path))}</select>`)}<p class="hint">이 노트를 가리키는 링크도 함께 고칩니다.</p>`,
    async onSubmit(form) {
      const next = `${form.elements.folder.value}/${safeTitle(form.elements.name.value)}.md`;
      if (next === path) return path;
      app.toast('옮기는 중입니다.');
      return (await app.vault.move([{ from: path, to: next }]))[0];
    },
  });
  if (to && to !== path) { app.toast('바꿨습니다.'); app.go(noteHref(to)); }
}

// ---------- 편집 ----------

// 쓰던 글은 저장할 때까지 이 기기에 남는다
const DRAFT = 'jmos_edit_draft_v1';
const readDraft = (path) => { try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); return d?.path === path ? d : null; } catch (_) { return null; } };
let work = null; // { path, opened, head, body }

export const editor = {
  tab: 'find',
  still: true,
  render(app, path) {
    const title = baseName(path);
    if (work?.path !== path) return { title, lead: '편집', back: true, body: html`<p class="empty" id="edit-wait">최신 내용을 불러오는 중입니다.</p>` };
    return {
      title, lead: '편집', back: true,
      body: html`${work.restored ? html`<p class="notice">쓰던 글을 이어서 엽니다. <button type="button" class="plain" data-act="discard">버리고 새로 열기</button></p>` : ''}
        <form data-act="save" class="stack">
        <label class="sr" for="body">본문</label><textarea id="body" name="body" rows="18">${work.body}</textarea>
        <details id="edit-props"><summary>속성 고치기</summary><label class="sr" for="head">속성</label><textarea id="head" name="head" rows="10" spellcheck="false" class="mono">${work.head}</textarea></details>
        <div class="actions stick"><button type="submit" class="primary">저장</button><button type="button" class="plain" data-act="back">나가기</button></div></form>`,
    };
  },
  ready(app, main, entered) {
    const path = pathNow();
    if (!entered || (work?.path === path && work.fresh)) { if (work) work.fresh = false; return; }
    work = null;
    if (isOriginal(path)) { app.go(noteHref(path)); return; }
    openWork(app, path).catch((err) => { const el = document.getElementById('edit-wait'); if (el) el.textContent = err.message; });
  },
  input(app, el) {
    if (!work || !['body', 'head'].includes(el.name)) return;
    work[el.name] = el.value;
    try { localStorage.setItem(DRAFT, JSON.stringify({ path: work.path, opened: work.opened, head: work.head, body: work.body })); } catch (_) { /* 입력칸에는 남아 있다 */ }
  },
  actions: {
    async save(app) {
      const { path, opened, head, body } = work;
      const crlf = opened.raw.includes('\r\n');
      const text = `${head}${body}`.replace(/\r\n/g, '\n').replace(/\n/g, crlf ? '\r\n' : '\n');
      if (text === opened.raw) { app.toast('바뀐 내용이 없습니다.'); localStorage.removeItem(DRAFT); app.go(noteHref(path)); return; }
      if (head.trim() && !fm.split(text).head) throw new Error('속성은 --- 줄로 시작하고 --- 줄로 끝나야 합니다.');
      const result = await app.vault.edit(path, text, opened);
      localStorage.removeItem(DRAFT);
      work = null;
      app.go(noteHref(result.path));
      await app.save(result);
    },
    async discard(app) { localStorage.removeItem(DRAFT); work = null; await openWork(app, pathNow()); },
  },
};

async function openWork(app, path) {
  const kept = readDraft(path);
  let next = kept && { ...kept, restored: true };
  if (!next) {
    const opened = await app.vault.open(path);
    const { head, body } = fm.split(opened.raw);
    // 입력칸은 줄바꿈을 \n으로 바꾸므로 맞춰 둔다. 저장할 때 원래 방식으로 되돌린다.
    next = { path, opened, head: head.replace(/\r\n/g, '\n'), body: body.replace(/\r\n/g, '\n') };
  }
  if (pathNow() !== path) return;
  work = next;
  app.redraw();
}
