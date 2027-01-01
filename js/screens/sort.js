import { KINDS, TASK_TYPES, ageOf, autoSorted, boxNames, consultNote, consultPrompt, growing, homeFolder, kindOf, misplaced, parseConsult, parseWhen, sortingPatch, suggestKind, unsorted, unsortPatch } from '../core/records.js';
import { koreanDate, linkNames, today } from '../core/util.js';
import { notePath } from '../core/vault.js';
import { field, html, list, nameOf, noteHref, options, row, section } from '../html.js';
import { rendered } from '../markdown.js';
import * as thoughts from './thoughts.js';

export const wide = true;

const later = new Set(); // 이번에 미룬 메모
const moving = new Set(); // 옮기는 중인 메모
const kindLabel = (k) => KINDS[k].label || k;
const queueOf = (app) => unsorted(app.vault).filter((n) => !later.has(n.path) && !moving.has(n.path));

export function render(app, arg) {
  const [part, stage] = arg.split('/');
  const shown = ['all', 'write'].includes(part) ? part : '';
  const { lead, body } = shown ? { body: shown === 'all' ? thoughts.browse(app, stage) : thoughts.writing(app) } : desk(app);
  return { title: '생각', lead, body: html`<div class="links tabs">${[['', '정리'], ['all', '모아 보기'], ['write', '글쓰기']].map(([id, label]) => html`<a href="#sort${id ? `/${id}` : ''}" ${id === shown ? html`aria-current="true"` : ''}>${label}</a>`)}</div>${body}` };
}

function desk(app) {
  const waiting = queueOf(app);
  const total = unsorted(app.vault).filter((n) => !moving.has(n.path)).length;
  const ripening = growing(app.vault);
  const lost = misplaced(app.vault);
  const card = waiting[0];
  const auto = autoSorted(app.vault).filter((n) => !moving.has(n.path));
  return {
    lead: card ? `분류할 메모 ${total}건` : '',
    body: html`${thoughts.flow(app)}<div class="cols"><div>
      ${card ? sorter(app, card) : html`<p class="empty">${total ? `${total}건을 나중으로 미뤘습니다.` : '분류할 메모가 없습니다.'}</p>${total ? html`<button type="button" data-act="again">미룬 메모 보기</button>` : ''}`}
      ${auto.length ? section('자동으로 정리한 메모', html`<ul class="list">${auto.map((n) => html`<li class="auto"><a href="${n.props.kind === '생각' ? thoughts.thinkHref(n.path) : noteHref(n.path)}"><b>${kindOf(n)}</b> ${nameOf(n)}${n.props.summary ? html`<small>${n.props.summary}</small>` : ''}</a><button type="button" class="plain" data-act="unsort" data-arg="${n.path}">되돌리기</button></li>`)}</ul>`) : ''}
      ${lost.length ? section('제자리로 옮길 노트', html`<p>분류는 끝났지만 수집함에 남아 있는 노트 ${lost.length}건입니다.</p><button type="button" data-act="tidy">폴더로 옮기기</button>`) : ''}
</div><div>${thoughts.memory(app)}
      ${section('다듬는 중', html`${list(ripening.slice(0, 6).map(ripenRow), '다듬을 생각이 없습니다.')}
        ${ripening.length > 6 ? html`<details id="more-thoughts"><summary>${ripening.length - 6}건 더 보기</summary>${list(ripening.slice(6).map(ripenRow), '')}</details>` : ''}`)}</div></div>`,
  };
}

const ripenRow = (n) => row({ title: nameOf(n), meta: `${ageOf(n)}일째`, href: thoughts.thinkHref(n.path) });

// 자주 쓰는 셋을 앞에 두고, 추천이 다르면 추천을 맨 앞에 둔다
function mainKinds(note) {
  const guess = suggestKind(`${note.name}\n${note.body}`);
  return [...new Set([guess === '메모' ? '생각' : guess, '생각', '할일', '자료'])].slice(0, 3);
}

function sorter(app, note) {
  const when = parseWhen(`${note.name}\n${note.body}`, note.ctime || today());
  const [first] = mainKinds(note);
  return html`<article class="sorter">
    <h2>${nameOf(note)}</h2>
    <div class="prose">${rendered(note.body, app.vault, note)}</div>
    ${note.props.review_question ? html`<p class="notice">${note.props.review_question} <a href="${noteHref(note.path)}">글에 답 적기</a></p>` : ''}
    <p class="hint">${koreanDate(String(note.ctime || today()).slice(0, 10))}에 적음</p>
    <div class="choices">${mainKinds(note).map((k, i) => html`<button type="button" class="${i ? '' : 'primary'}" data-act="sort" data-arg="${note.path}" data-kind="${k}">${kindLabel(k)}${['할일', '일정'].includes(k) && when.date ? ` · ${koreanDate(when.date)}` : ''}</button>`)}
      <button type="button" class="plain" data-act="later" data-arg="${note.path}">나중에</button></div>
    <details id="sort-detail"><summary>자세히 정하기</summary>
      <form data-act="sortForm" data-arg="${note.path}" class="stack">
        ${field('제목', html`<input name="title" value="${note.name}">`)}
        <div class="grid">
          ${field('종류', html`<select name="kind">${options(Object.keys(KINDS).filter((k) => k !== '메모').map((k) => [k, kindLabel(k)]), first)}</select>`)}
          ${field('박스', html`<select name="box">${options([['', '없음'], ...boxNames(app.vault).map((b) => [b, b])], linkNames(note.props.box)[0] || '')}</select>`)}
          ${field('날짜', html`<input type="date" name="date" value="${when.date}">`)}
          ${field('시각', html`<input type="time" name="time" value="${when.time}">`)}
          ${field('할 일 구분', html`<select name="taskType">${options(TASK_TYPES.map((t) => [t, t]), '일반')}</select>`)}
        </div>
        <label class="inline"><input type="checkbox" name="done"> 이미 끝낸 일</label>
        ${field('AI 답변 붙여넣기', html`<textarea name="answer" rows="3"></textarea>`, '첫 줄의 분류, 박스, 날짜를 위 칸에 채웁니다.')}
        <label class="inline"><input type="checkbox" name="keepAnswer"> 답변을 자료로 보관</label>
        <div class="actions"><button type="submit">이대로 옮기기</button><button type="button" class="plain" data-act="copyPrompt" data-arg="${note.path}">AI에 물을 글 복사</button><button type="button" class="plain" data-act="trash" data-arg="${note.path}">휴지통으로</button></div>
      </form></details>
  </article>`;
}

export function input(app, el) {
  if (el.name !== 'answer') { thoughts.filterInput(app, el); return; }
  const found = parseConsult(el.value, boxNames(app.vault));
  if (!found) return;
  const f = el.form.elements;
  if (found.kind && found.kind !== '메모') f.kind.value = found.kind;
  if (found.box) f.box.value = found.box;
  if (found.date) f.date.value = found.date;
}

/** 분류한 대로 속성을 바꾸고 제자리 폴더로 옮긴다. 본문은 그대로 둔다. */
async function apply(app, path, choice) {
  const { vault } = app;
  const note = vault.get(path);
  if (choice.kind === '일정' && !choice.date) throw new Error('일정은 날짜가 필요합니다. 자세히 정하기에서 날짜를 골라 주세요.');
  const patch = sortingPatch(note, choice);
  const to = notePath(KINDS[choice.kind].folder, choice.title || note.name);
  const answer = choice.keepAnswer && choice.answer?.trim();
  moving.add(path);
  app.redraw();
  try {
    if (app.connected && !vault.queue.get(path)) {
      await vault.move([{ from: path, to, patch }], { message: `feat(inbox): ${note.name} → ${choice.kind}`, extra: answer ? ([p]) => consultNote(p.split('/').pop().slice(0, -3), answer) : undefined });
      app.toast(`${kindLabel(choice.kind)}: ${note.name}`);
      return;
    }
    // 연결 전에는 속성만 적어 두고, 폴더는 연결된 뒤 '폴더로 옮기기'로 옮긴다
    await app.save(vault.patch(path, patch, `feat(inbox): ${note.name} → ${choice.kind}`));
    if (answer) { const a = consultNote(note.name, answer); await vault.create(a.path, a.text); }
  } finally {
    moving.delete(path);
    app.redraw();
  }
}

export const actions = {
  ...thoughts.actions,
  sort(app, el) {
    const note = app.vault.get(el.dataset.arg);
    const { kind } = el.dataset;
    const when = ['할일', '일정'].includes(kind) ? parseWhen(`${note.name}\n${note.body}`, note.ctime || today()) : {};
    return apply(app, note.path, { kind, ...when });
  },
  sortForm(app, form) {
    const f = form.elements;
    return apply(app, form.dataset.arg, { kind: f.kind.value, title: f.title.value.trim(), box: f.box.value, date: f.date.value, time: f.time.value, taskType: f.taskType.value, done: f.done.checked, answer: f.answer.value, keepAnswer: f.keepAnswer.checked });
  },
  /** 자동 분류만 되돌린다. 덧붙인 글은 지우지 않고 남겨 둔다. */
  async unsort(app, el) {
    const note = app.vault.get(el.dataset.arg);
    moving.add(note.path);
    app.redraw();
    try {
      await app.vault.move([{ from: note.path, to: notePath('0. Inbox', note.name), patch: unsortPatch(note) }], { message: `feat(inbox): ${note.name} 자동 분류 되돌리기` });
      app.toast('분류할 메모로 되돌렸습니다.');
    } finally { moving.delete(note.path); app.redraw(); }
  },
  later(app, el) { later.add(el.dataset.arg); app.redraw(); },
  again(app) { later.clear(); app.redraw(); },
  async copyPrompt(app, el) {
    await navigator.clipboard.writeText(consultPrompt(app.vault.get(el.dataset.arg), boxNames(app.vault)));
    app.toast('복사했습니다. AI에 붙여 넣고 답을 여기로 가져오세요.');
  },
  async trash(app, el) { await app.vault.trash(el.dataset.arg); app.toast('휴지통으로 옮겼습니다.'); },
  async tidy(app) {
    const notes = misplaced(app.vault).filter((n) => !app.vault.queue.get(n.path));
    const ok = await app.ask({ title: '폴더로 옮길까요?', message: `노트 ${notes.length}건을 제자리로 옮깁니다. 본문은 바뀌지 않습니다.`, choices: [['yes', `${notes.length}건 옮기기`]] });
    if (!ok) return;
    app.toast('옮기는 중입니다.');
    await app.vault.move(notes.map((n) => ({ from: n.path, to: notePath(homeFolder(n), n.name), ...(n.props.entity ? {} : { patch: { entity: '할일', type: '쉬운', do_date: today() } }) })), { message: `chore(inbox): 분류된 노트 ${notes.length}개를 폴더로 이동` });
    app.toast(`${notes.length}건을 옮겼습니다.`);
  },
};
