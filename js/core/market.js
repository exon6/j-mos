// 시장과 종목 자료. 받지 못한 값은 지어내지 않고 비워 둔다.

import { day, daysBetween, today } from './util.js';
import { getJson, loadQuote, TRUTHLINE, vixOf } from './invest.js';

const FOLLOWS = 'jmos_follows_v1';
const DEFAULTS = ['QLD', 'NVDA', 'AVGO', 'TSM', 'MU', 'AMD', 'GOOGL', 'MSFT', 'AAPL', 'AMZN', 'META', 'TSLA', 'PLTR', 'MRVL', 'LLY'];
const NAMES = { QLD: '나스닥100 2배', TQQQ: '나스닥100 3배', QQQ: '나스닥100', SPY: 'S&P 500', NVDA: '엔비디아', AVGO: '브로드컴', TSM: 'TSMC', MU: '마이크론', GOOGL: '알파벳', MSFT: '마이크로소프트', AAPL: '애플', AMZN: '아마존', META: '메타', TSLA: '테슬라', PLTR: '팔란티어', MRVL: '마벨', LLY: '일라이 릴리', AMD: 'AMD', COIN: '코인베이스', NFLX: '넷플릭스', ORCL: '오라클', VRT: '버티브', VST: '비스트라', CEG: '컨스텔레이션', SPCX: '스페이스X', ANT: '앤트로픽' };

const val = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
export const tickerOf = (v) => { const t = String(v || '').trim().toUpperCase(); return /^[A-Z0-9][A-Z0-9.\-]{0,9}$/.test(t) ? t : ''; };
export const nameOfTicker = (t, row) => NAMES[t] || row?.name || t;

// ---------- 관심 종목 (이전 앱과 같은 자리에 둔다) ----------

function follows(storage) {
  try {
    const saved = JSON.parse(storage.getItem(FOLLOWS) || 'null');
    if (Array.isArray(saved)) return saved.filter((x) => tickerOf(x?.ticker));
  } catch (_) { /* 기본 목록을 쓴다 */ }
  return DEFAULTS.map((ticker) => ({ ticker, role: '관찰' }));
}
export function setFollow(storage, ticker, on) {
  const rest = follows(storage).filter((x) => tickerOf(x.ticker) !== ticker);
  storage.setItem(FOLLOWS, JSON.stringify(on ? [...rest, { ticker, role: '관찰' }] : rest));
}

const stockNotes = (vault) => vault.list((n) => n.folder === '6. Resources/Stocks' && n.props.kind === '종목' && tickerOf(n.props.ticker));
/** 볼트의 보유 종목이 먼저, 그다음 관심 종목 */
export function myStocks(vault, storage) {
  const held = new Set(stockNotes(vault).filter((n) => /보유/.test(String(n.props.position))).map((n) => tickerOf(n.props.ticker)));
  const watch = [...stockNotes(vault).map((n) => tickerOf(n.props.ticker)), ...follows(storage).map((x) => tickerOf(x.ticker))].filter((t) => !held.has(t));
  return { held: [...held].sort(), watch: [...new Set(watch)], followed: new Set(follows(storage).map((x) => tickerOf(x.ticker))) };
}

// ---------- 시장 점수 ----------

export function spreadOf(macro) {
  const at = (t) => val(macro?.yield_curve?.find((x) => String(x.tenor).toUpperCase() === t)?.current);
  const [long, short] = [at('10Y'), at('2Y')];
  return val(macro?.spread_10y_2y) ?? (long !== null && short !== null ? Number((long - short).toFixed(2)) : null);
}

const REGIMES = [['GOLDILOCKS', 18, '성장은 오르고 물가는 내리는 국면'], ['REFLATION', 8, '성장과 물가가 함께 오르는 국면'], ['STAGFLATION', -22, '성장은 내리고 물가는 오르는 국면'], ['DEFLATION', -18, '성장과 물가가 함께 내리는 국면'], ['RECESSION', -18, '경기 침체 국면']];

/** 60점에서 시작해 국면, 변동성, 금리차, 내가 모은 뉴스로 더하고 뺀다. 이유를 함께 돌려준다. allocate 결과를 주면 200일선 아래일 때 레버리지 중단을 알린다. */
export function marketScore(market, stances = [], allocation = null) {
  if (!market?.macro?.regime) return null;
  const regime = String(market.macro.regime.current_regime || '').toUpperCase();
  const why = [];
  const add = (points, text) => { if (points) why.push({ points, text }); };
  const found = REGIMES.find(([id]) => regime.includes(id));
  if (found) add(found[1], found[2]);
  const vix = val(vixOf(market));
  if (vix !== null) {
    if (vix <= 16) add(10, `VIX ${vix.toFixed(1)}, 시장이 차분함`);
    else if (vix >= 25) add(-18, `VIX ${vix.toFixed(1)}, 시장이 크게 흔들림`);
    else if (vix >= 20) add(-8, `VIX ${vix.toFixed(1)}, 흔들림이 커짐`);
  }
  const spread = spreadOf(market.macro);
  if (spread !== null && spread < 0) add(-10, '장단기 금리가 뒤집힘');
  const recent = stances.slice(0, 10);
  add(Math.max(-15, Math.min(15, (recent.filter((s) => s === 'bullish').length - recent.filter((s) => s === 'bearish').length) * 4)), '내가 모은 매크로 뉴스의 분위기');
  const score = Math.max(10, Math.min(95, Math.round(60 + why.reduce((n, x) => n + x.points, 0))));
  const [mode, range] = score >= 72 ? ['공격 유지', 'QLD 70~80%'] : score < 45 ? ['방어', 'QLD 35~50%, 현금 늘리기'] : ['표준', 'QLD 55~70%'];
  // 점수는 그대로 두고, 200일선 아래라 레버리지를 멈추는 국면이면 표시하는 비중 안내만 바꾼다
  const paused = Boolean(allocation) && (allocation.above === false || ['broken', 'bear', 'panic'].includes(allocation.phase));
  return { score, mode, range: paused ? '200일선 이탈로 레버리지 중단' : range, why, vix, spread, regime: found?.[2] || '', leveragePaused: paused };
}

export const macroStances = (vault) => vault.list((n) => n.path.startsWith('10. Equity Desk/01_Macro_Desk/Clippings/') || n.props.entity === '매크로뉴스')
  .sort((a, b) => String(b.props.captured || b.mtime).localeCompare(String(a.props.captured || a.mtime))).map((n) => n.props.macro_stance);

// ---------- 종목 신호 ----------

const NOTABLE = { 눌림: 3, 과열: 3, 급등: 2, 급락: 2 };
/** 지금 볼 까닭이 있는 종목에 우리말 꼬리표를 단다 */
export function signals(row, base = today()) {
  if (!row) return [];
  const out = [];
  const z = val(row.z_score);
  const move = val(row.change_pct);
  const broken = val(row.falsification_triggers) || 0;
  const room = val(row.truthline_upside_pct) ?? val(row.margin_of_safety_pct);
  if (broken) out.push({ label: `가설 점검 ${broken}건`, weight: 1 + broken });
  if (z !== null && z <= -0.7) out.push({ label: room !== null && room >= 15 && !broken ? '눌림, 적정가 여유' : '눌림', weight: NOTABLE.눌림 });
  if (z !== null && z >= 0.85) out.push({ label: '과열', weight: NOTABLE.과열 });
  if (move !== null && Math.abs(move) >= 3) out.push({ label: move > 0 ? '급등' : '급락', weight: NOTABLE.급등 });
  const wait = day(row.next_earnings_date) ? daysBetween(row.next_earnings_date, base) : null;
  if (wait !== null && wait >= 0 && wait <= 14) out.push({ label: wait ? `실적 ${wait}일 전` : '오늘 실적', weight: 4 });
  return out;
}

// ---------- 뉴스와 일정 ----------

const MACRO_WORDS = /\b(fed|fomc|powell|cpi|pce|inflation|payrolls?|unemployment|gdp|treasury|yields?|rate (cut|hike)s?|tariffs?|opec|recession|s&p 500|nasdaq|vix)\b|연준|금리|인플레|고용|국채|관세|유가|물가|나스닥/i;
/** 자동으로 붙인 뜻 없는 우리말 제목 대신 원문 제목을 보인다 */
const newsItem = (n) => ({
  title: (n.ai_translated ?? !/^\[/.test(n.title_ko || '[')) && n.title_ko ? n.title_ko : n.title,
  summary: n.ai_translated ?? !/시그널\(/.test(n.summary_ko || '') ? n.summary_ko || '' : '',
  url: /^https?:\/\//.test(n.url || '') ? n.url : '', source: n.source || '', when: String(n.published_kst || '').replace(' KST', ''), at: n.published_iso || '',
  tickers: n.tickers || [], mood: { bullish: '호재', bearish: '악재' }[n.sentiment] || '',
});
function unique(list) {
  const seen = new Set();
  return list.filter((n) => { const k = n.url || n.title; return k && !seen.has(k) && seen.add(k); });
}
export function marketNews(feed, limit = 6) {
  const all = unique([...(feed?.picks || []), ...(feed?.items || [])]).filter((n) => n.category !== 'sec_8k');
  const macro = all.filter((n) => n.category === 'macro' || MACRO_WORDS.test(`${n.title} ${n.title_ko}`));
  const rank = (n) => (n.is_pick ? 100 : 0) + (n.score || 0);
  return macro.sort((a, b) => rank(b) - rank(a)).slice(0, limit).map(newsItem);
}
export function stockNews(feed, tickers, extra = [], limit = 6) {
  const want = new Set(tickers);
  const mine = [...(feed?.picks || []), ...(feed?.items || [])].filter((n) => n.tickers?.some((t) => want.has(t)));
  return unique([...extra, ...mine]).sort((a, b) => String(b.published_iso).localeCompare(String(a.published_iso))).slice(0, limit).map(newsItem);
}

export function events(market, tickers, base = today(), span = 45) {
  const want = new Set(tickers);
  const near = (d) => { const n = day(d) ? daysBetween(d, base) : -1; return n >= 0 && n <= span; };
  const inKorea = (iso) => { const t = new Date(iso); return Number.isNaN(+t) ? { date: '', time: '' } : { date: t.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }), time: t.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }) }; };
  const macro = (market.calendar?.macro_events || []).map((e) => ({ ...inKorea(e.date_iso), title: e.title, note: [e.forecast && `예상 ${e.forecast}`, e.previous && `이전 ${e.previous}`].filter(Boolean).join(', ') }));
  const dates = new Map((market.calendar?.earnings_events || []).filter((e) => want.has(e.ticker)).map((e) => [e.ticker, e.date]));
  for (const t of want) { const d = market.quotes?.[t]?.next_earnings_date; if (d && !dates.has(t)) dates.set(t, d); }
  const earnings = [...dates].map(([ticker, date]) => ({ date: day(date), time: '', ticker, title: `${nameOfTicker(ticker, market.quotes?.[ticker])} 실적`, note: '' }));
  return [...macro, ...earnings].filter((e) => near(e.date)).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
}

// ---------- 종목 하나 ----------

const cache = new Map();
/** 종목 자세한 자료. TRUTHLINE에 없으면 시세만이라도 받는다. */
export function stockDetail(ticker) {
  const kept = cache.get(ticker);
  if (kept && Date.now() - kept.at < 600000) return kept.job;
  const job = getJson(`${TRUTHLINE}/tickers/${encodeURIComponent(ticker)}.json`).then(async (d) => {
    if (d?.ticker === ticker) return { ...d, full: true };
    const q = await loadQuote(ticker);
    if (!q) cache.delete(ticker);
    return q ? { ticker, ...q, daily_1y: q.daily_1y || q.daily || [], full: false } : null;
  });
  cache.set(ticker, { at: Date.now(), job });
  return job;
}

export function average(values, days) {
  let sum = 0;
  return values.map((v, i) => { sum += v; if (i >= days) sum -= values[i - days]; return i >= days - 1 ? sum / days : null; });
}

/** 옵션 자료를 우리말 문장으로 */
export function optionNotes(o) {
  const out = [];
  const z = val(o?.z_score);
  if (z !== null) out.push(z <= -0.7 ? '이번 달 예상 범위의 아래쪽에 있습니다. 많이 눌린 자리입니다.' : z >= 0.85 ? '이번 달 예상 범위의 위쪽에 있습니다. 따라 사기에는 부담이 큽니다.' : '이번 달 예상 범위의 가운데쯤에 있습니다.');
  if (o?.gamma_regime === 'LONG_GAMMA') out.push('옵션 거래가 급등락을 누그러뜨리는 쪽으로 쌓여 있습니다.');
  if (o?.gamma_regime === 'SHORT_GAMMA') out.push('옵션 거래가 움직임을 키우는 쪽으로 쌓여 있습니다. 지지선이 깨지면 더 빨리 내릴 수 있습니다.');
  if (val(o?.band_width_pct) >= 12) out.push(`한 달 예상 폭이 ±${val(o.band_width_pct).toFixed(1)}%로 넓습니다.`);
  return out;
}
