// 적정가 계산. 기업이 앞으로 벌 현금(FCFF)을 지금 값으로 바꾼다.
// 5년을 해마다 계산하고, 그 뒤는 영구 성장률로 이어진다고 본다. TRUTHLINE의 적정가와 같은 식이다.

export const LIMITS = { growth: [-10, 60], margin: [0, 80], wacc: [6, 18], terminal: [1, 4.5] };
const KEY = 'jmos_dcf_v2';

/** 받은 자료에서 이 종목의 기본 가정을 읽는다. 계산할 수 없으면 null. */
export function assumptions(valuation) {
  const i = valuation?.inputs_default;
  const got = i && { growth: Number(i.rev_growth_5y_pct), margin: Number(i.target_op_margin_pct), wacc: Number(i.wacc_pct), terminal: Number(i.terminal_growth_pct) };
  const facts = i && [i.base_rev_m, i.shares_m, i.sales_to_capital, i.terminal_roic_pct];
  return got && Object.values(got).every(Number.isFinite) && facts.every((x) => Number(x) > 0) ? got : null;
}

/** 한 주의 적정가. 영구 성장률이 할인율에 너무 가까우면 값이 끝없이 커지므로 계산하지 않는다. */
export function fairValue(i, a) {
  const [g0, end, w, tg] = [a.growth, a.margin, a.wacc, a.terminal].map((x) => x / 100);
  if (w - tg < 0.01) return null;
  const now = Number(i.current_op_margin_pct || 0) / 100;
  const keep = 1 - Number(i.tax_rate_pct || 0) / 100;
  let sales = Number(i.base_rev_m);
  let value = 0;
  let profit = 0;
  for (let year = 1; year <= 5; year += 1) {
    const next = sales * (1 + g0 - (g0 - tg) * 0.06 * year);
    profit = next * (now + (end - now) * (year / 5)) * keep;
    value += (profit - (next - sales) / i.sales_to_capital) / (1 + w) ** year;
    sales = next;
  }
  value += (profit * (1 + tg) * (1 - tg / (i.terminal_roic_pct / 100))) / (w - tg) / (1 + w) ** 5;
  const perShare = (value - Number(i.debt_m || 0) + Number(i.cash_m || 0)) / i.shares_m;
  return Number.isFinite(perShare) ? perShare : null;
}

const clamp = (a) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Number(Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v)).toFixed(2))]));
/** 기준 가정을 조금 나쁘게, 조금 좋게 바꾼 세 경우와 확률(25·50·25)로 더한 값 */
export function scenarios(i, a) {
  const cases = [
    ['나쁠 때', clamp({ growth: a.growth - 5, margin: a.margin - 3, wacc: a.wacc + 0.9, terminal: a.terminal - 0.4 }), 0.25],
    ['기준', a, 0.5],
    ['좋을 때', clamp({ growth: a.growth + 5, margin: a.margin + 2.5, wacc: a.wacc - 0.6, terminal: a.terminal + 0.3 }), 0.25],
  ].map(([name, with_, chance]) => ({ name, ...with_, chance, value: fairValue(i, with_) }));
  const mean = cases.every((c) => c.value !== null) ? cases.reduce((n, c) => n + c.value * c.chance, 0) : null;
  return { cases, mean };
}

/** 가격과 너무 동떨어진 값은 대개 자료 문제다. 믿지 말아야 할 까닭을 말해 준다. */
export function doubt(ticker, value, price) {
  if (ticker === 'TSM') return '이 자료는 대만 본주 수로 나눈 값입니다. 미국 주식 1주는 본주 5주이므로 다섯 배로 읽어야 맞습니다.';
  if (!(price > 0) || value === null) return '';
  return value < price * 0.3 || value > price * 3 ? '지금 가격과 너무 동떨어진 값입니다. 재무 자료가 어긋났거나 아직 이익이 적은 회사일 수 있으니 그대로 믿지 마세요.' : '';
}

const load = (storage) => { try { return JSON.parse(storage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } };
export const myAssumptions = (storage, ticker) => load(storage)[ticker] || null;
export function keepAssumptions(storage, ticker, a) {
  const all = load(storage);
  if (a) all[ticker] = clamp(a); else delete all[ticker];
  storage.setItem(KEY, JSON.stringify(all));
}
