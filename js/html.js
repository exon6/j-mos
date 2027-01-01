// 화면 글자를 안전하게 만든다. html`...${값}...`의 값은 모두 자동으로 이스케이프된다.

class Safe {
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}

export const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const show = (v) => {
  if (v instanceof Safe) return v.text;
  if (Array.isArray(v)) return v.map(show).join('');
  return v === null || v === undefined || v === false || v === true ? '' : esc(v);
};
export const html = (parts, ...values) => new Safe(parts.reduce((out, part, i) => out + show(values[i - 1]) + part));
/** 이미 안전하게 만든 HTML 문자열에만 쓴다 */
export const trusted = (text) => new Safe(text);

export const icon = (name) => html`<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
export const noteHref = (path) => `#note/${path.split('/').map(encodeURIComponent).join('/')}`;

/** 파일 이름 앞의 날짜는 화면에서 뺀다. 날짜만 있는 이름은 그대로 둔다. */
export const nameOf = (note) => note.name.replace(/^\d{4}-\d{2}-\d{2}[ _]+(?=.*[가-힣A-Za-z])/, '');

/** 목록 한 줄 */
export const row = ({ title, meta, href, act, arg, late }) => {
  const inside = html`<span class="row__title">${title}</span>${meta ? html`<span class="row__meta ${late ? 'is-late' : ''}">${meta}</span>` : ''}`;
  return href ? html`<li><a class="row" href="${href}">${inside}</a></li>` : html`<li><button type="button" class="row" data-act="${act}" data-arg="${arg}">${inside}</button></li>`;
};
export const noteRow = (note, meta, late) => row({ title: nameOf(note), meta, late, href: noteHref(note.path) });

export const taskRow = (note, meta, late) => html`<li class="row row--task ${note.props.done === true ? 'is-done' : ''}">
  <label class="check"><input type="checkbox" id="t-${note.path}" data-act="toggleTask" data-arg="${note.path}" ${note.props.done === true ? html`checked` : ''}><span class="sr">${nameOf(note)} 완료</span></label>
  <a class="row__link" href="${noteHref(note.path)}"><span class="row__title">${nameOf(note)}</span>${meta ? html`<span class="row__meta ${late ? 'is-late' : ''}">${meta}</span>` : ''}</a></li>`;

export const section = (title, body, more) => html`<section class="block"><div class="block__head"><h2>${title}</h2>${more || ''}</div>${body}</section>`;
export const list = (rows, empty) => (rows.length ? html`<ul class="list">${rows}</ul>` : html`<p class="empty">${empty}</p>`);

export const field = (label, control, hint) => html`<label class="field"><span>${label}</span>${control}${hint ? html`<small>${hint}</small>` : ''}</label>`;
export const options = (items, selected) => items.map(([value, label]) => html`<option value="${value}" ${value === selected ? html`selected` : ''}>${label}</option>`);
