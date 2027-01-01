// 그래프. 화면 너비에 맞춰 직접 그려 글자 크기가 늘 같다. 손가락이나 방향키로 짚으면 위쪽에 값이 나온다.

import { html } from './html.js';

const specs = new Map();
const NS = 'http://www.w3.org/2000/svg';
const watcher = new ResizeObserver((entries) => entries.forEach((e) => { if (e.target.isConnected) draw(e.target); else watcher.unobserve(e.target); }));

/**
 * spec: { label, x: [이름], series: [{ name, values, tone, bar }], band: { low, high, name, from }, lines: [{ name, value }],
 *         format(v), axis(v), log, height, notes: [글], zero }
 * tone은 main, c1~c4, quiet 중 하나. 색은 app.css에서 정한다.
 */
export function chart(id, spec) {
  specs.set(id, spec);
  const many = spec.series.length > 1;
  return html`<figure class="chart" data-chart="${id}">
    ${many || spec.band ? html`<ul class="legend">${spec.series.map((s) => html`<li><i class="key ${s.bar ? 'key--bar' : ''} tone-${s.tone}"></i>${s.name}</li>`)}${spec.band ? html`<li><i class="key key--bar tone-band"></i>${spec.band.name}</li>` : ''}</ul>` : ''}
    <p class="readout" aria-live="polite"></p>
    <svg class="plot" tabindex="0" role="img" aria-label="${spec.label}" height="${spec.height || 220}"></svg>
    <details class="data" data-table="${id}"><summary>표로 보기</summary><div class="scroll"></div></details></figure>`;
}

export function drawCharts(root) {
  root.querySelectorAll('.chart').forEach((f) => { draw(f); watcher.observe(f); });
}

const el = (name, attrs, text) => {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, typeof v === 'number' ? Math.round(v * 10) / 10 : v);
  if (text !== undefined) node.textContent = text;
  return node;
};
const known = (v) => typeof v === 'number' && Number.isFinite(v);

function ticks(lo, hi, log) {
  if (log) return [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter((v) => v >= lo && v <= hi).filter((_, i, all) => all.length <= 5 || i % 2 === 0);
  const rough = (hi - lo) / 4;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * unit).find((s) => s >= rough);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step / 1000; v += step) out.push(Math.abs(v) < step / 1000 ? 0 : Number(v.toPrecision(10)));
  return out;
}

/** 겹치지 않게 이름표를 위아래로 벌린다 */
function spread(labels, top, bottom, gap = 17) {
  labels.sort((a, b) => a.y - b.y);
  labels.forEach((l, i) => { l.y = Math.max(l.y, i ? labels[i - 1].y + gap : top); });
  for (let i = labels.length - 1; i >= 0; i -= 1) labels[i].y = Math.min(labels[i].y, i === labels.length - 1 ? bottom : labels[i + 1].y - gap);
  return labels;
}

function draw(figure) {
  const spec = specs.get(figure.dataset.chart);
  const svg = figure.querySelector('.plot');
  const width = svg.clientWidth;
  if (!spec || !width || figure.dataset.width === String(width)) return;
  figure.dataset.width = width;
  const height = spec.height || 220;
  const { x, series, band, log } = spec;
  const format = spec.format || String;
  const axis = spec.axis || format;
  const lines = (spec.lines || []).filter((l) => known(l.value));
  const all = [...series.flatMap((s) => s.values), ...lines.map((l) => l.value), ...(band ? [band.low, band.high] : [])].filter(known);
  if (!all.length) return;
  const bars = series.some((s) => s.bar);
  let lo = Math.min(...all, ...(bars || spec.zero ? [0] : []));
  let hi = Math.max(...all, ...(bars || spec.zero ? [0] : []));
  if (log) { lo *= 0.9; hi *= 1.1; } else { const room = (hi - lo || Math.abs(hi) || 1) * 0.06; hi += hi === 0 ? 0 : room; if (!bars && !spec.zero || lo < 0) lo -= room; }
  const marks = ticks(lo, hi, log);
  const wide = (t) => [...String(t)].reduce((n, c) => n + (/[가-힣]/.test(c) ? 13 : 7.8), 0);
  const left = Math.max(...marks.map((v) => wide(axis(v))), 8) + 10;
  const right = lines.length ? Math.min(118, Math.max(...lines.map((l) => wide(l.name))) + 8) : 10;
  const [top, bottom] = [10, height - 26];
  const slot = (width - left - right) / x.length;
  const px = bars ? (i) => left + slot * (i + 0.5) : (i) => left + ((width - left - right) * i) / Math.max(1, x.length - 1);
  const flat = log ? Math.log10 : (v) => v;
  const py = (v) => bottom - ((flat(v) - flat(lo)) / (flat(hi) - flat(lo) || 1)) * (bottom - top);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.replaceChildren();

  for (const v of marks) {
    svg.append(el('line', { class: v === 0 ? 'base' : 'grid', x1: left, x2: width - right, y1: py(v), y2: py(v) }), el('text', { x: left - 8, y: py(v) + 4, 'text-anchor': 'end' }, axis(v)));
  }
  if (band) { const from = px(Math.max(0, band.from || 0)); svg.append(el('rect', { class: 'tone-band', x: from, y: py(band.high), width: Math.max(4, width - right - from), height: Math.max(1, py(band.low) - py(band.high)) })); }
  // 가로축 이름은 자리에 맞는 만큼만
  const widest = Math.max(...x.map(wide)) + 14;
  const every = Math.max(1, Math.ceil((x.length * widest) / (width - left - right)));
  for (let i = x.length - 1; i >= 0; i -= every) {
    const at = px(i);
    if (at - widest / 2 < 0) break;
    const end = at + widest / 2 > width;
    svg.append(el('text', { x: end ? width - 2 : at, y: height - 6, 'text-anchor': end ? 'end' : 'middle' }, x[i]));
  }
  const barSeries = series.filter((s) => s.bar);
  barSeries.forEach((s, k) => {
    const thick = Math.min(24, Math.max(3, (slot - 4) / barSeries.length - 2));
    s.values.forEach((v, i) => {
      if (!known(v)) return;
      const x0 = px(i) + (k - barSeries.length / 2) * (thick + 2) + 1;
      const [y0, y1] = [py(0), py(v)];
      const r = Math.min(4, thick / 2, Math.abs(y1 - y0));
      const s1 = y1 < y0 ? 1 : -1;
      svg.append(el('path', { class: `fill tone-${s.tone}`, 'data-i': i, d: `M${x0},${y0}V${y1 + r * s1}Q${x0},${y1} ${x0 + r},${y1}H${x0 + thick - r}Q${x0 + thick},${y1} ${x0 + thick},${y1 + r * s1}V${y0}Z` }));
    });
  });
  for (const l of lines) svg.append(el('line', { class: 'mark', x1: left, x2: width - right, y1: py(l.value), y2: py(l.value) }));
  for (const l of spread(lines.map((l) => ({ name: l.name, y: py(l.value) + 4 })), top + 8, bottom)) svg.append(el('text', { x: width - right + 6, y: l.y }, l.name));
  for (const s of series.filter((q) => !q.bar)) {
    let d = '';
    let pen = false;
    s.values.forEach((v, i) => { if (known(v)) { d += `${pen ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`; pen = true; } else pen = false; });
    svg.append(el('path', { class: `line tone-${s.tone}`, d }));
    const last = s.values.findLastIndex(known);
    if (last >= 0) svg.append(el('circle', { class: `dot tone-${s.tone}`, cx: px(last), cy: py(s.values[last]), r: 4 }));
  }
  const cross = el('line', { class: 'cross', y1: top, y2: bottom });
  svg.append(cross);

  const readout = figure.querySelector('.readout');
  let at = x.length - 1;
  const show = (i, touched) => {
    at = Math.max(0, Math.min(x.length - 1, i));
    cross.setAttribute('x1', px(at)); cross.setAttribute('x2', px(at));
    svg.classList.toggle('is-touched', Boolean(touched));
    svg.querySelectorAll('[data-i]').forEach((b) => b.classList.toggle('is-on', touched && Number(b.dataset.i) === at));
    readout.replaceChildren();
    const day = document.createElement('span');
    day.textContent = spec.full?.[at] || x[at];
    readout.append(day);
    for (const s of series) {
      if (!known(s.values[at])) continue;
      const box = document.createElement('span');
      const value = document.createElement('b');
      value.textContent = format(s.values[at]);
      box.append(value, series.length > 1 ? ` ${s.name}` : '');
      readout.append(box);
    }
    if (spec.notes?.[at]) { const note = document.createElement('em'); note.textContent = spec.notes[at]; readout.append(note); }
  };
  show(at);
  const near = (e) => { const p = e.clientX - svg.getBoundingClientRect().left; return bars ? Math.floor((p - left) / slot) : Math.round(((p - left) / (width - left - right)) * (x.length - 1)); };
  svg.onpointermove = (e) => show(near(e), true);
  svg.onpointerdown = (e) => show(near(e), true);
  svg.onpointerleave = (e) => { if (e.pointerType === 'mouse') show(x.length - 1); };
  svg.onkeydown = (e) => { const go = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (go) { e.preventDefault(); show(at + go, true); } };
  svg.onblur = () => show(x.length - 1);
}

document.addEventListener('toggle', (e) => {
  const id = e.target.dataset?.table;
  if (!id || !e.target.open) return;
  const { x, full, series, format = String } = specs.get(id);
  e.target.querySelector('.scroll').innerHTML = String(html`<table><thead><tr><th></th>${series.map((s) => html`<th>${s.name}</th>`)}</tr></thead><tbody>${x.map((n, i) => html`<tr><td>${full?.[i] || n}</td>${series.map((s) => html`<td>${known(s.values[i]) ? format(s.values[i]) : '-'}</td>`)}</tr>`).reverse()}</tbody></table>`);
}, true);

/** 트레이딩뷰 차트 자리. 종목 이름만 보내고 내 기록은 보내지 않는다. */
export const tradingView = (ticker) => html`<div class="tv" data-tv="${ticker}"><p class="empty">트레이딩뷰 차트를 불러오는 중입니다.</p></div>
  <p class="hint"><a href="${tradingViewLink(ticker)}" target="_blank" rel="noopener noreferrer">트레이딩뷰에서 크게 보기</a></p>`;
export const tradingViewSymbol = (ticker) => ({ 'BTC-USD': 'BTCUSD' }[ticker] || ticker.replace('-', '.'));
const tradingViewLink = (ticker) => `https://kr.tradingview.com/chart/?symbol=${encodeURIComponent(tradingViewSymbol(ticker))}`;

export function drawTradingView(root) {
  const box = root.querySelector('[data-tv]');
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  if (!box || box.querySelector('iframe')?.dataset.look === theme) return;
  const settings = { symbol: tradingViewSymbol(box.dataset.tv), interval: 'D', range: '12M', timezone: 'Asia/Seoul', theme, style: '1', locale: 'kr', allow_symbol_change: false, save_image: false, calendar: false, hide_side_toolbar: true, width: '100%', height: '100%', support_host: 'https://www.tradingview.com' };
  const frame = document.createElement('iframe');
  frame.title = `${box.dataset.tv} 트레이딩뷰 차트`;
  frame.dataset.look = theme;
  frame.allowFullscreen = true;
  frame.src = `https://www.tradingview-widget.com/embed-widget/advanced-chart/?locale=kr#${encodeURIComponent(JSON.stringify(settings))}`;
  box.replaceChildren(frame);
}

/** 숫자 옆에 두는 작은 추세선 */
export function spark(values) {
  const v = values.filter(known);
  if (v.length < 3) return '';
  const [lo, hi] = [Math.min(...v), Math.max(...v)];
  const d = v.map((n, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * 96 + 2).toFixed(1)},${(26 - ((n - lo) / (hi - lo || 1)) * 22).toFixed(1)}`).join('');
  return html`<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
}

/** 여러 평가를 한 줄자 위에 놓고 지금 가격과 견준다. rows: [{ name, low, high, value }] */
export function ranges(rows, price, format) {
  const all = [price, ...rows.flatMap((r) => [r.low, r.high, r.value])].filter(known);
  const [lo, hi] = [Math.min(...all) * 0.94, Math.max(...all) * 1.04];
  const at = (v) => ((v - lo) / (hi - lo)) * 100;
  return html`<ul class="ranges">${rows.map((r) => html`<li><span>${r.name}</span><b>${format(r.value)}</b>
    <svg viewBox="0 0 100 16" preserveAspectRatio="none" aria-hidden="true"><line class="grid" x1="0" x2="100" y1="8" y2="8"/>
      ${known(r.low) && known(r.high) ? html`<rect class="span" x="${at(r.low)}" width="${Math.max(0.5, at(r.high) - at(r.low))}" y="5" height="6"/>` : ''}
      <line class="now" x1="${at(price)}" x2="${at(price)}" y1="0" y2="16"/><line class="value" x1="${at(r.value)}" x2="${at(r.value)}" y1="2" y2="14"/></svg>
    <small>${known(r.low) && known(r.high) ? `${format(r.low)}~${format(r.high)}, ` : ''}지금보다 ${Math.abs((r.value / price - 1) * 100).toFixed(0)}% ${r.value >= price ? '높음' : '낮음'}</small></li>`)}</ul>
    <p class="hint">가는 세로줄은 지금 가격 ${format(price)}, 굵은 줄은 각 평가값입니다.</p>`;
}

/** 예상 범위 안에서 지금 어디쯤인지 */
export function place(z) {
  if (!known(z)) return '';
  const x = 50 + Math.max(-2, Math.min(2, z)) * 23;
  const word = z <= -0.7 ? '아래쪽' : z >= 0.85 ? '위쪽' : '가운데';
  return html`<svg class="place" viewBox="0 0 100 12" role="img" aria-label="예상 범위의 ${word}"><rect x="27" y="4" width="46" height="4" rx="2"/><circle cx="${x.toFixed(1)}" cy="6" r="5"/></svg>`;
}
