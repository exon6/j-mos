// 화면과 무관한 작은 도구들.

const pad = (n) => String(n).padStart(2, '0');

export const today = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
export const clock = (now = new Date()) => `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

/** 값이 날짜로 시작하면 YYYY-MM-DD, 아니면 빈 문자열 */
export const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? '')) ? String(v).slice(0, 10) : '');

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** a - b (일). 날짜가 아니면 null */
export function daysBetween(a, b) {
  if (!day(a) || !day(b)) return null;
  return Math.round((Date.parse(`${day(a)}T00:00:00Z`) - Date.parse(`${day(b)}T00:00:00Z`)) / 86400000);
}

/** 1(월) ~ 7(일) */
export const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/** 월요일에 시작하는 ISO 주: 2026-W53 */
export function isoWeek(date) {
  if (!day(date)) return '';
  const d = new Date(`${day(date)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  return `${year}-W${pad(Math.ceil(((d - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7))}`;
}

export function koreanDate(date, { year = false } = {}) {
  const [y, m, d] = date.split('-').map(Number);
  return `${year ? `${y}년 ` : ''}${m}월 ${d}일 ${'월화수목금토일'[weekday(date) - 1]}요일`;
}

/** 할 일로, 생각으로 */
export function withRo(word) {
  const last = (word.charCodeAt(word.length - 1) - 0xac00) % 28;
  return `${word}${last > 0 && last !== 8 ? '으로' : '로'}`;
}

export const isEmpty = (v) => v === null || v === undefined || (Array.isArray(v) ? v.every(isEmpty) : String(v).trim() === '');
export const asList = (v) => (Array.isArray(v) ? v : isEmpty(v) ? [] : [v]);

export const baseName = (path) => path.split('/').pop().replace(/\.md$/i, '');
export const folderOf = (path) => path.split('/').slice(0, -1).join('/');

/** [[폴더/이름#제목|별칭]] → 폴더/이름 */
export const linkTarget = (v) => String(v ?? '').replace(/^!?\[\[/, '').replace(/\]\]$/, '').split('|')[0].split('#')[0].replace(/\\$/, '').trim();
export const linkNames = (v) => asList(v).map((x) => linkTarget(x).split('/').pop()).filter(Boolean);

/** 파일 이름으로 쓸 수 있는 제목 */
export function safeTitle(title, fallback = `메모 ${today()}`) {
  return String(title ?? '').replace(/[\\/:*?"<>|#^[\]]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80)
    .replace(/[.\s]+$/, '').replace(/^\.+/, '') || fallback;
}

/** 본문 첫 줄에서 제목을 만든다 */
export function titleFrom(body) {
  const first = String(body ?? '').split(/\r?\n/).map((l) => l.replace(/^[#>*\-\s]+/, '').trim()).find(Boolean) || '';
  return safeTitle(first.slice(0, 40));
}

export function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export const base64ToBytes = (b64) => Uint8Array.from(atob(String(b64 || '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
export const textToBase64 = (text) => bytesToBase64(new TextEncoder().encode(text));
// BOM까지 그대로 둔다. 읽었다 다시 저장해도 파일이 달라지지 않는다.
export const base64ToText = (b64) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(base64ToBytes(b64));
