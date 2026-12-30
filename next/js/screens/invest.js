import * as fm from '../core/frontmatter.js';
import { CODES, STRATEGIES, allocate, loadQuote, readPlan, valuations, writePlan } from '../core/invest.js';
import { stocksDue, tradesDue } from '../core/records.js';
import { day, daysBetween, koreanDate, today } from '../core/util.js';
import { notePath } from '../core/vault.js';
import { field, html, list, noteHref, noteRow, options, row, section } from '../html.js';

const usd = (v) => (Number(v) ? `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '-');
const pct = (v) => (Number.isFinite(Number(v)) ? `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(1)}%` : '-');

function bar(parts) {
  let x = 0;
  return html`<svg class="alloc" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="${parts.map((p) => `${p.code} ${Math.round(p.share * 100)}%`).join(', ')}">${parts.map((p) => { const at = x; x += p.share * 100; return html`<rect class="is-${p.code.toLowerCase()}" x="${at}" y="0" width="${Math.max(0, p.share * 100 - 0.6)}" height="10"/>`; })}</svg>`;
}

const holdings = (vault) => vault.list((n) => n.folder === '6. Resources/Stocks' && n.props.kind === '종목' && n.props.position === '보유' && n.props.ticker);
const quotes = {};
let quotedAt = 0;
async function loadQuotes(app) {
  const tickers = holdings(app.vault).map((n) => String(n.props.ticker).toUpperCase());
  if (!tickers.length || Date.now() - quotedAt < 600000) return;
  quotedAt = Date.now();
  await Promise.all(tickers.map(async (t) => { const q = await loadQuote(t); if (q) quotes[t] = q; }));
  if (Object.keys(quotes).length && location.hash === '#invest') app.refresh();
}

function allocation(app) {
  const plan = readPlan(localStorage);
  if (!app.market || app.market.loading) return html`<p class="empty">시장 자료를 불러오는 중입니다.</p>`;
  const a = allocate(app.market, plan);
  if (!a) return html`<p class="empty">시장 자료를 받지 못했습니다. 인터넷 연결을 확인해 주세요.</p>`;
  return html`<section class="block"><h2>오늘 ${plan.daily}만 원</h2>
    ${bar(a.parts)}
    <ul class="amounts">${a.parts.map((p) => html`<li class="is-${p.code.toLowerCase()}"><b>${p.code}</b> <strong>${p.amount}만</strong></li>`)}</ul>
    <p><b>${a.name}.</b> ${a.note}</p>
    ${a.live && daysBetween(today(), a.asOf) <= 3 ? '' : html`<p class="notice">${a.live ? `시장 자료가 ${koreanDate(a.asOf)}에 멈춰 있습니다. 오늘 상황과 다를 수 있습니다.` : `오늘 시장 자료를 받지 못해 ${koreanDate(a.asOf)} 값으로 계산했습니다.`}</p>`}
    <details id="why"><summary>계산에 쓴 숫자</summary><dl class="props"><div><dt>자료 날짜</dt><dd>${a.asOf}</dd></div>
      <div><dt>QQQ</dt><dd>${usd(a.price)}</dd></div><div><dt>200일선</dt><dd>${usd(a.sma200)} (${pct(a.gap)})</dd></div>
      <div><dt>고점 대비</dt><dd>${pct(a.drop)}</dd></div><div><dt>VIX</dt><dd>${a.vix.toFixed(1)}</dd></div>
      ${a.held ? html`<div><dt>보유분 규칙</dt><dd>${CODES.map((c, i) => a.held[i] && `${c} ${Math.round(a.held[i] * 100)}%`).filter(Boolean).join(', ')}</dd></div>` : ''}</dl></details></section>`;
}

export function render(app) {
  const { vault } = app;
  const now = today();
  const due = stocksDue(vault, now);
  const trades = tradesDue(vault, now);
  const table = valuations(vault);
  const plan = readPlan(localStorage);
  const macro = vault.info.macro_pulse;
  const tests = Object.entries(app.market?.backtest?.real_16y || {}).filter(([k]) => /^(B0|B1|M\d)/.test(k));
  const held = holdings(vault);
  return {
    title: '투자',
    body: html`
      ${allocation(app)}
      ${section('점검할 종목', list([...due.map((n) => { const late = day(n.props.next_review) ? daysBetween(now, n.props.next_review) : null; return noteRow(n, late === null ? '점검일 없음' : late ? `${late}일 지남` : '오늘', Boolean(late)); }), ...trades.map((n) => noteRow(n, '매매 복기'))], app.connected ? '오늘 점검할 종목이 없습니다.' : '볼트에 연결하면 점검할 종목이 보입니다.'))}
      ${held.length ? section('보유 종목', html`<ul class="list">${held.map((n) => { const t = String(n.props.ticker).toUpperCase(); const q = quotes[t] || app.market?.quotes?.[t]; return row({ title: n.name.replace(/ 투자 논리$/, ''), meta: q ? `${usd(q.price)} ${pct(q.change_pct)}` : '', href: noteHref(n.path) }); })}</ul>`) : ''}
      <section class="block"><div class="block__head"><h2>더 보기</h2></div>
        <details id="decide"><summary>판단 기록하기</summary><form data-act="decide" class="stack"><div class="grid">
          ${field('티커', html`<input name="ticker" list="tickers" required autocapitalize="characters" autocomplete="off" pattern="[A-Za-z0-9.\\-]{1,10}">`)}<datalist id="tickers">${[...new Set(vault.list((n) => n.props.kind === '종목' && n.props.ticker).map((n) => String(n.props.ticker)))].map((t) => html`<option value="${t}"></option>`)}</datalist>
          ${field('판단', html`<select name="action">${options(['보유 유지', '추가 매수', '매수 대기', '비중 축소', '매도'].map((x) => [x, x]), '보유 유지')}</select>`)}
          ${field('목표 적정가', html`<input name="target" inputmode="decimal" autocomplete="off">`)}</div>
          ${field('이렇게 보는 까닭', html`<textarea name="thesis" rows="3" required></textarea>`)}${field('틀렸다고 볼 조건', html`<textarea name="wrong" rows="2"></textarea>`)}
          <div class="actions"><button type="submit">기록하기</button></div></form></details>
        ${table.length ? html`<details id="values"><summary>적정가 비교</summary><div class="scroll"><table><thead><tr><th>종목</th><th>평가 때 가격</th><th>적정가</th><th>차이</th><th>평가일</th></tr></thead><tbody>${table.map((v) => html`<tr><td><a href="${noteHref(v.path)}">${v.ticker}</a></td><td>${usd(v.price)}</td><td>${usd(v.value)}</td><td>${pct(v.margin)}</td><td>${v.updated}</td></tr>`)}</tbody></table></div></details>` : ''}
        ${macro ? html`<details id="macro"><summary>거시 지표</summary><dl class="props"><div><dt>국면</dt><dd>${macro.regime}</dd></div><div><dt>신용 부담</dt><dd>${macro.stress_score}/100 ${macro.stress_level}</dd></div><div><dt>미국 10년물</dt><dd>${macro.rf_us10y}%</dd></div><div><dt>기준일</dt><dd>${macro.updated}</dd></div></dl></details>` : ''}
        ${tests.length ? html`<details id="tests"><summary>전략별 과거 성과 (약 16년)</summary><div class="scroll"><table><thead><tr><th>전략</th><th>연평균</th><th>최대 낙폭</th></tr></thead><tbody>${tests.map(([k, v]) => html`<tr><td>${k.replace(/[★◆]/g, '').trim()}</td><td>${pct(v.cagr_pct)}</td><td>${pct(v.twr_mdd_pct)}</td></tr>`)}</tbody></table></div><p class="hint">과거 성과가 앞으로도 이어진다는 뜻은 아닙니다.</p></details>` : ''}
        <details id="plan"><summary>금액과 전략 바꾸기</summary><form data-act="plan" class="stack"><div class="grid">${field('하루 금액(만 원)', html`<input name="daily" type="number" min="1" max="10000" step="1" value="${plan.daily}" required>`)}${field('전략', html`<select name="strategy">${options(Object.entries(STRATEGIES).map(([k, v]) => [k, `${k} ${v}`]), plan.strategy)}</select>`)}</div><div class="actions"><button type="submit">적용</button></div></form></details>
        <ul class="list"><li><a class="row" href="#view/stocks"><span class="row__title">종목 전체</span></a></li><li><a class="row" href="#view/trades"><span class="row__title">매매일지</span></a></li><li><a class="row" href="../"><span class="row__title">이전 화면의 DCF 계산기, 옵션, 뉴스 열기</span></a></li></ul>
      </section>`,
  };
}

export const ready = (app) => { app.loadMarket(); loadQuotes(app); };

export const actions = {
  plan(app, form) {
    writePlan(localStorage, { daily: Number(form.elements.daily.value), strategy: form.elements.strategy.value });
    app.toast('바꿨습니다.');
    app.redraw();
  },
  async decide(app, form) {
    const f = Object.fromEntries(['ticker', 'action', 'target', 'thesis', 'wrong'].map((k) => [k, form.elements[k].value.trim()]));
    const ticker = f.ticker.toUpperCase();
    const path = notePath('6. Resources/Stocks', `${ticker} — JMOS 리서치`);
    const props = { entity: '종목리서치', ticker, position: f.action, ...(f.target && { my_target: f.target }), thesis: f.thesis.slice(0, 140), updated: today() };
    const entry = `## ${today()} 판단 (${f.action})\n\n### QLD 대비 투자 가설\n${f.thesis}\n${f.target ? `\n- 목표 적정가: ${f.target}\n` : ''}\n### 가설 기각 조건 (Falsification)\n${f.wrong || '- (기입 예정)'}\n`;
    const msg = `feat(research): update ${ticker} J·MOS thesis`;
    // 새 판단을 맨 위에 쌓고 이전 판단은 그대로 둔다
    await app.save(app.vault.get(path)
      ? app.vault.rewrite(path, (raw) => fm.editBody(fm.patch(raw, props), (body) => `${entry}\n${body.trimStart()}`), msg)
      : app.vault.create(path, fm.build({ ...props, publish: false }, entry), msg), `${ticker} 판단을 기록했습니다.`);
    form.reset();
  },
};
