import { CODES, STRATEGIES, allocate, loadExtras, loadQuote, readHoldings, readPlan, rebalance, valuations, writeHoldings, writePlan } from '../core/invest.js';
import { average, events, macroStances, marketNews, marketScore, myStocks, nameOfTicker, signals, stockNews, tickerOf } from '../core/market.js';
import { stocksDue, tradesDue } from '../core/records.js';
import { day, daysBetween, koreanDate, today } from '../core/util.js';
import { chart, drawCharts, place, spark } from '../charts.js';
import { field, html, list, nameOf, noteHref, noteRow, options, section } from '../html.js';

export const wide = true;
export const usd = (v) => (Number.isFinite(Number(v)) && v !== null ? `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '-');
export const pct = (v, digits = 1) => (Number.isFinite(Number(v)) && v !== null && v !== undefined ? `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(digits)}%` : '-');
export const stockHref = (t) => `#stock/${encodeURIComponent(t)}`;

const TABS = [['', '오늘'], ['market', '시장'], ['strategy', '전략']];
const quotes = {};
let extras = null;
let picked = 'mine';
let newsFrom = 'market';
let period = 'real_16y';

export function render(app, arg) {
  const tab = TABS.some(([id]) => id === arg) ? arg : '';
  const body = !app.market || app.market.loading ? html`<p class="empty">시장 자료를 불러오는 중입니다.</p>` : { '': overview, market: marketTab, strategy: strategyTab }[tab](app);
  return { title: '투자', body: html`<div class="links tabs">${TABS.map(([id, label]) => html`<a href="#invest${id ? `/${id}` : ''}" ${id === tab ? html`aria-current="true"` : ''}>${label}</a>`)}</div>${body}` };
}

const quoteOf = (app, t) => ({ ...app.market?.quotes?.[t], ...quotes[t] });
const stale = (app) => { const at = day(app.market?.snapshot?.generated_at); return at && daysBetween(today(), at) > 3 ? at : ''; };

// ---------- 오늘 ----------

function bar(parts) {
  let x = 0;
  return html`<svg class="alloc" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="${parts.map((p) => `${p.code} ${Math.round(p.share * 100)}%`).join(', ')}">${parts.map((p) => { const at = x; x += p.share * 100; return html`<rect class="is-${p.code.toLowerCase()}" x="${at}" y="0" width="${Math.max(0, p.share * 100 - 0.4)}" height="10"/>`; })}</svg>`;
}

function allocation(app) {
  const plan = readPlan(localStorage);
  const a = allocate(app.market, plan);
  if (!a) return html`<p class="empty">시장 자료를 받지 못했습니다. 인터넷 연결을 확인해 주세요.</p>`;
  return html`<section class="block"><div class="block__head"><h2>오늘 ${plan.daily}만 원</h2><a href="#invest/strategy">금액과 전략 바꾸기</a></div>
    ${bar(a.parts)}
    <ul class="amounts">${a.parts.map((p) => html`<li><i class="key key--bar is-${p.code.toLowerCase()}"></i><b>${p.code}</b> <strong>${p.amount}만</strong></li>`)}</ul>
    <p><b>${a.name}.</b> ${a.note}</p></section>`;
}

const vixWord = (v) => (v === null ? '자료 없음' : v >= 25 ? '크게 흔들림' : v >= 20 ? '흔들림이 커짐' : '차분함');
const tile = (label, value, note, values = []) => html`<li><span>${label}</span><b>${value}</b><small>${note}</small>${spark(values)}</li>`;

function mood(app, more = '') {
  const score = marketScore(app.market, macroStances(app.vault), allocate(app.market, readPlan(localStorage)));
  const m = app.market.macro;
  const series = (id) => m?.indicators?.[id];
  if (!score) return '';
  const curve = series('T10Y2Y');
  const credit = series('BAMLH0A0HYM2');
  return section('시장 상태', html`<ul class="tiles">
      ${tile('시장 점수', `${score.score}점`, `${score.mode}. ${score.range}`)}
      ${tile('VIX (흔들림)', score.vix === null ? '-' : score.vix.toFixed(1), vixWord(score.vix), m.market_proxies?.vix?.sparkline)}
      ${tile('10년-2년 금리차', score.spread === null ? '-' : `${score.spread.toFixed(2)}%p`, score.spread === null ? '자료 없음' : score.spread < 0 ? '뒤집힘, 침체 경계' : '정상', curve?.sparkline)}
      ${credit ? tile('기업 신용 위험', `${credit.latest.toFixed(2)}%p`, credit.latest >= 5 ? '돈줄이 조여짐' : '안정', credit.sparkline) : ''}</ul>
    <details id="score-why"><summary>점수를 매긴 까닭</summary><ul class="plain-list"><li>시작 점수 60점</li>${score.why.map((w) => html`<li>${w.points > 0 ? '+' : ''}${w.points}점: ${w.text}</li>`)}</ul><p class="hint">정해 둔 규칙으로 더한 참고 점수입니다. 사고팔라는 신호가 아닙니다.</p></details>`, more);
}

/** 오늘 화면에 두는 짧은 요약: 시장 상태 세 칸과 눈여겨볼 내 종목 */
export function glance(app, dated) {
  if (!app.market || app.market.loading) return html`<p class="empty">시장 자료를 불러오는 중입니다.</p>`;
  const score = marketScore(app.market, macroStances(app.vault));
  const close = (app.market.qqq?.daily_1y || []).map((b) => Number(b.c)).filter((c) => c > 0);
  const line = close.length >= 200 ? average(close, 200).at(-1) : null;
  const gap = line ? (close.at(-1) / line - 1) * 100 : null;
  const { held, watch } = myStocks(app.vault, localStorage);
  const weight = (r) => r.tags.reduce((n, x) => n + x.weight, 0);
  const notable = [...held, ...watch].map((t) => ({ t, q: quoteOf(app, t), tags: signals(quoteOf(app, t)) })).filter((r) => r.tags.length).sort((a, b) => weight(b) - weight(a));
  const old = dated ? '' : stale(app);
  return html`${score ? html`<ul class="tiles tiles--three">
      ${tile('시장 점수', `${score.score}점`, score.mode)}
      ${tile('VIX (흔들림)', score.vix === null ? '-' : score.vix.toFixed(1), vixWord(score.vix))}
      ${tile('QQQ 추세', gap === null ? '-' : pct(gap), gap === null ? '자료 없음' : gap >= 0 ? '200일선 위' : '200일선 아래')}</ul>` : ''}
    ${old ? html`<p class="hint">시장 자료가 ${koreanDate(old)}에 멈춰 있습니다.</p>` : ''}
    ${notable.length ? html`<h3>살펴볼 종목</h3><ul class="list">${notable.slice(0, 3).map(({ t, q, tags }) => html`<li><a class="row" href="${stockHref(t)}"><span class="row__title">${nameOfTicker(t, q)}<small class="under">${tags.map((x) => x.label).join(', ')}</small></span><span class="row__meta">${pct(q.change_pct)}</span></a></li>`)}</ul>` : ''}`;
}

function trend(app) {
  const bars = (app.market.qqq?.daily_1y || []).filter((b) => Number(b.c) > 0);
  if (bars.length < 60) return '';
  const close = bars.map((b) => Number(b.c));
  return section('QQQ와 200일선', chart('qqq', {
    label: 'QQQ 최근 1년 가격과 200일 이동평균', x: bars.map((b) => b.d.slice(2, 7).replace('-', '/')), full: bars.map((b) => b.d),
    series: [{ name: 'QQQ', values: close, tone: 'main' }, { name: '200일선', values: average(close, 200), tone: 'c2' }], format: usd, axis: (v) => `$${Math.round(v)}`,
  }), html`<a href="${stockHref('QQQ')}">트레이딩뷰로 보기</a>`);
}

function stocks(app) {
  const mine = myStocks(app.vault, localStorage);
  const now = today();
  const rows = [...mine.held, ...mine.watch].map((t) => ({ t, q: quoteOf(app, t), held: mine.held.includes(t), tags: signals(quoteOf(app, t), now) }));
  const weight = (r) => r.tags.reduce((n, x) => n + x.weight, 0);
  const shown = { mine: rows.filter((r) => r.held), watch: rows.filter((r) => !r.held), notable: rows.filter((r) => r.tags.length).sort((a, b) => weight(b) - weight(a)) };
  if (!shown.mine.length && picked === 'mine') picked = 'watch';
  return section('내 종목', html`<div class="links picks">${[['mine', '보유'], ['watch', '관심'], ['notable', '살펴볼 것']].map(([id, label]) => html`<button type="button" class="pick" data-act="pick" data-arg="${id}" aria-pressed="${id === picked ? 'true' : 'false'}">${label} ${shown[id].length}</button>`)}</div>
    ${shown[picked].length ? html`<ul class="stocks">${shown[picked].map(stockRow)}</ul>` : html`<p class="empty">${picked === 'notable' ? '크게 움직이거나 눈에 띄는 종목이 없습니다.' : '종목이 없습니다.'}</p>`}
    <form data-act="openStock" class="finder"><label class="sr" for="ticker">다른 종목 보기</label><input id="ticker" name="ticker" list="all-tickers" placeholder="다른 종목 찾기 (티커나 이름)" autocomplete="off" required><datalist id="all-tickers">${(app.market.snapshot?.tickers || []).map((x) => html`<option value="${x.ticker}">${x.name}</option>`)}</datalist><button type="submit">보기</button></form>`);
}

const stockRow = ({ t, q, tags }) => html`<li><a href="${stockHref(t)}"><span class="stocks__name"><b>${nameOfTicker(t, q)}</b><small>${t}</small></span>
  <span class="stocks__price">${q.price ? html`<b>${usd(q.price)}</b><small>${pct(q.change_pct)}</small>` : html`<small>시세 없음</small>`}</span>${place(q.z_score)}
  ${tags.length ? html`<span class="tags">${tags.map((x) => html`<em>${x.label}</em>`)}</span>` : ''}</a></li>`;

export const newsList = (items, empty) => (items.length ? html`<ul class="news">${items.map((n) => html`<li>${n.url ? html`<a href="${n.url}" target="_blank" rel="noopener noreferrer">${n.title}</a>` : n.title}<small>${[n.when, n.source, n.mood, n.tickers.slice(0, 3).join(' ')].filter(Boolean).join(' · ')}</small></li>`)}</ul>` : html`<p class="empty">${empty}</p>`);

function news(app) {
  const { held, watch } = myStocks(app.vault, localStorage);
  const items = !extras ? null : newsFrom === 'market' ? marketNews(extras.news) : stockNews(extras.news, [...held, ...watch]);
  return section('뉴스', html`<div class="links picks">${[['market', '시장'], ['stocks', '내 종목']].map(([id, label]) => html`<button type="button" class="pick" data-act="newsFrom" data-arg="${id}" aria-pressed="${id === newsFrom ? 'true' : 'false'}">${label}</button>`)}</div>
    ${items ? newsList(items, extras.news ? '해당하는 뉴스가 없습니다.' : '뉴스를 받지 못했습니다.') : html`<p class="empty">불러오는 중입니다.</p>`}`);
}

function schedule(app) {
  if (!extras) return '';
  const { held, watch } = myStocks(app.vault, localStorage);
  const due = events({ ...app.market, calendar: extras.calendar }, [...held, ...watch]);
  return section('다가오는 일정', due.length ? html`<ul class="list">${due.slice(0, 8).map((e) => html`<li><${e.ticker ? 'a' : 'div'} class="row" ${e.ticker ? html`href="${stockHref(e.ticker)}"` : ''}><span class="row__title">${e.title}${e.note ? html`<small class="under">${e.note}</small>` : ''}</span><span class="row__meta">${koreanDate(e.date)} ${e.time}</span></${e.ticker ? 'a' : 'div'}></li>`)}</ul>` : html`<p class="empty">45일 안에 잡힌 일정이 없습니다.</p>`);
}

function overview(app) {
  const now = today();
  const due = stocksDue(app.vault, now);
  const trades = tradesDue(app.vault, now);
  const old = stale(app);
  return html`${old ? html`<p class="notice">종목과 시장 자료가 ${koreanDate(old)}에 멈춰 있습니다. 오늘 상황과 다를 수 있습니다.</p>` : ''}
    <div class="cols"><div>${allocation(app)}${stocks(app)}${trend(app)}${schedule(app)}</div>
    <div>${mood(app, html`<a href="#invest/market">자세히</a>`)}${due.length || trades.length ? section('점검할 것', list([...due.map((n) => { const late = day(n.props.next_review) ? daysBetween(now, n.props.next_review) : null; return html`<li><a class="row" href="${tickerOf(n.props.ticker) ? stockHref(tickerOf(n.props.ticker)) : noteHref(n.path)}"><span class="row__title">${nameOf(n)}</span><span class="row__meta ${late ? 'is-late' : ''}">${late === null ? '점검일 없음' : late ? `${late}일 지남` : '오늘'}</span></a></li>`; }), ...trades.map((n) => noteRow(n, '매매 복기'))], '')) : ''}${news(app)}</div></div>`;
}

// ---------- 시장 ----------

function quadrant(regime) {
  const path = regime?.trajectory_4m || [];
  if (!path.length) return '';
  const at = (v) => Math.max(-2.4, Math.min(2.4, Number(v) || 0)) / 2.4;
  const pts = path.map((p) => ({ x: 160 + at(p.growth_z) * 150, y: 110 - at(p.inflation_z) * 100, month: `${Number(p.month.slice(5))}월` }));
  return html`<svg class="quad" viewBox="0 0 320 220" role="img" aria-label="성장과 물가로 본 최근 넉 달의 경기 흐름"><rect x="1" y="1" width="318" height="218" rx="10"/><path class="grid" d="M160,2V218M2,110H318"/>
    <text x="12" y="22">성장↓ 물가↑</text><text x="308" y="22" text-anchor="end">성장↑ 물가↑</text><text x="12" y="208">성장↓ 물가↓</text><text x="308" y="208" text-anchor="end">성장↑ 물가↓</text>
    <path class="line tone-main" d="${pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('')}"/>
    ${pts.map((p, i) => html`<circle class="dot tone-main" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${i === pts.length - 1 ? 6 : 4}"/>`)}
    <text x="${pts.at(-1).x + (pts.at(-1).x > 260 ? -10 : 10)}" y="${Math.max(42, pts.at(-1).y + 22)}" text-anchor="${pts.at(-1).x > 260 ? 'end' : 'start'}">${pts.at(-1).month}</text></svg>`;
}

const INDICATORS = [['CPIAUCSL', '소비자물가 (1년 전 대비)', 1], ['PCEPILFE', '근원 물가 PCE (1년 전 대비)', 1], ['UNRATE', '실업률'], ['FEDFUNDS', '기준금리'], ['DGS10', '미국 10년 금리'], ['BAMLH0A0HYM2', '기업 신용 위험'], ['UMCSENT', '소비자 심리'], ['INDPRO', '산업생산 (1년 전 대비)', 1], ['M2SL', '통화량 M2 (1년 전 대비)', 1]];

function marketTab(app) {
  const { macro, futures } = app.market;
  if (!macro) return html`<p class="empty">시장 자료를 받지 못했습니다.</p>`;
  const book = macro.regime?.playbook;
  const curve = macro.yield_curve || [];
  const pulse = app.vault.info.macro_pulse;
  return html`<div class="cols"><div>
      ${mood(app)}
      ${section('경기 흐름', html`<div class="split">${quadrant(macro.regime)}<div><p>${book?.summary_ko || ''}</p><p class="hint">점은 최근 넉 달의 자리이고, 큰 점이 가장 최근입니다.</p></div></div>`)}
      ${curve.length ? section('미국 금리 곡선', chart('curve', { label: '만기별 미국 국채 금리', x: curve.map((c) => c.tenor.replace('M', '개월').replace('Y', '년')), series: [{ name: '지금', values: curve.map((c) => c.current), tone: 'main' }, { name: '3개월 전', values: curve.map((c) => c.three_months_ago), tone: 'quiet' }], format: (v) => `${v.toFixed(2)}%`, axis: (v) => `${v.toFixed(1)}%`, height: 200 })) : ''}
      ${pulse ? section('내 매크로 진단', html`<p>${plain(pulse.regime)}. 신용 부담 ${pulse.stress_score}점(100점 만점), ${plain(pulse.stress_level)}.</p><ul class="list"><li><a class="row" href="${noteHref('10. Equity Desk/01_Macro_Desk/US_Macro_Pulse.md')}"><span class="row__title">진단 노트 보기</span><span class="row__meta">${koreanDate(day(pulse.updated))}</span></a></li></ul>`) : ''}</div>
    <div>${futures?.assets?.length ? section('선물·환율·원자재', html`<ul class="tiles tiles--small">${futures.assets.map((a) => tile(a.name.replace(/\s*\(.*\)/, ''), a.price, pct(a.change_pct), a.spark))}</ul><p class="hint">${koreanDate(String(futures.generated_at).slice(0, 10))} 자료</p>`) : ''}
      ${section('경제 지표', html`<ul class="list">${INDICATORS.map(([id, label, yoy]) => { const i = macro.indicators?.[id]; const v = yoy ? i?.yoy_pct : i?.latest; return i && v !== null ? html`<li class="row"><span class="row__title">${label}<small class="under">${i.as_of.slice(0, 7).replace('-', '년 ')}월</small></span>${spark(i.sparkline || [])}<b class="num">${v.toFixed(yoy || i.unit === '%' ? 2 : 1)}${yoy || i.unit === '%' ? '%' : ''}</b></li>` : ''; })}</ul>`)}
</div></div>`;
}

// ---------- 전략 ----------

const plain = (t) => String(t || '').replace(/[^\p{L}\p{N}\p{P}\s+]/gu, '').trim();
const PERIODS = [['real_16y', '2010년부터'], ['peak_2021', '2021년 고점부터'], ['full_27y', '닷컴 포함 27년']];
const label = (k) => (/^B0/.test(k) ? 'QQQ만 보유' : /^B1/.test(k) ? 'QLD 10 + TQQQ 2 고정' : `${k.slice(0, 2)} ${STRATEGIES[k.slice(0, 2)] || ''}`);
const CURVES = { M1: ['M1_DCA', /^M1/], M2: ['M2_GROWTH', /^M2/], M3: ['M3_BALANCED', /^M3/], M4: ['M4_SHIELD', /^M4/] };

function strategyTab(app) {
  const plan = readPlan(localStorage);
  const a = allocate(app.market, plan);
  const test = app.market.backtest;
  const now = readHoldings(localStorage);
  const moves = a?.held && rebalance(now, a.held);
  const curves = test?.quarterly_curves_16y;
  const rows = Object.entries(test?.[period] || {}).filter(([k, v]) => /^(B0|B1|M\d)/.test(k) && Number.isFinite(v?.cagr_pct));
  return html`<div class="cols"><div>
    ${section('금액과 전략', html`<form data-act="plan" class="stack"><div class="grid">${field('하루 금액(만 원)', html`<input name="daily" type="number" min="1" max="10000" step="1" value="${plan.daily}" required>`)}${field('전략', html`<select name="strategy">${options(Object.entries(STRATEGIES).map(([k, v]) => [k, `${k} ${v}`]), plan.strategy)}</select>`)}</div><div class="actions"><button type="submit">적용</button></div></form>`)}
    ${a ? section('오늘 계산에 쓴 숫자', html`<dl class="props"><div><dt>자료 날짜</dt><dd>${a.asOf}</dd></div><div><dt>QQQ</dt><dd>${usd(a.price)}</dd></div><div><dt>200일선</dt><dd>${usd(a.sma200)} (${pct(a.gap)})</dd></div><div><dt>고점 대비</dt><dd>${pct(a.drop)}</dd></div><div><dt>VIX</dt><dd>${a.vix.toFixed(1)}</dd></div></dl>`) : ''}
    ${section('보유분 맞추기', plan.strategy === 'M1' ? html`<p>M1은 가진 것을 팔지 않고 매일 사는 비율만 바꿉니다. 맞출 것이 없습니다.</p>` : html`<p>가진 금액을 적으면 ${plan.strategy} 비중에 맞추는 데 필요한 금액을 계산합니다.</p>
      <form data-act="holdings" class="stack"><div class="grid grid--four">${CODES.map((c, i) => field(`${c} (만 원)`, html`<input name="${c}" type="number" min="0" step="1" value="${now[i] || ''}" inputmode="numeric">`))}</div><div class="actions"><button type="submit">계산하기</button></div></form>
      ${moves ? html`<div class="scroll"><table><thead><tr><th></th><th>지금</th><th>목표</th><th>차이</th></tr></thead><tbody>${moves.map((m) => html`<tr><td>${m.code}</td><td>${Math.round(m.now).toLocaleString()}만</td><td>${Math.round(m.target).toLocaleString()}만</td><td><b>${Math.abs(m.change) < 10 ? '그대로' : `${Math.round(Math.abs(m.change)).toLocaleString()}만 ${m.change > 0 ? '더 사기' : '팔기'}`}</b></td></tr>`)}</tbody></table></div><p class="hint">팔 때 드는 세금과 수수료는 넣지 않았습니다. 이 금액은 이 기기에만 저장됩니다.</p>` : ''}`)}
      ${valuations(app.vault).length ? section('볼트의 적정가 평가', html`<div class="scroll"><table><thead><tr><th>종목</th><th>평가 때 가격</th><th>적정가</th><th>차이</th></tr></thead><tbody>${valuations(app.vault).map((v) => html`<tr><td><a href="${stockHref(v.ticker)}">${v.ticker}</a></td><td>${usd(v.price)}</td><td>${usd(v.value)}</td><td>${pct(v.margin)}</td></tr>`)}</tbody></table></div><p class="hint">${koreanDate(day(valuations(app.vault)[0].updated))}에 볼트에서 계산한 값입니다.</p>`) : ''}
      <ul class="list"><li><a class="row" href="#view/stocks"><span class="row__title">종목 노트 전체</span></a></li><li><a class="row" href="#view/trades"><span class="row__title">매매일지</span></a></li></ul></div>
    <div>${curves ? section('같은 돈을 2010년부터 굴렸다면', html`${chart('backtest', { label: '2010년부터 전략별 자산 배수', x: curves.dates.map((d) => d.slice(2).replace('-', ' ')), full: curves.dates, log: true, height: 260, format: (v) => `${v.toFixed(1)}배`, axis: (v) => `${v}배`,
      series: [{ name: `${plan.strategy} ${STRATEGIES[plan.strategy]}`, values: curves.series[CURVES[plan.strategy][0]], tone: 'c1' }, { name: 'QLD 10 + TQQQ 2 고정', values: curves.series.USER, tone: 'c2' }, { name: 'QQQ', values: curves.series.QQQ, tone: 'c3' }].filter((s) => s.values) })}<p class="hint">세로 간격은 배수 기준입니다. 같은 높이는 같은 비율로 늘었다는 뜻입니다.</p>`) : ''}
      ${rows.length ? section('전략별 성과', html`<div class="links picks">${PERIODS.filter(([id]) => test[id]).map(([id, label]) => html`<button type="button" class="pick" data-act="period" data-arg="${id}" aria-pressed="${id === period ? 'true' : 'false'}">${label}</button>`)}</div>
        <div class="scroll"><table><thead><tr><th>전략</th><th>연평균</th><th>최대 낙폭</th><th>회복까지</th></tr></thead><tbody>${rows.map(([k, v]) => html`<tr class="${CURVES[plan.strategy][1].test(k) ? 'is-mine' : ''}"><td>${label(k)}</td><td>${pct(v.cagr_pct)}</td><td>${pct(v.twr_mdd_pct)}</td><td>${v.max_uw_days ? `${v.max_uw_days.toLocaleString()}일` : '-'}</td></tr>`)}</tbody></table></div><p class="hint">과거 성과가 앞으로도 이어진다는 뜻은 아닙니다.</p>`) : ''}</div></div>`;
}

// ---------- 불러오기와 누르기 ----------

let loading = 0;
let quotedAt = 0;
export function ready(app, main) {
  drawCharts(main);
  app.loadMarket();
  if (Date.now() - loading > 600000) { loading = Date.now(); loadExtras().then((x) => { extras = x; if (!x.news) loading = 0; app.refresh(); }); }
  const { held, watch } = myStocks(app.vault, localStorage);
  const want = [...held, ...watch].filter((t) => !quotes[t]);
  if (app.market && !app.market.loading && app.vault.notes.size && want.length && Date.now() - quotedAt > 600000) {
    quotedAt = Date.now();
    Promise.all(want.map(async (t) => { const q = await loadQuote(t); if (q?.price) quotes[t] = { price: q.price, change_pct: q.change_pct }; })).then(() => { if (Object.keys(quotes).length) app.refresh(); });
  }
}

export const actions = {
  pick(app, el) { picked = el.dataset.arg; app.redraw(); },
  newsFrom(app, el) { newsFrom = el.dataset.arg; app.redraw(); },
  period(app, el) { period = el.dataset.arg; app.redraw(); },
  openStock(app, form) {
    const typed = form.elements.ticker.value.trim();
    const all = app.market?.snapshot?.tickers || [];
    const low = typed.toLowerCase();
    const found = all.find((x) => x.ticker.toLowerCase() === low) || all.find((x) => x.name.toLowerCase().includes(low) || nameOfTicker(x.ticker, x).includes(typed));
    const ticker = found?.ticker || tickerOf(typed);
    if (!ticker) throw new Error('종목을 찾지 못했습니다. 티커로 찾아 주세요. 예: NVDA');
    app.go(stockHref(ticker));
  },
  plan(app, form) {
    writePlan(localStorage, { daily: Number(form.elements.daily.value), strategy: form.elements.strategy.value });
    app.toast('바꿨습니다.');
    app.redraw();
  },
  holdings(app, form) { writeHoldings(localStorage, CODES.map((c) => Number(form.elements[c].value) || 0)); app.redraw(); },
};
