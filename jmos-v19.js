/* =========================================================================
   J·MOS v19.0 — 4-Tab Unified Architecture & Full Life OS Redesign:
   1. 📊 투자 대시보드 (Unified 4-Subtab Command: 종합 | 매크로·지수 | 종목진단 | 볼트심층)
      - Eliminates duplication: Vault Damodaran 7-Stock / Marthinsen 3-Sector Desk
        lives cleanly inside 투자 대시보드 (ZERO investment clutter in 삶의 홈!)
   2. ✦ 삶의 홈 (Pure Life OS: Today KPI Hero, Inline 1-Box AI Capture + File Drop,
      Quick Today Task Adder, Fleeting Thought 1-Click Promote, Habit Heatmap)
   3. 💡 생각·참고 (Live Search, Auto Tag/Topic Filter, Sort, Serendipity Random
      Thought Recall, 1-Click Promote to Permanent)
   4. 📁 볼트·위키 (Recent Notes Strip, Live Tree Search, Scope Filter, Auto-TOC
      Heading Jump, 1-Click Public Toggle, Touch Markdown Toolbar)
========================================================================= */
(function () {
  'use strict';

  function V() { return window.__JMOS_VAULT__ || null; }
  function I() { return (window.JMOS && window.JMOS._internal) || null; }
  function V18() { return window.JMOS_V18 || null; }

  const V19 = {
    thoughtQuery: '',
    thoughtTag: '',
    thoughtSort: 'mtime', // mtime | links | name
    serendipityPath: '',
    treeQuery: '',
    treeScope: 'all', // all | wiki | recent
    homeFiles: [],
    homeOverride: { category: '', ticker: '', stance: '' },
    radarTab: '', // '' | tasks_unclassified | tasks_overdue | res_unclassified | ingest
    studioPath: '', // B2: active thought note path in Split Original/AI Studio
    mocBuilderOpen: false, // B3: Structure Note (MOC) auto-builder drawer
    mocSelectedPaths: [],
    mocDraftTitle: '',
    publishDraftSourcePath: '', // B4: Publish article draft pipeline panel
  };

  function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function escJs(s) {
    return esc(String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r|\n/g, ' '));
  }

  function toast(msg) {
    const v = V();
    if (v && v.showToast) v.showToast(msg);
  }

  function koreanTodayFull() {
    const d = new Date();
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${days[d.getDay()]})`;
  }

  // =========================================================================
  // 1. 📊 UNIFIED INVESTMENT DASHBOARD (4 Subtabs, Zero Duplication)
  // =========================================================================
  function renderInvestSubtabBar(activeSub) {
    const v = V();
    const st = v ? v.getState() : { mode: 'locked' };
    const locked = st.mode === 'locked';
    const isPub = st.mode === 'public_readonly';
    const tabs = [
      ['overview', '📊 종합 대시보드'],
      ['macro', '🌐 매크로 · 지수(12만)'],
      ['alpha', '🔬 종목 정밀진단'],
      ['vault_desk', `📚 볼트 심층 · 어닝콜${locked ? ' 🔒' : (isPub ? ' 📖' : '')}`],
    ];
    return `
      <div class="jmos-invest-subbar" role="tablist" aria-label="투자 대시보드 서브메뉴">
        ${tabs.map(([id, lbl]) => `
          <button type="button" class="jmos-subtab-btn ${activeSub === id ? 'is-active' : ''}" data-invest-sub="${id}" onclick="window.__JMOS_VAULT__ && window.__JMOS_VAULT__.setInvestSubtab('${id}')">${lbl}</button>
        `).join('')}
      </div>
    `;
  }

  function renderInvestOverview(mountEl) {
    const v = V();
    const intr = I();
    const v18 = V18();
    if (!intr) {
      mountEl.innerHTML = `<div class="ob-card"><div class="ob-card__body">투자 엔진을 불러오는 중...</div></div>`;
      return;
    }
    if (!intr.JSTATE.loaded && !intr.JSTATE.loading && intr.ensureCoreData) {
      intr.ensureCoreData();
    }
    if (v18 && v18.ensureV18Data) v18.ensureV18Data();

    const macro = intr.JSTATE.macro || {};
    const reg = macro.regime || {};
    const pb = reg.playbook && typeof reg.playbook === 'object' ? reg.playbook : {};
    const regLabel = pb.label_ko || reg.label_ko || reg.current_regime || 'LOADING...';
    const myClips = intr.getUnifiedMacroClips ? intr.getUnifiedMacroClips() : [];
    const autoNews = intr.getAutoMacroNews ? intr.getAutoMacroNews().slice(0, 4) : [];
    const guard = intr.computeQldGuard(macro, intr.JSTATE.futures, myClips);
    const idxSig = v18 && v18.computeLiveIndexSignal ? v18.computeLiveIndexSignal(macro, guard) : null;
    const pf = v18 && v18.getPortfolio ? v18.getPortfolio() : { dailyIndexKrw: 12, strategy: 'M2' };
    const daily = Number(pf.dailyIndexKrw || 12);

    const vixScore = guard.vix != null ? Math.max(5, Math.min(95, 100 - (guard.vix - 10) * 3.8)) : 65;
    const spreadScore = guard.spread != null ? Math.max(5, Math.min(95, 50 + guard.spread * 35)) : 55;
    const clipTotal = guard.clipBull + guard.clipBear;
    const clipScore = clipTotal > 0 ? Math.round((guard.clipBull / clipTotal) * 100) : 50;
    const dialsHtml = [
      intr.buildAnalogDialHtml('QLD 코어 점수', `${guard.score} / 100`, guard.score, guard.score >= 72 ? '공격 유지' : (guard.score < 45 ? '방어 축소' : '표준 유지'), guard.score >= 72 ? 'good' : (guard.score < 45 ? 'bad' : 'violet')),
      intr.buildAnalogDialHtml('VIX 변동성', guard.vix != null ? guard.vix.toFixed(1) : '—', vixScore, guard.vix != null && guard.vix < 18 ? '안정 구간' : (guard.vix >= 24 ? '공포 경계' : '보통 변동'), guard.vix != null && guard.vix < 18 ? 'good' : (guard.vix >= 24 ? 'bad' : 'warn')),
      intr.buildAnalogDialHtml('10Y - 2Y 금리차', guard.spread != null ? `${guard.spread >= 0 ? '+' : ''}${guard.spread.toFixed(2)}%p` : '—', spreadScore, guard.spread != null && guard.spread >= 0 ? '정상 우상향' : '장단기 역전', guard.spread != null && guard.spread >= 0 ? 'good' : 'bad'),
      intr.buildAnalogDialHtml('내 클리핑 센티먼트', `▲${guard.clipBull} / ▼${guard.clipBear}`, clipScore, clipTotal > 0 ? `최근 ${clipTotal}건 반영` : '클리핑 대기', clipScore >= 60 ? 'good' : (clipScore <= 40 && clipTotal > 0 ? 'bad' : 'violet')),
    ].join('');

    const codes = ['QQQ', 'QLD', 'TQQQ', 'SGOV'];
    const colors = ['#38BDF8', '#A855F7', '#F472B6', '#34D399'];

    // Vault Equity & Macro Desk (the 7-stock Damodaran Monte Carlo + Marthinsen 3-Sector Desk — unified right here, ZERO duplication!)
    const isUnlocked = v && v.getState().mode !== 'locked';
    const vaultDeskHtml = isUnlocked && v.renderValuationDeskPanel
      ? v.renderValuationDeskPanel({ compact: true })
      : `
        <div class="jmos-vault-desk-placeholder">
          <span>🔒 비공개 볼트 연결 시 <strong>다모다란 7종목 몬테카를로 가치평가 · 마틴센 3시장 거시 데스크</strong>가 이 자리에 통합 표시됩니다.</span>
          <button type="button" class="ob-btn ob-btn--xs" onclick="window.__JMOS_VAULT__.openAuthModal()">AUTH 🔒 연결</button>
        </div>
      `;

    // Follow stocks + Super-Gems summary strip
    const snapMap = intr.getSnapMap();
    const gems = intr.getSuperGems ? intr.getSuperGems() : [];
    const follows = (intr.JSTATE.follows || []).slice(0, 12);

    mountEl.innerHTML = `
      ${intr.renderVaultRibbon ? intr.renderVaultRibbon() : ''}
      ${v18 && v18.renderCloudStatusRibbon ? v18.renderCloudStatusRibbon() : ''}
      ${v18 && v18.renderMorningBriefing ? v18.renderMorningBriefing(macro, guard) : ''}

      <!-- Layer 1: Unified Macro Dials + Today's ₩120k Index Positioning Snapshot -->
      <section class="ob-card ob-card--elevated" style="margin-bottom:14px;">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">J·MOS UNIFIED INVESTMENT COMMAND · 매크로 · 지수(12만) · 주도주 한눈에</div>
            <div style="font-size:17px;font-weight:800;margin-top:2px;">종합 투자 현황판 · ${esc(regLabel)}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="ob-btn ob-btn--xs ob-btn--primary" onclick="window.__JMOS_VAULT__.setInvestSubtab('macro')">매크로·백테스트 상세 →</button>
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.__JMOS_VAULT__.setInvestSubtab('alpha')">종목 정밀진단 →</button>
          </div>
        </div>
        <div class="ob-card__body">
          <div class="jmos-dials-grid">${dialsHtml}</div>

          <div class="grid-2" style="margin-top:14px;align-items:stretch;">
            <!-- Left: Today's Daily ₩120k Index Allocation Snapshot -->
            <div class="jmos-subpanel" style="display:flex;flex-direction:column;justify-content:space-between;">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
                  <span class="jmos-kicker">오늘 매일모으기 지수 배분 (${daily}만 · ${esc(pf.strategy || 'M2')})</span>
                  ${idxSig ? `<span class="sig-badge ${idxSig.phaseCls}" style="font-size:10.5px;">${esc(idxSig.phaseBadge)}</span>` : ''}
                </div>
                ${idxSig ? `
                  <div style="display:flex;height:12px;border-radius:999px;overflow:hidden;border:1px solid var(--border);margin-bottom:8px;">
                    ${idxSig.dcaW.map((w, i) => w > 0.005 ? `<div style="width:${(w * 100).toFixed(1)}%;background:${colors[i]};"></div>` : '').join('')}
                  </div>
                  <div class="jmos-dca-grid">
                    ${codes.map((c, i) => `
                      <div class="jmos-kv" style="padding:7px 8px;">
                        <span class="k" style="color:${colors[i]};font-weight:700;">${c}</span>
                        <strong class="ob-mono" style="font-size:14px;">${Number((daily * idxSig.dcaW[i]).toFixed(1))}만</strong>
                      </div>
                    `).join('')}
                  </div>
                  <div class="ob-mono" style="font-size:11px;color:var(--ink-3);margin-top:8px;">
                    QQQ ${idxSig.qqqPx ? '$' + idxSig.qqqPx.toFixed(2) : '—'} · 200일선 ${idxSig.sma200 ? '$' + idxSig.sma200.toFixed(2) : '—'} (${idxSig.gapPct >= 0 ? '+' : ''}${idxSig.gapPct.toFixed(1)}%) · 실효 ${idxSig.dcaLev.toFixed(2)}x
                  </div>
                ` : ''}
              </div>
              <div style="margin-top:10px;display:flex;justify-content:flex-end;">
                <button type="button" class="ob-btn ob-btn--xs" onclick="window.__JMOS_VAULT__.setInvestSubtab('macro')">리밸런싱 계산기 · 16.8년 백테스트 열기 →</button>
              </div>
            </div>

            <!-- Right: My Macro Verdict + Top 4 Macro Headlines -->
            <div class="jmos-subpanel" style="display:flex;flex-direction:column;justify-content:space-between;">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">
                  <span class="jmos-kicker">내 매크로 판정 &amp; 주요 속보 TOP 4</span>
                  <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS.openCaptureModal()">＋ 뉴스 클리핑</button>
                </div>
                ${intr.JSTATE.macroVerdict ? `<div style="padding:7px 10px;border-radius:9px;background:rgba(124,58,237,0.1);border:1px solid rgba(167,139,250,0.3);font-size:12px;margin-bottom:8px;color:var(--ink-1);"><strong>내 판정:</strong> ${esc(intr.JSTATE.macroVerdict)}</div>` : ''}
                <div style="display:flex;flex-direction:column;gap:6px;">
                  ${autoNews.length ? autoNews.map((n) => `
                    <a href="${esc(n.url)}" target="_blank" rel="noopener" class="jmos-ov-news-row">
                      <span class="jmos-sent-tag ${esc(n.sentiment || 'neutral')}">${n.sentiment === 'bullish' ? '호재' : (n.sentiment === 'bearish' ? '악재' : '중립')}</span>
                      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(n.title_ko || n.title)}</span>
                    </a>
                  `).join('') : '<span class="muted" style="font-size:12px;">실시간 매크로 속보 로딩 중...</span>'}
                </div>
              </div>
              <div style="margin-top:10px;display:flex;justify-content:flex-end;">
                <button type="button" class="ob-btn ob-btn--xs" onclick="window.__JMOS_VAULT__.setInvestSubtab('macro')">매크로 뉴스 · 내 클리핑 전체 보기 →</button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Layer 2: Vault Damodaran 7-Stock Monte Carlo & Marthinsen 3-Sector Desk (Moved cleanly out of 삶의 홈!) -->
      ${vaultDeskHtml}

      <!-- Layer 3: Followed Leading Stocks & Super-Gem Radar Quick Launch Grid -->
      <section class="ob-card ob-card--elevated" style="margin-top:14px;margin-bottom:0;">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">FOLLOWED &amp; LEADING STOCKS · 클릭 시 종목 정밀진단(차트·DCF·IV·SA)으로 이동</div>
            <div style="font-size:15px;font-weight:800;margin-top:2px;">🔬 내 팔로우 주도주 현황 (${intr.JSTATE.follows.length})</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${gems.slice(0, 3).map((g) => `<button type="button" class="jmos-gem-chip" onclick="window.JMOS.jumpToTicker('${esc(g.ticker)}')">💎 <strong>${esc(g.ticker)}</strong> <span class="up-txt">+${Number(g.truthline_upside_pct ?? g.margin_of_safety_pct ?? 0).toFixed(0)}%</span></button>`).join('')}
            <button type="button" class="ob-btn ob-btn--xs ob-btn--primary" onclick="window.__JMOS_VAULT__.setInvestSubtab('alpha')">전체 종목 워크벤치 →</button>
          </div>
        </div>
        <div class="ob-card__body">
          <div class="jmos-ov-stocks-grid">
            ${follows.map((f) => {
              const r = snapMap[f.ticker];
              const sig = intr.v15SignalOf(r);
              const sigM = intr.v15SigMeta(sig);
              const up = r ? Number(r.change_pct || 0) >= 0 : true;
              const upside = r && (r.truthline_upside_pct ?? r.margin_of_safety_pct);
              return `
                <button type="button" class="jmos-ov-stock-card ${sig === 'lock' ? 'is-lock-card' : ''}" onclick="window.JMOS.jumpToTicker('${esc(f.ticker)}')">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;">
                    <div style="display:flex;align-items:center;gap:7px;min-width:0;">
                      ${intr.brandLogoHtml(f.ticker, 'sm')}
                      <div style="text-align:left;min-width:0;">
                        <div style="display:flex;align-items:center;gap:4px;">
                          <strong class="ob-mono" style="font-size:13px;">${esc(f.ticker)}</strong>
                          <span class="jmos-sig-mini sig-${sig}">${sigM.icon}</span>
                        </div>
                        <div style="font-size:10.5px;color:var(--ink-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(intr.KO_NAMES[f.ticker] || (r && r.name) || '')}</div>
                      </div>
                    </div>
                    <span class="jmos-role-pill role-${esc(f.role)}">${esc(f.role)}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:baseline;width:100%;margin-top:8px;">
                    <strong class="ob-mono" style="font-size:14px;">${r ? intr.fmtPx(r.price) : '—'}</strong>
                    <span class="ob-mono ${up ? 'up-txt' : 'down-txt'}" style="font-size:11.5px;font-weight:700;">
                      ${r ? intr.fmtPct(r.change_pct) : ''}
                      ${upside != null ? `<span style="color:var(--ink-3);margin-left:3px;">(${upside >= 0 ? '+' : ''}${Number(upside).toFixed(0)}%)</span>` : ''}
                    </span>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      </section>
    `;
  }

  function renderInvestDashboard(container) {
    const v = V();
    const st = v ? v.getState() : { investSubtab: 'overview', mode: 'locked' };
    const sub = st.investSubtab || 'overview';
    const titles = {
      overview: '📊 투자 종합 대시보드 · J·MOS',
      macro: '🌐 매크로 · 지수(12만) · J·MOS',
      alpha: '🔬 종목 정밀진단 · J·MOS',
      vault_desk: '📚 볼트 심층 · 어닝콜 · J·MOS',
    };
    document.title = titles[sub] || titles.overview;

    container.innerHTML = `${renderInvestSubtabBar(sub)}<div id="jmos-invest-substage"></div>`;
    const stage = document.getElementById('jmos-invest-substage');
    if (!stage) return;

    if (sub === 'macro') {
      if (window.JMOS && window.JMOS.renderMacroView) window.JMOS.renderMacroView(stage);
    } else if (sub === 'alpha') {
      if (window.JMOS && window.JMOS.renderAlphaView) window.JMOS.renderAlphaView(stage);
    } else if (sub === 'vault_desk') {
      if (st.mode === 'locked') {
        stage.innerHTML = v.renderLockedView ? v.renderLockedView() : '';
      } else {
        stage.innerHTML = v.renderInvestingView ? v.renderInvestingView() : '';
      }
    } else {
      renderInvestOverview(stage);
    }
  }

  // =========================================================================
  // 2. ✦ HOME (A1 Quick Inbox Triage · A2 Top One Thing & 3 Habits · A3 Missing-Link Radar · A4 1-Line Invest Briefing)
  // =========================================================================
  function isPropEmpty(val) {
    if (val === null || val === undefined || val === '') return true;
    if (Array.isArray(val)) return val.length === 0 || val.every((x) => !String(x || '').trim());
    return String(val).trim() === '';
  }

  function computeMissingLinksRadar(notes, today) {
    const zkKinds = new Set(['생각', '참고', '구조', '불편']);
    const tasksUnclassified = notes.filter((n) =>
      (n.top_folder === '5. Tasks' || n.top_folder === '0. Inbox') &&
      n.props.entity === '할일' &&
      n.props.done !== true &&
      ((isPropEmpty(n.props.box) && isPropEmpty(n.props.project)) || isPropEmpty(n.props.type))
    );
    const tasksOverdue = notes.filter((n) =>
      (n.top_folder === '5. Tasks' || n.top_folder === '0. Inbox') &&
      n.props.entity === '할일' &&
      n.props.done !== true &&
      !isPropEmpty(n.props.do_date) &&
      String(n.props.do_date).slice(0, 10) < today
    );
    const resUnclassified = notes.filter((n) => {
      if ((n.top_folder !== '6. Resources' && n.top_folder !== '0. Inbox') || n.props.entity !== '자료') return false;
      if (n.props.importance === '아카이브') return false;
      const isZk = zkKinds.has(n.props.kind);
      return (isPropEmpty(n.props.box) && !isZk) || isPropEmpty(n.props.kind) || isPropEmpty(n.props.importance);
    });
    const ingestPending = notes.filter((n) => n.top_folder === 'Clippings' && !n.has_source_backlink);
    return { tasksUnclassified, tasksOverdue, resUnclassified, ingestPending };
  }

  function buildHomeInvestOneLineHtml() {
    const v = V();
    const intr = I();
    const v18 = V18();
    const st = v ? v.getState() : {};
    const macro = (intr && intr.JSTATE && intr.JSTATE.macro) || {};
    const reg = macro.regime || {};
    const pb = reg.playbook && typeof reg.playbook === 'object' ? reg.playbook : {};
    const regLabel = pb.label_ko || reg.label_ko || reg.current_regime || (st.macroPulse && st.macroPulse.regime) || '매크로 로딩 중';
    const myClips = intr && intr.getUnifiedMacroClips ? intr.getUnifiedMacroClips() : [];
    const guard = intr && intr.computeQldGuard ? intr.computeQldGuard(macro, intr.JSTATE.futures, myClips) : null;
    const idxSig = v18 && v18.computeLiveIndexSignal && guard ? v18.computeLiveIndexSignal(macro, guard) : null;
    const pf = v18 && v18.getPortfolio ? v18.getPortfolio() : { dailyIndexKrw: 12, strategy: 'M2' };
    const daily = Number(pf.dailyIndexKrw || 12);
    const gems = intr && intr.getSuperGems ? intr.getSuperGems() : [];
    const vals = st.valuations || [];
    const buyValCount = vals.filter((x) => Number(x.mos_pct) >= 20 && Number(x.prob_undervalued) >= 70).length;

    const allocText = idxSig
      ? ['QQQ', 'QLD', 'TQQQ', 'SGOV']
          .map((code, i) => ({ code, amt: Number((daily * idxSig.dcaW[i]).toFixed(1)) }))
          .filter((x) => x.amt > 0)
          .map((x) => `${x.code} ${x.amt}만`)
          .join(' · ')
      : `매일 ${daily}만 (${pf.strategy || 'M2'})`;

    return `
      <div class="jmos-home-invest-line" role="button" tabindex="0" onclick="window.__JMOS_VAULT__ && window.__JMOS_VAULT__.setInvestSubtab('overview')" onkeydown="if(event.key==='Enter'||event.key===' ')window.__JMOS_VAULT__&&window.__JMOS_VAULT__.setInvestSubtab('overview')">
        <div class="jmos-home-invest-line__items">
          <span class="jmos-kicker" style="white-space:nowrap;">📊 오늘의 투자 1줄</span>
          <span class="ob-badge ob-badge--info">${esc(regLabel)}</span>
          <span class="ob-mono" style="font-size:12px;color:var(--ink-1);font-weight:700;">오늘 ${daily}만: ${esc(allocText)}</span>
          ${guard && guard.score != null ? `<span class="ob-mono" style="font-size:11.5px;color:var(--ink-2);">QLD점수 <strong>${guard.score}</strong></span>` : ''}
          ${gems.length ? `<span class="ob-badge ob-badge--ai">💎 슈퍼보물 ${gems.length}</span>` : ''}
          ${buyValCount ? `<span class="ob-badge ob-badge--low">BUY 안전마진 ${buyValCount}</span>` : ''}
        </div>
        <span class="ob-mono" style="font-size:11.5px;font-weight:700;color:var(--brand-bright);white-space:nowrap;">투자 대시보드 →</span>
      </div>
    `;
  }

  function updateHomeInvestOneLine() {
    const slot = document.getElementById('jmos-home-invest-slot');
    if (slot) slot.innerHTML = buildHomeInvestOneLineHtml();
  }

  function renderLifeHomeView(container) {
    const v = V();
    const intr = I();
    const v18 = V18();
    if (!v) return;
    const st = v.getState();
    const today = v.todayStr();
    const notes = st.notes || [];

    // Warm up live investment data silently for A4 1-Line Invest Briefing without disrupting Home inputs
    if (intr && !intr.JSTATE.loaded && !intr.JSTATE.loading && intr.ensureCoreData) {
      intr.ensureCoreData().then((ok) => {
        if (ok && V() && V().getState().activeTab === 'triage') updateHomeInvestOneLine();
      });
    }
    if (v18 && v18.ensureV18Data) v18.ensureV18Data();

    const todayDailyPath = `1. Daily Note/${today}.md`;
    const todayDailyExact = st.byPath[todayDailyPath] || null;
    const latestDaily = todayDailyExact || notes.filter((n) => n.top_folder === '1. Daily Note' && n.props.journal === '데일리').sort((a, b) => b.name.localeCompare(a.name))[0];

    const dailyProps = (todayDailyExact && todayDailyExact.props) || {};
    const oneThingVal = String(dailyProps.one_thing || '');
    const habits = [
      { key: 'habit_운동', label: '운동', icon: '🏃', done: dailyProps.habit_운동 === true },
      { key: 'habit_저녁금식', label: '저녁금식', icon: '🍽', done: dailyProps.habit_저녁금식 === true },
      { key: 'habit_공부', label: '공부', icon: '📚', done: dailyProps.habit_공부 === true },
    ];
    const habitDoneCount = habits.filter((h) => h.done).length;

    const allTasks = notes.filter((n) => n.top_folder === '5. Tasks' || n.props.entity === '할일');
    const todayTasks = allTasks.filter((n) => String(n.props.do_date || '').slice(0, 10) === today && n.props.type !== '위임');
    const todayDone = todayTasks.filter((n) => n.props.done === true).length;
    const inboxPending = notes
      .filter((n) => n.top_folder === '0. Inbox' && !n.props.entity && n.props.done !== true)
      .sort((a, b) => String(b.mtime || '').localeCompare(String(a.mtime || '')));
    const fleetingThoughts = notes
      .filter((n) => (n.top_folder === '0. Inbox' || n.top_folder === '6. Resources') && n.props.kind === '생각' && (!n.props.stage || n.props.stage === '임시'))
      .sort((a, b) => String(b.mtime || '').localeCompare(String(a.mtime || '')));

    const radar = computeMissingLinksRadar(notes, today);
    const syncQueueLen = intr && intr.JSTATE && intr.JSTATE.syncQueue ? intr.JSTATE.syncQueue.length : 0;

    // A3 Radar active drawer items
    const radarDefs = [
      { id: 'tasks_unclassified', label: '미분류 할 일', icon: '☑', list: radar.tasksUnclassified, desc: '박스·프로젝트 연결 또는 구분(집중/일반/쉬운) 누락' },
      { id: 'tasks_overdue', label: '지연된 할 일', icon: '⏰', list: radar.tasksOverdue, desc: '예정일이 지났지만 미완료인 할 일' },
      { id: 'res_unclassified', label: '미분류 자료', icon: '📂', list: radar.resUnclassified, desc: '분류(kind)·중요도·박스 연결이 비어 있는 자료' },
      { id: 'ingest', label: '위키 반영 대기', icon: '📎', list: radar.ingestPending, desc: 'Clippings 원본 중 아직 위키 출처 연결이 없는 항목' },
    ];
    const activeRadar = radarDefs.find((r) => r.id === V19.radarTab) || null;

    container.innerHTML = `
      ${st.isPublicReadonly ? `
        <div class="jmos-vault-ribbon">
          <span>📖 <strong>전체 볼트 공개 동기화 열람 중</strong> (${notes.length}건 로드됨${syncQueueLen ? ` · 로컬 대기 ${syncQueueLen}건` : ''}) — 빠른 체크·분류는 로컬 즉시 반영되며 GitHub 볼트 커밋은 <strong>AUTH 🔒 연결</strong> 시 동기화됩니다.</span>
          <div style="display:flex;gap:6px;align-items:center;">
            ${syncQueueLen ? `<button type="button" class="ob-btn ob-btn--xs ob-btn--primary" onclick="window.JMOS && window.JMOS.flushSyncQueue()">로컬 ${syncQueueLen}건 커밋</button>` : ''}
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.__JMOS_VAULT__.openAuthModal()">AUTH 🔒 연결</button>
          </div>
        </div>
      ` : ''}

      <!-- 1. Pure Home Today Hero + A2 (Today's One Thing & 3 Core Habits Promoted to Top!) -->
      <section class="ob-card ob-card--elevated jmos-life-hero" style="margin-bottom:12px;">
        <div class="ob-card__body">
          <div class="jmos-home-hero-grid">
            <!-- Left: Date, KPI Badges & Quick Jumps -->
            <div style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
              <div>
                <div class="jmos-kicker">J·MOS HOME · 오늘의 집중 · 수집·분류 · 습관</div>
                <div style="font-size:21px;font-weight:800;margin-top:3px;color:var(--ink-1);">✦ ${esc(koreanTodayFull())}</div>
                <div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:9px;">
                  <span class="ob-badge ob-badge--low">☑ 오늘 할 일 ${todayDone}/${todayTasks.length}</span>
                  <span class="ob-badge ${fleetingThoughts.length ? 'ob-badge--warning' : ''}">🌱 다듬을 생각 ${fleetingThoughts.length}</span>
                  <span class="ob-badge ${inboxPending.length ? 'ob-badge--ai' : ''}">📥 미분류 수집함 ${inboxPending.length}</span>
                  <span class="ob-badge">🔥 3대 습관 ${habitDoneCount}/3</span>
                </div>
              </div>
              <div style="display:flex;gap:7px;flex-wrap:wrap;">
                <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" onclick="window.JMOS_V19.openOrCreateTodayDaily()">📓 ${todayDailyExact ? '오늘 데일리 노트 열기' : '오늘 데일리 노트 시작 +'}</button>
                ${latestDaily && latestDaily.path !== todayDailyPath ? `<button type="button" class="ob-btn ob-btn--sm" data-note-path="${esc(latestDaily.path)}">최근 데일리 (${esc(latestDaily.name)}) ↗</button>` : ''}
                <button type="button" class="ob-btn ob-btn--sm" data-note-path="8. System/분류하기.md">분류 기준 ↗</button>
              </div>
            </div>

            <!-- Right (A2): Today's One Thing + 3 Core Habits 1-Tap Check Widget -->
            <div class="jmos-home-focus-box">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">
                <span class="jmos-kicker">🎯 오늘의 ONE THING · 3대 핵심 습관</span>
                <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">${todayDailyExact ? '오늘 데일리 연동됨' : '체크 시 오늘 노트 자동생성'}</span>
              </div>
              <div style="display:flex;gap:6px;margin-bottom:9px;">
                <input id="jmos-one-thing-input" class="input" style="font-size:12.5px;padding:7px 10px;" value="${esc(oneThingVal)}" placeholder="오늘 반드시 끝낼 단 한 가지 (Enter로 저장)..." />
                <button type="button" class="ob-btn ob-btn--primary ob-btn--xs" style="white-space:nowrap;padding:0 11px;" onclick="window.JMOS_V19.saveTodayOneThing()">저장</button>
              </div>
              <div class="jmos-habit-chips">
                ${habits.map((h) => `
                  <button type="button" class="jmos-habit-chip ${h.done ? 'is-done' : ''}" data-habit-key="${esc(h.key)}" onclick="window.JMOS_V19.toggleTodayHabit('${esc(h.key)}')">
                    <span class="jmos-habit-check">${h.done ? '✓' : '○'}</span>
                    <span>${h.icon} ${esc(h.label)}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 2. A4: Stationary 1-Line Today's Investment Briefing Strip (Zero Scrolling Distraction) -->
      <div id="jmos-home-invest-slot" style="margin-bottom:14px;">
        ${buildHomeInvestOneLineHtml()}
      </div>

      <!-- 3. Inline Ultra-Simple 1-Box AI Auto-Classify Inbox -->
      <section class="ob-card ob-card--elevated" style="margin-bottom:14px;">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">ONE-BOX AI INBOX · 메모 · 링크 · 파일 던져두면 AI가 자동 분류</div>
            <div style="font-size:14.5px;font-weight:800;">⚡ 초간단 빠른 수집함</div>
          </div>
          <button type="button" class="ob-btn ob-btn--xs" id="btn-dispatch-workflows" title="볼트 GitHub Actions 워크플로우 일괄 실행">워크플로우 디스패치 ↗</button>
        </div>
        <div class="ob-card__body">
          <textarea id="jmos-home-smart-text" class="textarea" style="min-height:84px;font-size:13px;" placeholder="떠오른 생각, 오늘 할 일, SaveTicker 매크로, Seeking Alpha 글·URL 무엇이든 한 줄로 적고 저장하세요 (Ctrl+Enter)"></textarea>
          <div id="jmos-home-dropzone" class="jmos-dropzone" style="margin-top:8px;padding:8px 11px;">
            <input type="file" id="jmos-home-file-input" accept=".md,.txt,.png,.jpg,.jpeg,.webp,text/markdown,text/plain,image/*" multiple style="display:none;" />
            <label for="jmos-home-file-input" class="ob-btn ob-btn--xs" style="cursor:pointer;">📎 파일 첨부 (.md · .txt · 이미지)</label>
            <span style="font-size:11.5px;color:var(--ink-3);">드래그앤드롭 가능 · 저장 시 AI가 매크로/종목/생각/할일로 자동 분류</span>
          </div>
          <div id="jmos-home-file-chips" class="jmos-file-chips"></div>
          <div id="jmos-home-ai-preview" class="jmos-ai-preview" style="margin-top:8px;">
            <span style="color:var(--ink-3);font-size:11.5px;">🤖 내용을 적거나 파일을 넣으면 AI 자동 분류 결과가 실시간 표시됩니다.</span>
          </div>
          <details class="jmos-smart-override" style="margin-top:8px;" ${(V19.homeOverride && (V19.homeOverride.category || V19.homeOverride.ticker || V19.homeOverride.stance)) ? 'open' : ''}>
            <summary>⚙ 분류 직접 수정 (평소엔 건드릴 필요 없음)</summary>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;margin-top:8px;">
              <select id="jmos-home-ov-cat" class="input" style="font-size:12px;" onchange="window.JMOS_V19.updateHomeOverride()">
                <option value="">🤖 AI 자동 선택</option>
                <option value="macro" ${V19.homeOverride?.category === 'macro' ? 'selected' : ''}>🌐 매크로 뉴스</option>
                <option value="sa" ${V19.homeOverride?.category === 'sa' ? 'selected' : ''}>📑 종목·SA 클리핑</option>
                <option value="thought" ${V19.homeOverride?.category === 'thought' ? 'selected' : ''}>💡 생각 노트</option>
                <option value="ref" ${V19.homeOverride?.category === 'ref' ? 'selected' : ''}>📌 참고·웹클립</option>
                <option value="task" ${V19.homeOverride?.category === 'task' ? 'selected' : ''}>☑ 할일·일정</option>
              </select>
              <input id="jmos-home-ov-ticker" class="input ob-mono" style="font-size:12px;" placeholder="티커 (자동감지)" value="${esc(V19.homeOverride?.ticker || '')}" oninput="window.JMOS_V19.updateHomeOverride()" />
              <select id="jmos-home-ov-stance" class="input" style="font-size:12px;" onchange="window.JMOS_V19.updateHomeOverride()">
                <option value="">감성 자동</option>
                <option value="bullish" ${V19.homeOverride?.stance === 'bullish' ? 'selected' : ''}>▲ 강세 / 리스크온</option>
                <option value="neutral" ${V19.homeOverride?.stance === 'neutral' ? 'selected' : ''}>◆ 중립</option>
                <option value="bearish" ${V19.homeOverride?.stance === 'bearish' ? 'selected' : ''}>▼ 약세 / 리스크오프</option>
              </select>
            </div>
          </details>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;flex-wrap:wrap;">
            <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" onclick="window.JMOS_V19.submitHomeSmartInbox()">✨ 저장 + AI 자동 분류 →</button>
          </div>
        </div>
      </section>

      <!-- 4. A1 (1-Click Inbox Quick Triage Bar) + A3 (Missing-Link & Ingest Pending Radar) -->
      <div class="grid-2" style="align-items:start;margin-bottom:14px;">
        <!-- A1: Inbox 1-Click Quick Classify -->
        <section class="ob-card ob-card--elevated" style="margin-bottom:0;">
          <div class="ob-card__head">
            <div>
              <div class="jmos-kicker">분류하기.md · 원문 보존 1클릭 10초 분류</div>
              <div style="font-size:14.5px;font-weight:800;">📥 수집함 퀵 분류 (${inboxPending.length})</div>
            </div>
            <button type="button" class="ob-btn ob-btn--xs" data-note-path="8. System/분류하기.md">분류 가이드</button>
          </div>
          <div class="ob-card__body" style="display:flex;flex-direction:column;gap:9px;">
            ${inboxPending.length ? inboxPending.slice(0, 6).map((n) => `
              <div class="jmos-triage-item">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                  <div style="min-width:0;">
                    <a class="wikilink" data-note-path="${esc(n.path)}" style="font-size:13px;cursor:pointer;">${esc(n.name)}</a>
                    <div style="font-size:11.5px;color:var(--ink-3);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc((n.body || '').replace(/^#+\s.*$/gm, '').trim().slice(0, 95) || (n.props.source || '본문 열어서 확인'))}</div>
                  </div>
                  <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);white-space:nowrap;">${esc(String(n.props.captured || n.mtime || '').slice(0, 10))}</span>
                </div>
                <div class="jmos-triage-actions">
                  <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.quickClassifyInbox('${escJs(n.path)}','thought')">💡 생각</button>
                  <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.quickClassifyInbox('${escJs(n.path)}','ref')">📌 참고</button>
                  <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.quickClassifyInbox('${escJs(n.path)}','pain')">⚡ 불편</button>
                  <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.quickClassifyInbox('${escJs(n.path)}','task')">☑ 할일</button>
                  <button type="button" class="ob-btn ob-btn--xs ob-btn--primary" onclick="window.JMOS_V19.quickClassifyInbox('${escJs(n.path)}','done2m')" title="2분 규칙: 이미 끝냈다면 바로 완료">✓ 바로완료(2분)</button>
                </div>
              </div>
            `).join('') : '<div class="muted" style="font-size:12.5px;padding:12px 4px;">🎉 수집함에 미분류 메모가 0건입니다! 깔끔하게 비워졌습니다.</div>'}
          </div>
        </section>

        <!-- A3: Missing Links & Wiki Ingest Radar -->
        <section class="ob-card ob-card--elevated" style="margin-bottom:0;">
          <div class="ob-card__head">
            <div>
              <div class="jmos-kicker">분류 후 누락 연결 · 위키 반영 대기 레이더</div>
              <div style="font-size:14.5px;font-weight:800;">🛰 볼트 정리 레이더</div>
            </div>
            ${activeRadar ? `<button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.toggleRadarTab('')">접기 ✕</button>` : '<span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">항목 클릭 시 바로 펼침</span>'}
          </div>
          <div class="ob-card__body">
            <div class="jmos-radar-grid">
              ${radarDefs.map((rd) => `
                <button type="button" class="jmos-radar-tile ${V19.radarTab === rd.id ? 'is-active' : ''} ${rd.list.length > 0 ? 'has-items' : ''}" onclick="window.JMOS_V19.toggleRadarTab('${rd.id}')">
                  <div style="display:flex;justify-content:space-between;align-items:center;width:100%;">
                    <span style="font-size:12px;font-weight:700;color:var(--ink-1);">${rd.icon} ${esc(rd.label)}</span>
                    <strong class="ob-mono" style="font-size:16px;color:${rd.list.length ? 'var(--brand-bright)' : 'var(--ink-3)'};">${rd.list.length}</strong>
                  </div>
                  <div style="font-size:10.5px;color:var(--ink-3);text-align:left;margin-top:3px;">${esc(rd.desc)}</div>
                </button>
              `).join('')}
            </div>

            ${activeRadar ? `
              <div class="jmos-radar-drawer">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                  <strong style="font-size:12.5px;color:var(--ink-1);">${activeRadar.icon} ${esc(activeRadar.label)} (${activeRadar.list.length}건)</strong>
                  <span style="font-size:11px;color:var(--ink-3);">클릭하면 노트를 바로 엽니다</span>
                </div>
                ${activeRadar.list.length ? `
                  <div style="display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto;">
                    ${activeRadar.list.slice(0, 15).map((item) => `
                      <div class="jmos-fleeting-row" style="padding:7px 9px;">
                        <div style="min-width:0;">
                          <a class="wikilink" data-note-path="${esc(item.path)}" style="font-size:12.5px;cursor:pointer;">${esc(item.name)}</a>
                          <div class="ob-mono" style="font-size:10.5px;color:var(--ink-3);margin-top:2px;">
                            ${esc(item.props.do_date ? '예정 ' + item.props.do_date : (item.props.kind || item.top_folder))}
                            ${item.props.type ? ' · ' + esc(item.props.type) : ''}
                          </div>
                        </div>
                        <div style="display:flex;gap:4px;flex-shrink:0;">
                          ${(activeRadar.id === 'tasks_unclassified' || activeRadar.id === 'tasks_overdue') ? `
                            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.quickTaskAction('${escJs(item.path)}','today')">오늘로</button>
                            <button type="button" class="ob-btn ob-btn--xs ob-btn--primary" onclick="window.JMOS_V19.quickTaskAction('${escJs(item.path)}','done')">✓ 완료</button>
                          ` : `<button type="button" class="ob-btn ob-btn--xs" data-note-path="${esc(item.path)}">열기 →</button>`}
                        </div>
                      </div>
                    `).join('')}
                  </div>
                ` : '<div class="muted" style="font-size:12px;">누락된 항목이 없습니다!</div>'}
              </div>
            ` : ''}
          </div>
        </section>
      </div>

      ${v.renderConflictBanner ? v.renderConflictBanner() : ''}

      <!-- 5. 2-Column Pure Life Action Board (Tasks Left | Fleeting Thoughts & Inbox Right) -->
      <div class="grid-2" style="align-items:start;margin-bottom:14px;">
        <!-- Left: Quick Today Task Adder + Tasks -->
        <div>
          <div class="ob-card" style="margin-bottom:14px;">
            <div class="ob-card__head">
              <span>☑ 오늘 할 일 빠르게 추가</span>
              <span class="ob-mono" style="font-size:11px;color:var(--ink-3);">${today}</span>
            </div>
            <div class="ob-card__body" style="padding:12px;">
              <div style="display:flex;gap:6px;">
                <input id="jmos-quick-task-input" class="input" style="font-size:12.5px;" placeholder="오늘 끝낼 할 일 입력 후 Enter..." />
                <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" style="white-space:nowrap;" onclick="window.JMOS_V19.addQuickTodayTask()">+ 추가</button>
              </div>
            </div>
          </div>
          ${v.evaluateBaseEmbed ? v.evaluateBaseEmbed('tasks.base#오늘') : ''}
          ${v.evaluateBaseEmbed ? v.evaluateBaseEmbed('tasks.base#미계획') : ''}
        </div>

        <!-- Right: Fleeting Thoughts (1-Click Promote!) + Inbox & Clippings Queue -->
        <div>
          <div class="ob-card" style="margin-bottom:14px;">
            <div class="ob-card__head">
              <span>🌱 다듬을 임시 생각 (${fleetingThoughts.length})</span>
              <button type="button" class="ob-btn ob-btn--xs" data-tab="thoughts">생각·참고 전체 →</button>
            </div>
            <div class="ob-card__body" style="display:flex;flex-direction:column;gap:8px;">
              ${fleetingThoughts.length ? fleetingThoughts.slice(0, 6).map((n) => `
                <div class="jmos-fleeting-row">
                  <div style="min-width:0;">
                    <a class="wikilink" data-note-path="${esc(n.path)}" style="font-size:13px;cursor:pointer;">${esc(n.name)}</a>
                    <div style="font-size:11.5px;color:var(--ink-3);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(n.props.summary || (n.body || '').replace(/^#+\s.*$/gm, '').trim().slice(0, 90))}</div>
                  </div>
                  <div style="display:flex;gap:5px;flex-shrink:0;">
                    <button type="button" class="ob-btn ob-btn--xs ob-btn--primary" data-fm-action="promote_perm" data-fm-path="${esc(n.path)}" title="영구 생각 노트로 승격">✦ 영구승격</button>
                    <button type="button" class="ob-btn ob-btn--xs" data-note-path="${esc(n.path)}">열기</button>
                  </div>
                </div>
              `).join('') : '<div class="muted" style="font-size:12px;">다듬을 임시 생각이 모두 정리되었습니다!</div>'}
            </div>
          </div>
          ${v.evaluateBaseEmbed ? v.evaluateBaseEmbed('inbox.base#수집함') : ''}
          ${v.evaluateBaseEmbed ? v.evaluateBaseEmbed('inbox.base#ingest 대기') : ''}
        </div>
      </div>

      <!-- 6. Daily Habit Calendar Heatmap -->
      ${window.SIGMA_V2 ? window.SIGMA_V2.renderHabitHeatmapPanel(st) : ''}
    `;

    // Bind inline home smart inbox & One Thing listeners
    const ta = document.getElementById('jmos-home-smart-text');
    const fi = document.getElementById('jmos-home-file-input');
    const dz = document.getElementById('jmos-home-dropzone');
    const taskInp = document.getElementById('jmos-quick-task-input');
    const oneInp = document.getElementById('jmos-one-thing-input');
    V19.homeFiles = [];

    ta?.addEventListener('input', refreshHomeSmartPreview);
    ta?.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        submitHomeSmartInbox();
      }
    });
    taskInp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addQuickTodayTask();
      }
    });
    oneInp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveTodayOneThing();
      }
    });
    fi?.addEventListener('change', (e) => {
      addHomeFiles(Array.from(e.target.files || []));
      fi.value = '';
    });
    if (dz) {
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('is-drag'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('is-drag'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('is-drag');
        addHomeFiles(Array.from(e.dataTransfer?.files || []));
      });
    }
  }

  function buildDailyDefaultRecord(dt) {
    return {
      props: {
        entity: '저널',
        journal: '데일리',
        date: dt,
        tags: ['daily'],
        one_thing: '',
        win: '',
        miss: '',
        tomorrow: '',
        energy: '',
        habit_운동: false,
        habit_저녁금식: false,
        habit_공부: false,
      },
      body: `## 오늘 할 일\n![[context.base#이날 할 일]]\n\n## 메모\n\n\n## 오늘 배운 것\n\n\n## 회고\n`,
    };
  }

  async function saveTodayOneThing() {
    const v = V();
    const intr = I();
    if (!v || !intr) return;
    const val = (document.getElementById('jmos-one-thing-input')?.value || '').trim();
    const dt = intr.todayStr();
    const relPath = `1. Daily Note/${dt}.md`;
    const existing = v.getState().byPath[relPath];
    const base = existing ? { props: { ...(existing.props || {}) }, body: existing.body || '' } : buildDailyDefaultRecord(dt);
    base.props.one_thing = val;
    const md = v.serializeFrontmatterJS(base.props, base.body);
    await intr.commitNoteToVaultOrQueue(relPath, md, `docs(daily): update one_thing for ${dt}`);
    toast(val ? `🎯 오늘의 One Thing 저장됨: ${val.slice(0, 28)}` : '오늘의 One Thing이 비워졌습니다.');
    v.renderAll();
  }

  async function toggleTodayHabit(habitKey) {
    const v = V();
    const intr = I();
    if (!v || !intr) return;
    const dt = intr.todayStr();
    const relPath = `1. Daily Note/${dt}.md`;
    const existing = v.getState().byPath[relPath];
    const base = existing ? { props: { ...(existing.props || {}) }, body: existing.body || '' } : buildDailyDefaultRecord(dt);
    const nextVal = !(base.props[habitKey] === true);
    base.props[habitKey] = nextVal;
    const md = v.serializeFrontmatterJS(base.props, base.body);
    await intr.commitNoteToVaultOrQueue(relPath, md, `docs(daily): toggle ${habitKey}=${nextVal} for ${dt}`);
    const label = habitKey.replace(/^habit_/, '');
    toast(nextVal ? `✓ 오늘 습관 완료: ${label}` : `○ 습관 체크 해제: ${label}`);
    v.renderAll();
  }

  async function quickClassifyInbox(relPath, mode) {
    const v = V();
    const intr = I();
    if (!v || !intr) return;
    const note = v.getState().byPath[relPath];
    if (!note) return;
    const dt = intr.todayStr();
    const nextProps = { ...(note.props || {}), updated: dt };
    let lbl = '';
    if (mode === 'thought') {
      nextProps.entity = '자료';
      nextProps.kind = '생각';
      nextProps.stage = '임시';
      nextProps.status = 'processing';
      lbl = '💡 임시 생각';
    } else if (mode === 'ref') {
      nextProps.entity = '자료';
      nextProps.kind = '참고';
      nextProps.status = 'processing';
      lbl = '📌 참고 노트';
    } else if (mode === 'pain') {
      nextProps.entity = '자료';
      nextProps.kind = '불편';
      nextProps.status = 'processing';
      lbl = '⚡ 불편 노트';
    } else if (mode === 'task') {
      nextProps.entity = '할일';
      nextProps.type = nextProps.type || '일반';
      nextProps.do_date = nextProps.do_date || dt;
      nextProps.done = false;
      nextProps.status = 'processing';
      lbl = '☑ 오늘 할 일';
    } else if (mode === 'done2m') {
      nextProps.done = true;
      nextProps.status = 'evergreen';
      nextProps.quick_done_2min = true;
      lbl = '✓ 바로완료(2분 규칙)';
    }
    const md = v.serializeFrontmatterJS(nextProps, note.body || '');
    await intr.commitNoteToVaultOrQueue(relPath, md, `feat(triage): classify ${note.name} -> ${mode}`);
    toast(`✓ 분류 완료 [${lbl}]: ${note.name}`);
    v.renderAll();
  }

  async function quickTaskAction(relPath, mode) {
    const v = V();
    const intr = I();
    if (!v || !intr) return;
    const note = v.getState().byPath[relPath];
    if (!note) return;
    const dt = intr.todayStr();
    const nextProps = { ...(note.props || {}), updated: dt };
    if (mode === 'today') {
      nextProps.do_date = dt;
      if (!nextProps.type) nextProps.type = '일반';
      toast(`📅 오늘 할 일로 배정됨: ${note.name}`);
    } else if (mode === 'done') {
      nextProps.done = true;
      nextProps.status = 'evergreen';
      toast(`✓ 할 일 완료 처리: ${note.name}`);
    }
    const md = v.serializeFrontmatterJS(nextProps, note.body || '');
    await intr.commitNoteToVaultOrQueue(relPath, md, `feat(tasks): ${mode} ${note.name}`);
    v.renderAll();
  }

  function addHomeFiles(list) {
    list.forEach((f) => {
      if (!V19.homeFiles.some((x) => x.name === f.name && x.size === f.size)) V19.homeFiles.push(f);
    });
    const el = document.getElementById('jmos-home-file-chips');
    if (el) {
      el.innerHTML = V19.homeFiles.map((f, idx) => `<span class="ob-badge">📄 ${esc(f.name)} <button type="button" style="border:0;background:transparent;color:inherit;cursor:pointer;" onclick="window.JMOS_V19.removeHomeFile(${idx})">✕</button></span>`).join('');
    }
    refreshHomeSmartPreview();
  }

  function removeHomeFile(idx) {
    V19.homeFiles.splice(idx, 1);
    addHomeFiles([]);
  }

  function getMergedHomeAnalysis() {
    const v18 = V18();
    const txt = document.getElementById('jmos-home-smart-text')?.value || '';
    const info = (v18 && v18.analyzeCaptureContent)
      ? v18.analyzeCaptureContent(txt, V19.homeFiles)
      : { category: 'thought', folder: '0. Inbox/', title: txt.slice(0, 40), source: 'J·MOS 홈', stance: 'neutral', ticker: '' };
    const ovCat = document.getElementById('jmos-home-ov-cat')?.value ?? (V19.homeOverride && V19.homeOverride.category) ?? '';
    const ovTk = ((document.getElementById('jmos-home-ov-ticker')?.value ?? (V19.homeOverride && V19.homeOverride.ticker) ?? '')).trim().toUpperCase();
    const ovSt = document.getElementById('jmos-home-ov-stance')?.value ?? (V19.homeOverride && V19.homeOverride.stance) ?? '';
    if (ovCat) {
      info.category = ovCat;
      if (ovCat === 'macro') info.folder = '10. Equity Desk/01_Macro_Desk/Clippings/';
      else if (ovCat === 'sa') info.folder = '6. Resources/Stocks/Clippings/';
      else if (ovCat === 'task') info.folder = '5. Tasks/';
      else info.folder = '0. Inbox/';
    }
    if (ovTk) info.ticker = ovTk;
    if (ovSt) info.stance = ovSt;
    return { txt, info };
  }

  function updateHomeOverride() {
    V19.homeOverride = {
      category: document.getElementById('jmos-home-ov-cat')?.value || '',
      ticker: (document.getElementById('jmos-home-ov-ticker')?.value || '').trim().toUpperCase(),
      stance: document.getElementById('jmos-home-ov-stance')?.value || '',
    };
    refreshHomeSmartPreview();
  }

  function refreshHomeSmartPreview() {
    const v18 = V18();
    const box = document.getElementById('jmos-home-ai-preview');
    if (!box || !v18 || !v18.analyzeCaptureContent) return;
    const { txt, info } = getMergedHomeAnalysis();
    if (!txt.trim() && !V19.homeFiles.length) {
      const ovCat = V19.homeOverride && V19.homeOverride.category;
      const labels = { macro: '🌐 매크로 뉴스', sa: '📑 종목·SA 클리핑', thought: '💡 생각 노트', ref: '📌 참고·웹클립', task: '☑ 할일·일정' };
      box.innerHTML = ovCat
        ? `<span style="color:var(--ink-2);font-size:11.5px;">⚙ 직접 선택됨: <strong>${labels[ovCat] || ovCat}</strong> (내용을 적으면 이 분류로 저장됩니다)</span>`
        : `<span style="color:var(--ink-3);font-size:11.5px;">🤖 내용을 적거나 파일을 넣으면 AI 자동 분류 결과가 실시간 표시됩니다.</span>`;
      return;
    }
    const labels = { macro: '🌐 매크로 뉴스', sa: '📑 종목·SA 클리핑', thought: '💡 생각 노트', ref: '📌 참고·웹클립', task: '☑ 할일·일정' };
    const isManual = Boolean(V19.homeOverride && V19.homeOverride.category);
    box.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span class="ob-badge ob-badge--ai">${isManual ? '⚙ 직접 분류' : '🤖 AI 자동분류'}</span>
        <strong style="font-size:12.5px;">${labels[info.category] || '💡 생각 노트'}</strong>
        ${info.ticker ? `<span class="ob-badge ob-mono">${esc(info.ticker)}</span>` : ''}
        ${info.target ? `<span class="ob-badge ob-mono">목표 ${esc(info.target)}</span>` : ''}
        <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">→ ${esc(info.folder)}</span>
      </div>
    `;
  }

  async function submitHomeSmartInbox() {
    const intr = I();
    const v = V();
    const v18 = V18();
    if (!intr || !v || !v18) return;
    const { txt: rawTxt, info } = getMergedHomeAnalysis();
    const txt = rawTxt.trim();
    const files = [...V19.homeFiles];
    if (!txt && !files.length) { toast('메모를 입력하거나 파일을 첨부해 주세요.'); return; }

    const links = [];
    for (const file of files) {
      const buf = await file.arrayBuffer();
      const rawBytes = new Uint8Array(buf);
      const isImg = /^image\//i.test(file.type) || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
      const relPath = isImg ? `Clippings/Assets/${intr.todayStr()}_${file.name}` : `Clippings/${file.name}`;
      if (!isImg && v.getState().mode !== 'locked') v.upsertNoteInMemory(relPath, new TextDecoder().decode(rawBytes), true);
      if (v.getState().token && v.ghPutFileBase64 && v.bytesToB64) {
        await v.ghPutFileBase64(relPath, v.bytesToB64(rawBytes), `feat(clippings): upload ${file.name} via J·MOS Home`);
      }
      links.push(isImg ? `![[${file.name}]]` : `[[${file.name.replace(/\.md$/i, '')}]]`);
    }
    const body = [txt, links.length ? `\n\n### 첨부 파일\n${links.map((l) => `- ${l}`).join('\n')}` : ''].filter(Boolean).join('');

    if (info.category === 'macro') {
      await intr.saveMacroClipRecord({ title: info.title || '매크로 메모', source: info.source, stance: info.stance, summary: body, url: info.url });
    } else if (info.category === 'sa') {
      await intr.saveSaClipRecord({ ticker: info.ticker || 'NVDA', title: info.title || '종목 클리핑', source: info.source, stance: info.stance === 'bullish' ? 'Bullish' : (info.stance === 'bearish' ? 'Bearish' : 'Neutral'), target: info.target, summary: body, url: info.url });
    } else {
      const relPath = info.category === 'task'
        ? `5. Tasks/${intr.todayStr()}_${intr.sanitizeFilename(info.title || '할일')}.md`
        : `0. Inbox/${intr.todayStr()}_${intr.sanitizeFilename(info.title || '빠른메모')}.md`;
      const md = v.serializeFrontmatterJS({
        entity: info.category === 'task' ? '할일' : '자료',
        kind: info.category === 'task' ? '할일' : (info.category === 'ref' ? '참고' : '생각'),
        do_date: info.category === 'task' ? intr.todayStr() : undefined,
        ai_auto_category: info.category,
        needs_ai_triage: true,
        ticker: info.ticker || '',
        captured: intr.todayStr(),
        publish: false,
      }, `## 원래 메모\n${body}\n`);
      await intr.commitNoteToVaultOrQueue(relPath, md, `feat(home): smart capture ${info.title}`);
    }
    V19.homeFiles = [];
    V19.homeOverride = { category: '', ticker: '', stance: '' };
    v.renderAll();
  }

  async function addQuickTodayTask() {
    const v = V();
    const intr = I();
    const inp = document.getElementById('jmos-quick-task-input');
    const title = (inp?.value || '').trim();
    if (!v || !intr || !title) { toast('할 일을 입력해 주세요.'); return; }
    const dt = intr.todayStr();
    const relPath = `5. Tasks/${intr.sanitizeFilename(title)}.md`;
    const md = v.serializeFrontmatterJS({
      entity: '할일',
      type: '일반',
      do_date: dt,
      done: false,
      captured: dt,
      publish: false,
    }, `## 메모\n- [ ] ${title}\n`);
    await intr.commitNoteToVaultOrQueue(relPath, md, `feat(tasks): add today task ${title}`);
    if (inp) inp.value = '';
    v.renderAll();
  }

  async function openOrCreateTodayDaily() {
    const v = V();
    const intr = I();
    if (!v || !intr) return;
    const dt = intr.todayStr();
    const relPath = `1. Daily Note/${dt}.md`;
    if (v.getState().byPath[relPath]) {
      v.openNote(relPath);
      return;
    }
    const md = v.serializeFrontmatterJS({
      entity: '저널',
      journal: '데일리',
      date: dt,
      tags: ['daily'],
      one_thing: '',
      win: '',
      miss: '',
      tomorrow: '',
      energy: null,
      habit_운동: false,
      habit_저녁금식: false,
      habit_공부: false,
    }, `## 오늘 할 일\n![[context.base#이날 할 일]]\n\n## 메모\n\n\n## 오늘 배운 것\n\n\n## 회고\n`);
    await intr.commitNoteToVaultOrQueue(relPath, md, `docs(daily): create ${dt} via J·MOS`);
    v.openNote(relPath);
  }

  // =========================================================================
  // 3. 💡 REDESIGNED THOUGHTS & REFERENCES STUDIO (B1 5-Stage Pipeline + 불편 · B2 Locked Original Split Studio · B3 MOC Builder · B4 Publish Draft)
  // =========================================================================
  function getNoteTagsArray(n) {
    const raw = n && n.props ? n.props.tags : null;
    if (!raw) return [];
    const arr = Array.isArray(raw) ? raw : [raw];
    return arr.map((t) => String(t || '').replace(/^#/, '').trim()).filter(Boolean);
  }

  function hasTag(n, tagName) {
    const target = String(tagName || '').toLowerCase();
    return getNoteTagsArray(n).some((t) => t.toLowerCase() === target);
  }

  function parseThoughtSections(bodyStr) {
    const text = String(bodyStr || '').replace(/\r\n/g, '\n');
    const secRegex = /^##\s+(.+)$/gm;
    const matches = [];
    let m;
    while ((m = secRegex.exec(text)) !== null) {
      matches.push({ title: m[1].trim(), index: m.index, endHead: m.index + m[0].length });
    }
    const out = { claim: '', evidence: '', counter: '', followup: '', original: '', hasStructured: false };
    if (!matches.length) {
      out.original = text.trim();
      return out;
    }
    const cleanSec = (s) => s.replace(/^\s*\([^)]*에이전트가[^)]*\)\s*$/gm, '').trim();
    for (let i = 0; i < matches.length; i++) {
      const cur = matches[i];
      const nextIdx = i + 1 < matches.length ? matches[i + 1].index : text.length;
      const content = text.slice(cur.endHead, nextIdx).trim();
      const t = cur.title;
      if (t.includes('원래 메모')) {
        out.original = content;
      } else if (t.includes('주장')) {
        out.claim = cleanSec(content);
        out.hasStructured = true;
      } else if (t.includes('근거') || t.includes('연결')) {
        out.evidence = cleanSec(content);
        out.hasStructured = true;
      } else if (t.includes('반대') || t.includes('반론')) {
        out.counter = cleanSec(content);
        out.hasStructured = true;
      } else if (t.includes('이어지는') || t.includes('후속')) {
        out.followup = cleanSec(content);
        out.hasStructured = true;
      }
    }
    if (!out.original) {
      // Preserve full untouched original body before any first ## section or whole text if unstructured
      const pre = text.slice(0, matches[0].index).replace(/^>.*$/gm, '').trim();
      out.original = pre || text.trim();
    }
    return out;
  }

  function findRelatedNotesForThought(note, allNotes) {
    if (!note) return [];
    const rawTokens = `${note.name} ${note.props.summary || ''} ${(note.body || '').slice(0, 400)}`
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !['하는', '있는', '대한', '것을', '에서', '으로', '이다', '된다', '생각', '메모', '원래'].includes(w));
    const uniq = [...new Set(rawTokens)].slice(0, 18);
    if (!uniq.length) return [];
    const scored = [];
    for (const cand of allNotes) {
      if (cand.path === note.path) continue;
      if (!['6. Resources', '9. Wiki', '10. Equity Desk'].includes(cand.top_folder)) continue;
      const hay = `${cand.name} ${cand.props.summary || ''} ${(cand.themes || []).join(' ')} ${(cand.tickers || []).join(' ')}`.toLowerCase();
      let score = 0;
      for (const tok of uniq) {
        if (hay.includes(tok)) score += cand.name.toLowerCase().includes(tok) ? 3 : 1;
      }
      if (score >= 2) scored.push({ note: cand, score });
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, 8).map((x) => x.note);
  }

  function renderThoughtSplitStudioHtml(note, allNotes) {
    if (!note) return '';
    const secs = parseThoughtSections(note.body);
    const related = findRelatedNotesForThought(note, allNotes);
    const isPerm = note.props.stage === '영구';
    const isWriting = hasTag(note, '글감');
    const isPub = note.props.publish === true;

    return `
      <section class="ob-card ob-card--elevated jmos-studio-panel" id="jmos-thought-studio-panel" style="margin-bottom:14px;">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">생각 노트.md 원칙 · 좌측 내 원문 잠금 보존 · 우측 주장·근거·반론·후속 구조화 확장</div>
            <div style="font-size:16px;font-weight:800;margin-top:2px;">✦ 생각 확장 스튜디오 · ${esc(note.name)}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.autofillThoughtSkeleton('${escJs(note.path)}')">🤖 구조화 초안 틀 채우기</button>
            <button type="button" class="ob-btn ob-btn--xs" data-note-path="${esc(note.path)}">전체 원문 보기 ↗</button>
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.closeThoughtStudio()">닫기 ✕</button>
          </div>
        </div>
        <div class="ob-card__body">
          <div class="jmos-studio-split">
            <!-- Left: Locked Original Seed -->
            <div class="jmos-studio-seed">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;">
                <span class="ob-badge ob-badge--low">🔒 ## 원래 메모 (원문 보존 잠금)</span>
                <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">${esc(note.path)}</span>
              </div>
              <div class="jmos-studio-seed-body">${esc(secs.original || '(원래 메모 내용 없음)')}</div>

              <div style="margin-top:12px;padding-top:10px;border-top:1px dashed var(--border);">
                <div class="jmos-kicker" style="margin-bottom:6px;">🔗 자동 추천 연결 노트 (클릭 시 우측 근거·연결에 삽입)</div>
                <div style="display:flex;flex-wrap:wrap;gap:5px;">
                  ${related.length ? related.map((rn) => `
                    <button type="button" class="jmos-tag-pill" onclick="window.JMOS_V19.insertStudioLink('${escJs(rn.name)}')" title="${esc(rn.path)}">+ [[${esc(rn.name.slice(0, 22))}]]</button>
                  `).join('') : '<span style="font-size:11.5px;color:var(--ink-3);">키워드 일치 추천 노트가 아직 적습니다. 직접 [[노트명]]으로 연결해 보세요.</span>'}
                </div>
              </div>
            </div>

            <!-- Right: Structured AI/Human Expansion Editor -->
            <div class="jmos-studio-form">
              <div class="jmos-studio-field">
                <label class="jmos-kicker" for="jmos-st-claim">1. ## 주장 (한참 뒤에 읽어도 이해되는 내 핵심 문장)</label>
                <textarea id="jmos-st-claim" class="textarea" style="min-height:66px;font-size:13px;" placeholder="이 메모에서 뽑아낸 핵심 주장 한두 문장...">${esc(secs.claim)}</textarea>
              </div>
              <div class="jmos-studio-field">
                <label class="jmos-kicker" for="jmos-st-evidence">2. ## 근거 · 연결 (위키·참고·생각 노트 링크 + 연결 이유 한 줄)</label>
                <textarea id="jmos-st-evidence" class="textarea" style="min-height:76px;font-size:12.5px;" placeholder="- [[관련 노트]] — 왜 연결했는지 한 줄...">${esc(secs.evidence)}</textarea>
              </div>
              <div class="grid-2" style="gap:8px;">
                <div class="jmos-studio-field">
                  <label class="jmos-kicker" for="jmos-st-counter">3. ## 반대로 볼 수 있는 점 (반론·한계·예외)</label>
                  <textarea id="jmos-st-counter" class="textarea" style="min-height:72px;font-size:12.5px;" placeholder="- 이 주장이 틀릴 수 있는 조건이나 반대 시각...">${esc(secs.counter)}</textarea>
                </div>
                <div class="jmos-studio-field">
                  <label class="jmos-kicker" for="jmos-st-followup">4. ## 이어지는 생각 (후속 질문·적용 아이디어)</label>
                  <textarea id="jmos-st-followup" class="textarea" style="min-height:72px;font-size:12.5px;" placeholder="- 다음에 파고들 질문이나 내 시스템 적용점...">${esc(secs.followup)}</textarea>
                </div>
              </div>

              <div class="jmos-studio-meta-bar">
                <input id="jmos-st-summary" class="input" style="flex:1;min-width:180px;font-size:12px;padding:6px 9px;" value="${esc(note.props.summary || '')}" placeholder="한 줄 요약 (summary)..." />
                <label class="jmos-check-pill"><input type="checkbox" id="jmos-st-writing" ${isWriting ? 'checked' : ''} /> ✍️ 글감 태그</label>
                <label class="jmos-check-pill"><input type="checkbox" id="jmos-st-publish" ${isPub ? 'checked' : ''} /> 🌐 공개(publish)</label>
              </div>

              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px;">
                <span style="font-size:11px;color:var(--ink-3);">저장 시 좌측 <code>## 원래 메모</code>는 단 한 글자도 수정되지 않고 하단에 보존됩니다.</span>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="ob-btn ob-btn--sm" onclick="window.JMOS_V19.saveThoughtStudio('${escJs(note.path)}', false)">💾 원문 보존 저장</button>
                  <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" onclick="window.JMOS_V19.saveThoughtStudio('${escJs(note.path)}', true)">${isPerm ? '✦ 영구 노트 업데이트' : '✦ 영구 생각 승격 + 저장'}</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderThoughtsV19View(container) {
    const v = V();
    if (!v) return;
    const st = v.getState();
    const allNotes = st.notes || [];
    // Match resources.base: include 6. Resources (excluding Stocks) + 0. Inbox entity=자료, exclude importance=아카이브
    const allRes = allNotes.filter((n) => {
      if (n.props.importance === '아카이브') return false;
      if (n.top_folder === '6. Resources' && n.folder !== '6. Resources/Stocks') return true;
      if (n.top_folder === '0. Inbox' && n.props.entity === '자료') return true;
      return false;
    });

    // B1: 5-Stage Zettelkasten Pipeline + 불편 + 메모/노트
    const temp = allRes.filter((n) => n.props.kind === '생각' && (!n.props.stage || n.props.stage === '임시'));
    const refs = allRes.filter((n) => n.props.kind === '참고');
    const perm = allRes.filter((n) => n.props.kind === '생각' && n.props.stage === '영구');
    const mocs = allRes.filter((n) => n.props.kind === '구조');
    const writing = allRes.filter((n) => hasTag(n, '글감') || n.props.publish === true);
    const pains = allRes.filter((n) => n.props.kind === '불편');
    const study = allRes.filter((n) => !['생각', '참고', '구조', '불편'].includes(n.props.kind));

    // Auto-extract popular tags / topics
    const tagCounts = {};
    allRes.forEach((n) => {
      getNoteTagsArray(n).forEach((clean) => {
        tagCounts[clean] = (tagCounts[clean] || 0) + 1;
      });
      if (n.props.box) {
        const bxArr = Array.isArray(n.props.box) ? n.props.box : [n.props.box];
        bxArr.forEach((b) => {
          const bx = String(b || '').replace(/\[\[|\]\]/g, '').split('|')[0].trim();
          if (bx) tagCounts[bx] = (tagCounts[bx] || 0) + 1;
        });
      }
    });
    const topTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 12);

    // Serendipity random thought recall
    const thoughtsOnly = allRes.filter((n) => n.props.kind === '생각');
    const serPool = thoughtsOnly.length ? thoughtsOnly : allRes;
    let serNote = serPool.find((n) => n.path === V19.serendipityPath);
    if (!serNote && serPool.length) {
      serNote = serPool[Math.floor((new Date().getDate() + serPool.length) % serPool.length)];
      V19.serendipityPath = serNote.path;
    }

    // Filter + search + sort
    let list = allRes;
    if (st.thoughtFilter === 'temp') list = temp;
    else if (st.thoughtFilter === 'ref') list = refs;
    else if (st.thoughtFilter === 'perm') list = perm;
    else if (st.thoughtFilter === 'moc') list = mocs;
    else if (st.thoughtFilter === 'writing') list = writing;
    else if (st.thoughtFilter === 'pain') list = pains;
    else if (st.thoughtFilter === 'study') list = study;

    if (V19.thoughtTag) {
      const tg = V19.thoughtTag.toLowerCase();
      list = list.filter((n) => JSON.stringify(n.props || {}).toLowerCase().includes(tg) || (n.body || '').toLowerCase().includes('#' + tg));
    }
    if (V19.thoughtQuery.trim()) {
      const terms = v.expandSearchTerms ? v.expandSearchTerms(V19.thoughtQuery) : [V19.thoughtQuery.trim().toLowerCase()];
      list = list.filter((n) => {
        const hay = `${n.name} ${n.props.summary || ''} ${JSON.stringify(n.props || {})} ${n.body || ''}`.toLowerCase();
        return terms.some((t) => hay.includes(t));
      });
    }

    list = [...list];
    if (V19.thoughtSort === 'links') list.sort((a, b) => (b.backlinks?.length || 0) - (a.backlinks?.length || 0));
    else if (V19.thoughtSort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else list.sort((a, b) => String(b.mtime || '').localeCompare(String(a.mtime || '')));

    const studioNote = V19.studioPath ? st.byPath[V19.studioPath] : null;
    const pipelineSteps = [
      { id: 'temp', step: '1단계', icon: '🌱', label: '임시 메모', count: temp.length },
      { id: 'ref', step: '2단계', icon: '📌', label: '참고 노트', count: refs.length },
      { id: 'perm', step: '3단계', icon: '✦', label: '영구 생각', count: perm.length },
      { id: 'moc', step: '4단계', icon: '🧭', label: '구조 노트', count: mocs.length },
      { id: 'writing', step: '5단계', icon: '✍️', label: '글감·발행', count: writing.length },
    ];

    container.innerHTML = `
      <!-- B2: Inline Locked-Original + AI Expansion Split Studio (when open) -->
      ${studioNote ? renderThoughtSplitStudioHtml(studioNote, allNotes) : ''}

      <!-- B3 & B4 Placeholders (mounted cleanly in Step 5) -->
      ${typeof renderMocBuilderPanel === 'function' ? renderMocBuilderPanel(allRes) : ''}
      ${typeof renderPublishDraftPanel === 'function' ? renderPublishDraftPanel(st) : ''}

      <!-- Serendipity Random Thought Recall -->
      ${serNote && !studioNote ? `
        <section class="jmos-serendipity-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="ob-badge ob-badge--ai">🎲 세렌디피티 · 옛 생각 회고</span>
              <strong style="font-size:14px;color:var(--ink-1);">${esc(serNote.name)}</strong>
              <span class="ob-mono" style="font-size:11px;color:var(--ink-3);">${esc(serNote.mtime || '')}</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.rollSerendipity()">↻ 다른 생각 뽑기</button>
              <button type="button" class="ob-btn ob-btn--xs ob-btn--primary" onclick="window.JMOS_V19.openThoughtStudio('${esc(serNote.path)}')">✦ 확장 스튜디오로 다듬기 →</button>
            </div>
          </div>
          <div style="font-size:12.5px;color:var(--ink-2);margin-top:6px;line-height:1.55;">
            ${esc(serNote.props.summary || (serNote.body || '').replace(/^#+\s.*$/gm, '').trim().slice(0, 190))}
          </div>
        </section>
      ` : ''}

      <!-- Main Zettelkasten 5-Stage Studio -->
      <section class="ob-card ob-card--elevated">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">ZETTELKASTEN 5-STAGE PIPELINE · 임시 → 참고 → 영구 → 구조(MOC) → 글감·발행</div>
            <div style="font-size:16px;font-weight:800;margin-top:2px;">💡 생각 · 참고 · 구조 노트 (${list.length} / ${allRes.length})</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.toggleMocBuilder()">🧭 구조 노트(MOC) 빌더</button>
            <button type="button" class="ob-btn ob-btn--xs" data-note-path="8. System/생각 노트.md">가이드</button>
            <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" onclick="window.JMOS.openCaptureModal()">＋ 새 생각 적기</button>
          </div>
        </div>
        <div class="ob-card__body">
          <!-- B1: Visual 5-Stage Pipeline Stepper -->
          <div class="jmos-zk-pipeline" role="tablist" aria-label="제텔카스텐 5단계 파이프라인">
            ${pipelineSteps.map((ps) => `
              <button type="button" class="jmos-zk-step ${st.thoughtFilter === ps.id ? 'is-active' : ''}" data-thought-filter="${ps.id}">
                <span class="jmos-zk-step__num">${ps.step}</span>
                <span class="jmos-zk-step__lbl">${ps.icon} ${ps.label}</span>
                <strong class="ob-mono jmos-zk-step__cnt">${ps.count}</strong>
              </button>
            `).join('')}
          </div>

          <!-- Secondary Filter Chips (전체 · 불편 · 메모/노트) + Search & Sort -->
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
            <button class="ob-chip ${st.thoughtFilter === 'all' ? 'is-active' : ''}" data-thought-filter="all">전체 (${allRes.length})</button>
            <button class="ob-chip ${st.thoughtFilter === 'pain' ? 'is-active' : ''}" data-thought-filter="pain">⚡ 불편 (${pains.length})</button>
            <button class="ob-chip ${st.thoughtFilter === 'study' ? 'is-active' : ''}" data-thought-filter="study">📖 메모·노트 (${study.length})</button>
            <input id="jmos-th-search" class="input" style="flex:1;min-width:190px;font-size:12.5px;padding:7px 10px;" value="${esc(V19.thoughtQuery)}" placeholder="제목·내용·키워드·종목명 실시간 검색..." />
            <select id="jmos-th-sort" class="input" style="width:150px;font-size:12px;padding:7px 8px;" onchange="window.JMOS_V19.setThoughtSort(this.value)">
              <option value="mtime" ${V19.thoughtSort === 'mtime' ? 'selected' : ''}>정렬: 최신 수정순</option>
              <option value="links" ${V19.thoughtSort === 'links' ? 'selected' : ''}>정렬: 연결 많은순</option>
              <option value="name" ${V19.thoughtSort === 'name' ? 'selected' : ''}>정렬: 가나다순</option>
            </select>
          </div>

          <!-- Auto-Extracted Tag / Topic Pills -->
          ${topTags.length ? `
            <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:14px;align-items:center;">
              <span class="jmos-kicker" style="margin-right:4px;">주제·태그:</span>
              ${topTags.map(([tg, cnt]) => `
                <button type="button" class="jmos-tag-pill ${V19.thoughtTag === tg ? 'is-active' : ''}" onclick="window.JMOS_V19.toggleThoughtTag('${esc(tg)}')">#${esc(tg)} (${cnt})</button>
              `).join('')}
              ${V19.thoughtTag ? `<button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.toggleThoughtTag('')">필터 해제 ✕</button>` : ''}
            </div>
          ` : ''}

          <!-- Redesigned Cards Grid -->
          ${list.length ? `
            <div class="grid-3">
              ${list.map((n) => {
                const isPerm = n.props.kind === '생각' && n.props.stage === '영구';
                const isTemp = n.props.kind === '생각' && !isPerm;
                const isMoc = n.props.kind === '구조';
                const isPain = n.props.kind === '불편';
                const isWriting = hasTag(n, '글감');
                const isPub = n.props.publish === true;
                const badgeCls = isPerm ? 'ob-badge--low' : (isTemp || isPain ? 'ob-badge--warning' : (isMoc ? 'ob-badge--ai' : 'ob-badge--info'));
                const badgeLbl = n.props.kind === '생각'
                  ? (isPerm ? '✦ 영구 생각' : '🌱 임시 생각')
                  : (isMoc ? '🧭 구조 노트' : (isPain ? '⚡ 불편' : (n.props.kind || '자료')));
                const preview = n.props.summary || (n.body || '').replace(/^#+\s.*$/gm, '').replace(/^>.*$/gm, '').trim().slice(0, 150);
                const hasRaw = (n.body || '').includes('## 원래 메모');
                const hasAi = (n.body || '').includes('AI 확장') || n.props.generated_by === 'hybrid';
                return `
                  <article class="jmos-thought-card" data-note-path="${esc(n.path)}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;">
                      <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;">
                        <span class="ob-badge ${badgeCls}">${esc(badgeLbl)}</span>
                        ${isWriting ? '<span class="ob-badge ob-badge--ai">✍️ 글감</span>' : ''}
                        ${isPub ? '<span class="ob-badge ob-badge--low">🌐 공개</span>' : ''}
                      </div>
                      <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">${esc(n.mtime || '')}</span>
                    </div>
                    <h3 style="margin:0 0 7px;font-size:15px;line-height:1.4;color:var(--ink-1);">${esc(n.name)}</h3>
                    <p style="font-size:12.5px;color:var(--ink-2);margin:0 0 12px;line-height:1.55;flex:1;">${esc(preview)}</p>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;padding-top:9px;border-top:1px solid var(--divider);">
                      <div style="display:flex;gap:4px;flex-wrap:wrap;">
                        ${hasRaw ? '<span class="ob-badge">RAW ✓</span>' : ''}
                        ${hasAi ? '<span class="ob-badge ob-badge--ai">확장 ✓</span>' : ''}
                        ${n.backlinks && n.backlinks.length ? `<span class="ob-badge">🔗 ${n.backlinks.length}</span>` : ''}
                      </div>
                      <div style="display:flex;gap:4px;flex-wrap:wrap;" onclick="event.stopPropagation();">
                        ${n.props.kind === '생각' ? `<button type="button" class="ob-btn ob-btn--xs ob-btn--primary" onclick="window.JMOS_V19.openThoughtStudio('${escJs(n.path)}')" title="원래 메모 잠금 + 주장/근거/반론 확장">✦ 확장</button>` : ''}
                        <button type="button" class="ob-btn ob-btn--xs ${isWriting ? 'ob-btn--ai' : ''}" onclick="window.JMOS_V19.toggleWritingTag('${escJs(n.path)}')" title="글감 태그 켜기/끄기">${isWriting ? '✍️ 글감✓' : '✍️ 글감'}</button>
                        ${(isMoc || isWriting || isPerm) ? `<button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.openPublishDraft('${escJs(n.path)}')" title="공개 채널 분석글 초안 생성">🌐 초안</button>` : ''}
                      </div>
                    </div>
                  </article>
                `;
              }).join('')}
            </div>
          ` : `<div class="muted" style="padding:36px 12px;text-align:center;font-size:13px;">해당 단계/검색 조건에 맞는 노트가 없습니다.</div>`}
        </div>
      </section>
    `;

    const sInp = document.getElementById('jmos-th-search');
    sInp?.addEventListener('input', (e) => {
      V19.thoughtQuery = e.target.value;
      const pos = e.target.selectionStart;
      renderThoughtsV19View(container);
      const nextInp = document.getElementById('jmos-th-search');
      if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(pos, pos); }
    });
  }

  function openThoughtStudio(relPath) {
    V19.studioPath = relPath;
    V19.mocBuilderOpen = false;
    V19.publishDraftSourcePath = '';
    const v = V();
    if (v) {
      if (v.getState().activeTab !== 'thoughts') v.switchTab('thoughts');
      else v.renderAll();
      setTimeout(() => {
        document.getElementById('jmos-thought-studio-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 30);
    }
  }

  function closeThoughtStudio() {
    V19.studioPath = '';
    const v = V();
    if (v) v.renderAll();
  }

  function insertStudioLink(noteName) {
    const el = document.getElementById('jmos-st-evidence');
    if (!el) return;
    const line = `- [[${noteName}]] — `;
    const cur = el.value.trim();
    el.value = cur ? `${cur}\n${line}` : line;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }

  function autofillThoughtSkeleton(relPath) {
    const v = V();
    if (!v) return;
    const st = v.getState();
    const note = st.byPath[relPath];
    if (!note) return;
    const secs = parseThoughtSections(note.body);
    const related = findRelatedNotesForThought(note, st.notes || []).slice(0, 3);
    const claimEl = document.getElementById('jmos-st-claim');
    const evEl = document.getElementById('jmos-st-evidence');
    const cntEl = document.getElementById('jmos-st-counter');
    const folEl = document.getElementById('jmos-st-followup');
    if (claimEl && !claimEl.value.trim()) {
      claimEl.value = `${note.name}.\n(핵심 근거와 내 기준을 1~2문장으로 다듬어 보세요)`;
    }
    if (evEl && !evEl.value.trim()) {
      evEl.value = related.length
        ? related.map((r) => `- [[${r.name}]] — 관련 배경/근거로 연결`).join('\n')
        : `- [[관련 위키 또는 참고 노트]] — 연결 이유 한 줄`;
    }
    if (cntEl && !cntEl.value.trim()) {
      cntEl.value = `- 이 생각이 성립하지 않는 예외 조건은 무엇인가?\n- 반대 입장에서 가장 강한 반론은?`;
    }
    if (folEl && !folEl.value.trim()) {
      folEl.value = `- 내 투자 원칙 또는 삶의 OS에 바로 적용할 1가지 행동은?\n- 함께 묶어 구조 노트(MOC)로 발전시킬 주제:`;
    }
    toast('🤖 원래 메모를 보존한 채 4대 확장 초안 틀을 채웠습니다.');
  }

  async function saveThoughtStudio(relPath, promotePermanent) {
    const v = V();
    const intr = I();
    if (!v || !intr) return;
    const note = v.getState().byPath[relPath];
    if (!note) return;
    const origSecs = parseThoughtSections(note.body);
    const claim = (document.getElementById('jmos-st-claim')?.value || '').trim();
    const evidence = (document.getElementById('jmos-st-evidence')?.value || '').trim();
    const counter = (document.getElementById('jmos-st-counter')?.value || '').trim();
    const followup = (document.getElementById('jmos-st-followup')?.value || '').trim();
    const summary = (document.getElementById('jmos-st-summary')?.value || '').trim();
    const wantWriting = Boolean(document.getElementById('jmos-st-writing')?.checked);
    const wantPublish = Boolean(document.getElementById('jmos-st-publish')?.checked);

    const dt = intr.todayStr();
    const nextProps = { ...(note.props || {}), entity: '자료', kind: '생각', updated: dt };
    if (summary) nextProps.summary = summary;
    nextProps.publish = wantPublish;
    nextProps.generated_by = (claim || evidence || counter || followup) ? 'hybrid' : (nextProps.generated_by || 'human');

    // Sync '글감' tag cleanly
    const tags = getNoteTagsArray(note).filter((t) => t !== '글감');
    if (wantWriting) tags.push('글감');
    nextProps.tags = tags;

    if (promotePermanent) {
      nextProps.stage = '영구';
      nextProps.status = 'evergreen';
      nextProps.reviewed = dt;
    } else if (!nextProps.stage) {
      nextProps.stage = '임시';
    }

    const newBody = [
      `## 주장`,
      claim || '',
      '',
      `## 근거 · 연결`,
      evidence || '- ',
      '',
      `## 반대로 볼 수 있는 점`,
      counter || '- ',
      '',
      `## 이어지는 생각`,
      followup || '- ',
      '',
      `## 원래 메모`,
      origSecs.original || '',
      '',
    ].join('\n');

    const md = v.serializeFrontmatterJS(nextProps, newBody);
    await intr.commitNoteToVaultOrQueue(relPath, md, `feat(thoughts): ${promotePermanent ? 'promote permanent' : 'expand'} ${note.name}`);
    toast(promotePermanent ? `✦ 영구 생각으로 승격·저장됨 (원문 보존): ${note.name}` : `💾 원문 보존 확장 저장 완료: ${note.name}`);
    v.renderAll();
  }

  // ---------- B3: Structure Note (MOC) Auto-Cluster Builder (7. Template/구조 노트.md) ----------
  function detectThoughtClusters(allRes) {
    const pool = allRes.filter((n) => ['생각', '참고', '메모', '노트'].includes(n.props.kind));
    const rules = [
      { id: 'ai_agent', label: 'AI · 에이전트 · 자동화 OS', kws: ['ai', '에이전트', '인공지능', '자동화', '스킬', 'os', '옵시디언', '클리핑', '위키', 'llm'] },
      { id: 'invest_rule', label: '투자 원칙 · 매크로 · 레버리지', kws: ['투자', '규칙', '레버리지', '매크로', '반도체', '엔비디아', '이득', '손절', '실적', 'etf'] },
      { id: 'study_thinking', label: '공부법 · 사고법 · 창의성', kws: ['공부', '창의', '기본기', '제약', '문제', '도구', '참고노트', '생각', '지능'] },
    ];
    const clusters = [];
    // Rule-based topic clusters
    for (const r of rules) {
      const matched = pool.filter((n) => {
        const hay = `${n.name} ${n.props.summary || ''} ${getNoteTagsArray(n).join(' ')} ${JSON.stringify(n.props.box || '')}`.toLowerCase();
        return r.kws.some((k) => hay.includes(k));
      });
      if (matched.length >= 3) {
        clusters.push({ id: r.id, label: r.label, notes: matched });
      }
    }
    // Tag/Box-based clusters (>=3)
    const bucket = {};
    pool.forEach((n) => {
      const keys = [...getNoteTagsArray(n)];
      const bxArr = Array.isArray(n.props.box) ? n.props.box : (n.props.box ? [n.props.box] : []);
      bxArr.forEach((b) => {
        const c = String(b || '').replace(/\[\[|\]\]/g, '').split('|')[0].trim();
        if (c) keys.push(`박스:${c}`);
      });
      [...new Set(keys)].forEach((k) => {
        if (!bucket[k]) bucket[k] = [];
        bucket[k].push(n);
      });
    });
    Object.entries(bucket).forEach(([k, arr]) => {
      if (arr.length >= 3) clusters.push({ id: `tag_${k}`, label: `#${k}`, notes: arr });
    });
    return clusters;
  }

  function renderMocBuilderPanel(allRes) {
    const clusters = detectThoughtClusters(allRes);
    const pool = allRes.filter((n) => ['생각', '참고', '메모', '노트'].includes(n.props.kind));

    if (!V19.mocBuilderOpen) {
      if (!clusters.length) return '';
      return `
        <section class="jmos-moc-banner" style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="ob-badge ob-badge--ai">🧭 구조 노트(MOC) 묶음 감지</span>
              <span style="font-size:12.5px;color:var(--ink-1);font-weight:600;">3개 이상 모인 주제를 버튼 1번으로 구조 노트 목차 초안으로 묶을 수 있습니다:</span>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              ${clusters.slice(0, 4).map((cl) => `
                <button type="button" class="ob-btn ob-btn--xs ob-btn--primary" onclick="window.JMOS_V19.openMocFromCluster('${esc(cl.id)}')">🧭 ${esc(cl.label)} (${cl.notes.length}개)</button>
              `).join('')}
            </div>
          </div>
        </section>
      `;
    }

    const selSet = new Set(V19.mocSelectedPaths);
    const selectedNotes = pool.filter((n) => selSet.has(n.path));
    return `
      <section class="ob-card ob-card--elevated jmos-studio-panel" id="jmos-moc-builder-panel" style="margin-bottom:14px;">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">7. Template/구조 노트.md 직결 · 생각 노트 3개 이상을 글의 목차(MOC)로 자동 조합</div>
            <div style="font-size:16px;font-weight:800;margin-top:2px;">🧭 구조 노트(MOC) 자동 목차 빌더 (${selectedNotes.length}개 선택됨)</div>
          </div>
          <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.toggleMocBuilder()">닫기 ✕</button>
        </div>
        <div class="ob-card__body">
          ${clusters.length ? `
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
              <span class="jmos-kicker">자동 묶음 프리셋:</span>
              ${clusters.map((cl) => `
                <button type="button" class="jmos-tag-pill" onclick="window.JMOS_V19.openMocFromCluster('${esc(cl.id)}')">${esc(cl.label)} (${cl.notes.length})</button>
              `).join('')}
            </div>
          ` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <input id="jmos-moc-title" class="input" style="flex:1;min-width:240px;font-size:13px;" value="${esc(V19.mocDraftTitle)}" placeholder="주장형 구조 노트 제목 (예: AI 시대 공부는 원문과 위키 분리에서 시작한다)" />
            <input id="jmos-moc-summary" class="input" style="flex:1;min-width:200px;font-size:12.5px;" placeholder="이 구조 노트가 다루는 핵심 한 줄 요약..." />
          </div>
          <div class="jmos-moc-list">
            ${pool.map((n) => {
              const checked = selSet.has(n.path);
              return `
                <label class="jmos-moc-pick ${checked ? 'is-checked' : ''}">
                  <input type="checkbox" ${checked ? 'checked' : ''} onchange="window.JMOS_V19.toggleMocCandidate('${escJs(n.path)}')" />
                  <span style="min-width:0;flex:1;">
                    <strong style="font-size:12.5px;color:var(--ink-1);">${esc(n.name)}</strong>
                    <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);margin-left:6px;">[${esc(n.props.kind || '자료')}${n.props.stage ? '·' + esc(n.props.stage) : ''}]</span>
                  </span>
                </label>
              `;
            }).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px;">
            <span style="font-size:11.5px;color:var(--ink-3);">생성 경로: <code>6. Resources/[제목].md</code> · Frontmatter <code>kind: 구조, tags: [구조노트]</code></span>
            <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" onclick="window.JMOS_V19.createMocDraft()">🧭 구조 노트 목차 생성 (${selectedNotes.length}개 연결) →</button>
          </div>
        </div>
      </section>
    `;
  }

  function openMocFromCluster(clusterId) {
    const v = V();
    if (!v) return;
    const allRes = (v.getState().notes || []).filter((n) => n.props.importance !== '아카이브' && ((n.top_folder === '6. Resources' && n.folder !== '6. Resources/Stocks') || (n.top_folder === '0. Inbox' && n.props.entity === '자료')));
    const clusters = detectThoughtClusters(allRes);
    const found = clusters.find((c) => c.id === clusterId);
    V19.mocBuilderOpen = true;
    V19.studioPath = '';
    V19.publishDraftSourcePath = '';
    if (found) {
      V19.mocSelectedPaths = found.notes.map((n) => n.path);
      V19.mocDraftTitle = `${found.label} 핵심 정리`;
    }
    v.renderAll();
    setTimeout(() => {
      document.getElementById('jmos-moc-builder-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  }

  async function createMocDraft() {
    const v = V();
    const intr = I();
    if (!v || !intr) return;
    const title = (document.getElementById('jmos-moc-title')?.value || V19.mocDraftTitle || '').trim();
    const summary = (document.getElementById('jmos-moc-summary')?.value || '').trim();
    if (!title) { toast('구조 노트 제목을 입력해 주세요.'); return; }
    const st = v.getState();
    const picked = V19.mocSelectedPaths.map((p) => st.byPath[p]).filter(Boolean);
    if (!picked.length) { toast('최소 1개 이상의 생각/참고 노트를 선택해 주세요.'); return; }

    const dt = intr.todayStr();
    const relPath = `6. Resources/${intr.sanitizeFilename(title)}.md`;
    const flowLines = picked.map((n) => {
      const secs = parseThoughtSections(n.body);
      const role = n.props.summary || (secs.claim ? secs.claim.split('\n')[0].slice(0, 80) : '핵심 논점 연결');
      return `- [[${n.name}]] — ${role}`;
    }).join('\n');
    const counterLines = picked
      .map((n) => parseThoughtSections(n.body).counter)
      .filter(Boolean)
      .slice(0, 4)
      .map((c) => c.split('\n')[0])
      .join('\n') || '- 이 흐름에서 아직 검증이 필요한 반론과 빈 곳을 적어 보세요.';
    const refLinks = picked
      .filter((n) => n.props.kind === '참고')
      .map((n) => `- [[${n.name}]]`)
      .join('\n') || '- ';

    const body = [
      `이 노트가 다루는 것: ${summary || `${title}에 대한 생각 노트 ${picked.length}건의 흐름을 정리한 구조 노트(MOC).`}`,
      '',
      `## 흐름`,
      flowLines,
      '',
      `## 반론과 빈 곳`,
      counterLines,
      '',
      `## 참고`,
      refLinks,
      '',
    ].join('\n');

    const md = v.serializeFrontmatterJS({
      entity: '자료',
      kind: '구조',
      importance: '일반',
      tags: ['구조노트', '글감'],
      summary: summary || `${picked.length}개 생각 노트를 엮은 구조 노트`,
      updated: dt,
      publish: false,
    }, body);

    await intr.commitNoteToVaultOrQueue(relPath, md, `feat(moc): create structure note ${title}`);
    V19.mocBuilderOpen = false;
    V19.mocSelectedPaths = [];
    V19.mocDraftTitle = '';
    toast(`🧭 구조 노트 생성 완료: ${relPath}`);
    v.openNote(relPath);
  }

  // ---------- B4: Writing ('글감') -> Public Channel Draft (publish: true) Pipeline ----------
  async function toggleWritingTag(relPath) {
    const v = V();
    const intr = I();
    if (!v || !intr) return;
    const note = v.getState().byPath[relPath];
    if (!note) return;
    const curTags = getNoteTagsArray(note);
    const has = curTags.some((t) => t === '글감');
    const nextTags = has ? curTags.filter((t) => t !== '글감') : [...curTags, '글감'];
    const nextProps = { ...(note.props || {}), tags: nextTags, updated: intr.todayStr() };
    const md = v.serializeFrontmatterJS(nextProps, note.body || '');
    await intr.commitNoteToVaultOrQueue(relPath, md, `feat(writing): ${has ? 'remove' : 'add'} 글감 tag on ${note.name}`);
    toast(has ? `글감 태그 해제: ${note.name}` : `✍️ 글감 파이프라인에 추가됨: ${note.name}`);
    v.renderAll();
  }

  function composePublicDraftFromNote(sourceNote, st) {
    if (!sourceNote) return { title: '', body: '' };
    const dt = new Date().toISOString().slice(0, 10);
    const cleanStrip = (s) => String(s || '')
      .replace(/^>.*$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (sourceNote.props.kind === '구조') {
      const linkedNotes = (sourceNote.links || [])
        .map((lk) => {
          const stem = String(lk).split('/').pop().replace(/\.md$/i, '');
          return (st.notes || []).find((n) => n.name === stem || n.path === lk || n.path === `${lk}.md`);
        })
        .filter(Boolean);
      const sections = linkedNotes.map((ln, idx) => {
        const secs = parseThoughtSections(ln.body);
        const core = secs.claim || cleanStrip(ln.body).slice(0, 420);
        const ev = secs.evidence ? `\n\n**근거 및 맥락**\n${secs.evidence}` : '';
        const cnt = secs.counter ? `\n\n**함께 볼 반론·한계**\n${secs.counter}` : '';
        return `### ${idx + 1}. ${ln.name}\n\n${core}${ev}${cnt}`;
      }).join('\n\n---\n\n');

      return {
        title: sourceNote.name,
        body: [
          `# ${sourceNote.name}`,
          '',
          `> ${sourceNote.props.summary || 'J·MOS 생각 노트와 구조 노트(MOC)를 바탕으로 정리한 분석·에세이 초안입니다.'}`,
          '',
          `## 핵심 요약`,
          cleanStrip(sourceNote.body).split('## 흐름')[0].replace(/^이 노트가 다루는 것:\s*/i, '').trim() || '여기에 도입부를 2~3문장으로 다듬어 보세요.',
          '',
          `## 본문 전개`,
          sections || cleanStrip(sourceNote.body),
          '',
          `## 결론 및 내 기준`,
          `- 작성일: ${dt}`,
          `- 원천 구조 노트: [[${sourceNote.name}]]`,
          '',
        ].join('\n'),
      };
    }

    const secs = parseThoughtSections(sourceNote.body);
    return {
      title: sourceNote.name,
      body: [
        `# ${sourceNote.name}`,
        '',
        `> ${sourceNote.props.summary || 'J·MOS 생각 노트에서 출발한 공개 분석 초안입니다.'}`,
        '',
        `## 핵심 주장`,
        secs.claim || cleanStrip(secs.original),
        '',
        `## 근거와 연결`,
        secs.evidence || '- 관련 데이터·참고 자료를 보강해 주세요.',
        '',
        `## 반대 시각과 한계`,
        secs.counter || '- 이 관점이 틀릴 수 있는 조건을 함께 점검합니다.',
        '',
        `## 마치며`,
        secs.followup || `- 원천 노트: [[${sourceNote.name}]] (${dt})`,
        '',
      ].join('\n'),
    };
  }

  function renderPublishDraftPanel(st) {
    if (!V19.publishDraftSourcePath) return '';
    const src = st.byPath[V19.publishDraftSourcePath];
    if (!src) return '';
    const draft = composePublicDraftFromNote(src, st);
    return `
      <section class="ob-card ob-card--elevated jmos-studio-panel" id="jmos-publish-draft-panel" style="margin-bottom:14px;">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">5단계 글쓰기 · 글감 / 구조 노트(MOC) → 공개 채널(publish: true) 초안 직결</div>
            <div style="font-size:16px;font-weight:800;margin-top:2px;">🌐 공개 채널 분석글 초안 파이프라인</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.copyPublishDraft()">📋 마크다운 복사</button>
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.closePublishDraft()">닫기 ✕</button>
          </div>
        </div>
        <div class="ob-card__body">
          <div style="margin-bottom:9px;">
            <label class="jmos-kicker" for="jmos-pub-title">공개 글 제목</label>
            <input id="jmos-pub-title" class="input" style="font-size:13.5px;font-weight:700;margin-top:4px;" value="${esc(draft.title)}" />
          </div>
          <div style="margin-bottom:10px;">
            <label class="jmos-kicker" for="jmos-pub-body">공개 채널용 마크다운 초안 (자유롭게 다듬기)</label>
            <textarea id="jmos-pub-body" class="textarea" style="min-height:260px;font-family:var(--font-mono);font-size:12.5px;margin-top:4px;">${esc(draft.body)}</textarea>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:11.5px;color:var(--ink-3);">저장 시 <code>6. Resources/Drafts/[제목].md</code>에 <code>publish: true, tags: [글감, 공개초안]</code>으로 저장됩니다.</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="ob-btn ob-btn--sm" onclick="window.JMOS_V19.copyPublishDraft()">📋 클립보드 복사</button>
              <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" onclick="window.JMOS_V19.savePublishDraft('${escJs(src.path)}')">🌐 publish: true 초안 저장 →</button>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function openPublishDraft(relPath) {
    V19.publishDraftSourcePath = relPath;
    V19.studioPath = '';
    V19.mocBuilderOpen = false;
    const v = V();
    if (v) {
      if (v.getState().activeTab !== 'thoughts') v.switchTab('thoughts');
      else v.renderAll();
      setTimeout(() => {
        document.getElementById('jmos-publish-draft-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 30);
    }
  }

  async function copyPublishDraft() {
    const body = document.getElementById('jmos-pub-body')?.value || '';
    try {
      await navigator.clipboard.writeText(body);
      toast('📋 공개 초안 마크다운을 클립보드에 복사했습니다!');
    } catch (_) {
      toast('클립보드 복사가 차단되어 직접 선택·복사해 주세요.');
    }
  }

  async function savePublishDraft(sourcePath) {
    const v = V();
    const intr = I();
    if (!v || !intr) return;
    const title = (document.getElementById('jmos-pub-title')?.value || '').trim();
    const body = (document.getElementById('jmos-pub-body')?.value || '').trim();
    if (!title || !body) { toast('제목과 본문을 입력해 주세요.'); return; }
    const dt = intr.todayStr();
    const relPath = `6. Resources/Drafts/${intr.sanitizeFilename(title)}.md`;
    const srcNote = v.getState().byPath[sourcePath];
    const md = v.serializeFrontmatterJS({
      entity: '자료',
      kind: '노트',
      importance: '중요',
      tags: ['글감', '공개초안'],
      summary: `${title} — J·MOS 공개 채널 초안`,
      source_note: srcNote ? `[[${srcNote.name}]]` : sourcePath,
      updated: dt,
      publish: true,
    }, `${body}\n`);
    await intr.commitNoteToVaultOrQueue(relPath, md, `feat(publish): create public draft ${title}`);
    V19.publishDraftSourcePath = '';
    toast(`🌐 공개 초안 저장 완료 (publish: true): ${relPath}`);
    v.openNote(relPath);
  }

  // =========================================================================
  // 4. 📁 REDESIGNED VAULT & WIKI EXPLORER (Tree Search · Recent Strip · Auto-TOC)
  // =========================================================================
  function buildTocFromBody(bodyStr) {
    const headings = [];
    String(bodyStr || '').replace(/\r\n/g, '\n').split('\n').forEach((line) => {
      const m = line.match(/^\s*(#{1,3})\s+(.+)$/);
      if (m) {
        headings.push({ level: m[1].length, text: m[2].replace(/[*_`\[\]]/g, '').trim() });
      }
    });
    return headings;
  }

  function renderExplorerV19View(container) {
    const v = V();
    if (!v) return;
    const st = v.getState();
    const allNotes = st.notes || [];

    // Recent 6 modified notes
    const recentNotes = [...allNotes]
      .filter((n) => n.top_folder !== '7. Template')
      .sort((a, b) => String(b.mtime || '').localeCompare(String(a.mtime || '')))
      .slice(0, 6);

    // Filter sidebar notes by treeScope & treeQuery
    const tq = V19.treeQuery.trim().toLowerCase();
    let treePool = allNotes;
    if (V19.treeScope === 'wiki') treePool = allNotes.filter((n) => n.top_folder === '9. Wiki' || n.top_folder === '10. Equity Desk');
    else if (V19.treeScope === 'recent') treePool = [...allNotes].sort((a, b) => String(b.mtime || '').localeCompare(String(a.mtime || ''))).slice(0, 20);
    if (tq) {
      const terms = v.expandSearchTerms ? v.expandSearchTerms(tq) : [tq];
      treePool = treePool.filter((n) => {
        const hay = `${n.name} ${n.path} ${(n.tickers || []).join(' ')} ${n.props && n.props.ticker ? n.props.ticker : ''}`.toLowerCase();
        return terms.some((t) => hay.includes(t));
      });
    }

    const folders = {};
    for (const n of treePool) {
      const f = n.top_folder;
      if (!folders[f]) folders[f] = [];
      folders[f].push(n);
    }

    const folderHtml = Object.keys(folders).sort().map((f) => {
      const items = folders[f].sort((a, b) => a.name.localeCompare(b.name));
      const collapsed = tq ? false : Boolean(st.collapsedFolders[f]);
      return `
        <div class="folder-group">
          <div class="folder-header" data-toggle-folder="${esc(f)}">
            <span>${collapsed ? '+' : '−'} ${esc(f)}</span>
            <span class="ob-badge">${items.length}</span>
          </div>
          ${collapsed ? '' : `<div class="folder-items">${items.map((n) => `
            <div class="file-item ${n.path === st.currentNotePath ? 'active' : ''}" data-note-path="${esc(n.path)}" title="${esc(n.path)}">
              <span style="overflow:hidden;text-overflow:ellipsis;">${n.props && n.props.publish === true ? '🌐 ' : ''}${esc(n.name)}</span>
            </div>
          `).join('')}</div>`}
        </div>
      `;
    }).join('') || '<div class="muted" style="font-size:12px;padding:12px;">일치하는 파일이 없습니다.</div>';

    const note = st.byPath[st.currentNotePath] || allNotes[0];
    if (!note) {
      container.innerHTML = `<div class="ob-card"><div class="ob-card__body">볼트에 노트가 없습니다.</div></div>`;
      return;
    }

    const isClipping = note.top_folder === 'Clippings';
    const isTempThought = note.props.kind === '생각' && (!note.props.stage || note.props.stage === '임시');
    const isPub = Boolean(note.props && note.props.publish === true);
    const propKeys = Object.keys(note.props || {});
    const propsHtml = propKeys.length
      ? `<div class="props-grid">${propKeys.map((k) => `<span class="prop-chip"><span class="prop-key">${esc(k)}:</span> <span>${v.formatPropVal(note.props[k])}</span></span>`).join('')}</div>`
      : '';

    const tocItems = !st.editingNote ? buildTocFromBody(note.body) : [];
    const tocHtml = tocItems.length >= 2 ? `
      <div class="jmos-toc-bar">
        <span class="jmos-kicker" style="margin-right:4px;">📑 목차:</span>
        ${tocItems.slice(0, 12).map((h, idx) => `
          <button type="button" class="jmos-toc-chip" onclick="window.JMOS_V19.scrollToHeading(${idx})">${h.level === 3 ? '· ' : ''}${esc(h.text.slice(0, 26))}</button>
        `).join('')}
      </div>
    ` : '';

    const backlinksHtml = note.backlinks && note.backlinks.length ? `
      <div style="margin-top:28px;padding-top:14px;border-top:1px solid var(--divider);">
        <div class="jmos-kicker" style="margin-bottom:8px;">BACKLINKS · 이 노트를 인용한 연결 노트 (${note.backlinks.length})</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${note.backlinks.map((bp) => {
            const bn = st.byPath[bp];
            return bn ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(bn.path)}">${esc(bn.name)} →</button>` : '';
          }).join('')}
        </div>
      </div>
    ` : '';

    let readerBodyHtml = '';
    if (st.editingNote && !isClipping) {
      const fullRaw = v.serializeFrontmatterJS(note.props, note.body);
      readerBodyHtml = `
        <div style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
            <span class="ob-mono" style="font-size:12px;color:var(--muted);">EDIT MARKDOWN &amp; FRONTMATTER (## 원래 메모 보존 원칙 준수)</span>
            ${isTempThought ? `<button class="ob-btn ob-btn--ai ob-btn--xs" id="btn-insert-perm-template">+ 영구 생각 AI 확장 섹션 틀 삽입</button>` : ''}
          </div>
          ${window.JMOS_V18 ? window.JMOS_V18.renderEditorToolbar(note) : ''}
          <textarea id="note-editor-textarea" class="textarea" style="min-height:460px;font-family:var(--font-mono);font-size:13px;">${esc(fullRaw)}</textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button class="ob-btn ob-btn--sm" id="btn-cancel-edit">CANCEL</button>
          <button class="ob-btn ob-btn--primary ob-btn--sm" id="btn-save-edit">COMMIT CHANGES +</button>
        </div>
      `;
    } else {
      readerBodyHtml = `
        ${propsHtml}
        ${tocHtml}
        <div class="md-body" id="jmos-explorer-md-body">${v.renderMarkdown(note.body, note)}</div>
        ${note.truncated ? `<div style="margin-top:18px;"><button class="ob-btn ob-btn--primary" id="btn-load-full-clipping">LOAD FULL TRANSCRIPT (${(note.size / 1024).toFixed(1)} KB) →</button></div>` : ''}
        ${backlinksHtml}
        ${window.SIGMA_V2 ? window.SIGMA_V2.renderGraphPanel(note) : ''}
      `;
    }

    const splitActive = Boolean(window.SIGMA_V2 && window.SIGMA_V2.state.splitActive);

    container.innerHTML = `
      <!-- Top Recent Notes Quick Strip -->
      <div class="jmos-recent-strip">
        <span class="jmos-kicker" style="white-space:nowrap;">🕒 최근 수정:</span>
        <div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;">
          ${recentNotes.map((rn) => `
            <button type="button" class="jmos-recent-chip ${rn.path === note.path ? 'is-active' : ''}" data-note-path="${esc(rn.path)}">${esc(rn.name.slice(0, 24))}</button>
          `).join('')}
        </div>
      </div>

      <div class="explorer-layout ${splitActive ? 'is-split' : ''}">
        <button class="ob-btn ob-btn--sm mobile-tree-toggle" id="btn-mobile-tree-toggle">
          ${st.mobileTreeOpen ? '− 폴더 목록 닫기' : `+ 볼트 폴더 · 파일 검색 열기 (${allNotes.length})`}
        </button>

        <aside class="sidebar ${st.mobileTreeOpen ? 'mobile-open' : ''}" aria-label="볼트 폴더 트리">
          <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:8px;border-bottom:1px solid var(--divider);margin-bottom:8px;">
            <span class="label">VAULT TREE (${treePool.length})</span>
            <button class="ob-btn ob-btn--xs" id="btn-back-history" ${st.historyStack.length ? '' : 'disabled'}>← BACK</button>
          </div>
          <input id="jmos-tree-search" class="input" style="font-size:12px;padding:6px 9px;margin-bottom:8px;" value="${esc(V19.treeQuery)}" placeholder="파일명·경로 빠른 검색..." />
          <div class="seg-group" style="width:100%;margin-bottom:10px;">
            <button type="button" class="seg-btn ${V19.treeScope === 'all' ? 'active' : ''}" style="flex:1;" onclick="window.JMOS_V19.setTreeScope('all')">전체</button>
            <button type="button" class="seg-btn ${V19.treeScope === 'wiki' ? 'active' : ''}" style="flex:1;" onclick="window.JMOS_V19.setTreeScope('wiki')">위키</button>
            <button type="button" class="seg-btn ${V19.treeScope === 'recent' ? 'active' : ''}" style="flex:1;" onclick="window.JMOS_V19.setTreeScope('recent')">최근</button>
          </div>
          ${folderHtml}
        </aside>

        <section class="note-reader">
          <div class="note-top-meta">
            <div>
              <div class="note-path">${esc(note.path)}</div>
              <h2 style="margin:6px 0 0;font-family:var(--font-sans);font-weight:800;font-size:22px;line-height:28px;color:var(--ink-1);">${esc(note.name)}</h2>
            </div>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              ${note.props && note.props.kind === '생각' ? `<button type="button" class="ob-btn ob-btn--xs ob-btn--primary" onclick="window.JMOS_V19.openThoughtStudio('${escJs(note.path)}')" title="좌우 분할 원문 잠금 확장 스튜디오">✦ 확장 스튜디오</button>` : ''}
              ${note.props && (note.props.kind === '구조' || hasTag(note, '글감') || note.props.stage === '영구') ? `<button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.openPublishDraft('${escJs(note.path)}')" title="공개 채널 분석글 초안 생성">🌐 공개 초안</button>` : ''}
              ${!isClipping && !st.isPublicReadonly ? `<button type="button" class="ob-btn ob-btn--xs ${isPub ? 'ob-btn--primary' : ''}" onclick="window.JMOS_V18 && window.JMOS_V18.toggleNotePublishFlag('${esc(note.path)}', ${!isPub})" title="선별 공개(publish: true/false) 전환">${isPub ? '🌐 PUBLIC ON' : '🔒 비공개'}</button>` : ''}
              <button class="ob-btn ob-btn--xs ${splitActive ? 'ob-btn--ai' : ''}" id="btn-toggle-split">${splitActive ? 'CLOSE SPLIT [✕]' : '◨ SPLIT PANE'}</button>
              ${v.renderAuthorBadge ? v.renderAuthorBadge(note) : ''}
              ${st.isPublicReadonly
                ? `<button type="button" class="ob-btn ob-btn--xs" onclick="window.__JMOS_VAULT__.openAuthModal()" title="편집·저장을 위해 비공개 볼트 PAT 연결">📖 읽기 전용 · AUTH 🔒</button>`
                : (isClipping
                  ? `<span class="ob-badge ob-badge--warning">RAW CLIPPING · READ ONLY</span>`
                  : `<button class="ob-btn ob-btn--xs ${st.editingNote ? 'ob-btn--primary' : ''}" id="btn-toggle-edit">${st.editingNote ? 'VIEW MODE' : (st.safeWriteMode ? 'FULL EDIT 🔒' : 'EDIT NOTE')}</button>`)}
              ${st.isPublicReadonly ? '' : `<a href="https://github.com/${esc(st.repo)}/blob/main/${v.encodeRepoPath(note.path)}" target="_blank" rel="noopener" class="ob-btn ob-btn--xs">GITHUB ↗</a>`}
            </div>
          </div>
          ${readerBodyHtml}
        </section>

        ${window.SIGMA_V2 ? window.SIGMA_V2.renderSplitPaneRight(st, v.renderMarkdown, v.serializeFrontmatterJS) : ''}
      </div>
    `;

    const trInp = document.getElementById('jmos-tree-search');
    trInp?.addEventListener('input', (e) => {
      V19.treeQuery = e.target.value;
      const pos = e.target.selectionStart;
      renderExplorerV19View(container);
      const next = document.getElementById('jmos-tree-search');
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    });
  }

  function scrollToHeading(idx) {
    const md = document.getElementById('jmos-explorer-md-body');
    if (!md) return;
    const heads = md.querySelectorAll('h1, h2, h3');
    if (heads[idx]) heads[idx].scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // =========================================================================
  // PUBLIC API
  // =========================================================================
  window.JMOS_V19 = {
    renderInvestDashboard,
    renderLifeHomeView,
    renderThoughtsV19View,
    renderExplorerV19View,
    // Life Home actions
    submitHomeSmartInbox,
    updateHomeOverride,
    removeHomeFile,
    addQuickTodayTask,
    openOrCreateTodayDaily,
    saveTodayOneThing,
    toggleTodayHabit,
    quickClassifyInbox,
    quickTaskAction,
    toggleRadarTab: (id) => {
      V19.radarTab = (V19.radarTab === id ? '' : id);
      const v = V();
      if (v) v.renderAll();
    },
    // Thoughts actions (B1-B4)
    setThoughtSort: (s) => { V19.thoughtSort = s; const v = V(); if (v) v.renderAll(); },
    toggleThoughtTag: (tg) => { V19.thoughtTag = (V19.thoughtTag === tg ? '' : tg); const v = V(); if (v) v.renderAll(); },
    openThoughtStudio,
    closeThoughtStudio,
    insertStudioLink,
    autofillThoughtSkeleton,
    saveThoughtStudio,
    toggleMocBuilder: () => {
      V19.mocBuilderOpen = !V19.mocBuilderOpen;
      if (V19.mocBuilderOpen) { V19.studioPath = ''; V19.publishDraftSourcePath = ''; }
      const v = V(); if (v) v.renderAll();
    },
    openMocFromCluster,
    toggleMocCandidate: (p) => {
      const idx = V19.mocSelectedPaths.indexOf(p);
      if (idx >= 0) V19.mocSelectedPaths.splice(idx, 1);
      else V19.mocSelectedPaths.push(p);
      const v = V(); if (v) v.renderAll();
    },
    createMocDraft,
    toggleWritingTag,
    openPublishDraft,
    closePublishDraft: () => { V19.publishDraftSourcePath = ''; const v = V(); if (v) v.renderAll(); },
    copyPublishDraft,
    savePublishDraft,
    rollSerendipity: () => {
      const v = V();
      if (!v) return;
      const allR = (v.getState().notes || []).filter((n) => n.top_folder === '6. Resources' && n.folder !== '6. Resources/Stocks');
      const pref = allR.filter((n) => n.props.kind === '생각');
      const src = pref.length > 1 ? pref : allR;
      const pool = src.filter((n) => n.path !== V19.serendipityPath);
      if (pool.length) {
        V19.serendipityPath = pool[Math.floor(Math.random() * pool.length)].path;
        v.renderAll();
      }
    },
    // Explorer actions
    setTreeScope: (sc) => { V19.treeScope = sc; const v = V(); if (v) v.renderAll(); },
    scrollToHeading,
  };
})();
