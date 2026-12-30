import * as fm from '../core/frontmatter.js';
import { search } from '../core/records.js';
import { viewNames } from '../core/views.js';
import { clock, today } from '../core/util.js';
import { notePath } from '../core/vault.js';
import { field, html, list, noteHref, nameOf, noteRow, options, row, section } from '../html.js';
import { viewBlock } from '../markdown.js';

let query = '';

const COLLECTIONS = [['tasks', '할 일'], ['projects', '프로젝트'], ['goals', '목표'], ['resources', '자료와 생각'], ['journal', '저널'], ['stocks', '종목'], ['trades', '매매일지'], ['boxes', '박스'], ['obstacles', '장애물'], ['inbox', '수집함과 클리핑']];

function results(app) {
  const found = search(app.vault, query);
  if (!found.length) return html`<p class="empty">'${query}'에 맞는 노트가 없습니다.</p>`;
  return html`<ul class="list">${found.map(({ note, hit }) => {
    const at = note.body.toLowerCase().indexOf(hit);
    const text = (at >= 0 ? note.body.slice(Math.max(0, at - 30), at + 90) : String(note.props.summary || note.body.slice(0, 110))).replace(/[#>*[\]]/g, '').replace(/\s+/g, ' ').trim();
    return html`<li><a class="row row--result" href="${noteHref(note.path)}"><span class="row__title">${nameOf(note)}</span><small>${note.folder}</small>${text ? html`<span class="row__text">${text}</span>` : ''}</a></li>`;
  })}</ul>`;
}

const kids = (app, folder) => {
  const depth = folder ? folder.split('/').length : 0;
  const counts = new Map();
  for (const n of app.vault.list()) {
    if (folder && !n.folder.startsWith(`${folder}/`)) continue;
    const name = n.folder.split('/').slice(0, depth + 1).join('/');
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts].sort((a, b) => a[0].localeCompare(b[0], 'ko', { numeric: true }));
};
const folderRow = ([path, n]) => row({ title: path.split('/').pop(), meta: `${n}`, href: `#find/${path.split('/').map(encodeURIComponent).join('/')}` });

export function render(app, arg) {
  if (arg === '.trash') return trashPage(app);
  if (arg) {
    const notes = app.vault.list((n) => n.folder === arg).sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)) || a.name.localeCompare(b.name, 'ko'));
    return { title: arg.split('/').pop(), lead: arg.includes('/') ? arg.split('/').slice(0, -1).join(' / ') : '', back: true, body: html`${kids(app, arg).length ? list(kids(app, arg).map(folderRow), '') : ''}${notes.length ? list(notes.map((n) => noteRow(n, String(n.mtime || '').slice(5).replace('-', '/'))), '') : ''}` };
  }
  const recent = app.vault.list((n) => !/^[79]\. /.test(n.top)).sort((a, b) => String(b.mtime).localeCompare(String(a.mtime))).slice(0, 6);
  return {
    title: '찾기', wide: true,
    body: html`
      <label class="sr" for="q">노트 찾기</label><input id="q" type="search" value="${query}" placeholder="제목, 본문, 종목 이름" autocomplete="off" enterkeyhint="search">
      <div id="found">${query.trim() ? results(app) : ''}</div>
      <div id="browse" ${query.trim() ? html`hidden` : ''}><div class="cols"><div>
        ${section('최근 노트', list(recent.map((n) => noteRow(n, String(n.mtime || '').slice(5).replace('-', '/'))), '노트가 없습니다.'), html`<button type="button" class="plain" data-act="create">새 노트</button>`)}
        </div><div>
        ${section('모아 보기', html`<div class="links">${COLLECTIONS.map(([id, label]) => html`<a href="#view/${id}">${label}</a>`)}</div>`)}
        ${section('폴더', list([...kids(app, '').map(folderRow), app.connected && row({ title: '휴지통', href: '#find/.trash' })].filter(Boolean), '폴더가 없습니다.'))}</div></div>
      </div>`,
  };
}

export function input(app, el) {
  if (el.id !== 'q') return;
  query = el.value;
  document.getElementById('found').innerHTML = query.trim() ? String(results(app)) : '';
  document.getElementById('browse').hidden = Boolean(query.trim());
}

// ---------- 새 노트 ----------

const TYPES = [
  ['빈 노트', '0. Inbox', ''], ['생각', '6. Resources/Thoughts', '생각'], ['구조 노트', '6. Resources/Thoughts', '구조 노트'], ['참고 노트', '6. Resources/References', '참고 노트'], ['자료', '6. Resources', '자료'],
  ['할 일', '5. Tasks', '할일'], ['프로젝트', '4. Projects', '프로젝트'], ['목표', '3. Goals', '목표'], ['장애물', '3. Goals/Obstacles', '장애물'], ['종목', '6. Resources/Stocks', '종목'], ['매매일지', '6. Resources/Trades', '매매일지'], ['박스', '2. Boxes', '박스'], ['회의록', '6. Resources', '회의록'],
];

function fromTemplate(vault, template, title) {
  const note = template && vault.get(`7. Template/${template}.md`);
  if (!note || note.truncated) return fm.build({ captured: today(), source: 'J·MOS 웹' }, '');
  const fill = (v) => (typeof v === 'string' ? v.replace(/\{\{date(?::[^}]*)?\}\}/g, today()).replace(/\{\{time(?::[^}]*)?\}\}/g, clock().slice(0, 5)).replace(/\{\{title\}\}/g, () => title) : v);
  // 템플릿 위쪽의 작성 요령 상자는 옮기지 않는다
  return fm.build(Object.fromEntries(Object.entries(note.props).map(([k, v]) => [k, fill(v)])), fill(note.body).replace(/^> \[!tip\][^\n]*\n(?:>[^\n]*\n)*\n?/m, ''));
}

// ---------- 휴지통 ----------

let trash = null;
function trashPage(app) {
  return {
    title: '휴지통', back: true,
    body: trash === null ? html`<p class="empty">불러오는 중입니다.</p>` : list(trash.map((x, i) => html`<li class="row"><span class="row__title">${x.original}</span><span class="actions"><button type="button" data-act="restore" data-arg="${i}">되돌리기</button><button type="button" class="plain" data-act="purge" data-arg="${i}">완전 삭제</button></span></li>`), '휴지통이 비어 있습니다.'),
  };
}
async function loadTrash(app) {
  if (!app.connected) { trash = []; app.redraw(); return; }
  trash = await app.vault.trashed();
  if (location.hash === '#find/.trash') app.redraw();
}

export function ready(app, main, entered) {
  if (location.hash === '#find/.trash' && entered) { trash = null; loadTrash(app).catch((err) => { trash = []; app.toast(err.message, { bad: true }); app.redraw(); }); }
}

export const actions = {
  async create(app) {
    const made = await app.sheet({
      title: '새 노트', submit: '만들기',
      body: html`${field('제목', html`<input name="title" required autofocus autocomplete="off">`)}${field('종류', html`<select name="type">${options(TYPES.map(([label], i) => [String(i), label]), '0')}</select>`)}`,
      onSubmit(form) {
        const title = form.elements.title.value.trim();
        const [, folder, template] = TYPES[Number(form.elements.type.value)];
        return title && app.save(app.vault.create(notePath(folder, title), fromTemplate(app.vault, template, title)), '만들었습니다.');
      },
    });
    if (made) app.go(noteHref(made.path));
  },
  async restore(app, el) { const to = await app.vault.restore(trash[Number(el.dataset.arg)]); app.toast(`되돌렸습니다: ${to}`); await loadTrash(app); },
  async purge(app, el) {
    const item = trash[Number(el.dataset.arg)];
    if (!(await app.ask({ title: '완전히 지울까요?', message: `'${item.original}'은(는) 휴지통에서도 사라집니다.`, choices: [['yes', '완전 삭제']] }))) return;
    await app.vault.purge(item);
    app.toast('지웠습니다.');
    await loadTrash(app);
  },
};

// ---------- 모아 보기 ----------

export const view = {
  tab: 'find',
  render(app, arg) {
    const [base, name] = arg.split('/');
    const names = viewNames(base);
    const chosen = name && names.includes(name) ? name : base === 'tasks' ? '이번 주' : names[0];
    return {
      title: (COLLECTIONS.find(([id]) => id === base) || ['', '모아 보기'])[1], back: true,
      body: html`<div class="links">${names.map((n) => html`<a href="#view/${base}/${encodeURIComponent(n)}" ${n === chosen ? html`aria-current="true"` : ''}>${n}</a>`)}</div>${chosen ? viewBlock(app.vault, `${base}.base#${chosen}`, null, 200) : ''}`,
    };
  },
};
