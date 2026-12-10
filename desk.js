/* J·MOS DESK MODULE:
 * 1. Native Damodaran Valuation Scoreboard (eliminates broken Dataview blocks on web)
 * 2. Marthinsen 3-Sector Live Macro Pulse Bar
 * 3. Single Ticker Cockpit (DCF KPIs + Earnings Chart + Thesis + SEC + Wiki + Thoughts)
 * 4. Dataview Codeblock Interceptor for US_Stock_Desk.md
 * 5. Korean <-> English Cross-Lingual Search Alias Expander
 */
(function () {
  "use strict";

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtMoney(v) {
    if (v === null || v === undefined || v === "") return "−";
    const num = Number(v);
    if (Number.isNaN(num)) return esc(v);
    return `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function fmtPct(v, signed = false) {
    if (v === null || v === undefined || v === "") return "−";
    const num = Number(v);
    if (Number.isNaN(num)) return esc(v);
    const sign = signed && num > 0 ? "+" : "";
    return `${sign}${num.toFixed(1)}%`;
  }

  function expandSearchTerms(rawQuery, aliasesMap) {
    const q = String(rawQuery || "").trim().toLowerCase();
    if (!q) return [];
    const terms = new Set([q]);
    const map = aliasesMap || {};
    for (const [key, list] of Object.entries(map)) {
      const lowKey = key.toLowerCase();
      const all = [lowKey, ...(Array.isArray(list) ? list.map((x) => String(x).toLowerCase()) : [])];
      if (all.some((token) => token.includes(q) || q.includes(token))) {
        terms.add(lowKey);
        for (const t of all.slice(0, 6)) terms.add(t);
      }
    }
    return Array.from(terms);
  }

  function renderMacroPulseBar(state) {
    const mp = state.macroPulse;
    if (!mp) return "";
    const stressCls = Number(mp.stress_score) >= 50 ? "ob-badge--down" : Number(mp.stress_score) >= 25 ? "ob-badge--warning" : "ob-badge--low";
    return `
      <div class="jmos-macro-bar">
        <div class="jmos-macro-item">
          <span class="jmos-macro-item__label">MARTHINSEN MACRO REGIME</span>
          <span class="jmos-macro-item__val">${esc(mp.regime || "−")}</span>
        </div>
        <div class="jmos-macro-item">
          <span class="jmos-macro-item__label">CREDIT STRESS SCORE</span>
          <span class="jmos-macro-item__val"><span class="ob-badge ${stressCls}">${esc(mp.stress_score ?? 0)}/100</span> ${esc(mp.stress_level || "")}</span>
        </div>
        <div class="jmos-macro-item">
          <span class="jmos-macro-item__label">US 10Y (Rf) / REC. ERP</span>
          <span class="jmos-macro-item__val ob-mono">${mp.rf_us10y ?? "−"}% / ${mp.erp_recommended ?? "−"}%</span>
        </div>
        <div class="jmos-macro-item" style="justify-content:center;align-items:flex-end;">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="ob-btn ob-btn--xs" data-note-path="${esc(mp.path)}">MACRO PULSE →</button>
            ${state.byPath["9. Wiki/매크로 스냅샷.md"] ? `<button class="ob-btn ob-btn--xs" data-note-path="9. Wiki/매크로 스냅샷.md">FRED 스냅샷</button>` : ""}
          </div>
        </div>
      </div>
    `;
  }

  function renderValuationScoreboard(state, noteLinkHTML) {
    const vals = state.valuations || [];
    if (!vals.length) {
      return `
        <div class="ob-card" style="margin-bottom:20px;">
          <div class="ob-card__head">
            <span>DAMODARAN VALUATION SCOREBOARD // 다모다란 내재가치 현황</span>
            <span class="ob-badge">0 TICKERS</span>
          </div>
          <div class="ob-card__body" style="font-size:13px;color:var(--muted);">
            아직 생성된 밸류에이션 리포트가 없습니다. <code>10. Equity Desk/scripts/damodaran_engine.py</code>를 실행하면 여기에 자동 집계됩니다.
          </div>
        </div>`;
    }

    const rows = vals
      .map((v) => {
        const mos = Number(v.mos_pct);
        const mosCls = Number.isNaN(mos) ? "" : mos >= 20 ? "ob-up" : mos <= -10 ? "ob-down" : "";
        const range = v.mc_p25 !== undefined && v.mc_p75 !== undefined ? `${fmtMoney(v.mc_p25)} ~ ${fmtMoney(v.mc_p75)}` : "−";
        return `
          <tr>
            <td>
              <button class="ob-btn ob-btn--xs ob-btn--primary" data-cockpit-ticker="${esc(v.ticker)}">${esc(v.ticker)}</button>
            </td>
            <td>${noteLinkHTML(v.path, v.company || v.ticker)}</td>
            <td class="ob-mono">${fmtMoney(v.current_price)}</td>
            <td class="ob-mono"><strong>${fmtMoney(v.intrinsic_value)}</strong></td>
            <td class="ob-mono">${range}</td>
            <td class="ob-mono ${mosCls}"><strong>${fmtPct(v.mos_pct, true)}</strong></td>
            <td class="ob-mono">${fmtPct(v.prob_undervalued)}</td>
            <td>${esc(v.signal || "−")}</td>
            <td class="ob-mono">${esc(v.updated || "−")}</td>
          </tr>`;
      })
      .join("");

    return `
      <div class="ob-card ob-card--elevated" style="margin-bottom:20px;">
        <div class="ob-card__head">
          <span>DAMODARAN VALUATION SCOREBOARD // 다모다란 내재가치 스코어보드 (${vals.length})</span>
          <span class="ob-mono" style="font-size:11px;color:var(--muted);">티커 클릭 → 1화면 코크핏</span>
        </div>
        <div class="ob-card__body" style="padding:0;overflow-x:auto;">
          <table class="ob-table ob-table--striped" style="width:100%;margin:0;">
            <thead>
              <tr>
                <th>TICKER</th>
                <th>COMPANY</th>
                <th>PRICE</th>
                <th>INTRINSIC</th>
                <th>MC P25–P75</th>
                <th>MOS</th>
                <th>UNDERVAL %</th>
                <th>SIGNAL</th>
                <th>UPDATED</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }

  function renderSingleTickerCockpit(state, tickerInput, helpers) {
    const { noteLinkHTML, renderAuthorBadge } = helpers;
    const tickers = Object.keys(state.tickersIndex || {}).sort((a, b) => {
      const ba = state.tickersIndex[a] || {};
      const bb = state.tickersIndex[b] || {};
      const pa = (ba.stock_note ? 0 : 1) + (ba.valuation_note ? 0 : 1);
      const pb = (bb.stock_note ? 0 : 1) + (bb.valuation_note ? 0 : 1);
      return pa - pb || (bb.total || 0) - (ba.total || 0);
    });

    const ticker = (tickerInput && state.tickersIndex[tickerInput]) ? tickerInput : (tickers[0] || "NVDA");
    const bucket = state.tickersIndex[ticker] || {};
    const stockNote = bucket.stock_note ? state.byPath[bucket.stock_note] : null;
    const valNote = bucket.valuation_note ? state.byPath[bucket.valuation_note] : null;
    const valRow = (state.valuations || []).find((v) => v.ticker === ticker) || null;
    const entityNote = bucket.entity_note ? state.byPath[bucket.entity_note] : null;

    const tickerStrip = tickers
      .slice(0, 20)
      .map((tk) => `<button class="ob-chip ${tk === ticker ? "is-active" : ""}" data-cockpit-ticker="${esc(tk)}">${esc(tk)}</button>`)
      .join("");

    const kpiHtml = `
      <div class="jmos-cockpit-kpi">
        <div class="jmos-kpi-box">
          <div class="jmos-kpi-box__label">POSITION / SECTOR</div>
          <div class="jmos-kpi-box__val" style="font-size:15px;">${esc(stockNote?.props.position || (valRow ? "WATCHLIST" : "TRACKING"))} · ${esc(stockNote?.props.sector || valRow?.sector || "−")}</div>
        </div>
        <div class="jmos-kpi-box">
          <div class="jmos-kpi-box__label">PRICE vs INTRINSIC (DCF)</div>
          <div class="jmos-kpi-box__val ob-mono">${valRow ? `${fmtMoney(valRow.current_price)} / ${fmtMoney(valRow.intrinsic_value)}` : "미산출"}</div>
        </div>
        <div class="jmos-kpi-box">
          <div class="jmos-kpi-box__label">MARGIN OF SAFETY / PROB</div>
          <div class="jmos-kpi-box__val ob-mono">${valRow ? `${fmtPct(valRow.mos_pct, true)} (${fmtPct(valRow.prob_undervalued)})` : "inputs.yaml 대기"}</div>
        </div>
        <div class="jmos-kpi-box">
          <div class="jmos-kpi-box__label">NEXT REVIEW / LINKED NOTES</div>
          <div class="jmos-kpi-box__val ob-mono">${esc(stockNote?.props.next_review || "−")} · ${bucket.total || 0}건</div>
        </div>
      </div>`;

    const chartHtml = (window.SIGMA_V2 && window.SIGMA_V2.hasEarningsSeries && window.SIGMA_V2.hasEarningsSeries(ticker))
      ? window.SIGMA_V2.renderEarningsChartPanel(ticker)
      : "";

    const renderLinkList = (title, paths, limit = 8) => {
      const valid = (paths || []).filter((p) => state.byPath[p]).slice(0, limit);
      if (!valid.length) return `<div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">${esc(title)}: 등록된 문서 없음</div>`;
      return `
        <div style="margin-bottom:14px;">
          <div class="label" style="margin-bottom:6px;">${esc(title)} (${paths.length})</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${valid.map((p) => `<button class="ob-btn ob-btn--xs" data-note-path="${esc(p)}">${esc(state.byPath[p].name)} →</button>`).join("")}
          </div>
        </div>`;
    };

    return `
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px;">${tickerStrip}</div>
      <div class="ob-card ob-card--elevated" style="margin-bottom:18px;">
        <div class="ob-card__head">
          <span><span class="ob-ticker">${esc(ticker)}</span> SINGLE TICKER COCKPIT // 1화면 종합 분석</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${stockNote ? `<button class="ob-btn ob-btn--xs ob-btn--primary" data-note-path="${esc(stockNote.path)}">투자 논리 전문 →</button>` : ""}
            ${valNote ? `<button class="ob-btn ob-btn--xs ob-btn--primary" data-note-path="${esc(valNote.path)}">다모다란 DCF 리포트 →</button>` : ""}
            ${entityNote ? `<button class="ob-btn ob-btn--xs ob-btn--ai" data-note-path="${esc(entityNote.path)}">LLM 위키 엔티티 →</button>` : ""}
          </div>
        </div>
        <div class="ob-card__body">
          ${kpiHtml}
          ${chartHtml}
          <div class="grid-2" style="gap:16px;margin-top:16px;">
            <div class="ob-card" style="margin-bottom:0;">
              <div class="ob-card__head"><span>핵심 투자 논리 &amp; 판단 질문</span></div>
              <div class="ob-card__body">
                ${
                  stockNote
                    ? `<div style="margin-bottom:10px;"><strong>THESIS:</strong> ${esc(stockNote.props.thesis || "−")}</div>
                       <div style="margin-bottom:10px;color:var(--muted);"><strong>QUESTION:</strong> ${esc(stockNote.props.question || "−")}</div>
                       <div style="font-size:12.5px;color:var(--muted);">${esc(stockNote.props.summary || "")}</div>`
                    : `<div style="font-size:13px;color:var(--muted);">아직 <code>6. Resources/Stocks/${esc(ticker)} 투자 논리.md</code>가 없습니다.</div>`
                }
                ${
                  entityNote
                    ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--hairline);">
                         <div class="label" style="margin-bottom:6px;">WIKI ENTITY SUMMARY ${renderAuthorBadge(entityNote)}</div>
                         <div style="font-size:12.5px;color:var(--body);">${esc(entityNote.body.replace(/^#+.*$/gm, "").trim().slice(0, 340))}...</div>
                       </div>`
                    : ""
                }
              </div>
            </div>
            <div class="ob-card" style="margin-bottom:0;">
              <div class="ob-card__head"><span>1차 근거 · SEC 공시 · 밸류에이션 · 내 생각</span></div>
              <div class="ob-card__body">
                ${renderLinkList("밸류에이션 데스크 (Story · Decision)", bucket.desk_notes)}
                ${renderLinkList("어닝콜 · 대형 행사 시계열", [...(bucket.call_notes || []), ...(bucket.event_notes || [])])}
                ${renderLinkList("최신 SEC 공시 (EDGAR)", [...(bucket.sec_notes || [])].reverse(), 8)}
                ${renderLinkList("개인 생각 · 참고 노트", bucket.thought_notes)}
                ${renderLinkList("관련 위키 종합", bucket.wiki_notes, 6)}
              </div>
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderDataviewFallback(codeText, state, noteLinkHTML) {
    const low = String(codeText || "").toLowerCase();
    if (low.includes("macro_pulse") || low.includes("01_macro_desk")) {
      return renderMacroPulseBar(state) || `<div class="callout">US_Macro_Pulse 데이터가 아직 생성되지 않았습니다.</div>`;
    }
    if (low.includes('type = "valuation"') || low.includes("03_tickers")) {
      return renderValuationScoreboard(state, noteLinkHTML);
    }
    return `<pre><code>${esc(codeText)}</code></pre>`;
  }

  window.JMOS_DESK = {
    expandSearchTerms,
    renderMacroPulseBar,
    renderValuationScoreboard,
    renderSingleTickerCockpit,
    renderDataviewFallback,
  };
})();
