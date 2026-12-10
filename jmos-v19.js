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
  };

  function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
  // 2. ✦ PURE LIFE HOME (Zero Duplicate Investment Tables!)
  // =========================================================================
  function renderLifeHomeView(container) {
    const v = V();
    if (!v) return;
    const st = v.getState();
    const today = v.todayStr();
    const notes = st.notes || [];

    const todayDailyPath = `1. Daily Note/${today}.md`;
    const todayDaily = st.byPath[todayDailyPath] || notes.filter((n) => n.top_folder === '1. Daily Note').sort((a, b) => b.name.localeCompare(a.name))[0];

    const allTasks = notes.filter((n) => n.top_folder === '5. Tasks' || n.props.entity === '할일');
    const todayTasks = allTasks.filter((n) => String(n.props.do_date) === today && n.props.type !== '위임');
    const todayDone = todayTasks.filter((n) => n.props.done === true).length;
    const inboxPending = notes.filter((n) => n.top_folder === '0. Inbox' && !n.props.entity && n.props.done !== true);
    const fleetingThoughts = notes
      .filter((n) => (n.top_folder === '0. Inbox' || n.top_folder === '6. Resources') && n.props.kind === '생각' && (!n.props.stage || n.props.stage === '임시'))
      .sort((a, b) => b.mtime.localeCompare(a.mtime));
    const ingestClips = notes.filter((n) => n.top_folder === 'Clippings' && !n.has_source_backlink);

    container.innerHTML = `
      ${st.isPublicReadonly ? `
        <div class="jmos-vault-ribbon">
          <span>📖 <strong>홈 무인증 열람 중</strong> (공개 연구·생각·클리핑 ${notes.length}건 로드됨) — 사적 <code>0. Inbox · 1. Daily Note · 5. Tasks</code> 볼트 동기화 및 저장은 <strong>AUTH 🔒 연결</strong> 시 활성화됩니다.</span>
          <button type="button" class="ob-btn ob-btn--xs" onclick="window.__JMOS_VAULT__.openAuthModal()">AUTH 🔒 연결</button>
        </div>
      ` : ''}
      <!-- 1. Pure Home Today Hero -->
      <section class="ob-card ob-card--elevated jmos-life-hero" style="margin-bottom:14px;">
        <div class="ob-card__body" style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;">
          <div>
            <div class="jmos-kicker">J·MOS HOME · 오늘의 집중 · 생각 정리 · 습관</div>
            <div style="font-size:20px;font-weight:800;margin-top:3px;color:var(--ink-1);">✦ ${esc(koreanTodayFull())}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
              <span class="ob-badge ob-badge--low">☑ 오늘 할 일 ${todayDone}/${todayTasks.length}</span>
              <span class="ob-badge ${fleetingThoughts.length ? 'ob-badge--warning' : ''}">🌱 다듬을 생각 ${fleetingThoughts.length}</span>
              <span class="ob-badge">📥 수집함 ${inboxPending.length}</span>
              <span class="ob-badge">📎 Ingest 대기 ${ingestClips.length}</span>
            </div>
          </div>
          <div style="display:flex;gap:7px;flex-wrap:wrap;">
            <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" onclick="window.JMOS_V19.openOrCreateTodayDaily()">📓 ${st.byPath[todayDailyPath] ? '오늘 데일리 노트 열기' : '오늘 데일리 노트 시작 +'}</button>
            ${todayDaily && todayDaily.path !== todayDailyPath ? `<button type="button" class="ob-btn ob-btn--sm" data-note-path="${esc(todayDaily.path)}">최근 데일리 ↗</button>` : ''}
            <button type="button" class="ob-btn ob-btn--sm" onclick="window.__JMOS_VAULT__.setInvestSubtab('overview')">📊 투자 대시보드</button>
          </div>
        </div>
      </section>

      <!-- 2. Inline Ultra-Simple 1-Box AI Auto-Classify Inbox -->
      <section class="ob-card ob-card--elevated" style="margin-bottom:14px;">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">ONE-BOX AI INBOX · 메모 · 링크 · 파일 던져두면 AI가 자동 분류</div>
            <div style="font-size:14.5px;font-weight:800;">⚡ 초간단 빠른 수집함</div>
          </div>
          <button type="button" class="ob-btn ob-btn--xs" id="btn-dispatch-workflows" title="볼트 GitHub Actions 워크플로우 일괄 실행">워크플로우 디스패치 ↗</button>
        </div>
        <div class="ob-card__body">
          <textarea id="jmos-home-smart-text" class="textarea" style="min-height:92px;font-size:13px;" placeholder="떠오른 생각, 오늘 할 일, SaveTicker 매크로, Seeking Alpha 글·URL 무엇이든 한 줄로 적고 저장하세요 (Ctrl+Enter)"></textarea>
          <div id="jmos-home-dropzone" class="jmos-dropzone" style="margin-top:8px;padding:8px 11px;">
            <input type="file" id="jmos-home-file-input" accept=".md,.txt,.png,.jpg,.jpeg,.webp,text/markdown,text/plain,image/*" multiple style="display:none;" />
            <label for="jmos-home-file-input" class="ob-btn ob-btn--xs" style="cursor:pointer;">📎 파일 첨부 (.md · .txt · 이미지)</label>
            <span style="font-size:11.5px;color:var(--ink-3);">드래그앤드롭 가능 · 저장 시 AI가 매크로/종목/생각/할일로 자동 분류</span>
          </div>
          <div id="jmos-home-file-chips" class="jmos-file-chips"></div>
          <div id="jmos-home-ai-preview" class="jmos-ai-preview" style="margin-top:8px;">
            <span style="color:var(--ink-3);font-size:11.5px;">🤖 내용을 적거나 파일을 넣으면 AI 자동 분류 결과가 실시간 표시됩니다.</span>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;flex-wrap:wrap;">
            <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" onclick="window.JMOS_V19.submitHomeSmartInbox()">✨ 저장 + AI 자동 분류 →</button>
          </div>
        </div>
      </section>

      ${v.renderConflictBanner ? v.renderConflictBanner() : ''}

      <!-- 3. 2-Column Pure Life Action Board (Tasks Left | Fleeting Thoughts & Inbox Right) -->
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
                    <div style="font-weight:700;font-size:13px;color:var(--ink-1);cursor:pointer;" data-note-path="${esc(n.path)}">${esc(n.name)}</div>
                    <div style="font-size:11.5px;color:var(--ink-3);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(n.props.summary || (n.body || '').replace(/^#+\s.*$/gm, '').trim().slice(0, 90))}</div>
                  </div>
                  <div style="display:flex;gap:5px;flex-shrink:0;">
                    ${!st.isPublicReadonly ? `<button type="button" class="ob-btn ob-btn--xs ob-btn--primary" data-fm-action="promote_perm" data-fm-path="${esc(n.path)}" title="영구 생각 노트로 승격">✦ 영구승격</button>` : ''}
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

      <!-- 4. Daily Habit Calendar Heatmap -->
      ${window.SIGMA_V2 ? window.SIGMA_V2.renderHabitHeatmapPanel(st) : ''}
    `;

    // Bind inline home smart inbox listeners
    const ta = document.getElementById('jmos-home-smart-text');
    const fi = document.getElementById('jmos-home-file-input');
    const dz = document.getElementById('jmos-home-dropzone');
    const taskInp = document.getElementById('jmos-quick-task-input');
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

  function refreshHomeSmartPreview() {
    const v18 = V18();
    const box = document.getElementById('jmos-home-ai-preview');
    const txt = document.getElementById('jmos-home-smart-text')?.value || '';
    if (!box || !v18 || !v18.analyzeCaptureContent) return;
    if (!txt.trim() && !V19.homeFiles.length) {
      box.innerHTML = `<span style="color:var(--ink-3);font-size:11.5px;">🤖 내용을 적거나 파일을 넣으면 AI 자동 분류 결과가 실시간 표시됩니다.</span>`;
      return;
    }
    const info = v18.analyzeCaptureContent(txt, V19.homeFiles);
    const labels = { macro: '🌐 매크로 뉴스', sa: '📑 종목·SA 클리핑', thought: '💡 생각 노트', ref: '📌 참고·웹클립', task: '☑ 할일·일정' };
    box.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span class="ob-badge ob-badge--ai">🤖 AI 자동분류</span>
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
    const txt = (document.getElementById('jmos-home-smart-text')?.value || '').trim();
    const files = [...V19.homeFiles];
    if (!txt && !files.length) { toast('메모를 입력하거나 파일을 첨부해 주세요.'); return; }
    const info = v18.analyzeCaptureContent(txt, files);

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
        captured: intr.todayStr(),
        publish: false,
      }, `## 원래 메모\n${body}\n`);
      await intr.commitNoteToVaultOrQueue(relPath, md, `feat(home): smart capture ${info.title}`);
    }
    V19.homeFiles = [];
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
  // 3. 💡 REDESIGNED THOUGHTS & REFERENCES STUDIO (Search · Tags · Serendipity · Promote)
  // =========================================================================
  function renderThoughtsV19View(container) {
    const v = V();
    if (!v) return;
    const st = v.getState();
    const allRes = (st.notes || []).filter((n) => n.top_folder === '6. Resources' && n.folder !== '6. Resources/Stocks');
    const perm = allRes.filter((n) => n.props.kind === '생각' && n.props.stage === '영구');
    const temp = allRes.filter((n) => n.props.kind === '생각' && (!n.props.stage || n.props.stage === '임시'));
    const refs = allRes.filter((n) => n.props.kind === '참고');
    const study = allRes.filter((n) => n.props.kind !== '생각' && n.props.kind !== '참고');

    // Auto-extract popular tags / topics
    const tagCounts = {};
    allRes.forEach((n) => {
      const tags = Array.isArray(n.props.tags) ? n.props.tags : (n.props.tags ? [n.props.tags] : []);
      tags.forEach((t) => {
        const clean = String(t).replace(/^#/, '').trim();
        if (clean) tagCounts[clean] = (tagCounts[clean] || 0) + 1;
      });
      if (n.props.box) {
        const bx = String(n.props.box).replace(/\[\[|\]\]/g, '').split('|')[0].trim();
        if (bx) tagCounts[bx] = (tagCounts[bx] || 0) + 1;
      }
    });
    const topTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 12);

    // Serendipity random thought recall (prefer kind=생각, fallback to any resource note)
    const thoughtsOnly = allRes.filter((n) => n.props.kind === '생각');
    const serPool = thoughtsOnly.length ? thoughtsOnly : allRes;
    let serNote = serPool.find((n) => n.path === V19.serendipityPath);
    if (!serNote && serPool.length) {
      serNote = serPool[Math.floor((new Date().getDate() + serPool.length) % serPool.length)];
      V19.serendipityPath = serNote.path;
    }

    // Filter + search + sort
    let list = allRes;
    if (st.thoughtFilter === 'perm') list = perm;
    else if (st.thoughtFilter === 'temp') list = temp;
    else if (st.thoughtFilter === 'ref') list = refs;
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

    container.innerHTML = `
      <!-- Serendipity Random Thought Recall -->
      ${serNote ? `
        <section class="jmos-serendipity-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="ob-badge ob-badge--ai">🎲 세렌디피티 · 옛 생각 회고</span>
              <strong style="font-size:14px;color:var(--ink-1);">${esc(serNote.name)}</strong>
              <span class="ob-mono" style="font-size:11px;color:var(--ink-3);">${esc(serNote.mtime || '')}</span>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V19.rollSerendipity()">↻ 다른 생각 뽑기</button>
              <button type="button" class="ob-btn ob-btn--xs ob-btn--primary" data-note-path="${esc(serNote.path)}">열어서 연결·다듬기 →</button>
            </div>
          </div>
          <div style="font-size:12.5px;color:var(--ink-2);margin-top:6px;line-height:1.55;">
            ${esc(serNote.props.summary || (serNote.body || '').replace(/^#+\s.*$/gm, '').trim().slice(0, 190))}
          </div>
        </section>
      ` : ''}

      <!-- Main Zettelkasten Studio -->
      <section class="ob-card ob-card--elevated">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">ZETTELKASTEN THOUGHT STUDIO · 검색 · 태그 · 임시→영구 승격</div>
            <div style="font-size:16px;font-weight:800;margin-top:2px;">💡 생각 · 참고 · 공부 노트 (${list.length} / ${allRes.length})</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="ob-btn ob-btn--xs" data-note-path="8. System/생각 노트.md">가이드</button>
            <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" onclick="window.JMOS.openCaptureModal()">＋ 새 생각 적기</button>
          </div>
        </div>
        <div class="ob-card__body">
          <!-- Search & Sort Bar -->
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <input id="jmos-th-search" class="input" style="flex:1;min-width:200px;font-size:13px;" value="${esc(V19.thoughtQuery)}" placeholder="제목·내용·키워드·종목명 실시간 검색..." />
            <select id="jmos-th-sort" class="input" style="width:155px;font-size:12px;" onchange="window.JMOS_V19.setThoughtSort(this.value)">
              <option value="mtime" ${V19.thoughtSort === 'mtime' ? 'selected' : ''}>정렬: 최신 수정순</option>
              <option value="links" ${V19.thoughtSort === 'links' ? 'selected' : ''}>정렬: 연결 많은순</option>
              <option value="name" ${V19.thoughtSort === 'name' ? 'selected' : ''}>정렬: 가나다순</option>
            </select>
          </div>

          <!-- Stage Filter Chips -->
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
            <button class="ob-chip ${st.thoughtFilter === 'all' ? 'is-active' : ''}" data-thought-filter="all">전체 (${allRes.length})</button>
            <button class="ob-chip ${st.thoughtFilter === 'perm' ? 'is-active' : ''}" data-thought-filter="perm">✦ 영구 생각 (${perm.length})</button>
            <button class="ob-chip ${st.thoughtFilter === 'temp' ? 'is-active' : ''}" data-thought-filter="temp">🌱 다듬을 생각 (${temp.length})</button>
            <button class="ob-chip ${st.thoughtFilter === 'ref' ? 'is-active' : ''}" data-thought-filter="ref">📌 참고 노트 (${refs.length})</button>
            <button class="ob-chip ${st.thoughtFilter === 'study' ? 'is-active' : ''}" data-thought-filter="study">📖 공부·자료 (${study.length})</button>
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
                const isPerm = n.props.stage === '영구';
                const isTemp = n.props.kind === '생각' && !isPerm;
                const badgeCls = isPerm ? 'ob-badge--low' : (isTemp ? 'ob-badge--warning' : 'ob-badge--info');
                const badgeLbl = n.props.kind === '생각' ? (isPerm ? '✦ 영구 생각' : '🌱 임시 생각') : (n.props.kind || '자료');
                const preview = n.props.summary || (n.body || '').replace(/^#+\s.*$/gm, '').trim().slice(0, 150);
                const hasRaw = (n.body || '').includes('## 원래 메모');
                const hasAi = (n.body || '').includes('AI 확장');
                return `
                  <article class="jmos-thought-card" data-note-path="${esc(n.path)}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;">
                      <span class="ob-badge ${badgeCls}">${esc(badgeLbl)}</span>
                      <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">${esc(n.mtime || '')}</span>
                    </div>
                    <h3 style="margin:0 0 7px;font-size:15.5px;line-height:1.38;color:var(--ink-1);">${esc(n.name)}</h3>
                    <p style="font-size:12.5px;color:var(--ink-2);margin:0 0 12px;line-height:1.55;flex:1;">${esc(preview)}</p>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;padding-top:9px;border-top:1px solid var(--divider);">
                      <div style="display:flex;gap:4px;flex-wrap:wrap;">
                        ${hasRaw ? '<span class="ob-badge">RAW ✓</span>' : ''}
                        ${hasAi ? '<span class="ob-badge ob-badge--ai">AI</span>' : ''}
                        ${n.backlinks && n.backlinks.length ? `<span class="ob-badge">🔗 ${n.backlinks.length}</span>` : ''}
                      </div>
                      <div style="display:flex;gap:5px;">
                        ${isTemp && !st.isPublicReadonly ? `<button type="button" class="ob-btn ob-btn--xs ob-btn--primary" data-fm-action="promote_perm" data-fm-path="${esc(n.path)}" onclick="event.stopPropagation();">✦ 영구승격</button>` : ''}
                        <span class="ob-mono" style="font-size:11.5px;font-weight:700;color:var(--brand-bright);">열기 →</span>
                      </div>
                    </div>
                  </article>
                `;
              }).join('')}
            </div>
          ` : `<div class="muted" style="padding:36px 12px;text-align:center;font-size:13px;">검색 조건에 맞는 노트가 없습니다.</div>`}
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
    removeHomeFile,
    addQuickTodayTask,
    openOrCreateTodayDaily,
    // Thoughts actions
    setThoughtSort: (s) => { V19.thoughtSort = s; const v = V(); if (v) v.renderAll(); },
    toggleThoughtTag: (tg) => { V19.thoughtTag = (V19.thoughtTag === tg ? '' : tg); const v = V(); if (v) v.renderAll(); },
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
