// 노트 본문을 화면으로 바꾼다. 볼트에서 쓰는 문법(링크, 상자, 표, 체크, 끼워 넣기)을 다룬다.

import { runView } from './core/views.js';
import { esc, html, list, noteHref, noteRow, taskRow, trusted } from './html.js';

const IMAGE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const LIST = /^(\s*)([-*•+]|\d+[.)])\s+(.*)$/;

export function inline(text, vault) {
  const codes = [];
  let s = String(text).replace(/`([^`]+)`/g, (_, code) => `\0${codes.push(code) - 1}\0`);
  s = esc(s).replace(/\\\$/g, '$');
  s = s.replace(/!?\[\[([^\]]+)\]\]/g, (_, inner) => {
    const [target, alias] = inner.replace(/\\\|/g, '|').split('|');
    const plain = target.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    const note = vault.find(plain);
    const label = (alias || target).trim();
    return note ? `<a href="${esc(noteHref(note.path))}">${label}</a>` : `<span class="missing" title="아직 없는 노트">${label}</span>`;
  });
  s = s.replace(/!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)/g, '<img src="$2" alt="$1" loading="lazy" referrerpolicy="no-referrer">');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, href) => (/^https:\/\/sigma-inbox\./.test(href)
    ? `<a href="#record">${label.replace(/\s*↗$/, '')}</a>` : `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`));
  s = s.replace(/\[([^\]]+)\]\((obsidian:[^)]*)\)/g, '$1');
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/==([^=\n]+)==/g, '<mark>$1</mark>').replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  return s.replace(/\0(\d+)\0/g, (_, i) => `<code>${esc(codes[i])}</code>`);
}

export function markdown(source, vault, note, depth = 0) {
  const lines = String(source ?? '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  const text = (t) => inline(t, vault);
  let i = 0;
  const take = (test) => { const got = []; while (i < lines.length && test(lines[i])) got.push(lines[i++]); return got; };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    let m;
    if (!trimmed) { i += 1; continue; }
    if (trimmed.startsWith('```')) {
      i += 1;
      const code = take((l) => !l.trim().startsWith('```'));
      i += 1;
      out.push(/^```dataview/.test(trimmed) ? '<p class="empty">이 표는 투자 화면에서 볼 수 있습니다.</p>' : `<pre><code>${esc(code.join('\n'))}</code></pre>`);
    } else if ((m = trimmed.match(/^!\[\[([^\]]+)\]\]$/))) {
      i += 1;
      out.push(embed(m[1], vault, note));
    } else if (trimmed.startsWith('>')) {
      const quote = take((l) => l.trim().startsWith('>')).map((l) => l.replace(/^\s*>\s?/, ''));
      const box = quote[0].match(/^\[!\w+\][-+]?\s*(.*)$/);
      const inner = depth < 4 ? markdown((box ? quote.slice(1) : quote).join('\n'), vault, note, depth + 1) : esc(quote.join('\n'));
      out.push(box ? `<aside>${box[1] ? `<strong>${text(box[1])}</strong>` : ''}${inner}</aside>` : `<blockquote>${inner}</blockquote>`);
    } else if (line.includes('|') && /^\s*\|?[\s\-:|]+\|[\s\-:|]*$/.test(lines[i + 1] || '')) {
      const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => text(c.trim()));
      const head = cells(line);
      i += 2;
      const rows = take((l) => l.includes('|') && l.trim()).map(cells);
      out.push(`<div class="scroll"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      i += 1;
      const level = Math.min(m[1].length + 1, 4);
      out.push(`<h${level}>${text(m[2])}</h${level}>`);
    } else if (/^(-{3,}|\*{3,})$/.test(trimmed)) { i += 1; out.push('<hr>'); }
    else if (LIST.test(line)) {
      const items = [];
      while (i < lines.length && lines[i].trim() && (LIST.test(lines[i]) || /^\s{2,}\S|^\t/.test(lines[i]))) {
        const it = lines[i].match(LIST);
        if (it) items.push({ indent: it[1].replace(/\t/g, '    ').length, ordered: /\d/.test(it[2]), text: it[3] });
        else items.at(-1).text += `\n${lines[i].trim()}`;
        i += 1;
      }
      out.push(nested(items, text, vault, note));
    } else {
      i += 1;
      const para = [line, ...take((l) => l.trim() && !/^\s*(```|>|#{1,6}\s|!\[\[|-{3,}$)/.test(l) && !LIST.test(l) && !l.includes('|'))];
      out.push(`<p>${para.map(text).join('<br>')}</p>`);
    }
  }
  return out.join('\n');
}

function nested(items, text, vault, note) {
  let at = 0;
  const build = (indent) => {
    const { ordered } = items[at];
    let out = '';
    while (at < items.length && items[at].indent >= indent) {
      const it = items[at];
      at += 1;
      const box = it.text.match(/^\[([ xX])\]\s+([\s\S]*)$/);
      const content = box ? box[2] : it.text;
      const image = content.trim().match(/^!\[\[([^\]]+)\]\]$/);
      const inner = image ? embed(image[1], vault, note) : content.split('\n').map(text).join('<br>');
      const child = at < items.length && items[at].indent > it.indent ? build(items[at].indent) : '';
      out += `<li>${box ? `<span class="mark">${box[1] === ' ' ? '☐' : '☑'}</span> ` : ''}${inner}${child}</li>`;
    }
    return ordered ? `<ol>${out}</ol>` : `<ul>${out}</ul>`;
  };
  let out = '';
  while (at < items.length) out += build(items[at].indent);
  return out;
}

function embed(spec, vault, note) {
  const [target, alias] = spec.split('|');
  if (target.includes('.base')) return String(viewBlock(vault, spec, note));
  if (IMAGE.test(target.trim())) return `<figure data-image="${esc(target.trim())}" data-folder="${esc(note?.folder || '')}"><figcaption>사진 불러오는 중: ${esc(alias || target.split('/').pop())}</figcaption></figure>`;
  const found = vault.find(target);
  return found ? `<aside><strong>${inline(`[[${spec}]]`, vault)}</strong><p>${esc(found.props.summary || found.body.trim().slice(0, 180))}</p></aside>` : `<p>${inline(`[[${spec}]]`, vault)}</p>`;
}

export function viewBlock(vault, spec, note, limit = 60) {
  const view = runView(vault, spec, note);
  if (!view) return html`<p class="empty">아직 지원하지 않는 표입니다: ${spec}</p>`;
  const rows = view.rows.slice(0, limit).map(({ note: n, meta }) => (n.props.entity === '할일' ? taskRow(n, meta) : noteRow(n, meta)));
  return html`<div class="embed"><p class="embed__title">${view.name} ${view.rows.length}</p>${list(rows, '해당하는 노트가 없습니다.')}${view.rows.length > limit ? html`<p class="hint">앞의 ${limit}건만 보입니다.</p>` : ''}</div>`;
}

export const rendered = (source, vault, note) => trusted(markdown(source, vault, note));
