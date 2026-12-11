/* =========================================================================
   J·MOS v18.0 Upgrade Suite — All 7 Roadmap Enhancements:
   #1 Cloud State Sync (.sigma-sync/jmos-state.json in Private Vault)
   #2 Ultra-Simple 1-Box AI Auto-Classifier & Multi-File Capture
   #3 QQQ · QLD · TQQQ Dynamic Positioning, Daily ₩120k DCA & 16.8y/27y Backtest
   #4 Damodaran Textbook 10-Year FCFF Table + Bull/Base/Bear 3-Scenarios
   #5 Morning 30-Second J·MOS Briefing Digest
   #6 Thought <-> Stock/Macro Bidirectional Links + Mobile Markdown Toolbar
   #7 Curated Public Research Channel (publish: true) Manager & Exporter
========================================================================= */
(function () {
  'use strict';

  const CLOUD_PATH = '.sigma-sync/jmos-state.json';
  const V18_LS = {
    portfolio: 'jmos_v18_portfolio_v1',
    dcfPro: 'jmos_v18_dcf_pro_v1',
    cloudMeta: 'jmos_v18_cloud_meta_v1',
    briefCollapsed: 'jmos_v18_brief_collapsed',
  };

  function loadLS(k, fb) {
    try {
      const r = localStorage.getItem(k);
      if (!r) return JSON.parse(JSON.stringify(fb));
      const p = JSON.parse(r);
      return p ?? JSON.parse(JSON.stringify(fb));
    } catch (_) {
      return JSON.parse(JSON.stringify(fb));
    }
  }
  function saveLS(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  }

  function V() { return window.__JMOS_VAULT__ || null; }
  function I() { return (window.JMOS && window.JMOS._internal) || null; }

  const DEFAULT_PORTFOLIO = {
    dailyIndexKrw: 12,  // 만 원 (현재 QLD 10만 + TQQQ 2만)
    dailyStockKrw: 12,  // 만 원 (개별주 별도)
    strategy: 'M2',     // M1(세금0 매수조절) | M2(투버킷 성장형★) | M3(투버킷 균형형) | M4(투버킷 철벽형)
    btPeriod: 'real_16y', // real_16y | peak_2021 | full_27y
    holdings: { QQQ: 0, QLD: 1000, TQQQ: 200, SGOV: 0, STOCKS: 1200 },
  };

  const V18 = {
    portfolio: loadLS(V18_LS.portfolio, DEFAULT_PORTFOLIO),
    dcfPro: loadLS(V18_LS.dcfPro, {}),
    cloudMeta: loadLS(V18_LS.cloudMeta, { updatedAt: '', syncedAt: '', status: 'local', dirty: false }),
    briefCollapsed: localStorage.getItem(V18_LS.briefCollapsed) === 'true',
    backtest: null,
    tqqqQuote: null,
    qqqDetail: null,
    smartFiles: [],
    smartOverride: null,
    publicPreviewPath: '',
    cloudTimer: null,
    activeDcfTab: 'base', // bull | base | bear
  };

  // Ensure nested portfolio defaults
  if (!V18.portfolio.holdings) V18.portfolio.holdings = { ...DEFAULT_PORTFOLIO.holdings };

  function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(msg) {
    const v = V();
    if (v && v.showToast) v.showToast(msg);
  }
  function fmtKrwMan(v) {
    const n = Number(v || 0);
    if (Math.abs(n) >= 10000) return `${(n / 10000).toFixed(2)}억`;
    return `${Math.round(n).toLocaleString('ko-KR')}만`;
  }

  // =========================================================================
  // #1. CLOUD STATE SYNC (.sigma-sync/jmos-state.json in Private GitHub Vault)
  // =========================================================================
  function buildCloudPayload() {
    const intr = I();
    const jst = intr ? intr.JSTATE : {};
    return {
      schema: 'jmos-cloud-state/v18',
      updatedAt: new Date().toISOString(),
      follows: jst.follows || [],
      dcfCustom: jst.dcfCustom || {},
      dcfPro: V18.dcfPro || {},
      macroVerdict: jst.macroVerdict || '',
      portfolio: V18.portfolio || DEFAULT_PORTFOLIO,
    };
  }

  function applyCloudPayload(remote) {
    const intr = I();
    if (!remote || !intr) return false;
    if (Array.isArray(remote.follows) && remote.follows.length) {
      intr.JSTATE.follows = remote.follows;
      intr.saveJsonLS(intr.LS_KEYS.follows, remote.follows);
    }
    if (remote.dcfCustom && typeof remote.dcfCustom === 'object') {
      intr.JSTATE.dcfCustom = { ...intr.JSTATE.dcfCustom, ...remote.dcfCustom };
      intr.saveJsonLS(intr.LS_KEYS.dcfCustom, intr.JSTATE.dcfCustom);
    }
    if (remote.dcfPro && typeof remote.dcfPro === 'object') {
      V18.dcfPro = { ...V18.dcfPro, ...remote.dcfPro };
      saveLS(V18_LS.dcfPro, V18.dcfPro);
    }
    if (typeof remote.macroVerdict === 'string' && remote.macroVerdict.trim()) {
      intr.JSTATE.macroVerdict = remote.macroVerdict;
      localStorage.setItem(intr.LS_KEYS.macroNote, remote.macroVerdict);
    }
    if (remote.portfolio && typeof remote.portfolio === 'object') {
      V18.portfolio = {
        ...DEFAULT_PORTFOLIO,
        ...remote.portfolio,
        holdings: { ...DEFAULT_PORTFOLIO.holdings, ...(remote.portfolio.holdings || {}) },
      };
      saveLS(V18_LS.portfolio, V18.portfolio);
    }
    V18.cloudMeta = {
      updatedAt: remote.updatedAt || new Date().toISOString(),
      syncedAt: new Date().toISOString(),
      status: 'synced',
      dirty: false,
    };
    saveLS(V18_LS.cloudMeta, V18.cloudMeta);
    return true;
  }

  async function pullCloudState() {
    const v = V();
    if (!v || !v.getState().token || !v.ghGetFileRaw) return false;
    try {
      const raw = await v.ghGetFileRaw(CLOUD_PATH);
      const remote = JSON.parse(raw);
      const localTs = V18.cloudMeta.updatedAt || '';
      const remoteTs = remote.updatedAt || '';
      if (!localTs || (remoteTs && remoteTs > localTs) || !V18.cloudMeta.dirty) {
        applyCloudPayload(remote);
        toast('☁ 클라우드 설정(팔로우·DCF·포트폴리오) 동기화 완료');
        const intr = I();
        if (intr && intr.renderLiveTickerTape) intr.renderLiveTickerTape();
        v.renderAll();
        return true;
      } else if (V18.cloudMeta.dirty) {
        await pushCloudState(true);
        return true;
      }
    } catch (_) {
      // File may not exist yet on first run — push current state if token present and dirty
      if (V18.cloudMeta.dirty) {
        await pushCloudState(true);
      }
    }
    return false;
  }

  async function pushCloudState(silent = false) {
    const v = V();
    const payload = buildCloudPayload();
    V18.cloudMeta.updatedAt = payload.updatedAt;
    if (!v || !v.getState().token || !v.ghPutFile) {
      V18.cloudMeta.dirty = true;
      V18.cloudMeta.status = 'local';
      saveLS(V18_LS.cloudMeta, V18.cloudMeta);
      return false;
    }
    try {
      V18.cloudMeta.status = 'syncing';
      await v.ghPutFile(CLOUD_PATH, JSON.stringify(payload, null, 2), 'chore(jmos): sync cloud state (follows, DCF, portfolio)');
      V18.cloudMeta.syncedAt = new Date().toISOString();
      V18.cloudMeta.status = 'synced';
      V18.cloudMeta.dirty = false;
      saveLS(V18_LS.cloudMeta, V18.cloudMeta);
      if (!silent) toast('☁ J·MOS 설정(팔로우·DCF·포트폴리오) 클라우드 저장 완료');
      return true;
    } catch (err) {
      V18.cloudMeta.dirty = true;
      V18.cloudMeta.status = 'error';
      saveLS(V18_LS.cloudMeta, V18.cloudMeta);
      if (!silent) toast(`클라우드 동기화 대기: ${err.message}`);
      return false;
    }
  }

  function scheduleCloudPush() {
    V18.cloudMeta.updatedAt = new Date().toISOString();
    V18.cloudMeta.dirty = true;
    saveLS(V18_LS.cloudMeta, V18.cloudMeta);
    clearTimeout(V18.cloudTimer);
    V18.cloudTimer = setTimeout(() => {
      const v = V();
      if (v && v.getState().token) pushCloudState(true);
    }, 2200);
  }

  async function syncCloudStateNow() {
    const v = V();
    if (!v || !v.getState().token) {
      toast('비공개 볼트 AUTH 🔒 연결 후 기기 간 자동 동기화를 사용할 수 있습니다.');
      if (v) v.openAuthModal();
      return;
    }
    if (V18.cloudMeta.dirty) {
      await pushCloudState(false);
    } else {
      const pulled = await pullCloudState();
      if (!pulled) await pushCloudState(false);
    }
    v.renderAll();
  }

  function renderCloudStatusRibbon() {
    const v = V();
    const hasTok = Boolean(v && v.getState().token);
    if (!hasTok) return '';
    const syncedTime = V18.cloudMeta.syncedAt
      ? new Date(V18.cloudMeta.syncedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
      : '';
    const statusText = V18.cloudMeta.dirty
      ? '☁ 로컬 변경사항 동기화 대기 중'
      : (syncedTime ? `☁ 기기 간 클라우드 동기화됨 (${syncedTime} · 팔로우·DCF·포트폴리오)` : '☁ 클라우드 설정 동기화 준비됨');
    return `
      <div class="jmos-cloud-strip">
        <span class="ob-mono" style="font-size:11px;color:var(--ink-2);">${statusText}</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="ob-btn ob-btn--xs" type="button" onclick="window.JMOS_V18.syncCloudStateNow()">☁ 지금 동기화</button>
          <button class="ob-btn ob-btn--xs" type="button" onclick="window.JMOS_V18.openPublicDeskModal()">🌐 공개 채널</button>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // #2. ULTRA-SIMPLE 1-BOX AI AUTO-CLASSIFIER & MULTI-FILE CAPTURE
  // =========================================================================
  const KO_TICKER_ALIASES = {
    '엔비디아': 'NVDA', '브로드컴': 'AVGO', '마이크론': 'MU', '구글': 'GOOGL', '알파벳': 'GOOGL',
    '마이크로소프트': 'MSFT', '마소': 'MSFT', '애플': 'AAPL', '아마존': 'AMZN', '메타': 'META',
    '테슬라': 'TSLA', '팔란티어': 'PLTR', '마벨': 'MRVL', '릴리': 'LLY', '일라이릴리': 'LLY',
    '오라클': 'ORCL', '넷플릭스': 'NFLX', '코인베이스': 'COIN', '소파이': 'SOFI', '비트코인': 'BTC-USD',
    '티에스엠씨': 'TSM', 'TSMC': 'TSM', 'ASML': 'ASML', 'AMD': 'AMD', 'QLD': 'QLD', 'TQQQ': 'TQQQ', 'QQQ': 'QQQ',
  };

  function analyzeCaptureContent(rawText, files = []) {
    const intr = I();
    const txt = String(rawText || '').trim();
    const fileNames = files.map((f) => f.name).join(' ');
    const combined = `${txt}\n${fileNames}`.trim();
    const lower = combined.toLowerCase();

    // 1. Extract URL
    const urlMatch = combined.match(/https?:\/\/[^\s)>"']+/i);
    const url = urlMatch ? urlMatch[0] : '';

    // 2. Detect source
    let source = '직접 메모';
    if (/seekingalpha\.com|seeking\s*alpha/i.test(combined)) source = 'Seeking Alpha';
    else if (/saveticker|세이브티커|save\s*pick/i.test(combined)) source = 'SaveTicker';
    else if (/bloomberg\.com|블룸버그/i.test(combined)) source = 'Bloomberg';
    else if (/wsj\.com|ft\.com|reuters\.com|cnbc\.com/i.test(combined)) source = 'WSJ / FT / CNBC';
    else if (/마틴센|다모다란|damodaran|marthinsen/i.test(combined)) source = '공부·도서';
    else if (/youtu\.be|youtube\.com/i.test(combined)) source = 'YouTube';
    else if (url) {
      try { source = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { source = '웹 클립'; }
    }

    // 3. Detect ticker (prefer explicit $SYM, Korean alias, followed tickers, or 560 snapshot tickers)
    let ticker = '';
    const dollarM = combined.match(/\$([A-Z]{1,5})\b/);
    if (dollarM) {
      ticker = dollarM[1];
    }
    if (!ticker) {
      for (const [ko, sym] of Object.entries(KO_TICKER_ALIASES)) {
        if (combined.includes(ko)) { ticker = sym; break; }
      }
    }
    if (!ticker && intr) {
      const followSyms = (intr.JSTATE.follows || []).map((f) => f.ticker);
      for (const sym of followSyms) {
        if (new RegExp(`\\b${sym.replace('-', '\\-')}\\b`).test(combined)) {
          ticker = sym;
          break;
        }
      }
      if (!ticker && intr.JSTATE.snapshot && Array.isArray(intr.JSTATE.snapshot.tickers)) {
        const ignore = new Set(['AI', 'US', 'UK', 'EU', 'IT', 'ON', 'ALL', 'NOW', 'NEW', 'CEO', 'CFO', 'GDP', 'CPI', 'PCE', 'FED', 'FOMC', 'ETF', 'DCF', 'WACC', 'EPS', 'PE', 'PS', 'EV', 'FCF', 'TV', 'SA', 'KR', 'USD', 'KRW']);
        const words = combined.match(/\b[A-Z]{2,5}\b/g) || [];
        const snapSet = new Set(intr.JSTATE.snapshot.tickers.map((t) => t.ticker));
        for (const w of words) {
          if (!ignore.has(w) && snapSet.has(w)) { ticker = w; break; }
        }
      }
    }

    // 4. Detect target price
    const tgtMatch = combined.match(/(?:목표가|적정가|target|pt|fair value)\s*[:=]?\s*(\$?\d+(?:\.\d+)?)/i);
    const target = tgtMatch ? (tgtMatch[1].startsWith('$') ? tgtMatch[1] : `$${tgtMatch[1]}`) : '';

    // 5. Detect sentiment / stance
    const bullWords = ['bullish', 'strong buy', 'buy', 'upgrade', 'outperform', 'beat', 'surge', 'rally', 'rate cut', 'goldilocks', 'disinflation', '강세', '호재', '매수', '상향', '저평가', '돌파', '서프라이즈', '금리 인하', '완화', '리스크온', '반등'];
    const bearWords = ['bearish', 'sell', 'strong sell', 'downgrade', 'underperform', 'miss', 'crash', 'recession', 'stagflation', 'tariff', 'rate hike', 'inflation surge', '약세', '악재', '매도', '하향', '고평가', '침체', '스태그', '관세', '금리 인상', '리스크오프', '급락', '우려'];
    let bullScore = 0;
    let bearScore = 0;
    bullWords.forEach((w) => { if (lower.includes(w)) bullScore += 1; });
    bearWords.forEach((w) => { if (lower.includes(w)) bearScore += 1; });
    const stance = bullScore > bearScore ? 'bullish' : (bearScore > bullScore ? 'bearish' : 'neutral');

    // 6. Score category (macro vs sa/stock vs task vs ref vs thought)
    const macroKws = (intr && intr.MACRO_KEYWORDS) || ['fed', 'fomc', 'cpi', 'pce', '연준', '금리', '인플레', '고용', '국채', '관세', '유가', '매크로', '경기'];
    const macroHits = macroKws.filter((kw) => lower.includes(kw)).length;
    const isTask = /(^|\n)\s*(- \[ \]|할\s*일|해야\s*함|TODO|내일까지|이번주|일정|체크하기)/i.test(txt);
    const isSA = /seekingalpha|seeking\s*alpha|strong buy|dcf|밸류에이션|실적|어닝|eps|매출|가이던스|목표가/i.test(combined);
    const isIndexTicker = ['QLD', 'TQQQ', 'QQQ', 'SPY'].includes(ticker);

    let category = 'thought';
    let folder = '0. Inbox/';
    let reason = '개인 생각·메모 → 수집함 저장 (AI 워크플로우 자동 분류 대상)';

    const hasMacroContext = Boolean(url) || /saveticker|세이브티커|bloomberg|wsj|ft\.com|cnbc|뉴스|시황|속보|발표|지표|리포트/i.test(combined);
    if (isTask && !url && macroHits === 0) {
      category = 'task';
      folder = '5. Tasks/';
      reason = '할 일·일정 키워드 감지';
    } else if (macroHits >= 3 || (macroHits >= 2 && hasMacroContext && (!ticker || isIndexTicker)) || (/saveticker|bloomberg|세이브티커/i.test(combined) && (!ticker || isIndexTicker))) {
      category = 'macro';
      folder = '10. Equity Desk/01_Macro_Desk/Clippings/';
      reason = '매크로 키워드·시황 감지 → 매크로 점수 즉시 반영';
    } else if (ticker && !isIndexTicker && (isSA || url || files.length > 0 || txt.length >= 60)) {
      category = 'sa';
      folder = '6. Resources/Stocks/Clippings/';
      reason = `${ticker} 종목 분석·클리핑 감지 → 종목 진단 탭 즉시 연결`;
    } else if (url || files.length > 0) {
      category = 'ref';
      folder = files.length ? 'Clippings/' : '0. Inbox/';
      reason = files.length ? `첨부 파일 ${files.length}건 → Clippings 업로드` : '외부 링크 감지 → 참고 자료 보관';
    }

    // 7. Derive crisp title
    const firstNonUrlLine = txt
      .split(/\r?\n/)
      .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*]\s*(\[[ xX]\]\s*)?/, '').trim())
      .find((l) => l && !/^https?:\/\//i.test(l));
    let title = firstNonUrlLine || (files[0] ? files[0].name.replace(/\.[^.]+$/, '') : '') || (url ? `${source} 클리핑` : '');
    if (title.length > 68) title = title.slice(0, 68) + '…';

    return { category, folder, reason, title, ticker, source, stance, target, url };
  }

  const CAT_META = {
    macro: { icon: '🌐', label: '매크로 뉴스' },
    sa: { icon: '📑', label: '종목·SA 클리핑' },
    thought: { icon: '💡', label: '생각 노트 (Inbox)' },
    ref: { icon: '📌', label: '참고·웹클립' },
    task: { icon: '☑', label: '할일·일정' },
  };

  function openSmartCaptureModal(presetTextOrMode) {
    const modal = document.getElementById('jmos-capture-modal');
    if (!modal) return;
    V18.smartFiles = [];
    V18.smartOverride = null;
    let initialText = '';
    if (presetTextOrMode && !['macro', 'sa', 'thought', 'ref', 'task'].includes(presetTextOrMode)) {
      initialText = String(presetTextOrMode);
    }
    // Never pre-lock category override — always let AI auto-classify dynamically unless user manually overrides!
    modal.classList.add('open');
    renderSmartCaptureBody(initialText);
  }

  function renderSmartCaptureBody(initialText = '') {
    const body = document.getElementById('jmos-capture-body');
    if (!body) return;
    const v = V();
    const hasTok = Boolean(v && v.getState().token);
    body.innerHTML = `
      <div class="jmos-smart-box">
        <textarea id="jmos-smart-text" class="textarea jmos-smart-textarea" placeholder="그냥 적거나 통째로 붙여넣으세요 — 메모, SaveTicker 매크로, Seeking Alpha 글/URL, 할 일 무엇이든 OK!&#10;저장하면 AI가 자동으로 분류(매크로·종목·생각·할일)해서 알맞은 폴더와 대시보드에 꽂아줍니다. (Ctrl+Enter 즉시 저장)">${esc(initialText)}</textarea>

        <div id="jmos-smart-dropzone" class="jmos-dropzone">
          <input type="file" id="jmos-smart-file-input" accept=".md,.txt,.png,.jpg,.jpeg,.webp,text/markdown,text/plain,image/*" multiple style="display:none;" />
          <label for="jmos-smart-file-input" class="ob-btn ob-btn--xs" style="cursor:pointer;">📎 파일 첨부 (.md · .txt · 이미지)</label>
          <span style="font-size:11.5px;color:var(--ink-3);">또는 여기에 파일을 끌어다 놓으세요 — 첨부 파일도 자동 분석·업로드됩니다</span>
        </div>
        <div id="jmos-smart-file-chips" class="jmos-file-chips"></div>

        <div id="jmos-smart-preview" class="jmos-ai-preview"></div>

        <details class="jmos-smart-override">
          <summary>⚙ 분류 직접 수정 (평소엔 건드릴 필요 없음)</summary>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;margin-top:8px;">
            <select id="jmos-ov-cat" class="input" style="font-size:12px;" onchange="window.JMOS_V18.updateSmartOverride()">
              <option value="">🤖 AI 자동 선택</option>
              <option value="macro">🌐 매크로 뉴스</option>
              <option value="sa">📑 종목·SA 클리핑</option>
              <option value="thought">💡 생각 노트</option>
              <option value="ref">📌 참고·웹클립</option>
              <option value="task">☑ 할일·일정</option>
            </select>
            <input id="jmos-ov-ticker" class="input ob-mono" style="font-size:12px;" placeholder="티커 (자동감지)" oninput="window.JMOS_V18.updateSmartOverride()" />
            <select id="jmos-ov-stance" class="input" style="font-size:12px;" onchange="window.JMOS_V18.updateSmartOverride()">
              <option value="">감성 자동</option>
              <option value="bullish">▲ 강세 / 리스크온</option>
              <option value="neutral">◆ 중립</option>
              <option value="bearish">▼ 약세 / 리스크오프</option>
            </select>
          </div>
        </details>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:12px;flex-wrap:wrap;">
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--ink-2);cursor:pointer;">
            <input type="checkbox" id="jmos-smart-dispatch-ai" ${hasTok ? '' : 'disabled'} />
            <span>⚡ 저장 후 볼트 AI 분류 워크플로우(<code class="ob-mono">sigma-inbox-sync</code>) 실행</span>
          </label>
          <button type="button" class="ob-btn ob-btn--primary" id="btn-jmos-smart-save" onclick="window.JMOS_V18.submitSmartCapture()">✨ 저장 + AI 자동 분류 →</button>
        </div>
      </div>
    `;

    const ta = document.getElementById('jmos-smart-text');
    const fi = document.getElementById('jmos-smart-file-input');
    const dz = document.getElementById('jmos-smart-dropzone');
    if (V18.smartOverride && V18.smartOverride.category) {
      const ov = document.getElementById('jmos-ov-cat');
      if (ov) ov.value = V18.smartOverride.category;
    }

    ta?.addEventListener('input', refreshSmartPreview);
    ta?.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        submitSmartCapture();
      }
    });
    fi?.addEventListener('change', (e) => {
      addSmartFiles(Array.from(e.target.files || []));
      fi.value = '';
    });
    if (dz) {
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('is-drag'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('is-drag'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('is-drag');
        addSmartFiles(Array.from(e.dataTransfer?.files || []));
      });
    }
    refreshSmartPreview();
    setTimeout(() => ta?.focus(), 20);
  }

  function addSmartFiles(fileList) {
    fileList.forEach((f) => {
      if (!V18.smartFiles.some((x) => x.name === f.name && x.size === f.size)) {
        V18.smartFiles.push(f);
      }
    });
    renderSmartFileChips();
    refreshSmartPreview();
  }

  function removeSmartFile(idx) {
    V18.smartFiles.splice(idx, 1);
    renderSmartFileChips();
    refreshSmartPreview();
  }

  function renderSmartFileChips() {
    const el = document.getElementById('jmos-smart-file-chips');
    if (!el) return;
    if (!V18.smartFiles.length) { el.innerHTML = ''; return; }
    el.innerHTML = V18.smartFiles.map((f, idx) => `
      <span class="ob-badge" style="display:inline-flex;align-items:center;gap:5px;">
        📄 ${esc(f.name)} (${Math.max(1, Math.round(f.size / 1024))}KB)
        <button type="button" style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0 2px;" onclick="window.JMOS_V18.removeSmartFile(${idx})">✕</button>
      </span>
    `).join('');
  }

  function resolveCaptureClassification(rawText, files = [], override = {}) {
    const txt = String(rawText || '');
    const auto = analyzeCaptureContent(txt, files);
    const ovCat = (override && override.category) || '';
    const ovTk = String((override && override.ticker) || '').trim().toUpperCase();
    const ovSt = (override && override.stance) || '';
    if (ovCat) {
      auto.category = ovCat;
      if (ovCat === 'macro') auto.folder = '10. Equity Desk/01_Macro_Desk/Clippings/';
      else if (ovCat === 'sa') auto.folder = '6. Resources/Stocks/Clippings/';
      else if (ovCat === 'task') auto.folder = '5. Tasks/';
      else auto.folder = '0. Inbox/';
    }
    if (ovTk) auto.ticker = ovTk;
    if (ovSt) auto.stance = ovSt;
    return { txt, info: auto };
  }

  function getMergedAnalysis() {
    const txt = document.getElementById('jmos-smart-text')?.value || '';
    const override = {
      category: document.getElementById('jmos-ov-cat')?.value || (V18.smartOverride && V18.smartOverride.category) || '',
      ticker: document.getElementById('jmos-ov-ticker')?.value || '',
      stance: document.getElementById('jmos-ov-stance')?.value || '',
    };
    return resolveCaptureClassification(txt, V18.smartFiles, override);
  }

  function refreshSmartPreview() {
    const box = document.getElementById('jmos-smart-preview');
    if (!box) return;
    const { txt, info } = getMergedAnalysis();
    if (!txt.trim() && !V18.smartFiles.length) {
      box.innerHTML = `<span style="color:var(--ink-3);font-size:11.5px;">🤖 글이나 URL을 붙여넣거나 파일을 넣으면 <strong>AI 자동 분류 결과</strong>가 여기에 실시간 표시됩니다.</span>`;
      return;
    }
    const meta = CAT_META[info.category] || CAT_META.thought;
    const stLabel = info.stance === 'bullish' ? '▲ 강세/리스크온' : (info.stance === 'bearish' ? '▼ 약세/리스크오프' : '◆ 중립');
    box.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span class="ob-badge ob-badge--ai">🤖 AI 자동분류</span>
        <strong style="font-size:12.5px;color:var(--ink-1);">${meta.icon} ${meta.label}</strong>
        ${info.ticker ? `<span class="ob-badge ob-mono">${esc(info.ticker)}</span>` : ''}
        ${info.category === 'macro' || info.category === 'sa' ? `<span class="jmos-sent-tag ${info.stance}">${stLabel}</span>` : ''}
        ${info.target ? `<span class="ob-badge ob-mono">목표 ${esc(info.target)}</span>` : ''}
        <span class="ob-badge">${esc(info.source)}</span>
        <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">→ ${esc(info.folder)}</span>
      </div>
      <div style="font-size:11px;color:var(--ink-3);margin-top:4px;">${esc(info.reason)}</div>
    `;
  }

  async function executeSmartCapture({ rawText = '', files = [], override = {}, dispatchWorkflow = false } = {}) {
    const intr = I();
    const v = V();
    if (!intr || !v) return { ok: false };
    const { txt, info } = resolveCaptureClassification(rawText, files, override);
    const cleanTxt = txt.trim();
    if (!cleanTxt && !files.length) {
      return { ok: false, empty: true };
    }

    const uploadedLinks = [];
    let combinedFileText = '';
    for (const file of files) {
      try {
        const buf = await file.arrayBuffer();
        const rawBytes = new Uint8Array(buf);
        const isImg = /^image\//i.test(file.type) || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
        const relPath = isImg ? `Clippings/Assets/${intr.todayStr()}_${file.name}` : `Clippings/${file.name}`;
        if (!isImg) {
          const decoded = new TextDecoder().decode(rawBytes);
          combinedFileText += `\n\n${decoded.slice(0, 1200)}`;
          if (v.getState().mode !== 'locked') v.upsertNoteInMemory(relPath, decoded, false);
        }
        if (v.getState().token && v.ghPutFileBase64 && v.bytesToB64) {
          await v.ghPutFileBase64(relPath, v.bytesToB64(rawBytes), `feat(clippings): upload ${file.name} via J·MOS Smart Inbox`);
        }
        uploadedLinks.push(isImg ? `![[${file.name}]]` : `[[${file.name.replace(/\.md$/i, '')}]]`);
      } catch (err) {
        toast(`파일 업로드 오류(${file.name}): ${err.message}`);
      }
    }

    let finalInfo = info;
    if (!cleanTxt && combinedFileText.trim()) {
      finalInfo = resolveCaptureClassification(combinedFileText, files, override).info;
    }

    const bodyWithFiles = [cleanTxt, uploadedLinks.length ? `\n\n### 첨부 파일\n${uploadedLinks.map((l) => `- ${l}`).join('\n')}` : ''].filter(Boolean).join('');

    if (finalInfo.category === 'macro') {
      await intr.saveMacroClipRecord({
        title: finalInfo.title || '매크로 클리핑',
        source: finalInfo.source,
        stance: finalInfo.stance,
        summary: bodyWithFiles || combinedFileText.slice(0, 400),
        url: finalInfo.url,
      });
    } else if (finalInfo.category === 'sa') {
      const saStance = finalInfo.stance === 'bullish' ? 'Bullish' : (finalInfo.stance === 'bearish' ? 'Bearish' : 'Neutral');
      await intr.saveSaClipRecord({
        ticker: finalInfo.ticker || intr.JSTATE.activeTicker || 'NVDA',
        title: finalInfo.title || `${finalInfo.ticker || '종목'} 분석 클리핑`,
        source: finalInfo.source || 'Seeking Alpha',
        stance: saStance,
        target: finalInfo.target,
        summary: bodyWithFiles || combinedFileText.slice(0, 400),
        url: finalInfo.url,
      });
    } else if (cleanTxt || uploadedLinks.length) {
      const kind = finalInfo.category === 'task' ? 'task' : (finalInfo.category === 'ref' ? 'reference' : 'inbox');
      const relPath = kind === 'task'
        ? `5. Tasks/${intr.todayStr()}_${intr.sanitizeFilename(finalInfo.title || '할일')}.md`
        : `0. Inbox/${intr.todayStr()}_${intr.sanitizeFilename(finalInfo.title || '빠른메모')}.md`;
      const md = v.serializeFrontmatterJS({
        entity: kind === 'task' ? '할일' : '자료',
        kind: kind === 'task' ? '할일' : (kind === 'reference' ? '참고' : '생각'),
        do_date: kind === 'task' ? intr.todayStr() : undefined,
        ai_auto_category: finalInfo.category,
        needs_ai_triage: true,
        ticker: finalInfo.ticker || '',
        source: finalInfo.source || 'J·MOS 초간단 수집함',
        url: finalInfo.url || '',
        captured: intr.todayStr(),
        publish: false,
      }, `## 원래 메모\n${bodyWithFiles || combinedFileText.slice(0, 800)}\n`);
      await intr.commitNoteToVaultOrQueue(relPath, md, `feat(inbox): smart capture ${finalInfo.title} via J·MOS`);
    }

    if (dispatchWorkflow && v.getState().token && v.ghTriggerWorkflow) {
      try {
        await v.ghTriggerWorkflow('sigma-inbox-sync.yml', { apply: true });
        toast('⚡ 볼트 AI 자동 분류 워크플로우(sigma-inbox-sync) 실행 요청됨!');
      } catch (_) {}
    }
    return { ok: true, info: finalInfo };
  }

  async function submitSmartCapture() {
    const v = V();
    if (!v) return;
    const rawText = document.getElementById('jmos-smart-text')?.value || '';
    const files = [...V18.smartFiles];
    const override = {
      category: document.getElementById('jmos-ov-cat')?.value || (V18.smartOverride && V18.smartOverride.category) || '',
      ticker: document.getElementById('jmos-ov-ticker')?.value || '',
      stance: document.getElementById('jmos-ov-stance')?.value || '',
    };
    const wantDispatch = Boolean(document.getElementById('jmos-smart-dispatch-ai')?.checked);
    const res = await executeSmartCapture({ rawText, files, override, dispatchWorkflow: wantDispatch });
    if (res.empty) {
      toast('내용을 입력하거나 파일을 첨부해 주세요.');
      return;
    }
    document.getElementById('jmos-capture-modal')?.classList.remove('open');

    V18.smartFiles = [];
    v.renderAll();
  }

  // =========================================================================
  // #3. QQQ · QLD · TQQQ DYNAMIC POSITIONING, DAILY ₩120k DCA & BACKTEST DESK
  // =========================================================================
  async function ensureV18Data() {
    const intr = I();
    if (!intr) return;
    const tasks = [];
    if (!V18.backtest) {
      tasks.push(intr.fetchJsonSafe('./data/jmos-backtest.json', 6000).then((d) => { if (d) V18.backtest = d; }));
    }
    if (!V18.tqqqQuote) {
      tasks.push(intr.fetchJsonSafe(`${intr.WORKER_BASE}/api/quote?ticker=TQQQ`, 5500).then((d) => { if (d && d.ok) V18.tqqqQuote = d; }));
    }
    if (!V18.qqqDetail) {
      tasks.push(intr.fetchJsonSafe(`${intr.DATA_BASE}/tickers/QQQ.json`, 5500).then((d) => { if (d) V18.qqqDetail = d; }));
    }
    if (tasks.length) {
      await Promise.all(tasks);
      const v = V();
      if (v && (v.getState().activeTab === 'invest' || v.getState().activeTab === 'macro')) v.renderAll();
    }
  }

  function computeLiveIndexSignal(macro, guard) {
    const intr = I();
    const btLatest = (V18.backtest && V18.backtest.latest) || {};
    const snapMap = intr ? intr.getSnapMap() : {};
    const qqqSnap = snapMap.QQQ || null;
    const qqqBars = (V18.qqqDetail && Array.isArray(V18.qqqDetail.daily_1y)) ? V18.qqqDetail.daily_1y : [];

    // Compute live QQQ, SMA200, ATH/52w DD (prefer live QQQ bars if >=200 bars, else verified backtest anchor)
    let qqqPx = Number((qqqSnap && qqqSnap.price) || btLatest.qqq || 0);
    let sma200 = Number(btLatest.sma200 || 0);
    let ddPct = Number(btLatest.dd_pct ?? 0);
    if (qqqBars.length >= 200) {
      const closes = qqqBars.map((b) => Number(b.c ?? b.close)).filter((x) => x > 0);
      if (closes.length >= 200) {
        const last200 = closes.slice(-200);
        sma200 = last200.reduce((a, b) => a + b, 0) / 200;
        const hi = Math.max(...closes, qqqPx);
        if (!qqqPx) qqqPx = closes[closes.length - 1];
        ddPct = hi > 0 ? ((qqqPx / hi) - 1) * 100 : ddPct;
      }
    }
    const gapPct = sma200 > 0 && qqqPx > 0 ? ((qqqPx / sma200) - 1) * 100 : Number(btLatest.sma200_gap_pct || 0);
    const vix = guard && guard.vix != null ? Number(guard.vix) : Number(btLatest.vix || 20);
    const above200 = gapPct >= -2.0;
    const reclaimBoost = Boolean(btLatest.reclaim_boost);
    const reclaimTarget = sma200 > 0 ? sma200 * 1.02 : null;

    // Classify exact 5-phase regime
    let phaseId = 'P1_BULL';
    let phaseBadge = '🟢 평온 상승 추세';
    let phaseCls = 'lock';
    let phaseNote = '200일선 위 안정 상승 구간 — QLD 코어 + TQQQ 위성으로 복리 극대화.';

    if (!above200) {
      if (ddPct <= -30) {
        phaseId = 'P5_PANIC_FLOOR';
        phaseBadge = '🟣 극단 공포 바닥권 (DD ≤ -30%)';
        phaseCls = 'lock';
        phaseNote = '보유 자산은 200일선 방어를 유지해 닷컴형 2차 폭락을 막고, 매일 들어오는 신규 12만 원만 저가 분할 매집!';
      } else if (ddPct <= -20) {
        phaseId = 'P4_DEEP_BEAR';
        phaseBadge = '🟠 본격 하락장 (-20% ~ -30%)';
        phaseCls = 'watch';
        phaseNote = '200일선 아래 심화 조정 — 보유 자산 방어 유지, 신규 매수만 QQQ·QLD 반반 분할 적립.';
      } else {
        phaseId = 'P3_TREND_BREAK';
        phaseBadge = '🟡 200일선 이탈 방어 구간 (추세 이탈 초입)';
        phaseCls = 'watch';
        phaseNote = `QQQ가 200일선(${sma200 ? '$' + sma200.toFixed(2) : '—'}) 아래로 이탈했습니다. 떨어지는 칼날 구간에서 레버리지 변동성 끌림을 차단하고, ${reclaimTarget ? '$' + reclaimTarget.toFixed(2) : '200일선+2%'} 재돌파 시 6개월 가속으로 복귀합니다.`;
      }
    } else if (reclaimBoost) {
      phaseId = 'P5_RECLAIM_BOOST';
      phaseBadge = '🚀 하락장 극복 · 200일선 재돌파 6개월 가속!';
      phaseCls = 'lock';
      phaseNote = '하락장을 끝내고 200일선+2%를 회복한 최강 수익 구간 — QLD 50% + TQQQ 50% (2.5배) 가속!';
    } else if (ddPct <= -8 || vix >= 22) {
      phaseId = 'P2_BULL_PULLBACK';
      phaseBadge = '🔵 상승 추세 내 건전 눌림목';
      phaseCls = 'cruise';
      phaseNote = '200일선 위 장기 상승 추세는 살아있고 단기 눌림/변동성 확대 — 신규 매일모으기 TQQQ 비중 소폭 확대 유리.';
    }

    // Strategy allocations: { dca: [QQQ, QLD, TQQQ, SGOV], stock: [QQQ, QLD, TQQQ, SGOV] | null }
    const strat = V18.portfolio.strategy || 'M2';
    let dcaW = [0, 10 / 12, 2 / 12, 0];
    let stockW = null;

    if (strat === 'M1') {
      // 세금 0원 · 매일모으기 배분만 조절 (기존 보유 홀드)
      if (phaseId === 'P5_PANIC_FLOOR') dcaW = [0, 2 / 12, 10 / 12, 0];
      else if (phaseId === 'P4_DEEP_BEAR') dcaW = [0, 6 / 12, 6 / 12, 0];
      else if (phaseId === 'P3_TREND_BREAK') dcaW = [8 / 12, 4 / 12, 0, 0];
      else if (phaseId === 'P2_BULL_PULLBACK' || phaseId === 'P5_RECLAIM_BOOST') dcaW = [0, 9 / 12, 3 / 12, 0];
      else dcaW = [3 / 12, 8 / 12, 1 / 12, 0];
      stockW = null;
    } else {
      // Two-Bucket (M2 성장형★ / M3 균형형 / M4 철벽형)
      if (phaseId === 'P5_PANIC_FLOOR') dcaW = [2 / 12, 6 / 12, 4 / 12, 0];
      else if (phaseId === 'P4_DEEP_BEAR') dcaW = [6 / 12, 6 / 12, 0, 0];
      else if (phaseId === 'P3_TREND_BREAK') dcaW = [8 / 12, 0, 0, 4 / 12];
      else if (phaseId === 'P5_RECLAIM_BOOST') dcaW = [0, 6 / 12, 6 / 12, 0];
      else if (phaseId === 'P2_BULL_PULLBACK') dcaW = [0, 8 / 12, 4 / 12, 0];
      else dcaW = [2 / 12, 8 / 12, 2 / 12, 0];

      if (!above200) {
        if (strat === 'M2') stockW = [0.80, 0, 0, 0.20];
        else if (strat === 'M3') stockW = [0.50, 0, 0, 0.50];
        else stockW = [0, 0, 0, 1.0];
      } else if (reclaimBoost) {
        stockW = [0, 0.50, 0.50, 0];
      } else {
        stockW = [0, 10 / 12, 2 / 12, 0];
      }
    }

    const effLev = (w) => (w[0] * 1 + w[1] * 2 + w[2] * 3);
    return {
      qqqPx, sma200, gapPct, ddPct, vix, above200, reclaimBoost, reclaimTarget,
      phaseId, phaseBadge, phaseCls, phaseNote, strat, dcaW, stockW,
      dcaLev: effLev(dcaW),
      stockLev: stockW ? effLev(stockW) : null,
    };
  }

  function buildBacktestCurveSvg() {
    const bt = V18.backtest;
    if (!bt || !bt.quarterly_curves_16y) {
      return '<div class="muted ob-mono" style="padding:28px;text-align:center;font-size:12px;">16.8년 백테스트 데이터 로딩 중...</div>';
    }
    const { dates, series } = bt.quarterly_curves_16y;
    const lines = [
      { key: 'M1_DCA', label: 'M1 매수조절 (37.0%/y)', color: '#C084FC', width: 2.2 },
      { key: 'USER', label: '현재 QLD10+TQQQ2 (32.3%/y · MDD -70%)', color: '#F59E0B', width: 1.8, dash: '4 3' },
      { key: 'M2_GROWTH', label: 'M2 투버킷 성장형★ (29.2%/y · MDD -45%)', color: '#34D399', width: 2.6 },
      { key: 'M3_BALANCED', label: 'M3 투버킷 균형형 (27.5%/y · MDD -44%)', color: '#38BDF8', width: 1.9 },
      { key: 'QQQ', label: 'QQQ 1x 기준 (18.5%/y · MDD -35%)', color: '#94A3B8', width: 1.5, dash: '2 3' },
    ];
    // Log scale (base 10) for 16.8-year compounding readability!
    const allVals = lines.flatMap((l) => (series[l.key] || [])).filter((v) => v > 0);
    const minL = Math.log10(Math.min(...allVals, 0.8));
    const maxL = Math.log10(Math.max(...allVals, 10) * 1.15);
    const W = 680, H = 225, pL = 44, pR = 16, pT = 16, pB = 26;
    const xOf = (i) => pL + (i / Math.max(1, dates.length - 1)) * (W - pL - pR);
    const yOf = (v) => pT + ((maxL - Math.log10(Math.max(0.1, v))) / Math.max(0.2, maxL - minL)) * (H - pT - pB);
    const gridTicks = [1, 5, 20, 100];

    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="QQQ QLD TQQQ 16.8년 백테스트 로그 수익곡선">
        ${gridTicks.filter((g) => Math.log10(g) >= minL && Math.log10(g) <= maxL).map((g) => `
          <line x1="${pL}" y1="${yOf(g).toFixed(1)}" x2="${W - pR}" y2="${yOf(g).toFixed(1)}" stroke="rgba(148,163,184,0.16)" stroke-dasharray="2 4" />
          <text x="${pL - 6}" y="${(yOf(g) + 3.5).toFixed(1)}" text-anchor="end" fill="var(--ink-3)" font-size="9.5" font-family="var(--font-mono)">${g}x</text>
        `).join('')}
        ${lines.map((l) => {
          const arr = series[l.key] || [];
          if (!arr.length) return '';
          const d = arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
          return `<path d="${d}" fill="none" stroke="${l.color}" stroke-width="${l.width}" ${l.dash ? `stroke-dasharray="${l.dash}"` : ''} stroke-linecap="round" stroke-linejoin="round" />`;
        }).join('')}
        ${[0, Math.floor(dates.length * 0.25), Math.floor(dates.length * 0.5), Math.floor(dates.length * 0.75), dates.length - 1].map((idx) => `
          <text x="${xOf(idx).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="var(--ink-3)" font-size="9.5" font-family="var(--font-mono)">${esc((dates[idx] || '').slice(0, 4))}</text>
        `).join('')}
      </svg>
      <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:8px;font-size:11px;color:var(--ink-2);">
        ${lines.map((l) => `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:12px;height:3px;background:${l.color};display:inline-block;border-radius:2px;"></span>${esc(l.label)}</span>`).join('')}
      </div>
    `;
  }

  function renderIndexPositioningDesk(macro, guard) {
    ensureV18Data();
    const sig = computeLiveIndexSignal(macro, guard);
    const pf = V18.portfolio;
    const daily = Math.max(1, Number(pf.dailyIndexKrw || 12));
    const names = ['QQQ (1x)', 'QLD (2x)', 'TQQQ (3x)', 'SGOV (현금)'];
    const codes = ['QQQ', 'QLD', 'TQQQ', 'SGOV'];
    const colors = ['#38BDF8', '#A855F7', '#F472B6', '#34D399'];

    const dcaAmts = sig.dcaW.map((w) => Number((daily * w).toFixed(1)));
    const h = pf.holdings || DEFAULT_PORTFOLIO.holdings;
    const totalIdx = Number(h.QQQ || 0) + Number(h.QLD || 0) + Number(h.TQQQ || 0) + Number(h.SGOV || 0);
    const curW = totalIdx > 0
      ? [Number(h.QQQ || 0) / totalIdx, Number(h.QLD || 0) / totalIdx, Number(h.TQQQ || 0) / totalIdx, Number(h.SGOV || 0) / totalIdx]
      : [0, 10 / 12, 2 / 12, 0];
    const curLev = curW[0] * 1 + curW[1] * 2 + curW[2] * 3;
    const targetRebalAmts = sig.stockW && totalIdx > 0
      ? sig.stockW.map((w, idx) => Math.round(totalIdx * w - Number(h[codes[idx]] || 0)))
      : null;

    // Backtest comparison table rows
    const bt = V18.backtest;
    const btPer = pf.btPeriod || 'real_16y';
    const btBucket = bt ? (bt[btPer] || bt.real_16y) : null;
    const rowOrder = [
      'B0. QQQ 100% 고정 (1.0x)',
      'B1. 현재방식: QLD10+TQQQ2 고정 (2.17x)',
      'M1. [세금0·매수만조절] J·MOS 낙폭·200선',
      'M2. [투버킷·성장형] 200선(QQQ80/현금20)+재돌파가속',
      'M3. [투버킷·균형형★] 200선(QQQ50/현금50)+재돌파가속',
      'M4. [투버킷·철벽형] 200선(현금100%)+재돌파가속',
    ];

    const stratBtns = [
      ['M1', 'M1 세금0·매수조절'],
      ['M2', 'M2 투버킷 성장형 ★'],
      ['M3', 'M3 투버킷 균형형'],
      ['M4', 'M4 투버킷 철벽형'],
    ];

    return `
      <section class="ob-card ob-card--elevated" style="margin-top:16px;margin-bottom:0;" id="jmos-index-desk">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">QQQ · QLD · TQQQ QUANT POSITIONING &amp; ₩120K DAILY DCA ENGINE (16.8Y BACKTESTED)</div>
            <div style="font-size:16px;font-weight:800;margin-top:2px;">⚖ 지수 레버리지 포지셔닝 · 매일모으기(${daily}만 원) · 리밸런싱 계산기</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <span class="sig-badge ${sig.phaseCls}">${esc(sig.phaseBadge)}</span>
          </div>
        </div>
        <div class="ob-card__body">
          <!-- Strategy Selector + Live QQQ 200SMA Anchor Strip -->
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
            <div class="seg-group" style="flex-wrap:wrap;">
              ${stratBtns.map(([id, lbl]) => `<button type="button" class="seg-btn ${pf.strategy === id ? 'active' : ''}" onclick="window.JMOS_V18.setIndexStrategy('${id}')">${lbl}</button>`).join('')}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <span class="ob-badge ob-mono">QQQ ${sig.qqqPx ? '$' + sig.qqqPx.toFixed(2) : '—'}</span>
              <span class="ob-badge ob-mono">200일선 ${sig.sma200 ? '$' + sig.sma200.toFixed(2) : '—'} (${sig.gapPct >= 0 ? '+' : ''}${sig.gapPct.toFixed(1)}%)</span>
              <span class="ob-badge ob-mono">고점대비 ${sig.ddPct.toFixed(1)}%</span>
              ${V18.tqqqQuote ? `<span class="ob-badge ob-mono">TQQQ $${Number(V18.tqqqQuote.price).toFixed(2)}</span>` : ''}
            </div>
          </div>

          <div class="jmos-study-note" style="margin-bottom:14px;">
            <div style="font-size:12.5px;line-height:1.58;color:var(--ink-1);">${esc(sig.phaseNote)}</div>
          </div>

          <!-- Grid: Left Today's Daily DCA Split + Right Actual Portfolio Rebalancer -->
          <div class="grid-2" style="align-items:start;">
            <!-- Left: Daily DCA Split -->
            <div class="jmos-subpanel">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
                <span class="jmos-kicker">오늘 매일모으기 지수 배분 (실효 ${sig.dcaLev.toFixed(2)}x)</span>
                <label style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--ink-2);">
                  일일 지수매수:
                  <input id="jmos-pf-daily" type="number" min="1" max="500" step="1" value="${daily}" class="input ob-mono" style="width:66px;padding:3px 6px;font-size:12px;" onchange="window.JMOS_V18.updatePortfolioInputs()" /> 만원
                </label>
              </div>
              <!-- Stacked Ratio Bar -->
              <div style="display:flex;height:14px;border-radius:999px;overflow:hidden;border:1px solid var(--border);margin-bottom:10px;">
                ${sig.dcaW.map((w, i) => w > 0.005 ? `<div style="width:${(w * 100).toFixed(1)}%;background:${colors[i]};" title="${names[i]} ${(w * 100).toFixed(0)}%"></div>` : '').join('')}
              </div>
              <div class="jmos-dca-grid">
                ${codes.map((c, i) => `
                  <div class="jmos-kv" style="border-color:${dcaAmts[i] > 0 ? colors[i] + '66' : 'var(--border)'};">
                    <span class="k" style="color:${colors[i]};font-weight:700;">${names[i]}</span>
                    <strong class="ob-mono" style="font-size:16px;">${dcaAmts[i]}만 원</strong>
                    <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">${(sig.dcaW[i] * 100).toFixed(0)}%</span>
                  </div>
                `).join('')}
              </div>
              <div class="ob-mono" style="font-size:11px;color:var(--ink-3);margin-top:8px;">
                참고: 현재 고정 방식(QLD 10만 + TQQQ 2만 = 2.17x) · 개별주 ${pf.dailyStockKrw || 12}만 원은 별도 유지
              </div>
            </div>

            <!-- Right: Actual Portfolio & Rebalancing Calculator -->
            <div class="jmos-subpanel">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
                <span class="jmos-kicker">내 실제 지수 보유액 &amp; 리밸런싱 계산기 (만 원)</span>
                <span class="ob-mono" style="font-size:11px;color:var(--brand-bright);">총 ${fmtKrwMan(totalIdx)} · 현재 ${curLev.toFixed(2)}x${sig.stockLev != null ? ` → 목표 ${sig.stockLev.toFixed(2)}x` : ' (홀드)'}</span>
              </div>
              <div class="jmos-pf-inputs">
                ${codes.map((c, i) => `
                  <label class="jmos-pf-inp-cell">
                    <span style="font-size:10.5px;color:${colors[i]};font-weight:700;">${c}</span>
                    <input id="jmos-h-${c}" type="number" min="0" step="10" value="${Number(h[c] || 0)}" class="input ob-mono" style="font-size:12px;padding:4px 7px;" onchange="window.JMOS_V18.updatePortfolioInputs()" />
                  </label>
                `).join('')}
              </div>
              <div style="margin-top:10px;padding-top:9px;border-top:1px solid var(--divider);">
                ${sig.strat === 'M1' ? `
                  <div style="font-size:12px;color:var(--up);line-height:1.5;">
                    ✓ <strong>M1 (세금 0원 · 매수만 조절)</strong> 선택 중 — 기존 보유 자산은 매도하지 않고, 좌측 <strong>오늘 매일모으기 ${daily}만 원 배분</strong>만 바꿔 적용합니다.
                  </div>
                ` : (targetRebalAmts ? `
                  <div class="jmos-kicker" style="margin-bottom:6px;">${sig.strat} 목표 비중 전환 시 리밸런싱 규모 (연 ~2.2회)</div>
                  <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;">
                    ${codes.map((c, i) => {
                      const d = targetRebalAmts[i];
                      const cls = d > 10 ? 'up-txt' : (d < -10 ? 'down-txt' : '');
                      const act = d > 10 ? `+${fmtKrwMan(d)} 매수` : (d < -10 ? `${fmtKrwMan(d)} 매도` : '유지');
                      return `<div class="ob-mono" style="font-size:11.5px;padding:5px 8px;border-radius:8px;background:var(--glass-card);display:flex;justify-content:space-between;">
                        <span>${c} (${(sig.stockW[i] * 100).toFixed(0)}%)</span>
                        <strong class="${cls}">${act}</strong>
                      </div>`;
                    }).join('')}
                  </div>
                ` : '<div class="muted" style="font-size:12px;">보유 금액을 입력하면 리밸런싱 규모가 자동 계산됩니다.</div>')}
              </div>
            </div>
          </div>

          <!-- Verified 16.8y / 2021 Peak / 27y Dot-Com Backtest Visualization -->
          <details class="jmos-bt-details" open style="margin-top:14px;">
            <summary style="cursor:pointer;font-weight:700;font-size:13px;color:var(--ink-1);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
              <span>📊 과거 실데이터 백테스트 검증 (2010~2026 16.8년 · 2022 폭락 · 2000 닷컴포함 27년)</span>
              <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">T-1 종가 신호 · 편도 0.15% 비용 · 미래참조 0%</span>
            </summary>
            <div style="margin-top:12px;">
              <div class="jmos-subpanel" style="margin-bottom:10px;">
                <div class="jmos-kicker" style="margin-bottom:6px;">16.8년 실ETF 누적 수익률 비교 (로그 스케일 · 2010-02 ~ 2026-12)</div>
                ${buildBacktestCurveSvg()}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
                <span class="jmos-kicker">전략별 정량 성과표 (매일모으기 12만 원 기준)</span>
                <div class="seg-group">
                  <button type="button" class="seg-btn ${btPer === 'real_16y' ? 'active' : ''}" onclick="window.JMOS_V18.setBtPeriod('real_16y')">16.8년 실ETF</button>
                  <button type="button" class="seg-btn ${btPer === 'peak_2021' ? 'active' : ''}" onclick="window.JMOS_V18.setBtPeriod('peak_2021')">2021고점·2022폭락</button>
                  <button type="button" class="seg-btn ${btPer === 'full_27y' ? 'active' : ''}" onclick="window.JMOS_V18.setBtPeriod('full_27y')">27년 닷컴포함</button>
                </div>
              </div>
              ${btBucket ? `
                <div class="table-wrap">
                  <table class="ob-table ob-table--striped jmos-bt-table" style="font-size:12px;">
                    <thead>
                      <tr><th>전략</th><th>최종자산</th><th>CAGR</th><th>TWR MDD</th><th>계좌MDD</th><th>회복일</th><th>Sharpe</th><th>Calmar</th><th>리밸/년</th></tr>
                    </thead>
                    <tbody>
                      ${rowOrder.map((k) => {
                        const r = btBucket[k];
                        if (!r) return '';
                        const isHi = k.includes('M2.') || k.includes('M1.');
                        return `<tr style="${isHi ? 'background:rgba(124,58,237,0.10);' : ''}">
                          <td style="font-weight:${isHi ? '700' : '500'};">${esc(k)}</td>
                          <td class="ob-mono"><strong>${(r.final_krw / 1e8).toFixed(2)}억</strong> (${r.multiple.toFixed(1)}x)</td>
                          <td class="ob-mono ${r.cagr_pct >= 20 ? 'up-txt' : ''}">${r.cagr_pct.toFixed(1)}%</td>
                          <td class="ob-mono ${r.twr_mdd_pct <= -65 ? 'down-txt' : ''}">${r.twr_mdd_pct.toFixed(1)}%</td>
                          <td class="ob-mono">${r.acct_mdd_pct.toFixed(1)}%</td>
                          <td class="ob-mono">${r.max_uw_days}일</td>
                          <td class="ob-mono">${r.sharpe.toFixed(2)}</td>
                          <td class="ob-mono"><strong>${r.calmar.toFixed(2)}</strong></td>
                          <td class="ob-mono">${r.rebal_per_yr.toFixed(1)}회</td>
                        </tr>`;
                      }).join('')}
                    </tbody>
                  </table>
                </div>
              ` : ''}
            </div>
          </details>
        </div>
      </section>
    `;
  }

  function setIndexStrategy(s) {
    V18.portfolio.strategy = s;
    saveLS(V18_LS.portfolio, V18.portfolio);
    scheduleCloudPush();
    const v = V(); if (v) v.renderAll();
  }

  function setBtPeriod(p) {
    V18.portfolio.btPeriod = p;
    saveLS(V18_LS.portfolio, V18.portfolio);
    const v = V(); if (v) v.renderAll();
  }

  function updatePortfolioInputs() {
    const d = Number(document.getElementById('jmos-pf-daily')?.value || 12);
    V18.portfolio.dailyIndexKrw = Math.max(1, d);
    ['QQQ', 'QLD', 'TQQQ', 'SGOV'].forEach((c) => {
      const el = document.getElementById(`jmos-h-${c}`);
      if (el) V18.portfolio.holdings[c] = Math.max(0, Number(el.value || 0));
    });
    saveLS(V18_LS.portfolio, V18.portfolio);
    scheduleCloudPush();
    const v = V(); if (v) v.renderAll();
  }

  // =========================================================================
  // #4. DAMODARAN 3-SCENARIO (BULL/BASE/BEAR) + TEXTBOOK 10-YEAR FCFF TABLE
  // =========================================================================
  function getDcfProState(sym, dcf) {
    const saved = V18.dcfPro[sym] || {};
    const base = saved.base || { g: dcf.g, marginAdj: dcf.marginAdj, wacc: dcf.wacc, termG: dcf.termG };
    const bull = saved.bull || {
      g: Math.min(40, Number((dcf.g + 5).toFixed(1))),
      marginAdj: Math.min(10, Number((dcf.marginAdj + 2.5).toFixed(1))),
      wacc: Math.max(6.5, Number((dcf.wacc - 0.6).toFixed(1))),
      termG: Math.min(4.2, Number((dcf.termG + 0.3).toFixed(1))),
    };
    const bear = saved.bear || {
      g: Math.max(-5, Number((dcf.g - 5).toFixed(1))),
      marginAdj: Math.max(-10, Number((dcf.marginAdj - 3.0).toFixed(1))),
      wacc: Math.min(14.0, Number((dcf.wacc + 0.9).toFixed(1))),
      termG: Math.max(1.5, Number((dcf.termG - 0.4).toFixed(1))),
    };
    return {
      bull, base, bear,
      probs: saved.probs || { bull: 25, base: 50, bear: 25 },
      taxRate: saved.taxRate ?? 21,
      salesToCap: saved.salesToCap ?? 2.5,
    };
  }

  function evalScenarioIv(baseIv, baseG, baseWacc, baseTerm, sc) {
    if (!baseIv || baseIv <= 0) return null;
    const growthF = Math.pow((1 + sc.g / 100) / Math.max(0.5, 1 + baseG / 100), 4.2);
    const marginF = Math.max(0.45, 1 + sc.marginAdj / 25);
    const baseSp = Math.max(0.02, (baseWacc - baseTerm) / 100);
    const newSp = Math.max(0.02, (sc.wacc - sc.termG) / 100);
    const discF = Math.max(0.4, Math.min(2.4, baseSp / newSp));
    return Number((baseIv * growthF * marginF * discF).toFixed(2));
  }

  function renderDcfProAddon(sym, snapRow, detail, dcf) {
    const intr = I();
    if (!intr || !dcf || !(dcf.baseIv > 0)) return '';
    const val = (detail && detail.valuation) || {};
    const px = Number((detail && detail.price) || (snapRow && snapRow.price) || 0);
    const baseG = Number(val.revenue_cagr_5y_pct ?? 12);
    const baseWacc = Number(val.wacc_pct ?? 9.2);
    const baseTerm = Number(val.terminal_growth_pct ?? 2.8);
    const pro = getDcfProState(sym, dcf);

    // Keep BULL/BASE/BEAR anchored cleanly so clicking BULL/BEAR previews into sliders without overwriting BASE
    const bullIv = evalScenarioIv(dcf.baseIv, baseG, baseWacc, baseTerm, pro.bull);
    const baseIv = evalScenarioIv(dcf.baseIv, baseG, baseWacc, baseTerm, pro.base);
    const bearIv = evalScenarioIv(dcf.baseIv, baseG, baseWacc, baseTerm, pro.bear);
    const pSum = (pro.probs.bull + pro.probs.base + pro.probs.bear) || 100;
    const weightedIv = (bullIv * pro.probs.bull + baseIv * pro.probs.base + bearIv * pro.probs.bear) / pSum;
    const wMos = px > 0 ? ((weightedIv - px) / px) * 100 : null;

    // Build Damodaran Textbook 10-Year FCFF Table (Year 1..10 linear fade)
    const mcapM = Number(val.market_cap_m || (snapRow && snapRow.market_cap_m) || 100000);
    const sharesM = px > 0 ? (mcapM / px) : 1000;
    const rev0B = Number(val.revenue_ttm_m || (mcapM / 5.5)) / 1000; // $B
    const baseOpMargin = Math.max(5, Math.min(60, Number(val.operating_margin_pct ?? 24) + dcf.marginAdj));
    const tax = Number(pro.taxRate || 21) / 100;
    const s2c = Math.max(0.8, Number(pro.salesToCap || 2.5));
    const waccDec = Math.max(0.04, dcf.wacc / 100);
    const termDec = Math.min(waccDec - 0.015, dcf.termG / 100);

    let rev = rev0B;
    let sumPv = 0;
    const rows = [];
    for (let yr = 1; yr <= 10; yr++) {
      const gYr = yr <= 5
        ? dcf.g / 100
        : (dcf.g / 100) + ((termDec - dcf.g / 100) * ((yr - 5) / 5));
      const nextRev = rev * (1 + gYr);
      const dRev = Math.max(0, nextRev - rev);
      const ebit = nextRev * (baseOpMargin / 100);
      const nopat = ebit * (1 - tax);
      const reinv = dRev / s2c;
      const fcff = nopat - reinv;
      const df = Math.pow(1 + waccDec, yr);
      const pv = fcff / df;
      sumPv += pv;
      rows.push({ yr, gPct: gYr * 100, rev: nextRev, nopat, reinv, fcff, pv });
      rev = nextRev;
    }
    const tvFcff = rev * (1 + termDec) * (baseOpMargin / 100) * (1 - tax) * (1 - termDec / Math.max(0.06, waccDec + 0.02));
    const tv = tvFcff / Math.max(0.02, waccDec - termDec);
    const pvTv = tv / Math.pow(1 + waccDec, 10);
    const textbookEvB = sumPv + pvTv;
    const textbookPerShare = sharesM > 0 ? (textbookEvB * 1000) / sharesM : null;

    return `
      <div class="jmos-dcf-pro">
        <!-- Bull / Base / Bear 3-Scenario Probability Weighted Summary -->
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
          <span class="jmos-kicker">3시나리오 확률 가중 적정가 (BULL · BASE · BEAR)</span>
          <button class="ob-btn ob-btn--xs" type="button" onclick="window.JMOS_V18.saveDcfScenarios('${esc(sym)}')">시나리오 저장</button>
        </div>
        <div class="jmos-scen-grid">
          <button type="button" class="jmos-scen-card" onclick="window.JMOS_V18.applyScenarioToSliders('${esc(sym)}','bull')">
            <span class="jmos-kicker" style="color:var(--up);">▲ BULL (${pro.probs.bull}%)</span>
            <strong class="ob-mono">${intr.fmtPx(bullIv)}</strong>
            <span class="ob-mono" style="font-size:10px;color:var(--ink-3);">g ${pro.bull.g}% · WACC ${pro.bull.wacc}%</span>
          </button>
          <button type="button" class="jmos-scen-card is-mid" onclick="window.JMOS_V18.applyScenarioToSliders('${esc(sym)}','base')">
            <span class="jmos-kicker">◎ BASE (${pro.probs.base}%)</span>
            <strong class="ob-mono">${intr.fmtPx(baseIv)}</strong>
            <span class="ob-mono" style="font-size:10px;color:var(--ink-3);">g ${pro.base.g}% · WACC ${pro.base.wacc}%</span>
          </button>
          <button type="button" class="jmos-scen-card" onclick="window.JMOS_V18.applyScenarioToSliders('${esc(sym)}','bear')">
            <span class="jmos-kicker" style="color:var(--down);">▼ BEAR (${pro.probs.bear}%)</span>
            <strong class="ob-mono">${intr.fmtPx(bearIv)}</strong>
            <span class="ob-mono" style="font-size:10px;color:var(--ink-3);">g ${pro.bear.g}% · WACC ${pro.bear.wacc}%</span>
          </button>
        </div>
        <div class="ob-mono" style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;margin-top:8px;border-radius:10px;background:rgba(124,58,237,0.12);border:1px solid rgba(167,139,250,0.3);font-size:12px;">
          <span>확률가중 적정가 (25/50/25)</span>
          <strong>${intr.fmtPx(weightedIv)} <span class="${wMos >= 15 ? 'up-txt' : (wMos <= -10 ? 'down-txt' : '')}">(${intr.fmtPct(wMos)})</span></strong>
        </div>

        <!-- Damodaran Textbook 10-Year FCFF Table -->
        <details style="margin-top:10px;">
          <summary style="cursor:pointer;font-size:12px;font-weight:700;color:var(--brand-bright);">📖 다모다란 교과서 정식 10년 FCFF 현금흐름 표 보기</summary>
          <div style="margin-top:8px;">
            <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px;font-size:11.5px;color:var(--ink-2);">
              <label>법인세율: <input type="number" min="5" max="35" step="1" value="${pro.taxRate}" class="input ob-mono" style="width:52px;padding:2px 5px;font-size:11px;" onchange="window.JMOS_V18.updateDcfProParam('${esc(sym)}','taxRate',this.value)" />%</label>
              <label>Sales/Capital: <input type="number" min="0.8" max="6" step="0.1" value="${pro.salesToCap}" class="input ob-mono" style="width:54px;padding:2px 5px;font-size:11px;" onchange="window.JMOS_V18.updateDcfProParam('${esc(sym)}','salesToCap',this.value)" />x</label>
              <span class="ob-mono">기준 OPM ${baseOpMargin.toFixed(1)}% · 교과서 추정 ${intr.fmtPx(textbookPerShare)}</span>
            </div>
            <div class="table-wrap">
              <table class="ob-table ob-table--striped jmos-fcff-table" style="font-size:11px;">
                <thead><tr><th>연차</th><th>성장률</th><th>매출($B)</th><th>NOPAT</th><th>재투자</th><th>FCFF</th><th>PV($B)</th></tr></thead>
                <tbody>
                  ${rows.map((r) => `<tr>
                    <td class="ob-mono">Y${r.yr}</td>
                    <td class="ob-mono">${r.gPct.toFixed(1)}%</td>
                    <td class="ob-mono">${r.rev.toFixed(1)}</td>
                    <td class="ob-mono">${r.nopat.toFixed(1)}</td>
                    <td class="ob-mono">${r.reinv.toFixed(1)}</td>
                    <td class="ob-mono"><strong>${r.fcff.toFixed(1)}</strong></td>
                    <td class="ob-mono">${r.pv.toFixed(1)}</td>
                  </tr>`).join('')}
                  <tr style="background:rgba(56,189,248,0.08);font-weight:700;">
                    <td colspan="5">10년 PV 합계 (${sumPv.toFixed(1)}B) + 영구가치 PV (${pvTv.toFixed(1)}B)</td>
                    <td class="ob-mono">EV $${textbookEvB.toFixed(0)}B</td>
                    <td class="ob-mono">${intr.fmtPx(textbookPerShare)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </details>
      </div>
    `;
  }

  function applyScenarioToSliders(sym, which) {
    const intr = I();
    if (!intr) return;
    const dcf = intr.computeCustomDcf(sym, intr.getSnapMap()[sym], intr.JSTATE.detailCache[sym]);
    const pro = getDcfProState(sym, dcf);
    if (!V18.dcfPro[sym]) {
      V18.dcfPro[sym] = pro;
      saveLS(V18_LS.dcfPro, V18.dcfPro);
    }
    const sc = V18.dcfPro[sym][which] || pro.base;
    intr.JSTATE.dcfCustom[sym] = { ...sc };
    intr.saveJsonLS(intr.LS_KEYS.dcfCustom, intr.JSTATE.dcfCustom);
    scheduleCloudPush();
    toast(`${sym} ${which.toUpperCase()} 시나리오 적용됨`);
    const v = V(); if (v) v.renderAll();
  }

  function saveDcfScenarios(sym) {
    const intr = I();
    if (!intr) return;
    const dcf = intr.computeCustomDcf(sym, intr.getSnapMap()[sym], intr.JSTATE.detailCache[sym]);
    V18.dcfPro[sym] = getDcfProState(sym, dcf);
    saveLS(V18_LS.dcfPro, V18.dcfPro);
    scheduleCloudPush();
    toast(`✓ ${sym} Bull/Base/Bear 3시나리오 클라우드 저장 완료`);
  }

  function updateDcfProParam(sym, key, val) {
    const intr = I();
    if (!intr) return;
    const dcf = intr.computeCustomDcf(sym, intr.getSnapMap()[sym], intr.JSTATE.detailCache[sym]);
    const st = getDcfProState(sym, dcf);
    st[key] = Number(val);
    V18.dcfPro[sym] = st;
    saveLS(V18_LS.dcfPro, V18.dcfPro);
    scheduleCloudPush();
    const v = V(); if (v) v.renderAll();
  }

  // =========================================================================
  // #5. MORNING 30-SECOND J·MOS BRIEFING CARD
  // =========================================================================
  function renderMorningBriefing(macro, guard) {
    const intr = I();
    if (!intr) return '';
    const snapMap = intr.getSnapMap();
    const follows = intr.JSTATE.follows || [];
    const todayMs = Date.now();

    const lockStocks = [];
    const dipStocks = [];
    const hotStocks = [];
    const earnSoon = [];
    const movers = [];

    follows.forEach((f) => {
      const r = snapMap[f.ticker];
      if (!r) return;
      const sig = intr.v15SignalOf(r);
      if (sig === 'lock') lockStocks.push(r);
      const z = Number(r.z_score ?? 0);
      if (z <= -0.7) dipStocks.push(r);
      if (z >= 0.85) hotStocks.push(r);
      if (Math.abs(Number(r.change_pct || 0)) >= 3.0) movers.push(r);
      if (r.next_earnings_date) {
        const diffD = Math.ceil((new Date(r.next_earnings_date + 'T00:00:00Z').getTime() - todayMs) / 86400000);
        if (diffD >= 0 && diffD <= 14) earnSoon.push({ ...r, dday: diffD });
      }
    });

    const idxSig = computeLiveIndexSignal(macro, guard);
    const chip = (r, extra, tone = '') => `
      <button type="button" class="jmos-brief-chip ${tone}" onclick="window.JMOS.jumpToTicker('${esc(r.ticker)}')">
        <strong class="ob-mono">${esc(r.ticker)}</strong>
        <span>${esc(extra)}</span>
      </button>`;

    return `
      <section class="jmos-brief-card ${V18.briefCollapsed ? 'is-collapsed' : ''}">
        <div class="jmos-brief-head" onclick="window.JMOS_V18.toggleBriefing()">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="ob-badge ob-badge--ai">☀ 30초 모닝 브리핑</span>
            <strong style="font-size:13px;color:var(--ink-1);">오늘 체크할 핵심만 압축 (${intr.todayStr()})</strong>
            <span class="ob-mono" style="font-size:11px;color:var(--ink-3);">${esc(idxSig.phaseBadge)} · 락온 ${lockStocks.length} · 눌림 ${dipStocks.length} · 급등락 ${movers.length}</span>
          </div>
          <span class="ob-mono" style="font-size:11px;color:var(--ink-3);">${V18.briefCollapsed ? '펼치기 ▾' : '접기 ▴'}</span>
        </div>
        ${V18.briefCollapsed ? '' : `
          <div class="jmos-brief-body">
            <div class="jmos-brief-row">
              <span class="jmos-kicker">① 오늘 12만 지수배분</span>
              <span style="font-size:12px;color:var(--ink-1);">
                <strong>${esc(idxSig.strat)}</strong> 기준 →
                ${['QQQ', 'QLD', 'TQQQ', 'SGOV'].map((c, i) => idxSig.dcaW[i] > 0 ? `<span class="ob-badge ob-mono" style="margin-right:4px;">${c} ${Number((V18.portfolio.dailyIndexKrw * idxSig.dcaW[i]).toFixed(1))}만</span>` : '').join('')}
              </span>
            </div>
            <div class="jmos-brief-row">
              <span class="jmos-kicker">② 팔로우 락온·눌림</span>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                ${lockStocks.map((r) => chip(r, '★락온', 'is-lock')).join('')}
                ${dipStocks.map((r) => chip(r, `${Number(r.z_score).toFixed(2)}σ 눌림`, 'is-good')).join('')}
                ${!lockStocks.length && !dipStocks.length ? '<span class="muted" style="font-size:11.5px;">현재 팔로우 중 락온/강한 눌림(-0.7σ↓) 없음</span>' : ''}
              </div>
            </div>
            <div class="jmos-brief-row">
              <span class="jmos-kicker">③ 과열·급등락·실적</span>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                ${hotStocks.map((r) => chip(r, `+${Number(r.z_score).toFixed(2)}σ 과열`, 'is-warn')).join('')}
                ${movers.map((r) => chip(r, intr.fmtPct(r.change_pct), Number(r.change_pct) >= 0 ? 'is-good' : 'is-bad')).join('')}
                ${earnSoon.map((r) => chip(r, `실적 D-${r.dday}`, 'is-warn')).join('')}
                ${!hotStocks.length && !movers.length && !earnSoon.length ? '<span class="muted" style="font-size:11.5px;">특이 급등락(±3%↑)·임박 실적(D-14) 없음</span>' : ''}
              </div>
            </div>
          </div>
        `}
      </section>
    `;
  }

  function toggleBriefing() {
    V18.briefCollapsed = !V18.briefCollapsed;
    localStorage.setItem(V18_LS.briefCollapsed, String(V18.briefCollapsed));
    const v = V(); if (v) v.renderAll();
  }

  // =========================================================================
  // #6. THOUGHT <-> STOCK/MACRO LINKS & MOBILE TOUCH MARKDOWN TOOLBAR
  // =========================================================================
  function renderRelatedVaultThoughts(target) {
    const v = V();
    const intr = I();
    if (!v || !intr) return '';
    const st = v.getState();
    const isMacro = target === 'MACRO';
    const sym = String(target || '').toUpperCase();
    const koName = intr.KO_NAMES[sym] || '';

    if (st.mode === 'locked') {
      return `
        <section class="ob-card" style="margin-top:14px;margin-bottom:0;">
          <div class="ob-card__head">
            <span>💡 연결된 내 생각 · 볼트 노트 (${isMacro ? '매크로' : sym})</span>
            <button class="ob-btn ob-btn--xs" type="button" onclick="window.__JMOS_VAULT__.openAuthModal()">AUTH 🔒 연결</button>
          </div>
          <div class="ob-card__body muted" style="font-size:12px;">비공개 볼트를 연결하면 평소 적은 제텔카스텐 생각·공부 노트 중 <strong>${isMacro ? '매크로·금리·QLD' : sym}</strong> 관련 노트가 여기에 자동 연결됩니다.</div>
        </section>
      `;
    }

    const macroTerms = ['매크로', '금리', '인플레', '연준', '마틴센', '국채', '경기', 'QLD', 'TQQQ', 'QQQ', '레버리지'];
    const matched = (st.notes || []).filter((n) => {
      if (n.top_folder === '7. Template') return false;
      const hay = `${n.name} ${n.path} ${JSON.stringify(n.props || {})} ${(n.body || '').slice(0, 600)}`;
      if (isMacro) return macroTerms.some((t) => hay.includes(t));
      return (
        hay.includes(`[[${sym}]]`) ||
        hay.includes(`#${sym}`) ||
        new RegExp(`\\b${sym.replace('-', '\\-')}\\b`).test(hay) ||
        (koName && koName.length >= 2 && hay.includes(koName.split('(')[0]))
      );
    }).slice(0, 8);

    const seedText = isMacro ? '#매크로 ' : `[[${sym}]] `;
    return `
      <section class="ob-card" style="margin-top:14px;margin-bottom:0;">
        <div class="ob-card__head">
          <div>
            <div class="jmos-kicker">THOUGHT ↔ RESEARCH BRIDGE · 내 생각 노트 양방향 연결</div>
            <div style="font-size:14px;font-weight:800;">💡 ${isMacro ? '매크로·지수' : esc(sym)} 관련 내 생각 · 볼트 노트 (${matched.length})</div>
          </div>
          <button class="ob-btn ob-btn--xs ob-btn--primary" type="button" onclick="window.JMOS_V18.openSmartCaptureModal('${esc(seedText)}')">＋ 관련 생각 메모</button>
        </div>
        <div class="ob-card__body">
          ${matched.length ? `
            <div class="jmos-related-grid">
              ${matched.map((n) => `
                <button type="button" class="jmos-related-card" data-note-path="${esc(n.path)}">
                  <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
                    <span class="ob-badge">${esc(n.top_folder)}</span>
                    <span class="ob-mono" style="font-size:10px;color:var(--ink-3);">${esc(n.mtime || '')}</span>
                  </div>
                  <div style="font-weight:700;font-size:13px;margin-top:6px;color:var(--ink-1);text-align:left;">${esc(n.name)}</div>
                  <div style="font-size:11.5px;color:var(--ink-3);margin-top:3px;text-align:left;line-height:1.45;">${esc((n.props && n.props.summary) || (n.body || '').replace(/^#+\s.*$/gm, '').trim().slice(0, 95))}</div>
                </button>
              `).join('')}
            </div>
          ` : `<div class="muted" style="font-size:12px;">아직 연결된 생각 노트가 없습니다. 생각 메모에 <code class="ob-mono">${esc(seedText.trim())}</code>를 적어 두면 자동으로 이곳에 연결됩니다.</div>`}
        </div>
      </section>
    `;
  }

  function renderEditorToolbar(note) {
    const isPub = Boolean(note && note.props && note.props.publish === true);
    return `
      <div class="jmos-md-toolbar" role="toolbar" aria-label="모바일 원터치 마크다운 편집 툴바">
        <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V18.insertMd('h2')">H2</button>
        <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V18.insertMd('bold')"><strong>B</strong></button>
        <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V18.insertMd('check')">☑ 체크</button>
        <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V18.insertMd('bullet')">• 목록</button>
        <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V18.insertMd('callout')">[!tip]</button>
        <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V18.insertMd('wiki')">[[링크]]</button>
        <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V18.insertMd('hr')">───</button>
        <button type="button" class="ob-btn ob-btn--xs ${isPub ? 'ob-btn--primary' : ''}" onclick="window.JMOS_V18.toggleEditorPublish()" title="프론트매터 publish: true/false 전환">🌐 ${isPub ? '공개 ON' : '비공개'}</button>
      </div>
    `;
  }

  function insertMd(kind) {
    const ta = document.getElementById('note-editor-textarea');
    if (!ta) return;
    const s = ta.selectionStart ?? ta.value.length;
    const e = ta.selectionEnd ?? ta.value.length;
    const sel = ta.value.slice(s, e);
    const map = {
      h2: `\n## ${sel || '소제목'}\n`,
      bold: `**${sel || '강조'}**`,
      check: `\n- [ ] ${sel || '할 일'}\n`,
      bullet: `\n- ${sel || '항목'}\n`,
      callout: `\n> [!tip] 핵심 포인트\n> ${sel || '내용'}\n`,
      wiki: `[[${sel || 'NVDA'}]]`,
      hr: `\n---\n`,
    };
    const ins = map[kind] || '';
    ta.value = ta.value.slice(0, s) + ins + ta.value.slice(e);
    ta.focus();
    ta.setSelectionRange(s + ins.length, s + ins.length);
  }

  function toggleEditorPublish() {
    const ta = document.getElementById('note-editor-textarea');
    if (!ta) return;
    const val = ta.value;
    if (/^publish:\s*true\s*$/m.test(val)) {
      ta.value = val.replace(/^publish:\s*true\s*$/m, 'publish: false');
      toast('🔒 프론트매터를 publish: false (비공개)로 전환했습니다. 저장(COMMIT)을 눌러 반영하세요.');
    } else if (/^publish:\s*false\s*$/m.test(val)) {
      ta.value = val.replace(/^publish:\s*false\s*$/m, 'publish: true');
      toast('🌐 프론트매터를 publish: true (공개 허용)로 전환했습니다. 저장(COMMIT)을 눌러 반영하세요.');
    } else if (/^---\r?\n/.test(val)) {
      ta.value = val.replace(/^---\r?\n/, '---\npublish: true\n');
      toast('🌐 프론트매터에 publish: true 를 추가했습니다.');
    } else {
      ta.value = `---\npublish: true\n---\n${val}`;
      toast('🌐 프론트매터(publish: true)를 추가했습니다.');
    }
  }

  // =========================================================================
  // #7. CURATED PUBLIC RESEARCH CHANNEL (publish: true) MANAGER & EXPORTER
  // =========================================================================
  function openPublicDeskModal() {
    const modal = document.getElementById('jmos-public-modal');
    if (!modal) return;
    modal.classList.add('open');
    renderPublicDeskBody();
  }

  function renderPublicDeskBody() {
    const body = document.getElementById('jmos-public-body');
    const v = V();
    if (!body || !v) return;
    const st = v.getState();
    const allNotes = st.notes || [];
    const pubNotes = allNotes.filter((n) => n.props && n.props.publish === true);
    const candidates = allNotes.filter((n) =>
      (n.folder === '6. Resources/Stocks' || n.path.startsWith('6. Resources/Stocks/Clippings/') || n.path.startsWith('10. Equity Desk/01_Macro_Desk/')) &&
      !(n.props && n.props.publish === true)
    ).slice(0, 12);

    const previewNote = pubNotes.find((n) => n.path === V18.publicPreviewPath) || pubNotes[0] || null;

    body.innerHTML = `
      <div style="font-size:12.5px;color:var(--ink-2);line-height:1.58;margin-bottom:12px;">
        <strong>publish: true</strong>로 표시한 소수 종목 분석글만 선별해 공개 리서치 채널로 발행할 수 있습니다.
        나머지 모든 볼트 노트(<code class="ob-mono">publish: false</code> 또는 미지정)는 <strong>절대 포함되지 않습니다.</strong>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
        <span class="ob-badge ob-badge--low">현재 공개 허용 노트: ${pubNotes.length}건</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="ob-btn ob-btn--primary ob-btn--xs" onclick="window.JMOS_V18.exportPublicHtml()" ${pubNotes.length ? '' : 'disabled'}>⬇ 단독 공개 HTML 블로그 내보내기</button>
          <a class="ob-btn ob-btn--xs" href="./docs/public-desk-workflow.yml" target="_blank" rel="noopener" style="text-decoration:none;">⚙ 자동발행 GitHub Actions 템플릿 ↗</a>
        </div>
      </div>

      ${pubNotes.length ? `
        <div class="jmos-subpanel" style="margin-bottom:12px;">
          <div class="jmos-kicker" style="margin-bottom:6px;">🌐 공개 목록 (클릭 시 공개 미리보기)</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${pubNotes.map((n) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;background:var(--glass-card);">
                <button type="button" style="border:0;background:transparent;color:var(--ink-1);font-weight:700;font-size:12.5px;cursor:pointer;text-align:left;" onclick="window.JMOS_V18.selectPublicPreview('${esc(n.path)}')">🌐 ${esc(n.name)}</button>
                <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V18.toggleNotePublishFlag('${esc(n.path)}', false)">🔒 비공개 전환</button>
              </div>
            `).join('')}
          </div>
          ${previewNote ? `
            <div style="margin-top:10px;padding:12px;border-radius:10px;border:1px solid var(--border);background:var(--bg-page);max-height:220px;overflow-y:auto;">
              <div class="jmos-kicker" style="margin-bottom:4px;">PUBLIC READER PREVIEW · ${esc(previewNote.name)}</div>
              <div class="md-body" style="font-size:12.5px;">${v.renderMarkdown ? v.renderMarkdown(previewNote.body, previewNote) : esc(previewNote.body)}</div>
            </div>
          ` : ''}
        </div>
      ` : `<div class="jmos-subpanel muted" style="margin-bottom:12px;font-size:12px;text-align:center;">아직 공개 허용(publish: true)된 글이 없습니다. 아래 후보 목록에서 공개하고 싶은 종목 노트만 선택하거나, 종목 판단 노트 작성 시 체크하세요.</div>`}

      ${candidates.length ? `
        <div class="jmos-subpanel">
          <div class="jmos-kicker" style="margin-bottom:6px;">🔒 비공개 종목·매크로 리서치 후보 (1클릭 공개 허용)</div>
          <div style="display:flex;flex-direction:column;gap:5px;max-height:180px;overflow-y:auto;">
            ${candidates.map((n) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 8px;border-radius:8px;background:var(--glass-card);font-size:12px;">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(n.name)}</span>
                <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS_V18.toggleNotePublishFlag('${esc(n.path)}', true)">🌐 공개 허용</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    `;
  }

  async function toggleNotePublishFlag(relPath, nextVal) {
    const v = V();
    const intr = I();
    if (!v || !intr) return;
    const note = v.getState().byPath[relPath];
    if (!note) return;
    const nextProps = { ...(note.props || {}), publish: Boolean(nextVal) };
    const md = v.serializeFrontmatterJS(nextProps, note.body || '');
    await intr.commitNoteToVaultOrQueue(relPath, md, `chore(publish): set publish=${nextVal} on ${relPath}`);
    renderPublicDeskBody();
    v.renderAll();
  }

  function exportPublicHtml() {
    const v = V();
    if (!v) return;
    const pubNotes = (v.getState().notes || []).filter((n) => n.props && n.props.publish === true);
    if (!pubNotes.length) { toast('공개 허용(publish: true)된 노트가 없습니다.'); return; }
    const articles = pubNotes.map((n) => `
      <article style="background:#11162a;border:1px solid rgba(148,163,184,0.2);border-radius:16px;padding:24px;margin-bottom:20px;">
        <div style="font-size:12px;color:#A78BFA;font-family:monospace;margin-bottom:6px;">${esc((n.props && n.props.ticker) || 'RESEARCH')} · ${esc(n.mtime || '')}</div>
        <h2 style="margin:0 0 14px;font-size:22px;color:#F8FAFC;">${esc(n.name)}</h2>
        <div style="line-height:1.72;color:#CBD5E1;">${v.renderMarkdown ? v.renderMarkdown(n.body, n) : esc(n.body)}</div>
      </article>
    `).join('\n');
    const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>★★★ J·MOS Public Research Desk</title><style>body{margin:0;background:#090d1a;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Pretendard',sans-serif;padding:32px 18px;}main{max-width:820px;margin:0 auto;}h1{font-size:28px;margin:0 0 8px;background:linear-gradient(90deg,#c084fc,#38bdf8,#34d399);-webkit-background-clip:text;-webkit-text-fill-color:transparent;}a{color:#38bdf8;}</style></head><body><main><header style="margin-bottom:28px;border-bottom:1px solid rgba(148,163,184,0.2);padding-bottom:16px;"><h1>★★★ J·MOS Research Desk</h1><p style="color:#94a3b8;margin:0;">Curated Macro &amp; Equity Research by JM (${pubNotes.length} published notes)</p></header>${articles}</main></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `jmos-public-desk-${new Date().toISOString().slice(0, 10)}.html`;
    a.click();
    toast(`✓ 공개 전용 HTML(${pubNotes.length}건) 다운로드 완료!`);
  }

  // =========================================================================
  // BOOT & PUBLIC API
  // =========================================================================
  window.JMOS_V18 = {
    // #1 Cloud Sync
    renderCloudStatusRibbon,
    scheduleCloudPush,
    syncCloudStateNow,
    pullCloudState,
    // #2 Smart 1-Box AI Capture
    openSmartCaptureModal,
    submitSmartCapture,
    executeSmartCapture,
    resolveCaptureClassification,
    removeSmartFile,
    updateSmartOverride: refreshSmartPreview,
    analyzeCaptureContent,
    // #3 QQQ/QLD/TQQQ Positioning & Backtest
    renderIndexPositioningDesk,
    computeLiveIndexSignal,
    ensureV18Data,
    getPortfolio: () => V18.portfolio,
    setIndexStrategy,
    setBtPeriod,
    updatePortfolioInputs,
    // #4 Damodaran 3-Scenario & Textbook 10Y FCFF
    renderDcfProAddon,
    applyScenarioToSliders,
    saveDcfScenarios,
    updateDcfProParam,
    // #5 Morning Briefing
    renderMorningBriefing,
    toggleBriefing,
    // #6 Thought Links & Mobile Toolbar
    renderRelatedVaultThoughts,
    renderEditorToolbar,
    insertMd,
    toggleEditorPublish,
    // #7 Public Research Desk
    openPublicDeskModal,
    selectPublicPreview: (p) => { V18.publicPreviewPath = p; renderPublicDeskBody(); },
    toggleNotePublishFlag,
    exportPublicHtml,
  };

  window.addEventListener('jmos:vault-loaded', () => {
    pullCloudState();
    ensureV18Data();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => ensureV18Data());
  } else {
    ensureV18Data();
  }
})();
