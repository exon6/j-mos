// 가계부. 내역 하나가 월별 노트의 속성 한 줄이다. 그래서 인터넷이 끊겨도 적을 수 있고, 두 기기에서 함께 고쳐도 겹치지 않는다.
// 사람 이름, 한도, 분류 규칙은 여기 두지 않는다. 볼트의 비공개 설정 노트에서 읽는다.

import * as fm from './frontmatter.js';
import { addDays, asList, today, weekday } from './util.js';

export const FOLDER = '11. Ledger';
export const SETTINGS = `${FOLDER}/가계부 설정.md`;
export const KINDS = ['지출', '수입', '저축·투자', '이체', '제외'];
export const CATEGORIES = {
  지출: ['식비', '장보기·생활', '쇼핑', '패션·미용', '의료·건강', '교통·차량', '주거·통신', '대출이자', '가전·가구', '경조사·회비', '선물', '가족·부모님', '구독·멤버십', '여가·문화', '기타'],
  수입: ['급여', '수당·보조비', '캐시백·환급', '기타수입'],
  '저축·투자': ['미국주식', '비트코인', '주식모으기', '달러', '예금·적금'],
  이체: ['계좌이동', '부부간이체', '카드대금', '충전'],
  제외: ['합계에서 빼기'],
};
export const OWN = '용돈';
export const CHECK = '확인';
const FIXED = '고정';
const FIELDS = ['date', 'name', 'amount', 'kind', 'category', 'who', 'pay', 'flags', 'source', 'memo', 'detail'];
const ENTRY = /^i_/;
const RULE = /^rule_/;

export const monthPath = (month) => `${FOLDER}/${month}.md`;
export const monthOf = (path) => (path.match(/^11\. Ledger\/(\d{4}-\d{2})\.md$/) || [])[1] || '';
export function addMonths(month, n) {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
const isDate = (d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && addDays(d, 0) === d;
export const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;

const clean = (v) => String(v ?? '').replace(/\s*\|\s*/g, ' / ').replace(/\s+/g, ' ').trim();
const columns = (v) => String(v ?? '').split(' | ').map((x) => x.trim());
const flagsOf = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);

export const writeEntry = (e) => FIELDS.map((f) => clean(f === 'flags' ? (e.flags || []).join(',') : e[f]) || '-').join(' | ');
export function readEntry(key, value) {
  const c = columns(value).map((x) => (x === '-' ? '' : x));
  const e = { key, ...Object.fromEntries(FIELDS.map((f, i) => [f, c[i] || ''])) };
  return { ...e, amount: Number(e.amount) || 0, flags: flagsOf(e.flags) };
}

// ---------- 읽기 ----------

export const months = (vault) => vault.list((n) => monthOf(n.path)).map((n) => monthOf(n.path)).sort().reverse();
export const entries = (vault, month) => Object.entries(vault.get(monthPath(month))?.props || {}).filter(([k]) => ENTRY.test(k)).map(([k, v]) => readEntry(k, v)).sort((a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key));

export function readSettings(vault) {
  const note = vault.get(SETTINGS);
  const p = note?.props || {};
  const people = asList(p.people).map(String);
  const named = (head) => Object.entries(p).filter(([k]) => k.startsWith(head)).map(([k, v]) => [k.slice(head.length), columns(v)]);
  return {
    ready: Boolean(note), people,
    spendGoal: Number(p.spend_goal) || 0, saveWeekday: Number(p.save_weekday) || 0, saveDaily: Number(p.save_daily) || 0,
    allowance: Object.fromEntries(named('allowance_').map(([who, [base, less, word]]) => [who, { base: Number(base) || 0, less: Number(less) || 0, word: word || '' }])),
    sources: named('source_').map(([name, [type, who]]) => ({ name, type: type || '은행', who: who || '' })),
    rules: Object.entries(p).filter(([k]) => RULE.test(k)).map(([key, v]) => { const [word, kind, category, flags, rename] = columns(v).map((x) => (x === '-' ? '' : x)); return { key, word: word || '', kind, category, flags: flagsOf(flags), rename: rename || '' }; }).filter((r) => r.word && KINDS.includes(r.kind)),
  };
}

const sum = (list) => list.reduce((n, e) => n + e.amount, 0);

/** 한 달 합계. 이체와 제외는 어디에도 더하지 않는다. */
export function summarize(list, settings, month) {
  const of = (kind) => list.filter((e) => e.kind === kind);
  const spent = of('지출');
  const byCategory = new Map();
  for (const e of spent) byCategory.set(e.category || '기타', (byCategory.get(e.category || '기타') || 0) + e.amount);
  const days = new Date(Date.UTC(...month.split('-').map(Number), 0)).getUTCDate();
  const weekdays = Array.from({ length: days }, (_, i) => weekday(addDays(`${month}-01`, i))).filter((d) => d < 6).length;
  return {
    spend: sum(spent), income: sum(of('수입')), save: sum(of('저축·투자')), fixed: sum(spent.filter((e) => e.flags.includes(FIXED))),
    shared: sum(spent.filter((e) => !e.flags.includes(OWN))),
    saveGoal: settings.saveWeekday * weekdays + settings.saveDaily * days,
    categories: [...byCategory].sort((a, b) => b[1] - a[1]),
    own: settings.people.map((who) => {
      const used = sum(spent.filter((e) => e.who === who && e.flags.includes(OWN)));
      const rule = settings.allowance[who];
      if (!rule) return { who, used, limit: 0, extra: false };
      const extra = rule.word ? sum(of('수입').filter((e) => e.who === who && e.name.includes(rule.word))) : 0;
      return { who, used, limit: rule.base + Math.max(0, extra - (extra ? rule.less : 0)), extra: Boolean(extra) || !rule.word };
    }),
    check: list.filter((e) => e.flags.includes(CHECK)),
  };
}

// ---------- 분류 ----------

// 어느 집에서나 통하는 말만 둔다. 집마다 다른 규칙은 설정 노트에 쌓인다.
const GUESSES = [
  ['의료·건강', /약국|병원|의원|치과|한의원|진료|영양제/], ['교통·차량', /택시|버스|지하철|기차|주유|주차|교통|KTX|톨게이트|하이패스/i],
  ['대출이자', /대출.*이자|이자.*대출/], ['주거·통신', /통신|관리비|도시가스|전기요금|수도요금|월세|휴대폰/], ['구독·멤버십', /구독|멤버십/],
  ['경조사·회비', /축의|부조|조의|회비|계모임/], ['선물', /선물|생일/], ['가족·부모님', /엄마|아빠|어머니|아버지|부모님/],
  ['패션·미용', /미용실|헤어|네일|화장품|올리브영|무신사|옷|신발/], ['여가·문화', /영화|노래방|헬스|볼링|전시|공연|여행|숙박/],
  ['장보기·생활', /마트|장보기|쿠팡(?!이츠)|다이소|휴지|세제|생필품/],
  ['식비', /점심|저녁|아침|간식|커피|카페|배달|배민|쿠팡이츠|편의점|식당|치킨|피자|김밥|국밥|빵|밥|술/],
];
// 같은 곳에서 써도 공금인지 용돈인지 사람이 정해야 하는 분류
const MAYBE_OWN = new Set(['식비', '패션·미용', '쇼핑', '여가·문화', '선물', '경조사·회비']);

const fits = (rule, { text, date, time, source, side }) => {
  if (!text.replace(/\s/g, '').toLowerCase().includes(rule.word.replace(/\s/g, '').toLowerCase())) return false;
  if (side === 'in' && !['수입', '이체', '제외'].includes(rule.kind)) return false;
  if (side === 'out' && rule.kind === '수입') return false;
  const noon = rule.flags.includes('평일점심');
  if (noon && !(weekday(date) < 6 && time >= '11:00' && time < '14:30')) return false;
  const only = rule.flags.find((f) => f.endsWith('만'));
  return !only || source === only.slice(0, -1);
};

/** { kind, category, flags, name } 규칙이 없으면 짐작하고, 짐작만으로 정할 수 없으면 '확인'을 붙인다 */
export function classify(about, settings) {
  const rank = (r) => r.word.length + (r.flags.some((f) => f === '평일점심' || f.endsWith('만')) ? 0.5 : 0);
  const rule = settings.rules.filter((r) => fits(r, about)).sort((a, b) => rank(b) - rank(a))[0];
  if (rule) return { kind: rule.kind, category: rule.category, name: rule.rename, flags: rule.flags.filter((f) => [OWN, FIXED, CHECK, '말일'].includes(f)) };
  if (about.side === 'in') return { kind: '수입', category: '기타수입', name: '', flags: [CHECK] };
  const category = (GUESSES.find(([, re]) => re.test(about.text)) || [])[0];
  return { kind: '지출', category: category || '기타', name: '', flags: !category || MAYBE_OWN.has(category) ? [CHECK] : [] };
}

// ---------- 말로 적기 ----------

const DIGIT = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const UNIT = { 십: 10, 백: 100, 천: 1000 };

/** '9천', '1만 2천', '3.5만', '12,000', '만 오천' → 숫자 */
export function readAmount(text) {
  let total = 0;
  let part = 0;
  let digit = null;
  for (const [t] of String(text).replace(/,/g, '').matchAll(/\d+(?:\.\d+)?|[일이삼사오육칠팔구십백천만]/g)) {
    if (t === '만') { total += (part + (digit ?? 0) || 1) * 10000; part = 0; digit = null; }
    else if (UNIT[t]) { part += (digit ?? 1) * UNIT[t]; digit = null; }
    else digit = DIGIT[t] ?? Number(t);
  }
  return Math.round(total + part + (digit ?? 0));
}

const SPOKEN = /(?:(?<=^|\s)만\s*)?\d[\d,]*(?:\.\d+)?\s*[만천백]?(?:\s*\d[\d,]*\s*[천백십])*(?:\s*원)?|(?<=^|\s)[일이삼사오육칠팔구십백천만][일이삼사오육칠팔구십백천만\s]*원/g;

/** '어제 점심 9천 원 카드' → 내역. 금액이 없으면 null */
export function readSpoken(text, settings, { who = '', now = today() } = {}) {
  let rest = ` ${String(text).replace(/\s+/g, ' ').trim()} `;
  let date = now;
  const take = (re, set) => { const m = rest.match(re); if (m) { set(m); rest = rest.replace(m[0], ' '); } };
  take(/\s(그저께|그제|어제|오늘)(?:에)?(?=\s)/, ([, w]) => { date = addDays(now, { 오늘: 0, 어제: -1 }[w] ?? -2); });
  // 앞날이거나 없는 날짜면 한 해(날만 말했으면 한 달)씩 거슬러 간다
  const back = (month, d, step) => { for (let i = 0; i < 5; i += 1) { const at = `${addMonths(month, -i * step)}-${String(d).padStart(2, '0')}`; if (at <= now && isDate(at)) { date = at; return; } } };
  take(/\s(\d{1,2})(?:월\s*|\/)(\d{1,2})일?(?:에)?(?=\s)/, ([, m, d]) => { if (m >= 1 && m <= 12) back(`${now.slice(0, 4)}-${m.padStart(2, '0')}`, d, 12); });
  take(/\s(\d{1,2})일(?:에)?(?=\s)/, ([, d]) => back(now.slice(0, 7), d, 1));
  const found = [...rest.matchAll(SPOKEN)].map((m) => ({ text: m[0], at: m.index, sure: /[만천백원]/.test(m[0]), amount: readAmount(m[0]) })).filter((x) => x.amount >= (x.sure ? 1 : 100));
  const money = found.filter((x) => x.sure).pop() || found.pop();
  if (!money) return null;
  rest = `${rest.slice(0, money.at)} ${rest.slice(money.at + money.text.length)}`;
  let own = false;
  take(/\s(?:내\s*)?용돈(?:으로|에서)?(?=\s)/, () => { own = true; });
  let pay = '현금';
  const pays = [...settings.sources.map((s) => s.name), '현금', '카드'].sort((a, b) => b.length - a.length);
  const paid = pays.find((p) => rest.includes(p));
  if (paid) { pay = paid; rest = rest.replace(new RegExp(`${paid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:으로|로)?`), ' '); }
  const person = settings.people.find((p) => new RegExp(`\\s${p}(?:이|가|는|은)?\\s`).test(rest));
  if (person) rest = rest.replace(new RegExp(`\\s${person}(?:이|가|는|은)?\\s`), ' ');
  const name = rest.replace(/\s+/g, ' ').trim().replace(/\s*(?:썼어|썼다|냈어|결제|사용)$/, '') || '이름 없음';
  const income = /월급|수당|보조비|환급|캐시백|들어옴|받음|입금/.test(name);
  const sorted = classify({ text: name, date, time: '', source: pay, side: income ? 'in' : 'out' }, settings);
  return { date, name: sorted.name || name, amount: money.amount, kind: sorted.kind, category: sorted.category, who: person || who || settings.people[0] || '', pay, source: '직접입력', memo: '', detail: '', flags: [...new Set([...sorted.flags.filter((f) => f !== CHECK), ...(own ? [OWN] : [])])] };
}

// ---------- 받은 파일 ----------

const COLUMN = {
  date: /^(?:거래|이용|승인|사용|결제|매출)?\s*(?:일시|일자|날짜|일)$|^날짜$|(?:거래|이용|승인|사용|결제)\s*(?:일시|일자|날짜|일)/,
  time: /시간|시각/, text: /내용|적요|가맹점|사용처|이용처|거래처|상호|이용\s*내역/, out: /출금|찾으신|지급\s*금?액/, in: /입금|맡기신/,
  amount: /^(?:이용|거래|승인|결제|사용|매출)?\s*금액|^KRW$/, type: /수입\s*\/\s*지출|거래\s*(?:유형|구분|종류)|^구분$|입출금/, cancel: /취소|상태|승인\s*구분/,
  pay: /^자산$|결제\s*수단|카드\s*(?:명|종류)/, category: /분류|카테고리|업종/, memo: /메모|비고|거래\s*기관/,
};
const SKIP = /잔액|수수료|할인|포인트|누적|외화|번호/;

function readHeader(row) {
  const cols = {};
  row.forEach((cell, i) => {
    const name = String(cell ?? '').replace(/\(.*?\)|\s*\n\s*/g, ' ').trim();
    if (!name || name.length > 20 || SKIP.test(name)) return;
    for (const [key, re] of Object.entries(COLUMN)) if (re.test(name)) { if (key === 'category' || key === 'memo') (cols[key] ||= []).push(i); else cols[key] ??= i; break; }
  });
  return cols.date !== undefined && cols.text !== undefined && (cols.amount !== undefined || cols.out !== undefined) ? cols : null;
}

export function readDate(value) {
  const s = String(value ?? '').trim();
  const pad = (n) => String(n).padStart(2, '0');
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const at = new Date(Math.round((Number(s) - 25569) * 86400) * 1000).toISOString();
    return { date: at.slice(0, 10), time: s.includes('.') ? at.slice(11, 16) : '' };
  }
  const m = s.match(/^(\d{4}|\d{2})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d{1,2})/) || s.match(/^(20\d{2})(\d{2})(\d{2})/);
  if (!m || !isDate(`2024-${pad(m[2])}-${pad(m[3])}`)) return null;
  const t = s.slice(m[0].length).match(/(오전|오후)?\s*(\d{1,2}):(\d{2})/);
  const hour = t && (Number(t[2]) % (t[1] ? 12 : 24)) + (t[1] === '오후' ? 12 : 0);
  return { date: `${m[1].length === 2 ? '20' : ''}${m[1]}-${pad(m[2])}-${pad(m[3])}`, time: t ? `${pad(hour)}:${t[3]}` : '' };
}

const number = (v) => { const s = String(v ?? '').replace(/[,\s원₩+]/g, ''); return /^\(?-?\d+(\.\d+)?\)?$/.test(s) ? Number(s.replace(/[()]/g, '')) * (s.startsWith('(') ? -1 : 1) : 0; };

/** 표들에서 내역 표를 찾아 줄을 읽는다: [{ date, time, text, amount, side, pay, extra, memo }] */
export function readTable(tables) {
  let best = null;
  for (const rows of tables) {
    for (let h = 0; h < Math.min(rows.length, 40); h += 1) {
      const cols = readHeader(rows[h]);
      if (!cols) continue;
      const signed = rows.slice(h + 1).some((r) => number(r[cols.amount]) < 0);
      const lines = rows.slice(h + 1).map((r) => {
        const when = readDate(r[cols.date]);
        const text = clean(r[cols.text]);
        if (!when || cols.amount === undefined && cols.out === undefined) return null;
        const type = clean(r[cols.type]);
        const [out, income, amount] = [number(r[cols.out]), number(r[cols.in]), number(r[cols.amount])];
        const state = clean(r[cols.cancel]);
        const value = Math.abs(out || income || amount);
        if (!value) return null;
        let side = '';
        if (out || income) side = out ? 'out' : 'in';
        else if (/입금|수입/.test(type)) side = 'in';
        else if (/출금|지출/.test(type)) side = 'out';
        else if (signed) side = amount < 0 ? 'minus' : 'plus';
        const clock = when.time || (String(r[cols.time] ?? '').match(/\d{1,2}:\d{2}/) || [''])[0].padStart(5, '0').replace(/^0+$/, '');
        const extra = (cols.category || []).map((i) => clean(r[i])).filter(Boolean).join(' ');
        return { date: when.date, time: clock, text: text || extra || type || '이름 없음', amount: value, side, type, pay: clean(r[cols.pay]), extra, memo: (cols.memo || []).map((i) => clean(r[i])).filter(Boolean).join(' '), cancelled: /취소/.test(state) && !/^(취소\s*)?(N|-|아니오|정상)$/i.test(state) };
      }).filter(Boolean);
      if (lines.length && lines.length > (best?.length || 0)) best = lines;
      break;
    }
  }
  if (!best) throw new Error('날짜, 내용, 금액 칸을 찾지 못했습니다. 은행이나 카드사에서 받은 거래내역 파일인지 확인해 주세요.');
  return best;
}

/** 파일 이름과 첫머리에서 어디서 받은 파일인지 찾는다 */
export const guessSource = (fileName, tables, settings) => {
  const head = `${fileName} ${tables.flatMap((t) => t.slice(0, 12)).flat().join(' ')}`.replace(/\s/g, '');
  return settings.sources.find((s) => head.includes(s.name.replace(/\s/g, '')))?.name || (/자산/.test(head) && /수입\/지출/.test(head) ? settings.sources.find((s) => s.type === '가계부')?.name : '') || '';
};

function digest(text) {
  let [a, b] = [0x811c9dc5, 0x1b873593];
  for (const ch of text) { a = Math.imul(a ^ ch.codePointAt(0), 0x01000193); b = Math.imul(b ^ ch.codePointAt(0), 0x85ebca6b) ^ (b >>> 13); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** 파일의 줄을 내역으로 바꾼다. 이미 있는 내역은 다시 넣지 않는다. */
export function plan(lines, { source, who, settings, known }) {
  const card = settings.sources.find((s) => s.name === source)?.type === '카드';
  const rows = lines.map((l) => ({ ...l, side: l.side === 'minus' ? (card ? 'in' : 'out') : l.side === 'plus' ? (card ? 'out' : 'in') : l.side || 'out' }));
  // 취소는 원래 결제와 짝을 지어 함께 뺀다
  let cancelled = 0;
  for (const r of rows.filter((x) => x.cancelled || (card && x.side === 'in'))) {
    const pair = rows.find((x) => x !== r && !x.gone && !x.cancelled && x.side === 'out' && x.amount === r.amount && x.text === r.text && x.date <= r.date);
    if (pair && r.side === 'in') pair.gone = true;
    if (pair || r.cancelled) { r.gone = true; cancelled += 1; }
  }
  const seen = new Map();
  const keys = new Set();
  const loose = []; // 직접 적었거나 다른 곳에서 옮긴 내역. 날짜와 금액으로 견준다
  for (const e of known) if (e.key.startsWith('i_f')) keys.add(e.key); else loose.push(e);
  const fresh = [];
  let same = 0;
  for (const r of rows.filter((x) => !x.gone)) {
    const base = [source, r.date, r.time, r.text, r.amount, r.side].join('|');
    const nth = seen.get(base) || 0;
    seen.set(base, nth + 1);
    const key = `i_f${digest(`${base}|${nth}`)}`;
    if (keys.has(key)) { same += 1; continue; }
    const twin = loose.findIndex((e) => e.date === r.date && e.amount === r.amount && (e.source === source || e.pay === source));
    if (twin >= 0) { loose.splice(twin, 1); same += 1; continue; }
    const sorted = classify({ text: [r.text, r.extra, r.type, r.memo].join(' '), date: r.date, time: r.time, source, side: r.side }, settings);
    const late = sorted.flags.includes('말일') && addDays(r.date, 3).slice(0, 7) !== r.date.slice(0, 7);
    fresh.push({
      key, month: late ? addMonths(r.date.slice(0, 7), 1) : r.date.slice(0, 7), date: r.date, name: sorted.name || r.text, amount: r.amount,
      kind: sorted.kind, category: sorted.category, who, pay: r.pay || source, flags: sorted.flags.filter((f) => f !== '말일'), source, memo: r.memo === r.text ? '' : r.memo, detail: '',
    });
  }
  return { fresh, same, cancelled };
}

// ---------- 저장 ----------

const BODY = '\nJ·MOS 가계부 화면에서 보고 고칩니다. 내역 하나가 위 속성 한 줄입니다.\n';
const blankMonth = (month) => () => fm.build({ entity: '가계부', month, private: true }, BODY);
const blankSettings = () => fm.build({ entity: '가계부', private: true }, '\n가계부의 사람, 목표, 파일을 받은 곳, 분류 규칙입니다. 규칙은 "찾을 말 | 구분 | 분류 | 표시 | 바꿀 이름" 순서입니다.\n');

export const saveMonth = (vault, month, changes) => vault.upsert(monthPath(month), changes, blankMonth(month), `docs(ledger): ${month} ${Object.keys(changes).length}건`);
export const saveSettings = (vault, changes) => vault.upsert(SETTINGS, changes, blankSettings, 'docs(ledger): 설정');
export const newKey = (now = Date.now()) => `i_m${now.toString(36)}`;

export async function saveEntries(vault, list) {
  const byMonth = new Map();
  for (const e of list) byMonth.set(e.month, { ...byMonth.get(e.month), [e.key]: writeEntry(e) });
  let last;
  for (const [month, changes] of byMonth) {
    const r = await saveMonth(vault, month, changes);
    if (!last || r.state !== 'saved') last = r;
  }
  return last;
}

/** 같은 이름을 앞으로도 이렇게 나누게 한다 */
export const ruleFor = (name, e) => ({ [`rule_${digest(name)}`]: [clean(name), e.kind, e.category || '-', e.flags.filter((f) => [OWN, FIXED].includes(f)).join(',') || '-'].join(' | ') });
