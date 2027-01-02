// 적정가 계산과 시장 자료 규칙. 숫자는 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assumptions, doubt, fairValue, keepAssumptions, myAssumptions, scenarios } from '../js/core/dcf.js';
import { average, events, marketNews, marketScore, setFollow, signals, spreadOf, stockNews } from '../js/core/market.js';
import { readHoldings, readPlan, rebalance, writeHoldings, writePlan } from '../js/core/invest.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const inputs = { base_rev_m: 1000, current_op_margin_pct: 20, target_op_margin_pct: 20, rev_growth_5y_pct: 0, terminal_growth_pct: 0, sales_to_capital: 2, wacc_pct: 10, tax_rate_pct: 25, terminal_roic_pct: 20, cash_m: 100, debt_m: 300, shares_m: 100 };

test('성장이 없으면 해마다 버는 돈을 할인율로 나눈 값과 같다', () => {
  // 1000 × 20% × 75% = 150, 150 / 10% = 1500, 빚과 현금을 더하고 빼면 1300, 100주
  assert.ok(Math.abs(fairValue(inputs, { growth: 0, margin: 20, wacc: 10, terminal: 0 }) - 13) < 1e-9);
});

test('성장과 이익률이 오르면 비싸지고 할인율이 오르면 싸진다', () => {
  const base = { growth: 10, margin: 25, wacc: 10, terminal: 3 };
  const at = (x) => fairValue(inputs, { ...base, ...x });
  assert.ok(at({ margin: 30 }) > at({}));
  assert.ok(at({ growth: 15 }) > at({}));
  assert.ok(at({ wacc: 12 }) < at({}));
  const { cases, mean } = scenarios(inputs, base);
  assert.ok(cases[0].value < cases[1].value && cases[1].value < cases[2].value);
  assert.ok(mean > cases[0].value && mean < cases[2].value);
});

test('계산할 수 없는 값은 지어내지 않는다', () => {
  assert.equal(fairValue(inputs, { growth: 5, margin: 20, wacc: 4, terminal: 3.5 }), null);
  assert.equal(assumptions(undefined), null);
  assert.equal(assumptions({ inputs_default: { ...inputs, shares_m: 0 } }), null);
  assert.ok(doubt('AAA', 1, 100) && doubt('AAA', 900, 100));
  assert.equal(doubt('AAA', 80, 100), '');
});

test('내 가정은 종목마다 따로 남고 지울 수 있다', () => {
  const s = memory();
  keepAssumptions(s, 'AAA', { growth: 99, margin: 20, wacc: 10, terminal: 3 });
  keepAssumptions(s, 'BBB', { growth: 5, margin: 20, wacc: 10, terminal: 3 });
  assert.equal(myAssumptions(s, 'AAA').growth, 60);
  keepAssumptions(s, 'AAA', null);
  assert.equal(myAssumptions(s, 'AAA'), null);
  assert.equal(myAssumptions(s, 'BBB').growth, 5);
});

const market = (regime, vix, ten = 4, two = 3) => ({ macro: { regime: { current_regime: regime }, market_proxies: { vix: { latest: vix } }, yield_curve: [{ tenor: '2Y', current: two }, { tenor: '10Y', current: ten }] } });

test('시장 점수는 정한 규칙대로 더한다', () => {
  assert.equal(marketScore(null), null);
  assert.equal(marketScore({}), null);
  const good = marketScore(market('GOLDILOCKS', 14));
  assert.equal(good.score, 60 + good.why.reduce((n, w) => n + w.points, 0));
  assert.equal(good.why[0].points, 18);
  const bad = marketScore(market('STAGFLATION', 30, 3, 4), Array(10).fill('bearish'));
  assert.equal(bad.mode, '방어');
  assert.equal(bad.score, 10);
  assert.equal(spreadOf(market('', 0, 4.17, 4).macro), 0.17);
  assert.equal(marketScore(market('REFLATION', 18), ['bullish']).why.at(-1).points, 4);
});

test('200일선 아래에서는 점수는 그대로 두고 레버리지 중단을 알린다', () => {
  const m = market('REFLATION', 18);
  const pure = marketScore(m, []);
  assert.equal(pure.range, 'QLD 55~70%');
  assert.equal(pure.leveragePaused, false);
  const up = marketScore(m, [], { phase: 'rise', above: true });
  assert.deepEqual([up.score, up.mode, up.range, up.leveragePaused], [pure.score, pure.mode, pure.range, false]);
  const down = marketScore(m, [], { phase: 'broken', above: false });
  assert.deepEqual([down.score, down.mode, down.range, down.leveragePaused], [pure.score, pure.mode, '200일선 이탈로 레버리지 중단', true]);
  assert.match(marketScore(m, [], { phase: 'bear' }).range, /레버리지 중단/);
});

test('종목 신호는 경계값을 지킨다', () => {
  const names = (row) => signals(row, '2026-01-10').map((x) => x.label);
  assert.deepEqual(names({ z_score: -0.69, change_pct: 2.9 }), []);
  assert.deepEqual(names({ z_score: -0.7, change_pct: -3 }), ['눌림', '급락']);
  assert.deepEqual(names({ z_score: 0.85, change_pct: 3 }), ['과열', '급등']);
  assert.deepEqual(names({ next_earnings_date: '2026-01-24' }), ['실적 14일 전']);
  assert.deepEqual(names({ next_earnings_date: '2026-01-09' }), []);
  assert.deepEqual(names({ falsification_triggers: 2 }), ['가설 점검 2건']);
  assert.deepEqual(names({}), []);
  assert.deepEqual(names(null), []);
});

test('뉴스는 겹치지 않고 안전한 주소만 연다', () => {
  const a = { url: 'https://example.com/1', title: 'Fed holds rates', category: 'macro', score: 5, tickers: ['AAA'], published_iso: '2026-01-02' };
  const feed = { picks: [{ ...a, is_pick: true }], items: [a, { ...a, url: 'javascript:alert(1)', title: 'CPI report', score: 9 }, { url: 'https://example.com/3', title: 'New phone', tickers: ['BBB'], published_iso: '2026-01-03' }] };
  const news = marketNews(feed);
  assert.deepEqual(news.map((n) => n.title), ['Fed holds rates', 'CPI report']);
  assert.equal(news[1].url, '');
  assert.deepEqual(stockNews(feed, ['BBB']).map((n) => n.title), ['New phone']);
  assert.deepEqual(marketNews(null), []);
});

test('지난 일정은 빼고 한국 날짜로 보인다', () => {
  const list = events({ quotes: {}, calendar: { macro_events: [{ title: '지난 발표', date_iso: '2026-01-01T13:30:00Z' }, { title: '다음 발표', date_iso: '2026-01-14T19:00:00Z' }], earnings_events: [{ ticker: 'AAA', date: '2026-01-12' }, { ticker: 'ZZZ', date: '2026-01-12' }] } }, ['AAA'], '2026-01-10');
  assert.deepEqual(list.map((e) => [e.date, e.time]), [['2026-01-12', ''], ['2026-01-15', '04:00']]);
});

test('이동평균은 날이 모자라면 비운다', () => assert.deepEqual(average([1, 2, 3, 4], 3), [null, null, 2, 3]));

test('보유분 맞추기의 합은 늘 0이고 다른 설정을 지우지 않는다', () => {
  const s = memory();
  writePlan(s, { daily: 7, strategy: 'M3' });
  writeHoldings(s, [100, 200, 0, 100]);
  assert.deepEqual([readPlan(s).daily, readPlan(s).strategy], [7, 'M3']);
  const moves = rebalance(readHoldings(s), [0.8, 0, 0, 0.2]);
  assert.ok(Math.abs(moves.reduce((n, m) => n + m.change, 0)) < 1e-9);
  assert.equal(moves[0].change, 220);
  assert.equal(rebalance([0, 0, 0, 0], [1, 0, 0, 0]), null);
});

test('관심 종목을 바꿔도 이전 앱의 다른 값은 그대로다', () => {
  const s = memory();
  s.setItem('jmos_follows_v1', JSON.stringify([{ ticker: 'AAA', role: '보유', extra: 1 }]));
  setFollow(s, 'BBB', true);
  setFollow(s, 'BBB', true);
  assert.deepEqual(JSON.parse(s.getItem('jmos_follows_v1')), [{ ticker: 'AAA', role: '보유', extra: 1 }, { ticker: 'BBB', role: '관찰' }]);
  setFollow(s, 'BBB', false);
  assert.equal(JSON.parse(s.getItem('jmos_follows_v1')).length, 1);
});
