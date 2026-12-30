// 노트 맨 위 속성(프론트매터) 읽기와 고치기.
// 고칠 때는 바꾼 속성의 줄만 바꾸고 나머지 줄·주석·따옴표·본문은 그대로 둔다.

const HEAD = /^(\uFEFF?)---(\r?\n)(?:---|([\s\S]*?)\r?\n---)(?=\r?\n|$)/;
const ESCAPES = { n: '\n', r: '\r', t: '\t' };

export function split(raw) {
  const text = String(raw ?? '');
  const m = text.match(HEAD);
  if (!m) return { head: '', yaml: '', eol: '\n', body: text };
  const rest = text.slice(m[0].length);
  const gap = (rest.match(/^\r?\n/) || [''])[0];
  return { head: m[0] + gap, yaml: m[3] || '', eol: m[2], body: rest.slice(gap.length) };
}

function scalar(source) {
  const s = source.trim();
  if (s.length > 1 && s[0] === '"' && s.endsWith('"')) return s.slice(1, -1).replace(/\\(["\\/nrt])/g, (_, c) => ESCAPES[c] || c);
  if (s.length > 1 && s[0] === "'" && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  if (s.startsWith('[') && s.endsWith(']') && !s.startsWith('[[')) return inlineItems(s.slice(1, -1)).map(scalar);
  if (/^true$/i.test(s)) return true;
  if (/^false$/i.test(s)) return false;
  if (s === '~' || /^null$/i.test(s)) return '';
  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(s) && Math.abs(Number(s)) <= Number.MAX_SAFE_INTEGER) return Number(s);
  return s;
}

function inlineItems(source) {
  const out = [];
  let item = '';
  let quote = '';
  for (const ch of source) {
    if (!quote && ch === ',') { out.push(item); item = ''; continue; }
    if (quote ? ch === quote : ch === '"' || ch === "'") quote = quote ? '' : ch;
    item += ch;
  }
  return [...out, item].filter((x) => x.trim());
}

const keyOf = (line) => (line.match(/^([^\s:#\-][^:]*?)\s*:(?=\s|$)/) || [])[1];

export function parse(raw) {
  const { yaml, body, head } = split(raw);
  const props = {};
  if (!head) return { props, body };
  let key = '';
  for (const line of yaml.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = line.match(/^\s*-(?:\s+(.*))?$/);
    if (item && key) {
      if (!Array.isArray(props[key])) props[key] = [];
      props[key].push(scalar(item[1] || ''));
      continue;
    }
    const k = keyOf(line);
    if (!k) continue;
    key = k;
    props[key] = scalar(line.slice(line.indexOf(':') + 1));
  }
  return { props, body };
}

function write(value) {
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  const s = String(value ?? '');
  if (!s) return '';
  const plain = s === s.trim()
    && !/[\n\r\t]|\[\[|: |:$| #/.test(s)
    && !/^[[\]{}#&*!|>'"%@`,?-]/.test(s)
    && !/^(true|false|null|~|yes|no|on|off)$/i.test(s)
    && !/^[-+]?(\d[\d_]*)?\.?\d+(e[-+]?\d+)?$/i.test(s);
  if (plain) return s;
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\t/g, '\\t')}"`;
}

function lines(key, value) {
  if (Array.isArray(value)) return value.length ? [`${key}:`, ...value.map((v) => `  - ${write(v)}`)] : [`${key}: []`];
  return [`${key}: ${write(value)}`.trimEnd()];
}

export function build(props, body = '') {
  const keys = Object.keys(props).filter((k) => props[k] !== undefined && props[k] !== null);
  return keys.length ? `---\n${keys.flatMap((k) => lines(k, props[k])).join('\n')}\n---\n${body}` : body;
}

/** patch의 속성만 바꾼다. 값이 null이면 그 속성을 지운다. */
export function patch(raw, changes) {
  const { head, yaml, eol, body } = split(raw);
  if (!head) return build(changes, String(raw ?? ''));
  const out = yaml ? yaml.split(/\r?\n/) : [];
  for (const [key, value] of Object.entries(changes)) {
    const next = value === null || value === undefined ? [] : lines(key, value);
    const at = out.findIndex((l) => keyOf(l) === key);
    if (at < 0) { out.push(...next); continue; }
    let end = at + 1;
    while (end < out.length && /^(\s+\S|\s*-(\s|$))/.test(out[end])) end += 1;
    out.splice(at, end - at, ...next);
  }
  const bom = head.startsWith('\uFEFF') ? '\uFEFF' : '';
  const gap = (head.match(/---(\r?\n)?$/) || [])[1] || (body ? eol : '');
  return `${bom}---${eol}${out.length ? out.join(eol) + eol : ''}---${gap}${body}`;
}

export function editBody(raw, fn) {
  const { head, body } = split(raw);
  return head + fn(body);
}
