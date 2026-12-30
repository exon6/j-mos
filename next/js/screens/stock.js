import * as fm from '../core/frontmatter.js';
import { LIMITS, assumptions, doubt, fairValue, keepAssumptions, myAssumptions, scenarios } from '../core/dcf.js';
import { valuations } from '../core/invest.js';
import { average, myStocks, nameOfTicker, optionNotes, setFollow, signals, stockDetail, stockNews, tickerOf } from '../core/market.js';
import { addDays, day, daysBetween, koreanDate, today } from '../core/util.js';
import { notePath } from '../core/vault.js';
import { chart, drawCharts, ranges } from '../charts.js';
import { field, html, list, noteRow, options, section } from '../html.js';
import { newsList, pct, usd } from './invest.js';

export const tab = 'invest';
export const wide = true;

const details = new Map(); // 티커 → 자료, 없으면 null
let span = 126;
let trial = null; // { ticker, growth, margin, wacc, terminal }
const FIELDS = [['growth', '첫해 매출 성장률', 0.5], ['margin', '5년 뒤 영업이익률', 0.5], ['wacc', '할인율', 0.1], ['terminal', '영구 성장률', 0.1]];

const billions = (m) => (Math.abs(m) >= 1000 ? `$${(m / 1000).toFixed(Math.abs(m) >= 100000 ? 0 : 1)}B` : `$${Math.round(m)}M`);

export function render(app, arg) {
  const ticker = tickerOf(arg);
  const row = app.market?.quotes?.[ticker];
  const d = details.get(ticker);
  const name = nameOfTicker(ticker, d || row);
  const price = d?.price ?? row?.price ?? null;
  const mine = myStocks(app.vault, localStorage);
  const back = { title: name, lead: ticker === name ? '' : ticker, back: true };
  if (!ticker) return { ...back, title: '종목', body: html`<p class="empty">종목을 찾지 못했습니다.</p>` };
  const move = d?.change_pct ?? row?.change_pct;
  const tags = signals({ ...row, ...(d?.full ? { change_pct: move } : {}) });
  const top = html`<div class="quote"><div><strong>${price === null ? '시세 없음' : usd(price)}</strong> <span>${move === undefined || move === null ? '' : `전날보다 ${pct(move)}${d?.daily_1y?.length ? `, ${koreanDate(d.daily_1y.at(-1).d)} 기준` : ''}`}</span></div>
    <div class="actions"><button type="button" class="primary" data-act="decide">판단 기록</button>${mine.held.includes(ticker) ? html`<span class="hint">보유 중</span>` : html`<button type="button" data-act="follow" aria-pressed="${mine.followed.has(ticker) ? 'true' : 'false'}">${mine.followed.has(ticker) ? '관심에서 빼기' : '관심에 넣기'}</button>`}</div></div>
    ${tags.length ? html`<p class="tags">${tags.map((t) => html`<em>${t.label}</em>`)}</p>` : ''}`;
  const notes = app.vault.list((n) => n.top !== '7. Template' && (tickerOf(n.props.ticker) === ticker || [n.props.tickers].flat().some((t) => tickerOf(t) === ticker)))
    .sort((a, b) => (b.props.kind === '종목') - (a.props.kind === '종목') || String(b.mtime).localeCompare(String(a.mtime)));
  const review = notes.find((n) => n.props.kind === '종목');
  const vaultPart = html`${review ? section('점검', html`<p>${day(review.props.next_review) ? (daysBetween(today(), review.props.next_review) > 0 ? html`<span class="is-late">점검일이 ${daysBetween(today(), review.props.next_review)}일 지났습니다.</span>` : `다음 점검은 ${koreanDate(day(review.props.next_review))}입니다.`) : '점검일이 없습니다.'}</p>${review.props.question ? html`<p><b>${review.props.question}</b></p>` : ''}<div class="actions"><button type="button" data-act="reviewed" data-arg="${review.path}">점검 완료</button></div>`) : ''}
    ${section('내 노트', html`${list(notes.slice(0, 5).map((n) => noteRow(n, n.folder.split('/').pop().replace(/^\d+[._ ]*/, ''))), '이 종목으로 적은 노트가 없습니다.')}${notes.length > 5 ? html`<details id="more-notes"><summary>${notes.length - 5}건 더 보기</summary>${list(notes.slice(5).map((n) => noteRow(n)), '')}</details>` : ''}`)}`;
  if (d === undefined) return { ...back, body: html`${top}<p class="empty">자세한 자료를 불러오는 중입니다.</p>` };
  if (!d) return { ...back, body: html`${top}<p class="notice">이 종목의 시장 자료를 받지 못했습니다. 상장하지 않았거나 자료에 없는 종목일 수 있습니다.</p>${vaultPart}` };
  return {
    ...back,
    body: html`${top}<div class="cols"><div>${prices(d)}${worth(app, d, ticker, price)}${quarters(app, d, ticker)}${news(d, ticker)}</div>
      <div>${vaultPart}${numbers(d, row)}${broken(d)}${earnings(d)}${opts(d)}${street(d)}${insiders(d)}</div></div>`,
  };
}

function prices(d) {
  const all = (d.daily_1y || []).filter((b) => Number(b.c ?? b.close) > 0);
  if (all.length < 10) return '';
  const close = all.map((b) => Number(b.c ?? b.close));
  const cut = (v) => v.slice(-span);
  const bars = cut(all);
  const o = d.sigma_gex;
  const from = o?.opex_anchor_date ? Math.max(0, bars.findIndex((b) => b.d >= o.opex_anchor_date)) : Math.max(0, bars.length - 20);
  return section('가격', html`<div class="links picks">${[[63, '3개월'], [126, '6개월'], [252, '1년']].map(([n, label]) => html`<button type="button" class="pick" data-act="span" data-arg="${n}" aria-pressed="${n === span ? 'true' : 'false'}">${label}</button>`)}</div>
    ${chart('price', { label: `${d.ticker} 가격`, x: bars.map((b) => b.d.slice(5).replace('-', '/')), full: bars.map((b) => b.d), format: usd, axis: (v) => `$${v >= 10 ? Math.round(v) : v.toFixed(1)}`, height: 260,
      series: [{ name: '종가', values: cut(close), tone: 'main' }, { name: '20일선', values: cut(average(close, 20)), tone: 'c3' }, { name: '200일선', values: cut(average(close, 200)), tone: 'c2' }],
      band: o?.upper_1s && o?.lower_1s ? { low: o.lower_1s, high: o.upper_1s, name: '이번 달 예상 범위', from } : null,
      lines: o?.earnings_anchor_price ? [{ name: '실적일 종가', value: o.earnings_anchor_price }] : [] })}
    ${o?.upper_1s ? html`<p class="hint">예상 범위 ${usd(o.lower_1s)}~${usd(o.upper_1s)}는 옵션 가격에서 읽은 값입니다. 그 안에 머물 가능성이 셋 중 둘쯤 된다는 뜻입니다.</p>` : ''}`, html`<a href="https://kr.investing.com/search/?q=${encodeURIComponent(d.ticker)}" target="_blank" rel="noopener noreferrer">인베스팅닷컴에서 보기</a>`);
}

// ---------- 적정가 ----------

const current = (ticker, base) => (trial?.ticker === ticker ? trial : myAssumptions(localStorage, ticker) || base);

function worth(app, d, ticker, price) {
  const v = d.valuation;
  const base = assumptions(v);
  const vault = valuations(app.vault).find((x) => x.ticker === ticker);
  const note = vault && (app.vault.info.valuations || []).find((x) => x.ticker === ticker);
  const own = base && current(ticker, base);
  const changed = own && FIELDS.some(([k]) => own[k] !== base[k]);
  const t = d.truthline_target;
  const rows = [
    vault?.value > 0 && { name: '내 볼트 평가', value: vault.value, low: note?.mc_p25, high: note?.mc_p75 },
    v?.intrinsic_value > 0 && { name: '현금흐름으로 계산', value: v.intrinsic_value },
    t?.target_price > 0 && { name: '여러 방법 평균', value: t.target_price, low: t.bear_target, high: t.bull_target },
    d.analyst?.target_mean > 0 && { name: '증권가 평균', value: d.analyst.target_mean, low: d.analyst.target_low, high: d.analyst.target_high },
  ].filter(Boolean);
  const warn = doubt(ticker, v?.intrinsic_value ?? null, price);
  return html`${rows.length && price ? section('적정가 견주기', html`${warn ? html`<p class="notice">현금흐름 계산: ${warn}</p>` : ''}${ranges(rows, price, usd)}`) : ''}
    ${base ? section('내 가정으로 계산하기', html`<form class="sliders" data-act="keep">${FIELDS.map(([k, label, step]) => html`<label><span>${label}</span><output id="out-${k}">${own[k].toFixed(1)}%</output><input type="range" id="dcf-${k}" name="${k}" min="${LIMITS[k][0]}" max="${LIMITS[k][1]}" step="${step}" value="${own[k]}"></label>`)}
        <div id="dcf">${result(v.inputs_default, own, price)}</div>
        <div class="actions"><button type="submit">가정 저장</button><button type="button" class="plain" data-act="resetTrial" ${changed ? '' : html`hidden`} id="dcf-reset">처음 가정으로</button></div></form>
      <p class="hint">처음 가정: 성장률 ${base.growth.toFixed(1)}%, 이익률 ${base.margin.toFixed(1)}%, 할인율 ${base.wacc.toFixed(1)}%, 영구 성장률 ${base.terminal.toFixed(1)}%. 5년 동안 벌 현금과 그 뒤의 값을 지금 돈으로 바꾼 계산이며, 가정에 따라 크게 달라집니다. 저장한 가정은 이 기기에 남습니다.</p>
      ${v.sensitivity?.rows?.length ? html`<details id="sense"><summary>할인율과 영구 성장률에 따른 적정가</summary><div class="scroll"><table><thead><tr><th>할인율</th>${v.sensitivity.tg_headers_pct.map((x) => html`<th>성장 ${x}%</th>`)}</tr></thead><tbody>${v.sensitivity.rows.map((r) => html`<tr><td>${r.wacc_pct}%</td>${r.values.map((x) => html`<td>${usd(x)}</td>`)}</tr>`)}</tbody></table></div></details>` : ''}`) : html`<p class="hint">이 종목은 현금흐름 계산에 필요한 재무 자료가 없습니다.</p>`}`;
}

function result(inputs, a, price) {
  const value = fairValue(inputs, a);
  if (value === null) return html`<p class="is-late">영구 성장률이 할인율에 너무 가까워 계산할 수 없습니다.</p>`;
  if (value <= 0) return html`<p class="is-late">이 가정대로면 벌어들이는 현금이 빚보다 적습니다.</p>`;
  const { cases, mean } = scenarios(inputs, a);
  return html`<p class="answer"><span>한 주의 적정가</span><strong>${usd(value)}</strong>${price ? html`<span>지금보다 ${Math.abs((value / price - 1) * 100).toFixed(0)}% ${value >= price ? '높음' : '낮음'}</span>` : ''}</p>
    <ul class="tiles tiles--three">${cases.map((c) => html`<li><span>${c.name} (${c.chance * 100}%)</span><b>${c.value === null ? '-' : usd(Math.max(0, c.value))}</b><small>성장 ${c.growth.toFixed(0)}%, 이익률 ${c.margin.toFixed(0)}%</small></li>`)}</ul>${mean ? html`<p class="hint">세 경우를 확률로 더하면 ${usd(Math.max(0, mean))}입니다.</p>` : ''}`;
}

// ---------- 실적 ----------

function quarters(app, d, ticker) {
  const call = app.market?.earnings?.[ticker];
  if (call?.series?.length) {
    const names = { 'TOTAL REVENUE': '전체 매출', 'CONSOLIDATED REV': '전체 매출', 'DATA CENTER': '데이터센터', NETWORKING: '네트워킹', SEMICONDUCTOR: '반도체', 'AI SEMICONDUCTOR': 'AI 반도체', 'GOOGLE CLOUD REV': '클라우드 매출', 'QUARTERLY CAPEX': '설비투자', 'FREE CASH FLOW': '잉여현금흐름', 'SUPER INTELLIGENCE': 'AI 사업', 'STARLINK CONNECTIVITY': '스타링크' };
    return section('분기 실적 흐름', html`${chart('quarters', { label: `${ticker} 분기 실적`, x: call.quarters.map((q) => q.replace(/^(Q\d) 20/, '$1 ')), zero: true, height: 260, format: (v) => `$${v}B`, axis: (v) => `$${v}B`,
      series: call.series.slice(0, 4).map((s, i) => { const key = s.name.replace(/\s*\(.*\)/, '').trim(); return { name: names[key] || key, values: s.values, tone: `c${i + 1}` }; }),
      notes: call.quarters.map((_, i) => [call.gpm?.[i] && `이익률 ${call.gpm[i]}`, call.notes?.[i]].filter(Boolean).join(' · ')) })}<p class="hint">단위는 10억 달러입니다. 이름 끝의 E는 회사 전망이나 추정치입니다. 분기를 짚으면 그때의 핵심 내용이 나옵니다.</p>`);
  }
  const q = d.financials?.quarterly || [];
  if (q.length < 3) return '';
  const x = q.map((r) => r.period.replace(/^20(\d\d)-(\d\d).*/, '$1/$2'));
  const margin = q.map((r) => (r.revenue_m > 0 && Number.isFinite(r.ebit_m) ? (r.ebit_m / r.revenue_m) * 100 : null));
  return section('분기 실적', html`<h3>매출</h3>${chart('sales', { label: `${ticker} 분기 매출`, x, height: 180, format: billions, axis: billions, series: [{ name: '매출', values: q.map((r) => r.revenue_m), tone: 'main', bar: true }] })}
    ${margin.some((m) => m !== null) ? html`<h3>영업이익률</h3>${chart('margin', { label: `${ticker} 분기 영업이익률`, x, height: 150, zero: true, format: (v) => `${v.toFixed(1)}%`, axis: (v) => `${v}%`, series: [{ name: '영업이익률', values: margin, tone: 'main' }] })}` : ''}`);
}

function earnings(d) {
  const e = d.earnings_surprises;
  if (!e?.history?.length && !e?.next_earnings_date) return '';
  const wait = day(e.next_earnings_date) ? daysBetween(e.next_earnings_date, today()) : null;
  return section('실적 발표', html`${wait !== null && wait >= 0 ? html`<p>다음 발표는 <b>${koreanDate(day(e.next_earnings_date))}</b>, ${wait ? `${wait}일 뒤` : '오늘'}입니다.${e.next_eps_estimate ? ` 주당순이익 예상 ${usd(e.next_eps_estimate)}.` : ''}</p>` : ''}
    ${e.history?.length ? html`<div class="scroll"><table><thead><tr><th>발표일</th><th>예상</th><th>실제</th><th>차이</th></tr></thead><tbody>${e.history.slice(0, 4).map((h) => html`<tr><td>${h.date.slice(2).replace(/-/g, '/')}</td><td>${usd(h.eps_estimate)}</td><td>${usd(h.eps_actual)}</td><td>${pct(h.surprise_pct)}</td></tr>`)}</tbody></table></div>` : ''}`);
}

// ---------- 숫자와 의견 ----------

function numbers(d, row) {
  const f = d.finviz_stats || {};
  const items = [
    ['PER (최근 1년)', f.trailing_pe ?? row?.pe, (v) => `${v.toFixed(1)}배`], ['PER (앞으로 1년)', f.forward_pe, (v) => `${v.toFixed(1)}배`], ['매출 성장 (1년)', row?.revenue_yoy_pct, pct], ['투하자본이익률', row?.roic_pct, (v) => `${v.toFixed(0)}%`],
    ['현금흐름 수익률', row?.fcf_yield_pct, (v) => `${v.toFixed(1)}%`], ['52주 고점 대비', f.dist_52w_high_pct, pct], ['200일선 대비', f.sma200_gap_pct, pct], ['최근 한 달', f.perf_m_pct, pct], ['올해', f.perf_ytd_pct, pct], ['RSI', d.technicals?.rsi14, (v) => v.toFixed(0)],
  ].filter(([, v]) => typeof v === 'number' && Number.isFinite(v));
  return items.length ? section('핵심 숫자', html`<dl class="facts">${items.map(([k, v, show]) => html`<div><dt>${k}</dt><dd>${show(v)}</dd></div>`)}</dl>`) : '';
}

const CHECKS = { GEX_FLOOR_BREACH: '옵션 지지선을 지키는가', TREND_BREAKDOWN: '단기 추세가 살아 있는가', VALUATION_STRETCH: '너무 비싸지 않은가', FUNDAMENTAL_EROSION: '매출이 늘고 있는가', INSIDER_FLOW: '내부자가 크게 팔지 않는가' };
function broken(d) {
  const f = d.falsification;
  if (!f?.conditions?.length) return '';
  const word = { PASS: '괜찮음', WARN: '주의', WARNING: '주의', TRIGGERED: '어긋남', FAIL: '어긋남' };
  return section('가설이 깨졌는지', html`<ul class="list">${f.conditions.map((c) => html`<li class="row"><span class="row__title">${CHECKS[c.code] || c.label}<small class="under">${String(c.current).replace(/ · (LONG|SHORT)_GAMMA/, '')}</small></span><span class="row__meta ${/TRIGGERED|FAIL/.test(c.state) ? 'is-late' : ''}">${word[c.state] || c.state}</span></li>`)}</ul>
    ${f.custom_invalidators?.length ? html`<details id="invalid"><summary>이럴 때는 다시 생각하기</summary><ul class="plain-list">${f.custom_invalidators.map((x) => html`<li>${x}</li>`)}</ul></details>` : ''}`);
}

function opts(d) {
  const o = d.sigma_gex;
  if (!o?.gex_profile?.length && !o?.gex_s1) return '';
  const p = o.gex_profile || [];
  return section('옵션으로 본 자리', html`${optionNotes(o).map((x) => html`<p>${x}</p>`)}
    <dl class="facts"><div><dt>아래 지지선</dt><dd>${usd(o.gex_s1)}</dd></div><div><dt>위 저항선</dt><dd>${usd(o.gex_r1)}</dd></div>${o.atm_iv_pct ? html`<div><dt>예상 변동성</dt><dd>${o.atm_iv_pct.toFixed(0)}%</dd></div>` : ''}${o.pc_oi_ratio ? html`<div><dt>풋/콜 비율</dt><dd>${o.pc_oi_ratio.toFixed(2)}</dd></div>` : ''}</dl>
    ${p.length ? html`<details id="gex"><summary>행사가별 옵션 쏠림</summary>${chart('gex', { label: `${d.ticker} 행사가별 감마 노출`, x: p.map((r) => `${r.strike}`), height: 180, format: (v) => `$${v.toFixed(1)}M`, axis: (v) => `${v}M`, series: [{ name: '감마 노출', values: p.map((r) => r.net_gex_m), tone: 'main', bar: true }] })}<p class="hint">막대가 위로 길수록 그 가격 근처에서 움직임이 눌리고, 아래로 길수록 커지기 쉽습니다.</p></details>` : ''}`);
}

function street(d) {
  const a = d.analyst;
  if (!a?.recommendations?.total) return '';
  const r = a.recommendations;
  return section('증권가 의견', html`<p>${r.total}곳 가운데 매수 ${r.strong_buy + r.buy}, 보유 ${r.hold}, 매도 ${r.sell + r.strong_sell}곳입니다.</p>
    ${a.upgrades_downgrades?.length ? html`<ul class="list">${a.upgrades_downgrades.slice(0, 4).map((u) => html`<li class="row"><span class="row__title">${u.firm}<small class="under">${u.date} ${u.action_ko || ''} ${u.to_grade || ''}</small></span><span class="row__meta">${u.pt_current ? `${u.pt_prior ? `${usd(u.pt_prior).replace('.00', '')} → ` : ''}${usd(u.pt_current).replace('.00', '')}` : ''}</span></li>`)}</ul>` : ''}`);
}

function insiders(d) {
  const t = d.insiders?.transactions || [];
  return t.length ? section('내부자 거래', html`<ul class="list">${t.slice(0, 4).map((x) => html`<li class="row"><span class="row__title">${x.insider}<small class="under">${x.role || ''}</small></span><span class="row__meta">${x.date} ${x.action === 'BUY' ? '매수' : x.action === 'SELL' ? '매도' : x.action}</span></li>`)}</ul>`) : '';
}

const news = (d, ticker) => section('뉴스', newsList(stockNews({}, [ticker], (d.news || []).map((n) => ({ ...n, tickers: [] })), 6), '이 종목의 뉴스가 없습니다.'));

// ---------- 불러오기와 누르기 ----------

const here = () => tickerOf(decodeURIComponent(location.hash.split('/')[1] || ''));

export function ready(app, main, entered) {
  const ticker = here();
  if (entered && trial?.ticker !== ticker) trial = null;
  drawCharts(main);
  app.loadMarket();
  if (ticker && (entered || !details.has(ticker))) stockDetail(ticker).then((d) => { const first = details.get(ticker) !== d; details.set(ticker, d); if (first && here() === ticker) app.refresh(); });
  if (app.market && !app.market.loading && !app.market.earnings) { app.market.earnings = {}; fetch('../data/earnings-series.json').then((r) => r.json()).then((x) => { app.market.earnings = x.series || {}; app.refresh(); }).catch(() => {}); }
}

export function input(app, el) {
  if (!el.id.startsWith('dcf-')) return;
  const ticker = here();
  const d = details.get(ticker);
  const base = assumptions(d.valuation);
  trial = { ...current(ticker, base), ticker, [el.name]: Number(el.value) };
  document.getElementById(`out-${el.name}`).textContent = `${Number(el.value).toFixed(1)}%`;
  document.getElementById('dcf').innerHTML = String(result(d.valuation.inputs_default, trial, d.price));
  document.getElementById('dcf-reset').hidden = false;
}

export const actions = {
  span(app, el) { span = Number(el.dataset.arg); app.redraw(); },
  follow(app) {
    const t = here();
    const on = !myStocks(app.vault, localStorage).followed.has(t);
    setFollow(localStorage, t, on);
    app.toast(on ? '관심 종목에 넣었습니다.' : '관심 종목에서 뺐습니다.');
    app.redraw();
  },
  keep(app) {
    if (trial) { const { ticker, ...a } = trial; keepAssumptions(localStorage, ticker, a); }
    app.toast('가정을 이 기기에 저장했습니다.');
  },
  resetTrial(app) { trial = null; keepAssumptions(localStorage, here(), null); app.redraw(); },
  reviewed(app, el) {
    const note = app.vault.get(el.dataset.arg);
    const cycle = Number(note.props.review_cycle_days) || 30;
    const next = addDays(today(), cycle);
    return app.save(app.vault.patch(note.path, { next_review: next, updated: today(), review_cycle_days: cycle }, `chore(stocks): review done ${note.name}`), `다음 점검은 ${koreanDate(next)}입니다.`);
  },
  async decide(app) {
    const ticker = here();
    const d = details.get(ticker);
    const base = assumptions(d?.valuation);
    const fair = base && fairValue(d.valuation.inputs_default, current(ticker, base));
    await app.sheet({
      title: `${ticker} 판단 기록`, submit: '볼트에 저장',
      body: html`<div class="grid">${field('판단', html`<select name="action">${options(['보유 유지', '추가 매수', '매수 대기', '비중 축소', '매도'].map((x) => [x, x]), '보유 유지')}</select>`)}${field('목표 적정가', html`<input name="target" inputmode="decimal" autocomplete="off" value="${fair > 0 && !doubt(ticker, fair, d.price) ? fair.toFixed(2) : ''}">`)}</div>
        ${field('이렇게 보는 까닭', html`<textarea name="thesis" rows="4" required></textarea>`)}${field('틀렸다고 볼 조건', html`<textarea name="wrong" rows="2"></textarea>`)}`,
      onSubmit(form) {
        const f = Object.fromEntries(['action', 'target', 'thesis', 'wrong'].map((k) => [k, form.elements[k].value.trim()]));
        if (!f.thesis) throw new Error('이렇게 보는 까닭을 적어 주세요.');
        return save(app, ticker, f);
      },
    });
  },
};

function save(app, ticker, f) {
  const path = notePath('6. Resources/Stocks', `${ticker} — JMOS 리서치`);
  const props = { entity: '종목리서치', ticker, position: f.action, ...(f.target && { my_target: f.target }), thesis: f.thesis.slice(0, 140), updated: today() };
  const entry = `## ${today()} 판단 (${f.action})\n\n### QLD 대비 투자 가설\n${f.thesis}\n${f.target ? `\n- 목표 적정가: ${f.target}\n` : ''}\n### 가설 기각 조건 (Falsification)\n${f.wrong || '- (기입 예정)'}\n`;
  const msg = `feat(research): update ${ticker} J·MOS thesis`;
  // 새 판단을 맨 위에 쌓고 이전 판단은 그대로 둔다
  return app.save(app.vault.get(path)
    ? app.vault.rewrite(path, (raw) => fm.editBody(fm.patch(raw, props), (body) => `${entry}\n${body.trimStart()}`), msg)
    : app.vault.create(path, fm.build({ ...props, publish: false }, entry), msg), `${ticker} 판단을 기록했습니다.`);
}
