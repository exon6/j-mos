// 오늘의 지수 배분 계산. 화면이 매수·매도를 대신 정하지 않고, 정해 둔 규칙을 오늘 숫자에 적용해 보여 준다.

export const TRUTHLINE = 'https://exon6.github.io/truthline/data';
const WORKER = 'https://truthline-proxy.666yuel.workers.dev';
const PLAN_KEY = 'jmos_v18_portfolio_v1';
export const CODES = ['QQQ', 'QLD', 'TQQQ', 'SGOV'];
export const STRATEGIES = { M1: '매수 비중만 조절', M2: '성장형', M3: '균형형', M4: '철벽형' };

const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

export function readPlan(storage) {
  try {
    const p = JSON.parse(storage.getItem(PLAN_KEY) || '{}') || {};
    return { daily: Number(p.dailyIndexKrw) || 12, strategy: STRATEGIES[p.strategy] ? p.strategy : 'M2' };
  } catch (_) {
    return { daily: 12, strategy: 'M2' };
  }
}
/** 이전 앱의 보유 수량 같은 다른 값은 그대로 두고 두 가지만 바꾼다 */
export function writePlan(storage, { daily, strategy }) {
  let old = {};
  try { old = JSON.parse(storage.getItem(PLAN_KEY) || '{}') || {}; } catch (_) { /* 새로 적는다 */ }
  storage.setItem(PLAN_KEY, JSON.stringify({ ...old, dailyIndexKrw: daily, strategy }));
}

export async function getJson(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    return res.ok ? await res.json() : null;
  } catch (_) {
    return null;
  }
}

/** 시장 데이터. 못 받은 것은 null로 두고 화면에 기준일을 밝힌다. */
export async function loadMarket(backtestUrl) {
  const [snapshot, macro, futures, qqq, backtest] = await Promise.all([
    getJson(`${TRUTHLINE}/market_snapshot.json`), getJson(`${TRUTHLINE}/macro.json`), getJson(`${TRUTHLINE}/futures_macro.json`), getJson(`${TRUTHLINE}/tickers/QQQ.json`), getJson(backtestUrl),
  ]);
  const market = { snapshot, macro, futures, qqq, backtest, quotes: {} };
  for (const t of [...(snapshot?.benchmarks || []), ...(snapshot?.tickers || [])]) market.quotes[t.ticker] = t;
  return market;
}
export const loadQuote = async (ticker) => { const q = await getJson(`${WORKER}/api/quote?ticker=${encodeURIComponent(ticker)}`); return q?.ok ? q : null; };

export function vixOf({ macro, futures }) {
  const isVix = (a) => /VIX/i.test(`${a.symbol || ''} ${a.ticker || ''} ${a.name || ''}`);
  const future = (futures?.assets || []).find(isVix);
  if (future) return num(future.price_num ?? future.price);
  const raw = macro?.market_proxies;
  const proxies = Array.isArray(raw) ? raw : Object.entries(raw || {}).map(([symbol, v]) => (typeof v === 'object' ? { symbol, ...v } : { symbol, value: v }));
  const proxy = proxies.find(isVix);
  return proxy ? num(proxy.value ?? proxy.price ?? proxy.latest) : num(macro?.vix);
}

const PHASES = {
  rise: { name: '상승 추세', note: 'QQQ가 200일선 위에 있고 큰 흔들림이 없습니다.' },
  pullback: { name: '상승 중 눌림', note: '200일선은 지키고 있지만 고점에서 내려왔거나 변동성이 커졌습니다.' },
  boost: { name: '200일선 재돌파', note: '하락장 뒤 200일선을 다시 넘은 지 6개월 안쪽입니다.' },
  broken: { name: '200일선 이탈', note: 'QQQ가 200일선 아래입니다. 레버리지를 멈추고 일부를 현금성 자산에 둡니다.' },
  bear: { name: '하락장', note: '200일선 아래에서 고점 대비 20% 넘게 내려왔습니다.' },
  panic: { name: '극단적 하락', note: '200일선 아래에서 고점 대비 30% 넘게 내려왔습니다.' },
};

// 열두 몫 중 몇 몫인지 [QQQ, QLD, TQQQ, SGOV]
const DAILY = {
  M1: { rise: [3, 8, 1, 0], pullback: [0, 9, 3, 0], boost: [0, 9, 3, 0], broken: [8, 4, 0, 0], bear: [0, 6, 6, 0], panic: [0, 2, 10, 0] },
  other: { rise: [2, 8, 2, 0], pullback: [0, 8, 4, 0], boost: [0, 6, 6, 0], broken: [8, 0, 0, 4], bear: [6, 6, 0, 0], panic: [2, 6, 4, 0] },
};
const HELD_BELOW = { M2: [0.8, 0, 0, 0.2], M3: [0.5, 0, 0, 0.5], M4: [0, 0, 0, 1] };

export function allocate(market, plan) {
  const last = market.backtest?.latest || {};
  const bars = (market.qqq?.daily_1y || []).map((b) => Number(b.c ?? b.close)).filter((x) => x > 0);
  const live = bars.length >= 200;
  let price = Number(market.quotes?.QQQ?.price || last.qqq || 0);
  let sma200 = Number(last.sma200 || 0);
  let drop = Number(last.dd_pct ?? 0);
  if (live) {
    sma200 = bars.slice(-200).reduce((a, b) => a + b, 0) / 200;
    const high = Math.max(...bars, price);
    if (!price) price = bars.at(-1);
    drop = (price / high - 1) * 100;
  }
  if (!price || !sma200) return null;
  const gap = (price / sma200 - 1) * 100;
  const found = vixOf(market);
  // 시장 자료를 아예 못 받았으면 VIX를 기준일 값으로, 자료에 VIX만 없으면 평상시 값 17로 본다
  const vix = Number.isNaN(found) ? (market.macro || market.futures ? 17 : Number(last.vix || 20)) : found;
  // 하루 이틀 흔들림에 바뀌지 않도록 200일선보다 2% 낮은 곳까지는 이탈로 보지 않는다
  const above = gap >= -2;
  const boost = Boolean(last.reclaim_boost);
  let phase = 'rise';
  if (!above) phase = drop <= -30 ? 'panic' : drop <= -20 ? 'bear' : 'broken';
  else if (boost) phase = 'boost';
  else if (drop <= -8 || vix >= 22) phase = 'pullback';
  const daily = (DAILY[plan.strategy] || DAILY.other)[phase].map((x) => x / 12);
  let held = null;
  if (plan.strategy !== 'M1') held = !above ? HELD_BELOW[plan.strategy] : boost ? [0, 0.5, 0.5, 0] : [0, 10 / 12, 2 / 12, 0];
  return {
    phase, above, name: PHASES[phase].name, note: above && gap < 0 ? `QQQ가 200일선보다 ${-gap < 0.1 ? '아주 조금' : `${(-gap).toFixed(1)}%`} 아래지만, 2% 넘게 내려가야 이탈로 봅니다.` : PHASES[phase].note, price, sma200, gap, drop, vix, daily, held,
    parts: CODES.map((code, i) => ({ code, share: daily[i], amount: Number((plan.daily * daily[i]).toFixed(1)) })).filter((x) => x.share > 0),
    live, asOf: live ? String(market.snapshot?.generated_at || market.snapshot?.updated_at || '').slice(0, 10) : last.date || '',
  };
}

export const allocationLine = (a, plan) => `오늘 ${plan.daily}만 원: ${a.parts.map((p) => `${p.code} ${p.amount}만`).join(' · ')}`;

/** 가치평가 노트를 표로 볼 값 */
export function valuations(vault) {
  return vault.list((n) => n.props.type === 'valuation' && n.props.ticker).map((n) => ({
    path: n.path, ticker: String(n.props.ticker).toUpperCase(), company: String(n.props.company || ''),
    price: Number(n.props.current_price) || 0, value: Number(n.props.intrinsic_value) || 0,
    margin: Number(n.props.mos_pct) || 0, chance: Number(n.props.prob_undervalued) || 0,
    updated: String(n.props.updated || n.mtime || '').slice(0, 10),
  })).sort((a, b) => b.margin - a.margin);
}

/** 투자 화면에서만 쓰는 뉴스와 일정 */
export async function loadExtras() {
  const [news, calendar] = await Promise.all([getJson(`${TRUTHLINE}/news_feed.json`), getJson(`${TRUTHLINE}/calendar.json`)]);
  return { news, calendar };
}

const HOLD_KEYS = [...CODES];
export function readHoldings(storage) {
  try { const h = JSON.parse(storage.getItem(PLAN_KEY) || '{}')?.holdings || {}; return HOLD_KEYS.map((k) => Number(h[k]) || 0); } catch (_) { return [0, 0, 0, 0]; }
}
export function writeHoldings(storage, amounts) {
  let old = {};
  try { old = JSON.parse(storage.getItem(PLAN_KEY) || '{}') || {}; } catch (_) { /* 새로 적는다 */ }
  storage.setItem(PLAN_KEY, JSON.stringify({ ...old, holdings: { ...old.holdings, ...Object.fromEntries(HOLD_KEYS.map((k, i) => [k, amounts[i]])) } }));
}
/** 보유 비중 규칙에 맞추려면 무엇을 얼마나 사고팔아야 하는지. 합은 늘 0이다. */
export function rebalance(amounts, target) {
  const total = amounts.reduce((a, b) => a + b, 0);
  return total > 0 && target ? amounts.map((now, i) => ({ code: CODES[i], now, target: total * target[i], change: total * target[i] - now })) : null;
}
