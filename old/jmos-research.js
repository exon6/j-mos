/* =========================================================================
   J·MOS — Personal Macro, Alpha & Life OS Research Engine (v17.0)
   - Priority 1: Global Macro Hub (4-Quadrant Regime, Yield Curve, QLD Guard,
                 Major Macro News + User Clipped Macro News Unified Feed)
   - Priority 2: Followed & Leading Stocks Precision Workbench (QLD Core,
                 Interactive Damodaran DCF Simulator, Option IV / 1σ / GEX Study,
                 Followed-Only News, Seeking Alpha Web Clipping -> Private Vault,
                 Super-Gem Outlier Radar)
   - Priority 3: Global Quick Capture Modal (Life OS + Macro + SA -> GitHub Vault)
========================================================================= */
(function () {
  'use strict';

  const IS_LOCAL = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
  const DATA_BASE = IS_LOCAL
    ? 'http://127.0.0.1:18081/data'
    : 'https://exon6.github.io/truthline/data';
  const WORKER_BASE = 'https://truthline-proxy.666yuel.workers.dev';

  const LS_KEYS = {
    follows: 'jmos_follows_v1',
    macroClips: 'jmos_macro_clips_v1',
    saClips: 'jmos_sa_clips_v1',
    dcfCustom: 'jmos_dcf_custom_v1',
    macroNote: 'jmos_macro_verdict_v1',
    syncQueue: 'jmos_vault_sync_queue_v1',
  };

  const DEFAULT_FOLLOWS = [
    { ticker: 'QLD', role: '코어' },
    { ticker: 'NVDA', role: '보유' },
    { ticker: 'AVGO', role: '보유' },
    { ticker: 'TSM', role: '매수대기' },
    { ticker: 'MU', role: '매수대기' },
    { ticker: 'AMD', role: '관찰' },
    { ticker: 'GOOGL', role: '보유' },
    { ticker: 'MSFT', role: '매수대기' },
    { ticker: 'AAPL', role: '관찰' },
    { ticker: 'AMZN', role: '관찰' },
    { ticker: 'META', role: '관찰' },
    { ticker: 'TSLA', role: '관찰' },
    { ticker: 'PLTR', role: '관찰' },
    { ticker: 'MRVL', role: '보유' },
    { ticker: 'LLY', role: '관찰' },
  ];

  const ROLE_CYCLE = ['코어', '보유', '매수대기', '관찰'];

  const KO_NAMES = {
    QLD: '나스닥100 2배 (코어)',
    QQQ: '나스닥100 ETF',
    SPY: 'S&P 500 ETF',
    NVDA: '엔비디아',
    AVGO: '브로드컴',
    TSM: 'TSMC',
    MU: '마이크론',
    AMD: 'AMD',
    GOOGL: '알파벳(구글)',
    MSFT: '마이크로소프트',
    AAPL: '애플',
    AMZN: '아마존',
    META: '메타',
    TSLA: '테슬라',
    PLTR: '팔란티어',
    MRVL: '마벨',
    LLY: '일라이 릴리',
    COIN: '코인베이스',
    MSTR: '스트래티지',
    NFLX: '넷플릭스',
    ORCL: '오라클',
    ASML: 'ASML',
    ARM: 'ARM',
    CRWD: '크라우드스트라이크',
    APP: '앱러빈',
    VRT: '버티브',
    VST: '비스트라',
    CEG: '컨스텔레이션',
    SOFI: '소파이',
    'BTC-USD': '비트코인',
  };

  const MACRO_KEYWORDS = [
    'fed', 'fomc', 'powell', 'cpi', 'pce', 'inflation', 'payroll', 'jobs', 'unemployment',
    'gdp', 'treasury', 'yield', 'bond', 'rate cut', 'rate hike', 'tariff', 'oil', 'opec',
    'recession', 'macro', 'economy', 's&p 500', 'nasdaq', 'dow', 'vix', 'dollar', 'dxy',
    '연준', '금리', '인플레', '고용', '실업', '국채', '관세', '유가', '경기', '나스닥', '물가',
  ];

  function resolveInitialTicker() {
    if (window.__JMOS_INIT_TICKER__) return String(window.__JMOS_INIT_TICKER__).toUpperCase();
    try {
      const q = new URLSearchParams(window.location.search || '').get('q');
      if (q && q.trim()) return q.trim().toUpperCase();
      const h = (window.location.hash || '').replace(/^#/, '');
      if (h.startsWith('alpha/')) return decodeURIComponent(h.slice(6)).trim().toUpperCase();
    } catch (_) {}
    return 'NVDA';
  }

  const JSTATE = {
    loaded: false,
    loading: false,
    snapshot: null,
    macro: null,
    futures: null,
    news: null,
    calendar: null,
    detailCache: {},
    qldQuote: null,
    follows: loadJsonLS(LS_KEYS.follows, DEFAULT_FOLLOWS),
    macroClips: loadJsonLS(LS_KEYS.macroClips, []),
    saClips: loadJsonLS(LS_KEYS.saClips, []),
    dcfCustom: loadJsonLS(LS_KEYS.dcfCustom, {}),
    macroVerdict: localStorage.getItem(LS_KEYS.macroNote) || '',
    syncQueue: loadJsonLS(LS_KEYS.syncQueue, []),
    activeTicker: resolveInitialTicker(),
    followFilter: 'ALL',         // ALL | core | watch | gem
    chartMode: 'tradingview',    // tradingview | anchor
    newsScope: 'ticker',         // ticker | followed | upgrades
    noteTab: 'sa',               // sa | thesis
    captureMode: 'macro',        // macro | sa | thought | ref | task
    macroNewsFilter: 'ALL',      // ALL | bullish | bearish
  };

  function loadJsonLS(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return Array.isArray(fallback) ? fallback.slice() : { ...fallback };
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (_) {
      return Array.isArray(fallback) ? fallback.slice() : { ...fallback };
    }
  }

  function saveJsonLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  function V() {
    return window.__JMOS_VAULT__ || null;
  }

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function nowKstStr() {
    const d = new Date();
    return `${todayStr()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function fmtPx(v) {
    if (v == null || isNaN(Number(v))) return '—';
    const n = Number(v);
    return n >= 1000 ? `$${n.toLocaleString('en-US', { maximumFractionDigits: 1 })}` : `$${n.toFixed(2)}`;
  }

  function fmtPct(v) {
    if (v == null || isNaN(Number(v))) return '—';
    const n = Number(v);
    return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
  }

  function fmtMcap(m) {
    const n = Number(m || 0);
    if (!n) return '—';
    if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}T`;
    if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}B`;
    return `$${n.toFixed(0)}M`;
  }

  function toast(msg) {
    const v = V();
    if (v && v.showToast) v.showToast(msg);
  }

  function sanitizeFilename(s) {
    return String(s || 'untitled')
      .replace(/[\\/:*?"<>|#\[\]^]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 72) || 'note';
  }

  const CUSTOM_BRAND_LOGOS = {
    ANT: 'https://www.google.com/s2/favicons?domain=anthropic.com&sz=128',
    SPCX: 'https://www.google.com/s2/favicons?domain=spacex.com&sz=128',
  };

  function brandLogoHtml(ticker, sizeClass = '') {
    const raw = String(ticker || 'JM').toUpperCase();
    const sym = raw === 'BTC-USD' ? 'BTC' : raw.replace(/[^A-Z0-9.-]/g, '');
    const palette = ['#7C3AED', '#2563EB', '#059669', '#9E2A2B', '#B45309', '#0F766E', '#334155', '#BE123C'];
    let h = 0;
    for (let i = 0; i < raw.length; i++) h = (h * 31 + raw.charCodeAt(i)) % palette.length;
    const bg = palette[Math.abs(h) % palette.length];
    const mono = sym.slice(0, 4);
    const url = CUSTOM_BRAND_LOGOS[sym] || `https://assets.parqet.com/logos/symbol/${encodeURIComponent(sym)}?format=svg`;
    return `<span class="brand-logo-tile ${sizeClass}" title="${esc(raw)}"><img src="${url}" alt="${esc(raw)}" loading="lazy" onerror="this.parentElement.classList.add('is-fallback')" /><span class="brand-logo-fallback" style="background:${bg};">${esc(mono)}</span></span>`;
  }

  function v15SignalOf(row) {
    if (!row) return 'cruise';
    const trig = Number(
      row.falsification_triggers != null
        ? row.falsification_triggers
        : (row.falsification && row.falsification.triggered_count != null ? row.falsification.triggered_count : 0)
    );
    if (trig >= 2) return 'falsified';
    if (trig === 1) return 'watch';
    const tl = row.tl_range != null ? Number(row.tl_range) : (50 + Number(row.z_score || 0) * 50);
    const pos = Math.round((tl - 50) * 2);
    const up = row.truthline_upside_pct != null ? Number(row.truthline_upside_pct) : (row.margin_of_safety_pct != null ? Number(row.margin_of_safety_pct) : null);
    if (row.tl_state === 'LINE_LOCK' || row.truthline_signal === 'STRONG_LINE_LOCK' || (pos <= -35 && up != null && up >= 15)) {
      return 'lock';
    }
    return 'cruise';
  }

  function renderSigIcon(sig, size = 13) {
    if (sig === 'lock') {
      return `<svg class="sig-svg-lock" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;"><polygon points="12.0,1.4 14.7,8.3 22.1,8.7 16.4,13.4 18.2,20.6 12.0,16.6 5.8,20.6 7.6,13.4 1.9,8.7 9.3,8.3" fill="none" stroke="url(#tl-lock-prism)" stroke-width="1.4" stroke-linejoin="round"/><polygon points="12.0,6.9 13.3,10.2 16.9,10.4 14.1,12.7 15.0,16.1 12.0,14.2 9.0,16.1 9.9,12.7 7.1,10.4 10.7,10.2" fill="url(#tl-lock-prism)"/></svg>`;
    }
    if (sig === 'cruise') return '◎';
    if (sig === 'watch') return '△';
    return '✕';
  }

  function v15SigMeta(sig) {
    switch (sig) {
      case 'lock': return { icon: renderSigIcon('lock', 12), label: '락온', full: `${renderSigIcon('lock', 13)} 락온` };
      case 'cruise': return { icon: '◎', label: '순항', full: '◎ 정상 순항' };
      case 'watch': return { icon: '△', label: '주의', full: '△ 주의 관찰' };
      default: return { icon: '✕', label: '기각', full: '✕ 가설 기각' };
    }
  }

  // ---------- 1. Data Loader (Free TRUTHLINE Backend + Cloudflare Worker) ----------
  async function fetchJsonSafe(url, timeoutMs = 8000) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const t = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, { cache: 'default', signal: ctrl ? ctrl.signal : undefined });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    } finally {
      if (t) clearTimeout(t);
    }
  }

  async function ensureCoreData() {
    if (JSTATE.loaded) return true;
    if (JSTATE.loading) return false;
    JSTATE.loading = true;
    try {
      const [snap, macro, futures, news, cal, qld] = await Promise.all([
        fetchJsonSafe(`${DATA_BASE}/market_snapshot.json`),
        fetchJsonSafe(`${DATA_BASE}/macro.json`),
        fetchJsonSafe(`${DATA_BASE}/futures_macro.json`),
        fetchJsonSafe(`${DATA_BASE}/news_feed.json`),
        fetchJsonSafe(`${DATA_BASE}/calendar.json`),
        fetchJsonSafe(`${WORKER_BASE}/api/quote?ticker=QLD`, 5500),
      ]);
      JSTATE.snapshot = snap || { tickers: [], benchmarks: [] };
      JSTATE.macro = macro || {};
      JSTATE.futures = futures || { assets: [] };
      JSTATE.news = news || { items: [], picks: [] };
      JSTATE.calendar = cal || { macro_events: [], earnings_events: [] };
      if (qld && qld.ok) {
        JSTATE.qldQuote = qld;
        JSTATE.detailCache.QLD = synthesizeWorkerDossier(qld);
      }
      JSTATE.loaded = true;
    } finally {
      JSTATE.loading = false;
    }
    const v = V();
    renderLiveTickerTape();
    if (v && (v.getState().activeTab === 'invest' || v.getState().activeTab === 'macro' || v.getState().activeTab === 'alpha')) {
      v.refreshView();
    }
    return true;
  }

  function renderLiveTickerTape() {
    const track = document.getElementById('jmos-tape-track');
    if (!track) return;
    const snapMap = getSnapMap();
    const futAssets = ((JSTATE.futures && JSTATE.futures.assets) || []).slice(0, 6);
    const items = [];

    if (JSTATE.qldQuote) {
      const up = Number(JSTATE.qldQuote.change_pct || 0) >= 0;
      items.push(`<button class="jmos-tape-item is-core" type="button" onclick="window.JMOS.jumpToTicker('QLD')">${renderSigIcon('lock', 11)} <strong class="ob-mono">QLD</strong> <span class="ob-mono">${fmtPx(JSTATE.qldQuote.price)}</span> <span class="ob-mono ${up ? 'up-txt' : 'down-txt'}">${fmtPct(JSTATE.qldQuote.change_pct)}</span></button>`);
    }
    futAssets.forEach((a) => {
      const up = Number(a.change_pct || 0) >= 0;
      const pxStr = typeof a.price === 'string' && a.price.trim() ? a.price : (a.price_num != null ? Number(a.price_num).toFixed(2) : '—');
      items.push(`<span class="jmos-tape-item"><strong class="ob-mono" style="color:var(--brand-bright);">${esc(a.symbol || a.name)}</strong> <span class="ob-mono">${esc(pxStr)}</span> <span class="ob-mono ${up ? 'up-txt' : 'down-txt'}">${fmtPct(a.change_pct)}</span></span>`);
    });
    JSTATE.follows.filter((f) => f.ticker !== 'QLD').slice(0, 14).forEach((f) => {
      const r = snapMap[f.ticker];
      if (!r) return;
      const sig = v15SignalOf(r);
      const up = Number(r.change_pct || 0) >= 0;
      items.push(`<button class="jmos-tape-item" type="button" onclick="window.JMOS.jumpToTicker('${esc(f.ticker)}')"><span class="jmos-sig-mini sig-${sig}">${v15SigMeta(sig).icon}</span> <strong class="ob-mono">${esc(f.ticker)}</strong> <span class="ob-mono">${fmtPx(r.price)}</span> <span class="ob-mono ${up ? 'up-txt' : 'down-txt'}">${fmtPct(r.change_pct)}</span></button>`);
    });
    if (!items.length) return;
    const html = items.join('');
    track.innerHTML = html + html;
  }

  function buildAnalogDialHtml(title, valueStr, score0to100, subLabel, tone) {
    const score = Math.max(0, Math.min(100, Number(score0to100 || 50)));
    const angleDeg = -90 + (score / 100) * 180;
    const toneColor = tone === 'good' ? '#34D399' : (tone === 'warn' ? '#FBBF24' : (tone === 'bad' ? '#F87171' : '#A78BFA'));
    return `
      <div class="jmos-dial-card">
        <div class="jmos-dial-title">${esc(title)}</div>
        <svg viewBox="0 0 140 80" class="jmos-dial-svg" aria-hidden="true">
          <path d="M 16 70 A 54 54 0 0 1 124 70" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="8" stroke-linecap="round" />
          <path d="M 16 70 A 54 54 0 0 1 124 70" fill="none" stroke="url(#tl-lock-prism)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(score * 1.7).toFixed(1)} 200" opacity="0.92" />
          <g transform="translate(70,70) rotate(${angleDeg.toFixed(1)})">
            <line x1="0" y1="0" x2="0" y2="-44" stroke="${toneColor}" stroke-width="2.6" stroke-linecap="round" />
            <circle cx="0" cy="0" r="4.5" fill="${toneColor}" />
          </g>
        </svg>
        <div class="ob-mono jmos-dial-val" style="color:${toneColor};">${esc(valueStr)}</div>
        <div class="jmos-dial-sub">${esc(subLabel)}</div>
      </div>
    `;
  }

  function synthesizeWorkerDossier(raw) {
    if (!raw || !raw.ok) return null;
    const px = Number(raw.price || 0);
    const fs = raw.finviz_stats || {};
    const bars = Array.isArray(raw.daily_1y) ? raw.daily_1y : [];
    const firstC = bars.length ? Number(bars[0].c ?? bars[0].close) : null;
    const perf1y = firstC && px ? ((px - firstC) / firstC) * 100 : null;
    return {
      ticker: String(raw.ticker || '').toUpperCase(),
      name: raw.name || raw.ticker,
      type: raw.type || 'ETF',
      sector: raw.exchange || 'US Market',
      theme: raw.ticker === 'QLD' ? 'Core 2x Nasdaq-100 Benchmark' : 'On-Demand Live Quote',
      price: px,
      prev_close: raw.prev_close ?? px,
      change_pct: raw.change_pct ?? 0,
      on_demand: true,
      perf_1y_pct: perf1y,
      finviz_stats: fs,
      daily_1y: bars,
      news: Array.isArray(raw.news) ? raw.news : [],
      analyst: { upgrades_downgrades: [] },
      sigma_gex: {
        option_source: 'LIVE_EDGE',
        anchor_price: px,
        opex_anchor_price: px,
        upper_1s: Number((px * 1.07).toFixed(2)),
        lower_1s: Number((px * 0.93).toFixed(2)),
        band_width_pct: 7.0,
        z_score: 0,
        tl_range: 50,
        gamma_regime: 'LONG_GAMMA',
        gex_s1: Number((px * 0.94).toFixed(2)),
        gex_r1: Number((px * 1.06).toFixed(2)),
        zero_gamma: px,
      },
      falsification: { status: 'INTACT', triggered_count: 0, conditions: [] },
      valuation: null,
    };
  }

  async function loadTickerDetail(sym) {
    const clean = String(sym || '').trim().toUpperCase();
    if (!clean) return null;
    if (JSTATE.detailCache[clean]) return JSTATE.detailCache[clean];
    const fromStatic = await fetchJsonSafe(`${DATA_BASE}/tickers/${encodeURIComponent(clean)}.json`, 6500);
    if (fromStatic) {
      JSTATE.detailCache[clean] = fromStatic;
      return fromStatic;
    }
    const fromWorker = await fetchJsonSafe(`${WORKER_BASE}/api/quote?ticker=${encodeURIComponent(clean)}`, 6500);
    if (fromWorker && fromWorker.ok) {
      const synth = synthesizeWorkerDossier(fromWorker);
      JSTATE.detailCache[clean] = synth;
      return synth;
    }
    return null;
  }

  function getSnapMap() {
    const map = {};
    ((JSTATE.snapshot && JSTATE.snapshot.tickers) || []).forEach((t) => { map[t.ticker] = t; });
    if (JSTATE.qldQuote && !map.QLD) {
      map.QLD = {
        ticker: 'QLD',
        name: JSTATE.qldQuote.name || 'ProShares Ultra QQQ (2x)',
        type: 'ETF',
        sector: 'Index Core',
        price: JSTATE.qldQuote.price,
        change_pct: JSTATE.qldQuote.change_pct,
        tl_range: 50,
        tl_state: 'ON_LINE',
      };
    }
    return map;
  }

  function mergeVaultStocksIntoFollows() {
    const v = V();
    if (!v) return;
    const st = v.getState();
    const vaultStocks = (st.notes || []).filter((n) => n.folder === '6. Resources/Stocks');
    let changed = false;
    vaultStocks.forEach((n) => {
      const tk = String((n.props && n.props.ticker) || n.name.split(' ')[0] || '').toUpperCase();
      if (tk && /^[A-Z0-9.\-]{1,8}$/.test(tk) && !JSTATE.follows.some((f) => f.ticker === tk)) {
        JSTATE.follows.push({ ticker: tk, role: /보유|holding|core/i.test(String(n.props && n.props.position)) ? '보유' : '관찰' });
        changed = true;
      }
    });
    if (changed) saveJsonLS(LS_KEYS.follows, JSTATE.follows);
  }

  // ---------- 2. Vault Direct Commit + Offline Queue Helper ----------
  function reloadSyncQueueFromStorage() {
    JSTATE.syncQueue = loadJsonLS(LS_KEYS.syncQueue, []);
    renderSyncQueueBanner();
  }

  // 저장 경로는 app.js의 saveNoteToVaultOrQueue 하나로 통일한다. 여기서는 결과 안내와 오류 기록만 한다.
  async function commitNoteToVaultOrQueue(relPath, markdownContent, commitMsg, opts) {
    const v = V();
    if (!v) return { synced: false, queued: false };
    const res = await v.saveNoteToVaultOrQueue(relPath, markdownContent, commitMsg, opts);
    return reportSaveResult(res, relPath);
  }

  // 새 노트 전용: 같은 이름이 있으면 덮어쓰지 않고 번호를 붙인다. 실제 저장 경로는 res.path.
  async function createNoteInVault(relPath, markdownContent, commitMsg) {
    const v = V();
    if (!v) return { synced: false, queued: false, path: relPath };
    const res = await v.createNote(relPath, markdownContent, commitMsg);
    return reportSaveResult(res, res.path);
  }

  function reportSaveResult(res, relPath) {
    const v = V();
    JSTATE.syncErrors = JSTATE.syncErrors || {};
    if (res.synced) delete JSTATE.syncErrors[relPath];
    else if (res.error) JSTATE.syncErrors[relPath] = String(res.error.message || res.error);
    toast(res.synced || res.queued ? v.describeSaveResult(res, res.synced ? `✓ 볼트 저장 완료: ${relPath}` : '✓ 로컬에 보관했습니다. 🔒 연결 후 동기화됩니다') : v.describeSaveResult(res, ''));
    renderSyncQueueBanner();
    return res;
  }

  async function putWithConflictRetry(v, item) {
    // baseSha가 있는 항목은 편집을 시작한 뒤 원격이 바뀌었는지 확인한다. 예전 형식 항목은 그대로 최신 sha로 저장한다.
    const put = () => v.ghPutFile(item.path, item.content, item.msg, undefined, { baseSha: item.baseSha });
    try {
      return await put();
    } catch (err) {
      const msg = String(err && err.message ? err.message : err);
      const isConflict = (err && err.status === 409) || msg.includes('(409)');
      if (!isConflict) throw err;
      // 409 충돌 시 최신 sha를 다시 조회하여 1회 재시도
      return await put();
    }
  }

  async function flushSyncQueue() {
    const v = V();
    if (!v || !v.getState().token) {
      if (v) v.openAuthModal();
      return;
    }
    if (JSTATE.isSyncing) {
      toast('이미 순차 동기화를 진행 중입니다.');
      return;
    }
    if (!JSTATE.syncQueue.length) {
      toast('동기화 대기 중인 항목이 없습니다.');
      renderSyncQueueBanner();
      return;
    }
    JSTATE.isSyncing = true;
    JSTATE.syncErrors = JSTATE.syncErrors || {};
    renderSyncQueueBanner();

    const snapshot = [...JSTATE.syncQueue];
    let okCount = 0;
    let failCount = 0;

    try {
      for (const item of snapshot) {
        try {
          const res = await putWithConflictRetry(v, item);
          v.upsertNoteInMemory((res && res.savedAsCopy) || item.path, item.content, false);
          if (res && res.savedAsCopy) await v.refreshNoteFromGitHub(item.path).catch(() => {});
          delete JSTATE.syncErrors[item.path];
          okCount += 1;
          // 실제 200/201 성공한 항목만 대기열에서 개별 제거
          const idx = JSTATE.syncQueue.findIndex((x) => x.path === item.path && x.at === item.at);
          if (idx >= 0) {
            JSTATE.syncQueue.splice(idx, 1);
            saveJsonLS(LS_KEYS.syncQueue, JSTATE.syncQueue);
          }
        } catch (err) {
          failCount += 1;
          JSTATE.syncErrors[item.path] = String(err && err.message ? err.message : err);
        }
      }
    } finally {
      JSTATE.isSyncing = false;
    }

    renderSyncQueueBanner();
    if (failCount === 0) {
      toast(`✓ 대기 중이던 ${okCount}건을 비공개 볼트에 저장했습니다.`);
    } else {
      toast(`⚠ ${okCount}건 커밋 완료, ${failCount}건 실패 (실패 항목은 로컬 대기열에 안전하게 보존됨)`);
    }
    v.renderAll();
  }

  function buildSyncQueueMarkdown(items) {
    return items
      .map((item, idx) => {
        return [
          `# [${idx + 1}] ${item.path}`,
          `- 시각: ${item.at || ''}`,
          `- 커밋 메시지: ${item.msg || ''}`,
          '',
          item.content || '',
        ].join('\n');
      })
      .join('\n\n---\n\n');
  }

  async function copySyncQueueAll() {
    if (!JSTATE.syncQueue.length) {
      toast('복사할 대기 메모가 없습니다.');
      return;
    }
    const text = buildSyncQueueMarkdown(JSTATE.syncQueue);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      toast(`✓ 대기 메모 ${JSTATE.syncQueue.length}건 전체를 클립보드에 복사했습니다.`);
    } catch (err) {
      toast(`ERROR — 클립보드 복사 실패: ${err.message}`);
    }
  }

  function triggerBlobDownload(filename, contentStr, mimeType) {
    const blob = new Blob([contentStr], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadSyncQueueMd() {
    if (!JSTATE.syncQueue.length) {
      toast('백업할 대기 메모가 없습니다.');
      return;
    }
    const md = buildSyncQueueMarkdown(JSTATE.syncQueue);
    const fname = `jmos-pending-notes-${todayStr()}.md`;
    triggerBlobDownload(fname, md, 'text/markdown;charset=utf-8');
    toast(`✓ ${fname} 백업 다운로드 완료`);
  }

  function downloadSyncQueueJson() {
    if (!JSTATE.syncQueue.length) {
      toast('백업할 대기 메모가 없습니다.');
      return;
    }
    const json = JSON.stringify(JSTATE.syncQueue, null, 2);
    const fname = `jmos-pending-notes-${todayStr()}.json`;
    triggerBlobDownload(fname, json, 'application/json;charset=utf-8');
    toast(`✓ ${fname} 백업 다운로드 완료`);
  }

  function toggleSyncQueueDetails() {
    JSTATE.syncBannerExpanded = !JSTATE.syncBannerExpanded;
    renderSyncQueueBanner();
  }

  function syncQueueToMemory() {
    const v = V();
    if (!v || !Array.isArray(JSTATE.syncQueue) || !JSTATE.syncQueue.length) return;
    const st = v.getState();
    if (st.mode === 'locked') return;
    for (const item of JSTATE.syncQueue) {
      if (item && item.path && typeof item.content === 'string') {
        v.upsertNoteInMemory(item.path, item.content, false);
      }
    }
  }

  async function clearSyncQueueWithConfirm() {
    if (!JSTATE.syncQueue.length) return;
    const v = V();
    const msg = '로컬 동기화 대기열을 비울까요? 이미 볼트에 커밋되었거나 백업을 완료한 경우에만 실행하세요.';
    const ok = (v && typeof v.openConfirmDialog === 'function')
      ? await v.openConfirmDialog({
          title: '로컬 대기열 비우기',
          message: msg,
          confirmText: '비우기',
          cancelText: '취소',
          danger: true,
        })
      : (typeof window.confirm === 'function' ? window.confirm(msg) : true);
    if (!ok) return;
    JSTATE.syncQueue = [];
    JSTATE.syncErrors = {};
    saveJsonLS(LS_KEYS.syncQueue, []);
    renderSyncQueueBanner();
    if (v) v.renderAll();
    toast('✓ 로컬 대기열을 비웠습니다.');
  }

  function renderSyncQueueBanner() {
    const host = document.getElementById('jmos-sync-queue-banner');
    if (!host) return;
    const queue = Array.isArray(JSTATE.syncQueue) ? JSTATE.syncQueue : [];
    if (!queue.length) {
      host.innerHTML = '';
      host.style.display = 'none';
      return;
    }
    host.style.display = 'block';
    const expanded = Boolean(JSTATE.syncBannerExpanded);
    const syncing = Boolean(JSTATE.isSyncing);
    const errors = JSTATE.syncErrors || {};

    const itemsHtml = expanded
      ? `<div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;">
          ${queue
            .map((item, idx) => {
              const errMsg = errors[item.path];
              return `
                <div style="padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--glass-surface, rgba(255,255,255,0.65));">
                  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;margin-bottom:6px;">
                    <strong>${idx + 1}. ${esc(item.path)}</strong>
                    <span class="ob-mono" style="color:var(--muted);">${esc(item.at || '')}</span>
                  </div>
                  ${errMsg ? `<div style="font-size:11.5px;color:var(--sig-falsified, #dc2626);margin-bottom:6px;">최근 오류: ${esc(errMsg)}</div>` : ''}
                  <pre style="margin:0;white-space:pre-wrap;word-break:break-word;font-size:12px;max-height:220px;overflow:auto;padding:8px;border-radius:8px;background:rgba(15,23,42,0.04);">${esc(item.content || '')}</pre>
                </div>
              `;
            })
            .join('')}
        </div>`
      : '';

    host.innerHTML = `
      <div class="ob-block" style="margin-bottom:12px;padding:12px 14px;border-radius:14px;border:1px solid var(--sig-warning-border, #d97706);background:var(--sig-warning-bg, rgba(245,158,11,0.1));">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div style="font-size:13px;">
            <strong>📤 동기화 대기 중 (${queue.length}건)</strong>
            <span style="color:var(--muted);margin-left:6px;">GitHub 커밋 성공 확인 전까지 로컬에 안전하게 보관됩니다.</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="ob-btn ob-btn--primary ob-btn--xs" onclick="window.JMOS.flushSyncQueue()" ${syncing ? 'disabled' : ''}>${syncing ? '순차 동기화 중...' : '지금 재동기화'}</button>
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS.toggleSyncQueueDetails()">${expanded ? '원문 접기' : '원문 보기'}</button>
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS.copySyncQueueAll()">전체 복사</button>
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS.downloadSyncQueueMd()">.md 백업</button>
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS.downloadSyncQueueJson()">.json 백업</button>
            <button type="button" class="ob-btn ob-btn--xs" onclick="window.JMOS.clearSyncQueueWithConfirm()">대기열 비우기</button>
          </div>
        </div>
        ${itemsHtml}
      </div>
    `;
  }

  function renderVaultRibbon() {
    const v = V();
    const st = v ? v.getState() : { mode: 'locked', token: '' };
    const pending = JSTATE.syncQueue.length;
    if (st.token && !pending) return '';
    return `
      <div class="jmos-vault-ribbon">
        <span>
          ${st.token
            ? `📤 미동기화 로컬 클리핑 <strong>${pending}건</strong>이 있습니다.`
            : (st.mode === 'public_readonly'
              ? `📖 <strong>노트 ${st.notes.length}건 읽기 전용 열람 중</strong> — 편집과 저장은 <strong>🔒 볼트 연결</strong> 후 할 수 있습니다.${pending ? ` (로컬 대기 ${pending}건)` : ''}`
              : `🔒 비공개 볼트 미연결 상태 — 매크로·종목 분석과 로컬 보관은 지금도 가능하며, <strong>볼트를 연결</strong>하면 GitHub 볼트에 저장됩니다.${pending ? ` (대기 ${pending}건)` : ''}`)}
        </span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${st.token && pending
            ? `<button class="ob-btn ob-btn--primary ob-btn--xs" type="button" onclick="window.JMOS.flushSyncQueue()">볼트 일괄 커밋 (${pending}) ↗</button>`
            : `<button class="ob-btn ob-btn--xs" type="button" onclick="window.__JMOS_VAULT__ && window.__JMOS_VAULT__.openAuthModal()">AUTH 🔒 연결</button>`}
        </div>
      </div>
    `;
  }

  // ---------- 3. PRIORITY 1: MACRO ANALYSIS HUB ----------
  function getUnifiedMacroClips() {
    const localList = Array.isArray(JSTATE.macroClips) ? JSTATE.macroClips : [];
    const vaultList = [];
    const v = V();
    if (v && v.getState().mode !== 'locked') {
      const notes = v.getState().notes || [];
      notes.forEach((n) => {
        const isMacroClip =
          n.path.startsWith('10. Equity Desk/01_Macro_Desk/Clippings/') ||
          (n.props && (n.props.entity === '매크로뉴스' || n.props.category === 'macro_clip'));
        if (isMacroClip && !localList.some((c) => c.vaultPath === n.path)) {
          vaultList.push({
            id: 'v_' + n.path,
            title: n.name,
            source: (n.props && n.props.source) || '볼트',
            stance: (n.props && n.props.macro_stance) || 'neutral',
            summary: (n.props && n.props.summary) || (n.body || '').replace(/^#+\s.*$/gm, '').trim().slice(0, 220),
            url: (n.props && n.props.url) || '',
            date: (n.props && n.props.captured) || n.mtime || '',
            vaultPath: n.path,
            fromVault: true,
          });
        }
      });
    }
    return [...localList, ...vaultList].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function getAutoMacroNews() {
    const feed = JSTATE.news || {};
    const pool = [...(feed.picks || []), ...(feed.items || [])];
    const seen = new Set();
    const out = [];
    for (const it of pool) {
      const key = it.url || it.title;
      if (!key || seen.has(key)) continue;
      const hay = `${it.title || ''} ${it.title_ko || ''} ${it.summary_ko || ''}`.toLowerCase();
      const isMacro = it.category === 'macro' || MACRO_KEYWORDS.some((kw) => hay.includes(kw));
      if (!isMacro) continue;
      seen.add(key);
      out.push(it);
      if (out.length >= 24) break;
    }
    return out;
  }

  function getSpread10y2y(macro) {
    if (macro && macro.spread_10y_2y != null && !isNaN(Number(macro.spread_10y_2y))) {
      return Number(macro.spread_10y_2y);
    }
    const yc = macro && Array.isArray(macro.yield_curve) ? macro.yield_curve : [];
    const y10 = yc.find((x) => String(x.tenor).toUpperCase() === '10Y');
    const y2 = yc.find((x) => String(x.tenor).toUpperCase() === '2Y');
    if (y10 && y2 && y10.current != null && y2.current != null) {
      return Number(y10.current) - Number(y2.current);
    }
    return NaN;
  }

  function computeQldGuard(macro, futures, myClips) {
    const reg = (macro && macro.regime) || {};
    const regId = String(reg.current_regime || reg.id || reg.name || 'GOLDILOCKS').toUpperCase();
    const spread = getSpread10y2y(macro);
    const vixAsset = ((futures && futures.assets) || []).find((a) => String(a.symbol || a.ticker || '').includes('VIX') || /VIX/i.test(a.name || ''));
    const proxiesRaw = macro && macro.market_proxies;
    const proxiesList = Array.isArray(proxiesRaw)
      ? proxiesRaw
      : (proxiesRaw && typeof proxiesRaw === 'object' ? Object.entries(proxiesRaw).map(([k, v]) => (typeof v === 'object' ? { symbol: k, ...v } : { symbol: k, value: v })) : []);
    const vixProxy = proxiesList.find((p) => /VIX/i.test(String(p.ticker || p.symbol || p.name || '')));
    const vix = vixAsset
      ? Number(vixAsset.price_num ?? vixAsset.price)
      : (vixProxy ? Number(vixProxy.value ?? vixProxy.price ?? vixProxy.latest) : Number((macro && macro.vix) || 17));

    // Factor in user's own clipped macro news (recent 10 clips)
    const recentClips = myClips.slice(0, 10);
    const clipBull = recentClips.filter((c) => c.stance === 'bullish').length;
    const clipBear = recentClips.filter((c) => c.stance === 'bearish').length;

    let score = 60;
    if (regId.includes('GOLDILOCKS')) score += 18;
    else if (regId.includes('REFLATION')) score += 8;
    else if (regId.includes('STAGFLATION')) score -= 22;
    else if (regId.includes('DEFLATION') || regId.includes('RECESSION')) score -= 18;

    if (!isNaN(vix)) {
      if (vix <= 16) score += 10;
      else if (vix >= 25) score -= 18;
      else if (vix >= 20) score -= 8;
    }
    if (!isNaN(spread) && spread < 0) score -= 10;
    score += Math.max(-15, Math.min(15, (clipBull - clipBear) * 4));
    score = Math.max(10, Math.min(95, Math.round(score)));

    let mode = '표준 유지 (QLD 55~70%)';
    let cls = 'cruise';
    let advice = '성장·물가 균형 구간. QLD 코어를 중심으로 유지하면서 다모다란 저평가 + 1σ 눌림 종목에만 선별 알파 비중 배분.';
    if (score >= 72) {
      mode = '공격 유지 (QLD 70~80%)';
      cls = 'lock';
      advice = '우호적 거시·변동성 환경. QLD 코어 비중을 높게 유지하고 주도주 돌파·눌림에 적극 대응.';
    } else if (score < 45) {
      mode = '방어 축소 (QLD 35~50% · 현금 확대)';
      cls = 'falsified';
      advice = '거시 역풍 또는 변동성 경계 신호. 레버리지(QLD) 비중을 줄이고 현금·안전마진 25%↑ 초우량주 중심으로 방어.';
    }
    return { score, mode, cls, advice, vix: isNaN(vix) ? null : vix, spread: isNaN(spread) ? null : spread, clipBull, clipBear };
  }

  function buildMacroQuadrantSvg(macro) {
    const reg = (macro && macro.regime) || {};
    const rawTraj = Array.isArray(reg.trajectory_4m) && reg.trajectory_4m.length
      ? reg.trajectory_4m
      : (Array.isArray(reg.trajectory) && reg.trajectory.length ? reg.trajectory : [{ month: 'NOW', growth_z: reg.growth_z ?? 0.4, inflation_z: reg.inflation_z ?? 0.2 }]);
    const W = 420, H = 220, cx = W / 2, cy = H / 2;
    const mapX = (g) => cx + Math.max(-2.2, Math.min(2.2, Number(g || 0))) * 74;
    const mapY = (inf) => cy - Math.max(-2.2, Math.min(2.2, Number(inf || 0))) * 38;
    const pts = rawTraj.map((p) => ({
      x: mapX(p.growth_z ?? p.growth),
      y: mapY(p.inflation_z ?? p.inflation),
      label: p.month || p.label || '',
    }));
    const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const last = pts[pts.length - 1];
    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="4분면 거시 레짐">
        <rect x="8" y="8" width="${cx - 10}" height="${cy - 10}" rx="8" fill="rgba(248,113,113,0.08)" />
        <rect x="${cx + 2}" y="8" width="${cx - 10}" height="${cy - 10}" rx="8" fill="rgba(251,191,36,0.08)" />
        <rect x="8" y="${cy + 2}" width="${cx - 10}" height="${cy - 10}" rx="8" fill="rgba(96,165,250,0.08)" />
        <rect x="${cx + 2}" y="${cy + 2}" width="${cx - 10}" height="${cy - 10}" rx="8" fill="rgba(52,211,153,0.10)" />
        <line x1="8" y1="${cy}" x2="${W - 8}" y2="${cy}" stroke="rgba(148,163,184,0.35)" stroke-dasharray="3 3" />
        <line x1="${cx}" y1="8" x2="${cx}" y2="${H - 8}" stroke="rgba(148,163,184,0.35)" stroke-dasharray="3 3" />
        <text x="18" y="26" fill="var(--down)" font-size="10.5" font-weight="700">스태그플레이션 (성장↓ 물가↑)</text>
        <text x="${W - 18}" y="26" text-anchor="end" fill="var(--warning)" font-size="10.5" font-weight="700">리플레이션 (성장↑ 물가↑)</text>
        <text x="18" y="${H - 16}" fill="var(--info)" font-size="10.5" font-weight="700">디플레이션 (성장↓ 물가↓)</text>
        <text x="${W - 18}" y="${H - 16}" text-anchor="end" fill="var(--up)" font-size="10.5" font-weight="700">골디락스 (성장↑ 물가↓)</text>
        ${pts.length > 1 ? `<path d="${pathD}" fill="none" stroke="#A78BFA" stroke-width="2.2" stroke-dasharray="4 3" />` : ''}
        ${pts.map((p, idx) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${idx === pts.length - 1 ? 6 : 3.5}" fill="${idx === pts.length - 1 ? '#C084FC' : '#64748B'}" />`).join('')}
        <text x="${Math.min(W - 44, Math.max(18, last.x + 10)).toFixed(1)}" y="${Math.max(22, last.y - 8).toFixed(1)}" fill="var(--ink-1)" font-size="10.5" font-weight="700" font-family="var(--font-mono)">NOW</text>
      </svg>
    `;
  }

  function buildYieldCurveSvg(macro) {
    const ycRaw = macro && macro.yield_curve;
    let cur = [];
    let prev = [];
    if (Array.isArray(ycRaw) && ycRaw.length) {
      cur = ycRaw.map((x) => ({ tenor: x.tenor, yield: Number(x.current) })).filter((x) => !isNaN(x.yield));
      prev = ycRaw.map((x) => ({ tenor: x.tenor, yield: Number(x.three_months_ago) })).filter((x) => !isNaN(x.yield));
    } else if (ycRaw && Array.isArray(ycRaw.current)) {
      cur = ycRaw.current;
      prev = Array.isArray(ycRaw.prev_3m) ? ycRaw.prev_3m : [];
    }
    if (!cur.length) {
      return '<div class="muted ob-mono" style="padding:36px 12px;text-align:center;font-size:12px;">미국 국채 수익률 곡선 데이터 로딩 중...</div>';
    }
    const vals = [...cur.map((x) => Number(x.yield)), ...prev.map((x) => Number(x.yield))].filter((v) => !isNaN(v));
    const minY = Math.min(...vals) - 0.25;
    const maxY = Math.max(...vals) + 0.25;
    const W = 420, H = 220, pL = 42, pR = 20, pT = 20, pB = 30;
    const xOf = (i) => pL + (cur.length > 1 ? (i / (cur.length - 1)) * (W - pL - pR) : 0);
    const yOf = (v) => pT + ((maxY - v) / Math.max(0.2, maxY - minY)) * (H - pT - pB);
    const dCur = cur.map((x, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(x.yield).toFixed(1)}`).join(' ');
    const dPrev = prev.length === cur.length
      ? prev.map((x, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(x.yield).toFixed(1)}`).join(' ')
      : '';
    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="미국 국채 수익률 곡선">
        ${[minY + 0.2, (minY + maxY) / 2, maxY - 0.2].map((g) => `
          <line x1="${pL}" y1="${yOf(g).toFixed(1)}" x2="${W - pR}" y2="${yOf(g).toFixed(1)}" stroke="rgba(148,163,184,0.16)" stroke-dasharray="2 4" />
          <text x="${pL - 6}" y="${(yOf(g) + 4).toFixed(1)}" text-anchor="end" fill="var(--ink-3)" font-size="10" font-family="var(--font-mono)">${g.toFixed(1)}%</text>
        `).join('')}
        ${dPrev ? `<path d="${dPrev}" fill="none" stroke="rgba(148,163,184,0.55)" stroke-width="1.6" stroke-dasharray="4 4" />` : ''}
        <path d="${dCur}" fill="none" stroke="#38BDF8" stroke-width="2.6" stroke-linecap="round" />
        ${cur.map((x, i) => `
          <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(x.yield).toFixed(1)}" r="3.6" fill="#38BDF8" />
          <text x="${xOf(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="var(--ink-3)" font-size="10" font-family="var(--font-mono)">${esc(x.tenor)}</text>
          <text x="${xOf(i).toFixed(1)}" y="${(yOf(x.yield) - 8).toFixed(1)}" text-anchor="middle" fill="var(--ink-1)" font-size="9.5" font-family="var(--font-mono)">${Number(x.yield).toFixed(2)}</text>
        `).join('')}
      </svg>
    `;
  }

  function renderMacroView(container) {
    if (!JSTATE.loaded && !JSTATE.loading) {
      ensureCoreData();
    }
    const macro = JSTATE.macro || {};
    const reg = macro.regime || {};
    const pb = reg.playbook && typeof reg.playbook === 'object' ? reg.playbook : {};
    const regBadgeLabel = pb.label_ko || reg.label_ko || reg.current_regime || reg.name || 'LOADING...';
    const regPlaybookText = typeof reg.playbook === 'string' ? reg.playbook : (pb.summary_ko || '');
    const futures = (JSTATE.futures && JSTATE.futures.assets) || [];
    const calMacro = (JSTATE.calendar && JSTATE.calendar.macro_events) || [];
    const myClips = getUnifiedMacroClips();
    const autoNews = getAutoMacroNews();
    const filteredAuto = JSTATE.macroNewsFilter === 'ALL'
      ? autoNews
      : autoNews.filter((n) => (n.sentiment || 'neutral') === JSTATE.macroNewsFilter);
    const guard = computeQldGuard(macro, JSTATE.futures, myClips);
    const qld = JSTATE.qldQuote;
    const v = V();
    const hasVaultMacro = v && v.getState().byPath && v.getState().byPath['10. Equity Desk/01_Macro_Desk/US_Macro_Pulse.md'];
    const hasVaultSnap = v && v.getState().byPath && v.getState().byPath['9. Wiki/매크로 스냅샷.md'];
    renderLiveTickerTape();
    const v18 = window.JMOS_V18 || null;

    const vixScore = guard.vix != null ? Math.max(5, Math.min(95, 100 - (guard.vix - 10) * 3.8)) : 65;
    const spreadScore = guard.spread != null ? Math.max(5, Math.min(95, 50 + guard.spread * 35)) : 55;
    const clipTotal = guard.clipBull + guard.clipBear;
    const clipScore = clipTotal > 0 ? Math.round((guard.clipBull / clipTotal) * 100) : 50;
    const dialsHtml = [
      buildAnalogDialHtml('QLD 코어 점수', `${guard.score} / 100`, guard.score, guard.score >= 72 ? '공격 유지' : (guard.score < 45 ? '방어 축소' : '표준 유지'), guard.score >= 72 ? 'good' : (guard.score < 45 ? 'bad' : 'violet')),
      buildAnalogDialHtml('VIX 변동성', guard.vix != null ? guard.vix.toFixed(1) : '—', vixScore, guard.vix != null && guard.vix < 18 ? '안정 구간' : (guard.vix >= 24 ? '공포 경계' : '보통 변동'), guard.vix != null && guard.vix < 18 ? 'good' : (guard.vix >= 24 ? 'bad' : 'warn')),
      buildAnalogDialHtml('10Y - 2Y 금리차', guard.spread != null ? `${guard.spread >= 0 ? '+' : ''}${guard.spread.toFixed(2)}%p` : '—', spreadScore, guard.spread != null && guard.spread >= 0 ? '정상 우상향' : '장단기 역전', guard.spread != null && guard.spread >= 0 ? 'good' : 'bad'),
      buildAnalogDialHtml('내 클리핑 센티먼트', `▲${guard.clipBull} / ▼${guard.clipBear}`, clipScore, clipTotal > 0 ? `최근 ${clipTotal}건 반영` : '클리핑 대기', clipScore >= 60 ? 'good' : (clipScore <= 40 && clipTotal > 0 ? 'bad' : 'violet')),
    ].join('');

    container.innerHTML = `
      ${renderVaultRibbon()}
      ${v18 && v18.renderCloudStatusRibbon ? v18.renderCloudStatusRibbon() : ''}
      ${v18 && v18.renderMorningBriefing ? v18.renderMorningBriefing(macro, guard) : ''}

      <!-- 1. Macro Hero + 4 Analog Needle Dials + QLD Core Position Guard -->
      <section class="jmos-macro-hero">
        <div class="ob-card ob-card--elevated" style="margin-bottom:0;">
          <div class="ob-card__head">
            <div>
              <div class="jmos-kicker">J·MOS THREE-STAR MACRO COMMAND · GLOBAL REGIME &amp; QLD CORE GUARD</div>
              <div style="font-size:18px;font-weight:800;margin-top:2px;">글로벌 매크로 진단 · QLD 코어 비중 가드</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <span class="sig-badge ${guard.cls}">${esc(regBadgeLabel)}</span>
              ${hasVaultMacro ? `<button class="ob-btn ob-btn--xs" type="button" data-note-path="10. Equity Desk/01_Macro_Desk/US_Macro_Pulse.md">볼트 매크로 펄스 ↗</button>` : ''}
              ${hasVaultSnap ? `<button class="ob-btn ob-btn--xs" type="button" data-note-path="9. Wiki/매크로 스냅샷.md">매크로 스냅샷 ↗</button>` : ''}
            </div>
          </div>
          <div class="ob-card__body">
            <div class="jmos-dials-grid">${dialsHtml}</div>
            <div class="jmos-qld-guard-grid" style="margin-top:14px;">
              <div class="jmos-guard-box">
                <div class="jmos-kicker">QLD 코어 레버리지 가이드 (점수 ${guard.score}/100)</div>
                <div style="font-size:17px;font-weight:800;margin:5px 0;color:var(--ink-1);">${esc(guard.mode)}</div>
                <div style="font-size:12.5px;color:var(--ink-2);line-height:1.55;">${esc(guard.advice)}</div>
                <div class="jmos-guard-pills">
                  <span class="ob-badge">QLD ${qld ? `${fmtPx(qld.price)} (${fmtPct(qld.change_pct)})` : '연결 중'}</span>
                  <span class="ob-badge">US 10Y ${macro.us10y_yield != null ? Number(macro.us10y_yield).toFixed(2) + '%' : '—'}</span>
                  <span class="ob-badge">10Y-2Y ${guard.spread != null ? (guard.spread >= 0 ? '+' : '') + guard.spread.toFixed(2) + '%p' : '—'}</span>
                  <span class="ob-badge">VIX ${guard.vix != null ? guard.vix.toFixed(1) : '—'}</span>
                  <span class="ob-badge">내 클리핑 반영: ▲${guard.clipBull} / ▼${guard.clipBear}</span>
                </div>
              </div>

              <div class="jmos-verdict-box">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <span class="jmos-kicker">내 매크로 판정 한 줄 (직접 수정·누적)</span>
                  <button class="ob-btn ob-btn--xs ob-btn--primary" type="button" onclick="window.JMOS.saveMacroVerdict()">저장</button>
                </div>
                <textarea id="jmos-macro-verdict-input" class="textarea" style="min-height:82px;font-size:12.5px;" placeholder="예: 리플레이션 구간 — 고용 둔화 여부 확인 전까지 QLD 65% 유지, 반도체 눌림목 분할 매수...">${esc(JSTATE.macroVerdict)}</textarea>
              </div>
            </div>

            <div class="grid-2" style="margin-top:16px;">
              <div class="jmos-subpanel">
                <div class="jmos-kicker" style="margin-bottom:6px;">4-QUADRANT MACRO REGIME (성장 × 인플레이션 4개월 궤적)</div>
                ${buildMacroQuadrantSvg(macro)}
                ${regPlaybookText ? `<div style="font-size:12px;color:var(--ink-2);margin-top:8px;line-height:1.5;">${esc(regPlaybookText)}</div>` : ''}
              </div>
              <div class="jmos-subpanel">
                <div class="jmos-kicker" style="margin-bottom:6px;">US TREASURY YIELD CURVE (현재 실선 vs 3개월 전 점선)</div>
                ${buildYieldCurveSvg(macro)}
                <div class="ob-mono" style="font-size:11px;color:var(--ink-3);margin-top:8px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
                  <span>마틴센 3-Sector 체크: 실물·금융·정부재정 흐름 점검</span>
                  <span>기준 ${(macro.generated_at || '').slice(0, 10) || todayStr()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 1.5. QQQ · QLD · TQQQ Dynamic Positioning, Daily ₩120k DCA & 16.8y/27y Backtest Desk (v18 #3) -->
      ${v18 && v18.renderIndexPositioningDesk ? v18.renderIndexPositioningDesk(macro, guard) : ''}

      <!-- 2. CORE PRIORITY: Unified Macro News (My Clipped Macro News + Auto Major Macro News) -->
      <section class="grid-2" style="margin-top:16px;align-items:start;">
        <!-- LEFT: User's Clipped Macro News (Immediately reflected in Macro Analysis & Vault) -->
        <div class="ob-card ob-card--elevated" style="margin-bottom:0;">
          <div class="ob-card__head">
            <div>
              <div class="jmos-kicker">MY CLIPPED MACRO INTELLIGENCE · 매크로 판정에 즉시 반영</div>
              <div style="font-size:15px;font-weight:800;">📎 내가 클리핑한 매크로 뉴스 · 관점 (${myClips.length})</div>
            </div>
            <button class="ob-btn ob-btn--xs ob-btn--primary" type="button" onclick="window.JMOS.openCaptureModal('macro')">확장 편집기 ↗</button>
          </div>
          <div class="ob-card__body">
            <div class="jmos-inline-clipper">
              <div style="display:grid;grid-template-columns:1fr 126px 116px;gap:6px;margin-bottom:6px;">
                <input id="jmos-mclip-title" class="input" style="font-size:12.5px;" placeholder="SaveTicker / 블룸버그 / 마틴센 매크로 뉴스 제목..." />
                <select id="jmos-mclip-source" class="input" style="font-size:12px;">
                  <option value="SaveTicker">SaveTicker</option>
                  <option value="Bloomberg">Bloomberg</option>
                  <option value="FT / WSJ">FT / WSJ</option>
                  <option value="마틴센/공부">마틴센/공부</option>
                  <option value="직접 메모">직접 메모</option>
                </select>
                <select id="jmos-mclip-stance" class="input" style="font-size:12px;">
                  <option value="bullish">▲ 리스크온</option>
                  <option value="neutral" selected>◆ 중립/관찰</option>
                  <option value="bearish">▼ 리스크오프</option>
                </select>
              </div>
              <textarea id="jmos-mclip-body" class="textarea" style="min-height:68px;font-size:12.5px;" placeholder="핵심 수치·내용과 내 QLD/매크로 해석을 적어두면 상단 QLD 비중 가드와 볼트에 반영됩니다..."></textarea>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:7px;flex-wrap:wrap;">
                <input id="jmos-mclip-url" class="input" style="flex:1;min-width:160px;font-size:11.5px;" placeholder="원문 URL (선택)" />
                <button class="ob-btn ob-btn--primary ob-btn--sm" type="button" onclick="window.JMOS.submitInlineMacroClip()">💾 매크로에 반영 · 볼트 저장</button>
              </div>
            </div>

            <div class="jmos-clip-list" style="margin-top:12px;">
              ${myClips.length ? myClips.slice(0, 15).map((c) => `
                <article class="jmos-clip-item stance-${esc(c.stance || 'neutral')}">
                  <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">
                    <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
                      <span class="jmos-sent-tag ${esc(c.stance || 'neutral')}">${c.stance === 'bullish' ? '▲ 리스크온' : (c.stance === 'bearish' ? '▼ 리스크오프' : '◆ 중립')}</span>
                      <span class="ob-badge">${esc(c.source || 'CLIP')}</span>
                      <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">${esc(c.date || '')}</span>
                    </div>
                    <div style="display:flex;gap:4px;">
                      ${c.vaultPath ? `<button class="ob-btn ob-btn--xs" type="button" data-note-path="${esc(c.vaultPath)}">볼트 열기</button>` : ''}
                      ${!c.fromVault ? `<button class="ob-btn ob-btn--xs" type="button" onclick="window.JMOS.deleteMacroClip('${esc(c.id)}')" title="삭제">✕</button>` : ''}
                    </div>
                  </div>
                  <div style="font-weight:700;font-size:13.5px;margin-top:6px;color:var(--ink-1);">${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none;">${esc(c.title)} ↗</a>` : esc(c.title)}</div>
                  <div style="font-size:12.5px;color:var(--ink-2);margin-top:4px;line-height:1.55;white-space:pre-line;">${esc(c.summary || '')}</div>
                </article>
              `).join('') : `<div class="muted" style="padding:18px 8px;text-align:center;font-size:12.5px;">아직 클리핑한 매크로 뉴스가 없습니다. 위 입력창에 SaveTicker·블룸버그 핵심 뉴스를 적어두거나 우측 주요 뉴스에서 <strong>📌 내 매크로에 클리핑</strong>을 눌러 바로 추가해 보세요!</div>`}
            </div>
          </div>
        </div>

        <!-- RIGHT: Live Major Macro News (Gemini Korean Summary) with 1-Click Clip to Macro -->
        <div class="ob-card ob-card--elevated" style="margin-bottom:0;">
          <div class="ob-card__head">
            <div>
              <div class="jmos-kicker">LIVE MACRO WIRE · 연준 · 금리 · 고용 · 인플레 · 지수</div>
              <div style="font-size:15px;font-weight:800;">📰 글로벌 매크로 주요 뉴스 (${filteredAuto.length})</div>
            </div>
            <div class="seg-group">
              <button class="seg-btn ${JSTATE.macroNewsFilter === 'ALL' ? 'active' : ''}" type="button" onclick="window.JMOS.setMacroNewsFilter('ALL')">전체</button>
              <button class="seg-btn ${JSTATE.macroNewsFilter === 'bullish' ? 'active' : ''}" type="button" onclick="window.JMOS.setMacroNewsFilter('bullish')">호재</button>
              <button class="seg-btn ${JSTATE.macroNewsFilter === 'bearish' ? 'active' : ''}" type="button" onclick="window.JMOS.setMacroNewsFilter('bearish')">악재</button>
            </div>
          </div>
          <div class="ob-card__body">
            <div class="jmos-news-list">
              ${filteredAuto.length ? filteredAuto.slice(0, 12).map((n, idx) => {
                const sent = n.sentiment || 'neutral';
                const sentKo = n.sentiment_ko || (sent === 'bullish' ? '호재' : (sent === 'bearish' ? '악재' : '중립'));
                return `
                  <article class="jmos-news-card">
                    <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">
                      <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
                        <span class="jmos-sent-tag ${esc(sent)}">${esc(sentKo)}</span>
                        ${n.ai_translated ? '<span class="ob-badge ob-badge--ai">Gemini 한글</span>' : ''}
                        <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">${esc(n.source || '')} · ${esc(n.published_kst || '')}</span>
                      </div>
                      <button class="ob-btn ob-btn--xs" type="button" onclick="window.JMOS.clipAutoMacroNews(${idx})" title="내 매크로 클리핑 & 볼트에 바로 저장">📌 내 매크로에 클리핑</button>
                    </div>
                    <a class="jmos-news-title" href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title_ko || n.title)}</a>
                    ${n.summary_ko ? `<div class="jmos-news-sum">${esc(n.summary_ko)}</div>` : ''}
                  </article>
                `;
              }).join('') : `<div class="muted" style="padding:20px;text-align:center;font-size:12.5px;">${JSTATE.loaded ? '조건에 맞는 매크로 뉴스가 없습니다.' : '실시간 매크로 뉴스 로딩 중...'}</div>`}
            </div>
          </div>
        </div>
      </section>

      <!-- 3. Global Futures / FX / Commodities & Macro Calendar -->
      <section class="grid-2" style="margin-top:16px;align-items:start;">
        <div class="ob-card" style="margin-bottom:0;">
          <div class="ob-card__head">
            <span>글로벌 선물 · 원자재 · 환율 · 크립토 시황</span>
            <span class="ob-mono" style="font-size:11px;color:var(--ink-3);">LIVE FEED</span>
          </div>
          <div class="ob-card__body">
            <div class="jmos-fut-grid">
              ${futures.slice(0, 12).map((a) => {
                const up = Number(a.change_pct || 0) >= 0;
                const pxStr = typeof a.price === 'string' && a.price.trim()
                  ? a.price
                  : (a.price_num != null ? Number(a.price_num).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—');
                return `
                  <div class="jmos-fut-cell">
                    <div style="font-size:11px;color:var(--ink-3);font-weight:600;">${esc(a.name_ko || a.name || a.symbol || a.ticker)}</div>
                    <div class="ob-mono" style="font-size:14px;font-weight:800;margin-top:2px;">${esc(pxStr)}</div>
                    <div class="ob-mono ${up ? 'up-txt' : 'down-txt'}" style="font-size:11.5px;font-weight:700;">${fmtPct(a.change_pct)}</div>
                  </div>
                `;
              }).join('') || '<div class="muted" style="font-size:12px;">선물 시황 로딩 중...</div>'}
            </div>
          </div>
        </div>

        <div class="ob-card" style="margin-bottom:0;">
          <div class="ob-card__head">
            <span>📅 다가오는 거시경제 핵심 일정 (FOMC · CPI · 고용)</span>
            <span class="ob-mono" style="font-size:11px;color:var(--ink-3);">KST</span>
          </div>
          <div class="ob-card__body">
            ${calMacro.slice(0, 8).map((e) => `
              <div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px solid var(--divider);font-size:12.5px;">
                <span><span class="ob-badge" style="margin-right:6px;">${esc(e.impact || 'MACRO')}</span>${esc(e.title)}</span>
                <span class="ob-mono" style="color:var(--ink-3);font-size:11px;white-space:nowrap;">${esc(String(e.date_iso || '').slice(0, 10))}</span>
              </div>
            `).join('') || '<div class="muted" style="font-size:12px;">예정된 거시 일정 없음</div>'}
          </div>
        </div>
      </section>

      ${v18 && v18.renderRelatedVaultThoughts ? v18.renderRelatedVaultThoughts('MACRO') : ''}
    `;
  }

  // ---------- 4. PRIORITY 2: FOLLOWED & LEADING STOCKS PRECISION WORKBENCH ----------
  function getSuperGems() {
    const tickers = (JSTATE.snapshot && JSTATE.snapshot.tickers) || [];
    return tickers
      .filter((t) => {
        const isLock = t.tl_state === 'LINE_LOCK' || t.truthline_signal === 'LINE_LOCK';
        const up = t.truthline_upside_pct != null ? Number(t.truthline_upside_pct) : Number(t.margin_of_safety_pct ?? -999);
        const trig = Number(t.falsification_triggers || 0);
        return isLock && up >= 20 && trig === 0;
      })
      .sort((a, b) => Number(b.truthline_upside_pct ?? b.margin_of_safety_pct ?? 0) - Number(a.truthline_upside_pct ?? a.margin_of_safety_pct ?? 0))
      .slice(0, 5);
  }

  function getStockClippings(sym) {
    const clean = String(sym || '').toUpperCase();
    const local = (JSTATE.saClips || []).filter((c) => c.ticker === clean);
    const vault = [];
    const v = V();
    if (v && v.getState().mode !== 'locked') {
      (v.getState().notes || []).forEach((n) => {
        const matchPath = n.path.startsWith('6. Resources/Stocks/Clippings/') && n.name.toUpperCase().startsWith(clean + '_');
        const matchProp = n.props && String(n.props.ticker || '').toUpperCase() === clean && (n.props.entity === '외부분석' || /seeking alpha/i.test(String(n.props.source || '')));
        if ((matchPath || matchProp) && !local.some((x) => x.vaultPath === n.path)) {
          vault.push({
            id: 'vs_' + n.path,
            ticker: clean,
            title: n.name,
            source: (n.props && n.props.source) || 'Seeking Alpha',
            stance: (n.props && n.props.stance) || 'Neutral',
            target: (n.props && n.props.target) || '',
            summary: (n.props && n.props.summary) || (n.body || '').replace(/^#+\s.*$/gm, '').trim().slice(0, 260),
            url: (n.props && n.props.url) || '',
            date: (n.props && n.props.captured) || n.mtime || '',
            vaultPath: n.path,
            fromVault: true,
          });
        }
      });
    }
    return [...local, ...vault].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function computeCustomDcf(sym, snapRow, detail) {
    const val = (detail && detail.valuation) || {};
    const px = Number((detail && detail.price) || (snapRow && snapRow.price) || 0);
    const baseIv = Number(val.intrinsic_value || (snapRow && snapRow.intrinsic_value) || (snapRow && snapRow.truthline_target) || 0);
    const saved = JSTATE.dcfCustom[sym] || null;
    const baseG = Number(val.revenue_cagr_5y_pct ?? 12);
    const baseWacc = Number(val.wacc_pct ?? 9.2);
    const baseTerm = Number(val.terminal_growth_pct ?? 2.8);

    const g = saved ? Number(saved.g) : Math.max(-5, Math.min(40, Number(baseG.toFixed(1))));
    const marginAdj = saved ? Number(saved.marginAdj) : 0;
    const wacc = saved ? Number(saved.wacc) : Math.max(6.5, Math.min(14, Number(baseWacc.toFixed(1))));
    const termG = saved ? Number(saved.termG) : Math.max(1.5, Math.min(4.2, Number(baseTerm.toFixed(1))));

    // Transparent Damodaran 2-stage sensitivity calculation anchored to live FCFF intrinsic value
    let myIv = null;
    if (baseIv > 0) {
      const growthFactor = Math.pow((1 + g / 100) / Math.max(0.5, 1 + baseG / 100), 4.2);
      const marginFactor = Math.max(0.45, 1 + marginAdj / 25);
      const baseSpread = Math.max(0.02, (baseWacc - baseTerm) / 100);
      const newSpread = Math.max(0.02, (wacc - termG) / 100);
      const discFactor = Math.max(0.4, Math.min(2.4, baseSpread / newSpread));
      myIv = Number((baseIv * growthFactor * marginFactor * discFactor).toFixed(2));
    }
    const myMos = myIv && px > 0 ? ((myIv - px) / px) * 100 : null;
    return { g, marginAdj, wacc, termG, baseIv, myIv, myMos, hasCustom: !!saved };
  }

  function buildDualAnchorSvg(detail, snapRow) {
    const bars = (detail && Array.isArray(detail.daily_1y) ? detail.daily_1y : [])
      .slice(-130)
      .map((b) => Number(b.c ?? b.close))
      .filter((v) => !isNaN(v) && v > 0);
    if (bars.length < 10) {
      return '<div class="muted ob-mono" style="padding:36px 12px;text-align:center;font-size:12px;">1년 일봉 데이터 로딩 중...</div>';
    }
    const sg = (detail && detail.sigma_gex) || snapRow || {};
    const u1 = Number(sg.upper_1s || 0);
    const l1 = Number(sg.lower_1s || 0);
    const a1 = Number(sg.opex_anchor_price || sg.anchor_price || 0);
    const a2 = Number(sg.earnings_anchor_price || (snapRow && snapRow.earnings_anchor_price) || 0);
    const vals = [...bars, u1, l1, a1, a2].filter((x) => x > 0);
    const lo = Math.min(...vals) * 0.98;
    const hi = Math.max(...vals) * 1.02;
    const W = 720, H = 220, pL = 14, pR = 86, pT = 16, pB = 18;
    const xOf = (i) => pL + (i / (bars.length - 1)) * (W - pL - pR);
    const yOf = (v) => pT + ((hi - v) / Math.max(0.01, hi - lo)) * (H - pT - pB);
    const dPath = bars.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    const last = bars[bars.length - 1];
    const isUp = last >= bars[0];
    const stroke = isUp ? 'var(--up)' : 'var(--down)';
    const bandHtml = u1 > 0 && l1 > 0
      ? `<rect x="${pL}" y="${yOf(u1).toFixed(1)}" width="${W - pL - pR}" height="${Math.max(2, yOf(l1) - yOf(u1)).toFixed(1)}" fill="rgba(167,139,250,0.11)" />`
      : '';
    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">
        ${bandHtml}
        ${a1 > 0 ? `<line x1="${pL}" y1="${yOf(a1).toFixed(1)}" x2="${W - pR}" y2="${yOf(a1).toFixed(1)}" stroke="#A78BFA" stroke-dasharray="4 4" stroke-width="1.3" /><text x="${W - pR + 6}" y="${(yOf(a1) + 4).toFixed(1)}" fill="#C4B5FD" font-size="10" font-family="var(--font-mono)">A1 ${fmtPx(a1)}</text>` : ''}
        ${a2 > 0 ? `<line x1="${pL}" y1="${yOf(a2).toFixed(1)}" x2="${W - pR}" y2="${yOf(a2).toFixed(1)}" stroke="#F59E0B" stroke-dasharray="2 3" stroke-width="1.3" /><text x="${W - pR + 6}" y="${(yOf(a2) + 4).toFixed(1)}" fill="#FCD34D" font-size="10" font-family="var(--font-mono)">A2 ${fmtPx(a2)}</text>` : ''}
        <path d="${dPath}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round" />
        <circle cx="${xOf(bars.length - 1).toFixed(1)}" cy="${yOf(last).toFixed(1)}" r="4" fill="${stroke}" />
        <text x="${W - pR + 6}" y="${(yOf(last) + 4).toFixed(1)}" fill="var(--ink-1)" font-size="11" font-weight="800" font-family="var(--font-mono)">${fmtPx(last)}</text>
      </svg>
    `;
  }

  function mountTradingViewWidget(sym) {
    const host = document.getElementById('jmos-tv-host');
    if (!host) return;
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const rawSym = String(sym || 'NVDA').toUpperCase();
    const tvSym = rawSym === 'BTC-USD' ? 'BINANCE:BTCUSDT' : rawSym.replace('-', '.');
    host.innerHTML = '';

    const outer = document.createElement('div');
    outer.className = 'tradingview-widget-container';
    outer.style.height = '100%';
    outer.style.width = '100%';

    const widgetDiv = document.createElement('div');
    widgetDiv.className = 'tradingview-widget-container__widget';
    widgetDiv.style.height = '100%';
    widgetDiv.style.width = '100%';
    outer.appendChild(widgetDiv);

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.async = true;
    script.textContent = JSON.stringify({
      autosize: true,
      width: '100%',
      height: '100%',
      symbol: tvSym,
      interval: 'D',
      timezone: 'Asia/Seoul',
      theme: isLight ? 'light' : 'dark',
      style: '1',
      locale: 'kr',
      allow_symbol_change: true,
      calendar: false,
      hide_top_toolbar: false,
      hide_legend: false,
      save_image: false,
      support_host: 'https://www.tradingview.com',
    });
    outer.appendChild(script);
    host.appendChild(outer);
  }

  function buildIvStudyInterpretation(sg, snapRow) {
    const z = Number(sg.z_score ?? (snapRow && snapRow.z_score) ?? 0);
    const bw = Number(sg.band_width_pct ?? (snapRow && snapRow.band_width_pct) ?? 0);
    const gamma = String(sg.gamma_regime || (snapRow && snapRow.gamma_regime) || 'LONG_GAMMA');
    const earnDrift = snapRow && snapRow.earnings_drift_pct != null ? Number(snapRow.earnings_drift_pct) : null;
    const parts = [];
    if (z <= -0.7) parts.push(`현재 월간 OpEx 예상범위 하단(${z.toFixed(2)}σ) 눌림 구간으로 단기 과매도·분할 매수 검토 영역`);
    else if (z >= 0.85) parts.push(`현재 월간 OpEx 예상범위 상단(+${z.toFixed(2)}σ) 과열 구간으로 추격 매수보다 분할 차익/관망 유리`);
    else parts.push(`현재 월간 예상범위 중앙(${z >= 0 ? '+' : ''}${z.toFixed(2)}σ) 순항 구간`);

    if (gamma === 'LONG_GAMMA') parts.push('딜러 Long Gamma 구간이라 급등락이 완충되고 GEX S1 지지력이 작동하기 쉬움');
    else parts.push('딜러 Short Gamma 구간이라 지지선 이탈 시 변동성이 증폭될 수 있어 비중 관리 주의');

    if (bw >= 12) parts.push(`내재변동성 폭(±${bw.toFixed(1)}%)이 높아 QLD 대비 단기 변동성 부담 체크 필요`);
    if (earnDrift != null) parts.push(`직전 실적 기준선 대비 ${fmtPct(earnDrift)} 위치`);
    return parts.join(' · ') + '.';
  }

  function getFollowedNews(sym, scope) {
    const feed = JSTATE.news || {};
    const all = [...(feed.picks || []), ...(feed.items || [])];
    const followSet = new Set(JSTATE.follows.map((f) => f.ticker));
    const seen = new Set();
    const out = [];
    const detail = JSTATE.detailCache[sym];
    if (scope === 'ticker' && detail && Array.isArray(detail.news)) {
      detail.news.forEach((n) => {
        const key = n.url || n.title;
        if (key && !seen.has(key)) {
          seen.add(key);
          out.push({
            title: n.title,
            title_ko: n.title_ko || n.title,
            summary_ko: n.summary_ko || '',
            source: n.source || n.publisher || 'NEWS',
            published_kst: n.published_kst || n.published || '',
            url: n.url || '#',
            sentiment: n.sentiment || 'neutral',
            tickers: [sym],
          });
        }
      });
    }
    for (const it of all) {
      const key = it.url || it.title;
      if (!key || seen.has(key)) continue;
      const tks = Array.isArray(it.tickers) ? it.tickers : [];
      const hit = scope === 'ticker' ? tks.includes(sym) : tks.some((tk) => followSet.has(tk));
      if (!hit) continue;
      seen.add(key);
      out.push(it);
      if (out.length >= 20) break;
    }
    return out;
  }

  function renderAlphaView(container) {
    if (!JSTATE.loaded && !JSTATE.loading) {
      ensureCoreData();
    }
    mergeVaultStocksIntoFollows();
    const snapMap = getSnapMap();
    const sym = String(JSTATE.activeTicker || 'NVDA').toUpperCase();
    const snapRow = snapMap[sym] || null;
    const detail = JSTATE.detailCache[sym] || null;
    const activeSig = v15SignalOf(snapRow || detail);
    const activeSigMeta = v15SigMeta(activeSig);
    if (!detail && JSTATE.loaded) {
      loadTickerDetail(sym).then((loaded) => {
        const v = V();
        const isAlpha = v && (v.getState().activeTab === 'alpha' || (v.getState().activeTab === 'invest' && v.getState().investSubtab === 'alpha'));
        if (loaded && isAlpha && JSTATE.activeTicker === sym) {
          v.renderAll();
        }
      });
    }

    const gems = getSuperGems();
    const dcf = computeCustomDcf(sym, snapRow, detail);
    const sg = (detail && detail.sigma_gex) || snapRow || {};
    const px = Number((detail && detail.price) || (snapRow && snapRow.price) || 0);
    const chg = Number((detail && detail.change_pct) ?? (snapRow && snapRow.change_pct) ?? 0);
    const postChg = snapRow && snapRow.post_market_pct != null ? Number(snapRow.post_market_pct) : null;
    const mcap = (detail && detail.valuation && detail.valuation.market_cap_m) || (snapRow && snapRow.market_cap_m) || 0;
    const tlTgt = (snapRow && snapRow.truthline_target) || (detail && detail.truthline_target && detail.truthline_target.target_price) || null;
    const wallTgt = (snapRow && snapRow.target_mean) || (detail && detail.analyst && detail.analyst.target_mean) || null;

    // Relative 1Y performance vs QLD Core
    const calc1yRet = (d) => {
      const bars = d && Array.isArray(d.daily_1y) ? d.daily_1y : [];
      if (bars.length < 20) return null;
      const c0 = Number(bars[0].c ?? bars[0].close);
      const c1 = Number(bars[bars.length - 1].c ?? bars[bars.length - 1].close);
      return c0 > 0 && c1 > 0 ? ((c1 - c0) / c0) * 100 : null;
    };
    const stock1y = calc1yRet(detail);
    const qld1y = calc1yRet(JSTATE.detailCache.QLD);
    const alphaSpread = stock1y != null && qld1y != null ? stock1y - qld1y : null;

    const saClips = getStockClippings(sym);
    const newsList = getFollowedNews(sym, JSTATE.newsScope === 'followed' ? 'followed' : 'ticker');
    const upgrades = (detail && detail.analyst && Array.isArray(detail.analyst.upgrades_downgrades))
      ? detail.analyst.upgrades_downgrades.slice(0, 10)
      : [];

    const v = V();
    const vaultBucket = v && v.getState().tickersIndex ? (v.getState().tickersIndex[sym] || {}) : {};
    const followEntry = JSTATE.follows.find((f) => f.ticker === sym);
    const allTickerOptions = ((JSTATE.snapshot && JSTATE.snapshot.tickers) || [])
      .map((t) => `<option value="${esc(t.ticker)}">${esc(KO_NAMES[t.ticker] || t.name)}</option>`)
      .join('');

    const visibleFollows = JSTATE.follows.filter((f) => {
      if (JSTATE.followFilter === 'core') return f.role === '코어' || f.role === '보유';
      if (JSTATE.followFilter === 'watch') return f.role === '매수대기' || f.role === '관찰';
      return true;
    });

    // Build DCF horizontal comparison bar
    const compPrices = [px, dcf.myIv, tlTgt, wallTgt].filter((x) => x != null && Number(x) > 0).map(Number);
    const barMin = compPrices.length ? Math.min(...compPrices) * 0.85 : 0;
    const barMax = compPrices.length ? Math.max(...compPrices) * 1.12 : 100;
    const pctPos = (val) => Math.max(2, Math.min(98, ((val - barMin) / Math.max(1, barMax - barMin)) * 100));

    container.innerHTML = `
      ${renderVaultRibbon()}

      <!-- 1. Optional Super-Gem Radar (Only when extreme undervalued LINE_LOCK appears) -->
      ${gems.length ? `
        <section class="jmos-gem-bar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="sig-badge lock">💎 슈퍼보물 경보</span>
            <span style="font-size:12px;color:var(--ink-2);">560종목 중 극단적 락온 · 적정가 +20%↑ · 기각 0건:</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${gems.map((g) => {
              const up = g.truthline_upside_pct ?? g.margin_of_safety_pct;
              return `<button class="jmos-gem-chip" type="button" onclick="window.JMOS.selectTicker('${esc(g.ticker)}')">
                ${brandLogoHtml(g.ticker, 'xs')}
                ${renderSigIcon('lock', 12)}
                <strong class="ob-mono">${esc(g.ticker)}</strong>
                <span>${esc(KO_NAMES[g.ticker] || '')}</span>
                <span class="up-txt ob-mono">${up != null ? '+' + Number(up).toFixed(0) + '%' : ''}</span>
              </button>`;
            }).join('')}
          </div>
        </section>
      ` : ''}

      <!-- 2. Main Alpha Workbench Shell: Left Followed Rail + Right Precision Diagnosis -->
      <div class="jmos-alpha-shell">
        <aside class="ob-card jmos-follow-rail" style="margin-bottom:0;">
          <div class="ob-card__head">
            <span>내 팔로우 · 주도주 (${JSTATE.follows.length})</span>
            <button class="ob-btn ob-btn--xs" type="button" data-tab="investing" title="기존 볼트 6종목 어닝콜 · LLM 위키">볼트 위키</button>
          </div>
          <div class="ob-card__body" style="padding:12px;">
            <div style="display:flex;gap:6px;margin-bottom:8px;">
              <input id="jmos-add-ticker-input" class="input" list="jmos-ticker-datalist" style="font-size:12px;padding:6px 9px;" placeholder="티커 추가 (예: SOFI, QLD)..." />
              <datalist id="jmos-ticker-datalist">${allTickerOptions}</datalist>
              <button class="ob-btn ob-btn--primary ob-btn--xs" type="button" style="white-space:nowrap;flex-shrink:0;" onclick="window.JMOS.addFollowFromInput()">+ 추가</button>
            </div>
            <div class="seg-group" style="width:100%;justify-content:space-between;margin-bottom:10px;">
              <button class="seg-btn ${JSTATE.followFilter === 'ALL' ? 'active' : ''}" type="button" style="flex:1;" onclick="window.JMOS.setFollowFilter('ALL')">전체</button>
              <button class="seg-btn ${JSTATE.followFilter === 'core' ? 'active' : ''}" type="button" style="flex:1;" onclick="window.JMOS.setFollowFilter('core')">코어·보유</button>
              <button class="seg-btn ${JSTATE.followFilter === 'watch' ? 'active' : ''}" type="button" style="flex:1;" onclick="window.JMOS.setFollowFilter('watch')">대기·관찰</button>
            </div>
            <div class="jmos-follow-list">
              ${visibleFollows.map((f) => {
                const r = snapMap[f.ticker];
                const isAct = f.ticker === sym;
                const up = r ? Number(r.change_pct || 0) >= 0 : true;
                const upside = r && (r.truthline_upside_pct ?? r.margin_of_safety_pct);
                const rSig = v15SignalOf(r);
                const rSigM = v15SigMeta(rSig);
                return `
                  <div class="jmos-follow-row ${isAct ? 'is-active' : ''} ${rSig === 'lock' ? 'is-lock-row' : ''}" onclick="window.JMOS.selectTicker('${esc(f.ticker)}')">
                    <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                      ${brandLogoHtml(f.ticker, 'sm')}
                      <div style="min-width:0;">
                        <div style="display:flex;align-items:center;gap:4px;">
                          <strong class="ob-mono" style="font-size:13px;">${esc(f.ticker)}</strong>
                          <span class="jmos-sig-mini sig-${rSig}" title="${esc(rSigM.label)}">${rSigM.icon}</span>
                          <span class="jmos-role-pill role-${esc(f.role)}" onclick="event.stopPropagation(); window.JMOS.cycleFollowRole('${esc(f.ticker)}')" title="클릭 시 상태 전환">${esc(f.role)}</span>
                        </div>
                        <div style="font-size:11px;color:var(--ink-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(KO_NAMES[f.ticker] || (r && r.name) || '실시간 조회')}</div>
                      </div>
                    </div>
                    <div style="text-align:right;flex-shrink:0;">
                      <div class="ob-mono" style="font-size:12.5px;font-weight:700;">${r ? fmtPx(r.price) : '—'}</div>
                      <div class="ob-mono ${up ? 'up-txt' : 'down-txt'}" style="font-size:11px;font-weight:700;">
                        ${r ? fmtPct(r.change_pct) : ''}
                        ${upside != null ? `<span style="color:var(--ink-3);margin-left:3px;">(${upside >= 0 ? '+' : ''}${Number(upside).toFixed(0)}%)</span>` : ''}
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </aside>

        <!-- RIGHT: Precision Single-Stock Diagnosis Workbench -->
        <div class="jmos-alpha-stage">
          <!-- A. Stock Status Masthead + QLD Relative Alpha -->
          <div class="ob-card ob-card--elevated ${activeSig === 'lock' ? 'is-lock-card' : ''}" style="margin-bottom:14px;">
            <div class="ob-card__body">
              <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start;">
                <div>
                  <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                    ${brandLogoHtml(sym, 'lg')}
                    <div>
                      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <span class="ob-mono" style="font-size:22px;font-weight:800;">${esc(sym)}</span>
                        <span style="font-size:17px;font-weight:700;color:var(--ink-1);">${esc(KO_NAMES[sym] || (detail && detail.name) || (snapRow && snapRow.name) || sym)}</span>
                        <span class="sig-badge ${activeSig}">${activeSigMeta.full}</span>
                        ${followEntry
                          ? `<button class="jmos-role-pill role-${esc(followEntry.role)}" type="button" onclick="window.JMOS.cycleFollowRole('${esc(sym)}')">${esc(followEntry.role)} ↻</button>`
                          : `<button class="ob-btn ob-btn--xs ob-btn--primary" type="button" onclick="window.JMOS.addFollow('${esc(sym)}')">+ 내 팔로우 추가</button>`}
                        ${followEntry && sym !== 'QLD' ? `<button class="ob-btn ob-btn--xs" type="button" onclick="window.JMOS.removeFollow('${esc(sym)}')" title="팔로우에서 제거">팔로우 해제</button>` : ''}
                      </div>
                    </div>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                    <span class="ob-badge">시총 ${fmtMcap(mcap)}</span>
                    <span class="ob-badge">공매도 ${snapRow && snapRow.short_float_pct != null ? Number(snapRow.short_float_pct).toFixed(1) + '%' : '—'}</span>
                    <span class="ob-badge">차기 실적 ${esc((snapRow && snapRow.next_earnings_date) || '—')}</span>
                    ${alphaSpread != null && sym !== 'QLD'
                      ? `<span class="ob-badge ${alphaSpread >= 0 ? 'ob-badge--low' : 'ob-badge--warning'}">QLD 대비 1Y 알파 ${alphaSpread >= 0 ? '+' : ''}${alphaSpread.toFixed(1)}%p</span>`
                      : ''}
                    ${vaultBucket.stock_note ? `<button class="ob-btn ob-btn--xs" type="button" data-note-path="${esc(vaultBucket.stock_note)}">📂 볼트 투자논리</button>` : ''}
                    ${vaultBucket.valuation_note ? `<button class="ob-btn ob-btn--xs" type="button" data-note-path="${esc(vaultBucket.valuation_note)}">📂 볼트 DCF</button>` : ''}
                    ${vaultBucket.call_notes && vaultBucket.call_notes[0] ? `<button class="ob-btn ob-btn--xs" type="button" data-note-path="${esc(vaultBucket.call_notes[0])}">📂 어닝콜</button>` : ''}
                  </div>
                </div>
                <div style="text-align:right;">
                  <div class="ob-mono" style="font-size:26px;font-weight:800;line-height:1.1;">${fmtPx(px)}</div>
                  <div class="ob-mono ${chg >= 0 ? 'up-txt' : 'down-txt'}" style="font-size:13px;font-weight:700;margin-top:3px;">
                    ${fmtPct(chg)} ${postChg != null ? `<span style="color:var(--ink-3);font-size:11.5px;">· 장후 ${fmtPct(postChg)}</span>` : ''}
                  </div>
                </div>
              </div>

              <!-- Chart Toggle: TradingView Realtime vs J·MOS Dual Anchor -->
              <div style="display:flex;justify-content:space-between;align-items:center;margin:14px 0 8px;flex-wrap:wrap;gap:8px;">
                <span class="jmos-kicker">PRICE ACTION · TRADINGVIEW REALTIME / DUAL ANCHOR</span>
                <div class="seg-group">
                  <button class="seg-btn ${JSTATE.chartMode === 'tradingview' ? 'active' : ''}" type="button" onclick="window.JMOS.setChartMode('tradingview')">📈 TradingView 실시간</button>
                  <button class="seg-btn ${JSTATE.chartMode === 'anchor' ? 'active' : ''}" type="button" onclick="window.JMOS.setChartMode('anchor')">📐 J·MOS 듀얼 앵커</button>
                </div>
              </div>
              ${JSTATE.chartMode === 'tradingview'
                ? `<div id="jmos-tv-host" class="jmos-tv-box"></div>`
                : `<div class="jmos-subpanel">${buildDualAnchorSvg(detail, snapRow)}</div>`}
              ${window.SIGMA_V2 && window.SIGMA_V2.hasEarningsSeries && window.SIGMA_V2.hasEarningsSeries(sym) ? `
                <details style="margin-top:12px;">
                  <summary style="cursor:pointer;font-size:12.5px;font-weight:700;color:var(--brand-bright);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span>📊 볼트 SEC XBRL · 어닝콜 분기 실적 시계열 차트 보기 (${esc(sym)})</span>
                    <button type="button" class="ob-btn ob-btn--xs" data-cockpit-ticker="${esc(sym)}" onclick="event.stopPropagation();">🎯 ${esc(sym)} 볼트 1화면 코크핏 →</button>
                  </summary>
                  <div style="margin-top:10px;">${window.SIGMA_V2.renderEarningsChartPanel(sym)}</div>
                </details>
              ` : ''}
            </div>
          </div>

          <!-- B. Damodaran Interactive DCF Simulator + Option IV / 1σ / GEX Study Panel -->
          <div class="grid-2" style="margin-bottom:14px;align-items:start;">
            <div class="ob-card" style="margin-bottom:0;">
              <div class="ob-card__head">
                <div>
                  <div class="jmos-kicker">DAMODARAN VALUATION LAB · 내 가정 직접 수정</div>
                  <div style="font-size:14.5px;font-weight:800;">🧮 다모다란 DCF 시뮬레이터</div>
                </div>
                <div style="display:flex;gap:5px;">
                  <button class="ob-btn ob-btn--xs ob-btn--primary" type="button" onclick="window.JMOS.saveCustomDcf('${esc(sym)}')">💾 내 가정 저장</button>
                  ${dcf.hasCustom ? `<button class="ob-btn ob-btn--xs" type="button" onclick="window.JMOS.resetCustomDcf('${esc(sym)}')">↺ 초기화</button>` : ''}
                </div>
              </div>
              <div class="ob-card__body">
                ${dcf.baseIv > 0 ? `
                  <div class="jmos-dcf-summary">
                    <div>
                      <div class="jmos-kicker">내 기준 적정가</div>
                      <div id="jmos-dcf-iv-out" class="ob-mono" style="font-size:22px;font-weight:800;color:var(--brand-bright);">${fmtPx(dcf.myIv)}</div>
                    </div>
                    <div style="text-align:right;">
                      <div class="jmos-kicker">현재가 대비 안전마진</div>
                      <div id="jmos-dcf-mos-out" class="ob-mono ${dcf.myMos >= 15 ? 'up-txt' : (dcf.myMos <= -10 ? 'down-txt' : '')}" style="font-size:20px;font-weight:800;">${fmtPct(dcf.myMos)}</div>
                    </div>
                  </div>

                  <div class="jmos-dcf-sliders">
                    <label class="jmos-slider-row">
                      <span>향후 5년 성장률</span>
                      <input id="jmos-sl-g" type="range" min="-5" max="40" step="0.5" value="${dcf.g}" oninput="window.JMOS.previewDcf('${esc(sym)}')" />
                      <strong id="jmos-lbl-g" class="ob-mono">${dcf.g.toFixed(1)}%</strong>
                    </label>
                    <label class="jmos-slider-row">
                      <span>영업이익률 보정</span>
                      <input id="jmos-sl-m" type="range" min="-10" max="10" step="0.5" value="${dcf.marginAdj}" oninput="window.JMOS.previewDcf('${esc(sym)}')" />
                      <strong id="jmos-lbl-m" class="ob-mono">${dcf.marginAdj >= 0 ? '+' : ''}${dcf.marginAdj.toFixed(1)}%p</strong>
                    </label>
                    <label class="jmos-slider-row">
                      <span>할인율 (WACC)</span>
                      <input id="jmos-sl-w" type="range" min="6.5" max="14.0" step="0.1" value="${dcf.wacc}" oninput="window.JMOS.previewDcf('${esc(sym)}')" />
                      <strong id="jmos-lbl-w" class="ob-mono">${dcf.wacc.toFixed(1)}%</strong>
                    </label>
                    <label class="jmos-slider-row">
                      <span>영구 성장률 (g)</span>
                      <input id="jmos-sl-t" type="range" min="1.5" max="4.2" step="0.1" value="${dcf.termG}" oninput="window.JMOS.previewDcf('${esc(sym)}')" />
                      <strong id="jmos-lbl-t" class="ob-mono">${dcf.termG.toFixed(1)}%</strong>
                    </label>
                  </div>

                  <div class="jmos-range-compare">
                    <div class="jmos-kicker" style="margin-bottom:6px;">가격 위치 비교 (현재가 · 내 DCF · 수렴가 · 월가 목표가)</div>
                    <div class="jmos-range-track">
                      ${px > 0 ? `<span class="jmos-dot dot-cur" style="left:${pctPos(px)}%;" title="현재가 ${fmtPx(px)}"></span>` : ''}
                      ${dcf.myIv ? `<span class="jmos-dot dot-my" style="left:${pctPos(dcf.myIv)}%;" title="내 DCF ${fmtPx(dcf.myIv)}"></span>` : ''}
                      ${tlTgt ? `<span class="jmos-dot dot-tl" style="left:${pctPos(tlTgt)}%;" title="TRUTHLINE 수렴가 ${fmtPx(tlTgt)}"></span>` : ''}
                      ${wallTgt ? `<span class="jmos-dot dot-ws" style="left:${pctPos(wallTgt)}%;" title="월가 목표가 ${fmtPx(wallTgt)}"></span>` : ''}
                    </div>
                    <div class="ob-mono" style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--ink-3);margin-top:6px;flex-wrap:wrap;gap:6px;">
                      <span>● 현재 ${fmtPx(px)}</span>
                      <span style="color:var(--brand-bright);">● 내DCF ${fmtPx(dcf.myIv)}</span>
                      <span>● 수렴 ${fmtPx(tlTgt)}</span>
                      <span style="color:#38BDF8;">● 월가 ${fmtPx(wallTgt)}</span>
                    </div>
                  </div>
                  ${window.JMOS_V18 && window.JMOS_V18.renderDcfProAddon ? window.JMOS_V18.renderDcfProAddon(sym, snapRow, detail, dcf) : ''}
                ` : `<div class="muted" style="padding:18px 4px;font-size:12.5px;line-height:1.6;">
                  <strong>${esc(sym)}</strong>은(는) ETF·크립토 또는 전통 현금흐름 DCF 미산출 종목입니다.<br/>
                  ${sym === 'QLD' ? 'QLD는 코어 벤치마크(나스닥100 2배)로, 상단 매크로 허브의 <strong>QLD 코어 비중 가드</strong>와 우측 변동성/앵커 지표를 기준으로 비중을 조절합니다.' : `월가 평균 목표가 ${fmtPx(wallTgt)} 및 우측 내재변동성·듀얼 앵커 지표를 참고하세요.`}
                </div>`}
              </div>
            </div>

            <!-- Option IV / 1σ Dual Anchor / GEX Study Card -->
            <div class="ob-card" style="margin-bottom:0;">
              <div class="ob-card__head">
                <div>
                  <div class="jmos-kicker">OPTION IV · DUAL ANCHOR · GEX STUDY</div>
                  <div style="font-size:14.5px;font-weight:800;">📐 내재변동성 · 1σ · 감마 정밀 진단</div>
                </div>
                <span class="ob-badge">${esc(sg.gamma_regime === 'SHORT_GAMMA' ? 'SHORT GAMMA' : 'LONG GAMMA')}</span>
              </div>
              <div class="ob-card__body">
                <div class="jmos-iv-grid">
                  <div class="jmos-kv"><span class="k">OpEx 1σ 범위</span><strong class="ob-mono">${fmtPx(sg.lower_1s)} ~ ${fmtPx(sg.upper_1s)}</strong></div>
                  <div class="jmos-kv"><span class="k">내재변동성 폭 (1σ)</span><strong class="ob-mono">${sg.band_width_pct != null ? '±' + Number(sg.band_width_pct).toFixed(1) + '%' : '—'}</strong></div>
                  <div class="jmos-kv"><span class="k">단기 위치 (z-score)</span><strong class="ob-mono">${sg.z_score != null ? (Number(sg.z_score) >= 0 ? '+' : '') + Number(sg.z_score).toFixed(2) + 'σ' : '—'}</strong></div>
                  <div class="jmos-kv"><span class="k">GEX 지지 S1 / 저항 R1</span><strong class="ob-mono">${fmtPx(sg.gex_s1)} / ${fmtPx(sg.gex_r1)}</strong></div>
                  <div class="jmos-kv"><span class="k">Zero Gamma 전환점</span><strong class="ob-mono">${fmtPx(sg.zero_gamma)}</strong></div>
                  <div class="jmos-kv"><span class="k">직전 실적 기준선 대비</span><strong class="ob-mono ${Number((snapRow && snapRow.earnings_drift_pct) || 0) >= 0 ? 'up-txt' : 'down-txt'}">${snapRow && snapRow.earnings_drift_pct != null ? fmtPct(snapRow.earnings_drift_pct) : '—'}</strong></div>
                </div>
                <div class="jmos-study-note">
                  <div class="jmos-kicker" style="margin-bottom:4px;">💡 공부·실전 핵심 해석</div>
                  <div style="font-size:12.5px;line-height:1.58;color:var(--ink-1);">${esc(buildIvStudyInterpretation(sg, snapRow))}</div>
                </div>
              </div>
            </div>
          </div>

          <!-- C. Seeking Alpha Web Clipping & My Stock Verdict Note + Followed-Only News -->
          <div class="grid-2" style="align-items:start;">
            <!-- LEFT: Seeking Alpha Clipping & Final Thesis Composer (Private Vault Direct) -->
            <div class="ob-card ob-card--elevated" style="margin-bottom:0;">
              <div class="ob-card__head">
                <div>
                  <div class="jmos-kicker">SEEKING ALPHA CLIPPING &amp; PERSONAL THESIS · 비공개 볼트</div>
                  <div style="font-size:14.5px;font-weight:800;">📑 ${esc(sym)} 분석글 클리핑 &amp; 내 최종 판단 노트</div>
                </div>
                <div class="seg-group">
                  <button class="seg-btn ${JSTATE.noteTab === 'sa' ? 'active' : ''}" type="button" onclick="window.JMOS.setNoteTab('sa')">SA 클리핑 (${saClips.length})</button>
                  <button class="seg-btn ${JSTATE.noteTab === 'thesis' ? 'active' : ''}" type="button" onclick="window.JMOS.setNoteTab('thesis')">내 판단 노트</button>
                </div>
              </div>
              <div class="ob-card__body">
                ${JSTATE.noteTab === 'sa' ? `
                  <div class="jmos-inline-clipper">
                    <div style="display:grid;grid-template-columns:1fr 118px 94px;gap:6px;margin-bottom:6px;">
                      <input id="jmos-sa-title" class="input" style="font-size:12.5px;" placeholder="Seeking Alpha 글 제목 또는 핵심 논지..." />
                      <select id="jmos-sa-stance" class="input" style="font-size:12px;">
                        <option value="Bullish">▲ Bullish (강세)</option>
                        <option value="Neutral" selected>◆ Neutral (중립)</option>
                        <option value="Bearish">▼ Bearish (약세)</option>
                      </select>
                      <input id="jmos-sa-target" class="input" style="font-size:12px;" placeholder="목표가($)" />
                    </div>
                    <textarea id="jmos-sa-body" class="textarea" style="min-height:80px;font-size:12.5px;" placeholder="Seeking Alpha에서 선별한 핵심 근거·수치·내 반박이나 인사이트를 붙여넣으세요. (publish: false 프론트매터로 비공개 볼트에 자동 저장)"></textarea>
                    <div style="display:flex;justify-content:space-between;gap:8px;margin-top:7px;flex-wrap:wrap;">
                      <input id="jmos-sa-url" class="input" style="flex:1;min-width:150px;font-size:11.5px;" placeholder="Seeking Alpha 원문 URL (선택)" />
                      <button class="ob-btn ob-btn--primary ob-btn--sm" type="button" onclick="window.JMOS.submitSaClip('${esc(sym)}')">💾 SA 클리핑 볼트 저장</button>
                    </div>
                  </div>
                  <div class="jmos-clip-list" style="margin-top:12px;">
                    ${saClips.length ? saClips.map((c) => `
                      <article class="jmos-clip-item stance-${c.stance === 'Bullish' ? 'bullish' : (c.stance === 'Bearish' ? 'bearish' : 'neutral')}">
                        <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap;">
                          <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
                            <span class="jmos-sent-tag ${c.stance === 'Bullish' ? 'bullish' : (c.stance === 'Bearish' ? 'bearish' : 'neutral')}">${esc(c.stance)}</span>
                            <span class="ob-badge">${esc(c.source || 'Seeking Alpha')}</span>
                            ${c.target ? `<span class="ob-mono" style="font-size:11px;font-weight:700;">목표 ${esc(c.target)}</span>` : ''}
                            <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">${esc(c.date)}</span>
                          </div>
                          <div style="display:flex;gap:4px;">
                            ${c.vaultPath ? `<button class="ob-btn ob-btn--xs" type="button" data-note-path="${esc(c.vaultPath)}">볼트 열기</button>` : ''}
                            ${!c.fromVault ? `<button class="ob-btn ob-btn--xs" type="button" onclick="window.JMOS.deleteSaClip('${esc(c.id)}')">✕</button>` : ''}
                          </div>
                        </div>
                        <div style="font-weight:700;font-size:13px;margin-top:5px;">${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none;">${esc(c.title)} ↗</a>` : esc(c.title)}</div>
                        <div style="font-size:12px;color:var(--ink-2);margin-top:4px;line-height:1.55;white-space:pre-line;">${esc(c.summary)}</div>
                      </article>
                    `).join('') : `<div class="muted" style="padding:16px 8px;text-align:center;font-size:12px;">저장된 ${esc(sym)} Seeking Alpha 분석글이 없습니다. 회사/모바일에서 읽은 좋은 분석글을 바로 클리핑해 쌓아보세요.</div>`}
                  </div>
                ` : `
                  <div class="jmos-inline-clipper">
                    <div style="display:grid;grid-template-columns:1fr 130px;gap:6px;margin-bottom:8px;">
                      <select id="jmos-th-action" class="input" style="font-size:12.5px;">
                        <option value="비중 확대 (알파 매수)">▲ QLD 대비 비중 확대 (알파 매수)</option>
                        <option value="보유 유지" selected>◎ 보유 유지 · 추적</option>
                        <option value="매수 대기 (눌림목)">△ 매수 대기 (1σ 눌림목)</option>
                        <option value="비중 축소 / 기각">✕ 비중 축소 · 가설 기각</option>
                      </select>
                      <input id="jmos-th-target" class="input ob-mono" style="font-size:12.5px;" value="${dcf.myIv ? fmtPx(dcf.myIv) : (wallTgt ? fmtPx(wallTgt) : '')}" placeholder="내 적정가" />
                    </div>
                    <textarea id="jmos-th-thesis" class="textarea" style="min-height:80px;font-size:12.5px;margin-bottom:6px;" placeholder="내 투자 가설: 왜 QLD 대신/추가로 이 종목을 보유·매수하는가? (다모다란 가정·핵심 해자·촉매)"></textarea>
                    <textarea id="jmos-th-falsif" class="textarea" style="min-height:60px;font-size:12.5px;" placeholder="가설 기각 조건 (Falsification): 어떤 수치·이벤트가 깨지면 즉시 매도할 것인가?"></textarea>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;flex-wrap:wrap;gap:8px;">
                      <label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--ink-2);cursor:pointer;">
                        <input type="checkbox" id="jmos-th-publish" />
                        <span>🌐 선별 공개 허용 (<code class="ob-mono">publish: true</code>)</span>
                      </label>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        <button class="ob-btn ob-btn--xs" type="button" onclick="window.JMOS_V18 && window.JMOS_V18.openPublicDeskModal()">공개 채널 관리</button>
                        <button class="ob-btn ob-btn--primary ob-btn--sm" type="button" onclick="window.JMOS.submitStockThesis('${esc(sym)}')">💾 종목 판단 노트 볼트 저장</button>
                      </div>
                    </div>
                  </div>
                `}
              </div>
            </div>

            <!-- RIGHT: Followed-Only Stock News / SEC 8-K / Wall St Upgrades -->
            <div class="ob-card" style="margin-bottom:0;">
              <div class="ob-card__head">
                <div>
                  <div class="jmos-kicker">FOLLOWED STOCKS WIRE · 노이즈 제거 내 종목 뉴스만</div>
                  <div style="font-size:14.5px;font-weight:800;">📰 팔로우 종목 주요 뉴스 · 공시</div>
                </div>
                <div class="seg-group">
                  <button class="seg-btn ${JSTATE.newsScope === 'ticker' ? 'active' : ''}" type="button" onclick="window.JMOS.setNewsScope('ticker')">${esc(sym)}</button>
                  <button class="seg-btn ${JSTATE.newsScope === 'followed' ? 'active' : ''}" type="button" onclick="window.JMOS.setNewsScope('followed')">팔로우 전체</button>
                  <button class="seg-btn ${JSTATE.newsScope === 'upgrades' ? 'active' : ''}" type="button" onclick="window.JMOS.setNewsScope('upgrades')">월가 변동</button>
                </div>
              </div>
              <div class="ob-card__body">
                ${JSTATE.newsScope === 'upgrades' ? `
                  ${upgrades.length ? upgrades.map((u) => `
                    <div style="display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--divider);font-size:12px;">
                      <div><strong>${esc(u.firm || '')}</strong> <span class="muted">${esc(u.action || '')}</span> · ${esc(u.to_grade || u.grade || '')}</div>
                      <span class="ob-mono" style="color:var(--ink-3);font-size:11px;">${esc(u.date || '')}</span>
                    </div>
                  `).join('') : '<div class="muted" style="padding:18px;text-align:center;font-size:12px;">최근 애널리스트 투자의견 변동 기록이 없습니다.</div>'}
                ` : `
                  <div class="jmos-news-list">
                    ${newsList.length ? newsList.slice(0, 10).map((n, idx) => `
                      <article class="jmos-news-card">
                        <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap;">
                          <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
                            ${(n.tickers || []).slice(0, 3).map((tk) => `<span class="ob-badge">${esc(tk)}</span>`).join('')}
                            <span class="ob-mono" style="font-size:10.5px;color:var(--ink-3);">${esc(n.source || '')} · ${esc(n.published_kst || '')}</span>
                          </div>
                          <button class="ob-btn ob-btn--xs" type="button" onclick="window.JMOS.clipStockWireNews('${esc(sym)}', ${idx})">📌 클리핑</button>
                        </div>
                        <a class="jmos-news-title" href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title_ko || n.title)}</a>
                        ${n.summary_ko ? `<div class="jmos-news-sum">${esc(n.summary_ko)}</div>` : ''}
                      </article>
                    `).join('') : `<div class="muted" style="padding:18px;text-align:center;font-size:12px;">${esc(sym)} 관련 최근 수집 뉴스가 없습니다.</div>`}
                  </div>
                `}
              </div>
            </div>
          </div>
          ${window.JMOS_V18 && window.JMOS_V18.renderRelatedVaultThoughts ? window.JMOS_V18.renderRelatedVaultThoughts(sym) : ''}
        </div>
      </div>
    `;

    if (JSTATE.chartMode === 'tradingview') {
      setTimeout(() => mountTradingViewWidget(sym), 20);
    }
  }

  // ---------- 5. Global Quick Capture Modal (Life OS + Macro + Seeking Alpha) ----------
  function openCaptureModal(defaultMode) {
    if (window.JMOS_V18 && window.JMOS_V18.openSmartCaptureModal) {
      window.JMOS_V18.openSmartCaptureModal(defaultMode);
      return;
    }
    if (defaultMode) JSTATE.captureMode = defaultMode;
    const modal = document.getElementById('jmos-capture-modal');
    if (!modal) return;
    modal.classList.add('open');
    renderCaptureModalBody();
  }

  function renderCaptureModalBody() {
    const body = document.getElementById('jmos-capture-body');
    if (!body) return;
    const m = JSTATE.captureMode;
    const modes = [
      ['macro', '🌐 매크로 뉴스'],
      ['sa', '📑 SA 종목 클리핑'],
      ['thought', '💡 생각 노트'],
      ['ref', '📌 참고·웹클립'],
      ['task', '☑ 할일·일정'],
    ];
    const extraFields = m === 'macro'
      ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
          <select id="cap-source" class="input"><option value="SaveTicker">출처: SaveTicker</option><option value="Bloomberg">출처: Bloomberg</option><option value="FT / WSJ">출처: FT / WSJ</option><option value="마틴센/공부">출처: 마틴센/공부</option></select>
          <select id="cap-stance" class="input"><option value="bullish">▲ 리스크온 (호재)</option><option value="neutral" selected>◆ 중립 · 관찰</option><option value="bearish">▼ 리스크오프 (악재)</option></select>
        </div>`
      : m === 'sa'
      ? `<div style="display:grid;grid-template-columns:110px 1fr 110px;gap:8px;margin-bottom:8px;">
          <input id="cap-ticker" class="input ob-mono" value="${esc(JSTATE.activeTicker || 'NVDA')}" placeholder="티커" />
          <select id="cap-stance" class="input"><option value="Bullish">▲ Bullish</option><option value="Neutral" selected>◆ Neutral</option><option value="Bearish">▼ Bearish</option></select>
          <input id="cap-target" class="input" placeholder="목표가($)" />
        </div>`
      : m === 'thought'
      ? `<div style="display:flex;gap:8px;margin-bottom:8px;">
          <select id="cap-stage" class="input"><option value="thought_temp">임시 생각 (다듬을 생각)</option><option value="thought_perm">영구 생각 (Zettelkasten)</option></select>
          <select id="cap-imp" class="input"><option value="일반">중요도: 일반</option><option value="중요">중요도: 중요</option></select>
        </div>`
      : '';

    body.innerHTML = `
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
        ${modes.map(([id, lbl]) => `<button type="button" class="ob-chip ${m === id ? 'is-active' : ''}" onclick="window.JMOS.setCaptureMode('${id}')">${lbl}</button>`).join('')}
      </div>
      ${extraFields}
      <input id="cap-title" class="input" style="margin-bottom:8px;" placeholder="${m === 'macro' ? '매크로 뉴스 제목...' : (m === 'sa' ? 'Seeking Alpha 분석글 제목...' : '노트 제목...')}" />
      <textarea id="cap-body" class="textarea" style="min-height:130px;margin-bottom:8px;" placeholder="내용을 입력하거나 붙여넣으세요 (Markdown 지원 · 비공개 볼트에 바로 저장)..."></textarea>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <input id="cap-url" class="input" style="flex:1;min-width:160px;font-size:12px;" placeholder="원문 링크 URL (선택)" />
        <button type="button" class="ob-btn ob-btn--primary" onclick="window.JMOS.submitCaptureModal()">💾 J·MOS 볼트에 저장 →</button>
      </div>
    `;
    setTimeout(() => document.getElementById('cap-title')?.focus(), 20);
  }

  async function saveMacroClipRecord({ title, source, stance, summary, url }) {
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) { toast('매크로 뉴스 제목을 입력해 주세요.'); return; }
    const dt = todayStr();
    const relPath = `10. Equity Desk/01_Macro_Desk/Clippings/${dt}_${sanitizeFilename(cleanTitle)}.md`;
    const v = V();
    const md = v && v.serializeFrontmatterJS
      ? v.serializeFrontmatterJS({
          entity: '매크로뉴스',
          category: 'macro_clip',
          macro_stance: stance || 'neutral',
          source: source || 'SaveTicker',
          url: url || '',
          captured: dt,
          summary: String(summary || cleanTitle).slice(0, 140),
          publish: false,
        }, `## 핵심 내용 · 내 매크로 해석\n${String(summary || '').trim() || cleanTitle}\n${url ? `\n- 원문: ${url}\n` : ''}`)
      : `# ${cleanTitle}\n\n${summary || ''}\n`;

    const saved = await createNoteInVault(relPath, md, `feat(macro): clip ${cleanTitle} via J·MOS`);
    if (!saved.synced && !saved.queued) return saved;
    const rec = {
      id: 'mc_' + Date.now(),
      title: cleanTitle,
      source: source || 'SaveTicker',
      stance: stance || 'neutral',
      summary: String(summary || '').trim(),
      url: String(url || '').trim(),
      date: nowKstStr(),
      vaultPath: saved.path,
    };
    JSTATE.macroClips.unshift(rec);
    saveJsonLS(LS_KEYS.macroClips, JSTATE.macroClips);
    if (v) v.renderAll();
    return saved;
  }

  async function saveSaClipRecord({ ticker, title, source, stance, target, summary, url }) {
    const cleanSym = String(ticker || JSTATE.activeTicker || 'NVDA').trim().toUpperCase();
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) { toast('분석글 제목을 입력해 주세요.'); return; }
    const dt = todayStr();
    const relPath = `6. Resources/Stocks/Clippings/${cleanSym}_${dt}_${sanitizeFilename(cleanTitle)}.md`;
    const v = V();
    const md = v && v.serializeFrontmatterJS
      ? v.serializeFrontmatterJS({
          entity: '외부분석',
          ticker: cleanSym,
          source: source || 'Seeking Alpha',
          stance: stance || 'Neutral',
          target: target || '',
          url: url || '',
          captured: dt,
          summary: String(summary || cleanTitle).slice(0, 160),
          publish: false,
        }, `## ${cleanSym} 외부 분석 핵심 요약 (${source || 'Seeking Alpha'})\n${String(summary || '').trim() || cleanTitle}\n${url ? `\n- 원문: ${url}\n` : ''}`)
      : `# ${cleanSym} — ${cleanTitle}\n\n${summary || ''}\n`;

    const saved = await createNoteInVault(relPath, md, `feat(stocks): clip ${cleanSym} analysis via J·MOS`);
    if (!saved.synced && !saved.queued) return saved;
    JSTATE.saClips.unshift({
      id: 'sa_' + Date.now(),
      ticker: cleanSym,
      title: cleanTitle,
      source: source || 'Seeking Alpha',
      stance: stance || 'Neutral',
      target: String(target || '').trim(),
      summary: String(summary || '').trim(),
      url: String(url || '').trim(),
      date: nowKstStr(),
      vaultPath: saved.path,
    });
    saveJsonLS(LS_KEYS.saClips, JSTATE.saClips);
    if (v) v.renderAll();
    return saved;
  }

  // ---------- 6. Public J·MOS Controller API ----------
  window.JMOS = {
    renderMacroView,
    renderAlphaView,
    openCaptureModal,
    flushSyncQueue,
    reloadSyncQueueFromStorage,
    renderSyncQueueBanner,
    toggleSyncQueueDetails,
    copySyncQueueAll,
    downloadSyncQueueMd,
    downloadSyncQueueJson,
    clearSyncQueueWithConfirm,
    setCaptureMode: (m) => { JSTATE.captureMode = m; renderCaptureModalBody(); },
    setMacroNewsFilter: (f) => { JSTATE.macroNewsFilter = f; const v = V(); if (v) v.renderAll(); },
    saveMacroVerdict: () => {
      const el = document.getElementById('jmos-macro-verdict-input');
      if (!el) return;
      JSTATE.macroVerdict = el.value.trim();
      localStorage.setItem(LS_KEYS.macroNote, JSTATE.macroVerdict);
      if (window.JMOS_V18 && window.JMOS_V18.scheduleCloudPush) window.JMOS_V18.scheduleCloudPush();
      toast('✓ 내 매크로 판정이 저장되었습니다.');
    },
    submitInlineMacroClip: async () => {
      const title = document.getElementById('jmos-mclip-title')?.value || '';
      const source = document.getElementById('jmos-mclip-source')?.value || 'SaveTicker';
      const stance = document.getElementById('jmos-mclip-stance')?.value || 'neutral';
      const summary = document.getElementById('jmos-mclip-body')?.value || '';
      const url = document.getElementById('jmos-mclip-url')?.value || '';
      await saveMacroClipRecord({ title, source, stance, summary, url });
    },
    clipAutoMacroNews: async (idx) => {
      const list = JSTATE.macroNewsFilter === 'ALL'
        ? getAutoMacroNews()
        : getAutoMacroNews().filter((n) => (n.sentiment || 'neutral') === JSTATE.macroNewsFilter);
      const item = list[idx];
      if (!item) return;
      await saveMacroClipRecord({
        title: item.title_ko || item.title,
        source: item.source || 'Macro Wire',
        stance: item.sentiment || 'neutral',
        summary: item.summary_ko || item.title,
        url: item.url || '',
      });
    },
    deleteMacroClip: (id) => {
      JSTATE.macroClips = JSTATE.macroClips.filter((c) => c.id !== id);
      saveJsonLS(LS_KEYS.macroClips, JSTATE.macroClips);
      const v = V(); if (v) v.renderAll();
      toast('매크로 클리핑이 삭제되었습니다.');
    },
    selectTicker: (sym) => {
      JSTATE.activeTicker = String(sym || 'NVDA').toUpperCase();
      const v = V(); if (v) v.renderAll();
    },
    jumpToTicker: (sym) => {
      JSTATE.activeTicker = String(sym || 'NVDA').toUpperCase();
      const v = V();
      if (v && v.switchTab) v.switchTab('alpha');
    },
    setFollowFilter: (f) => { JSTATE.followFilter = f; const v = V(); if (v) v.renderAll(); },
    addFollow: (sym) => {
      const clean = String(sym || '').trim().toUpperCase();
      if (!clean || !/^[A-Z0-9.\-]{1,10}$/.test(clean)) { toast('유효한 미국주식 티커를 입력하세요.'); return; }
      if (!JSTATE.follows.some((f) => f.ticker === clean)) {
        JSTATE.follows.unshift({ ticker: clean, role: '관찰' });
        saveJsonLS(LS_KEYS.follows, JSTATE.follows);
        if (window.JMOS_V18 && window.JMOS_V18.scheduleCloudPush) window.JMOS_V18.scheduleCloudPush();
      }
      JSTATE.activeTicker = clean;
      const v = V(); if (v) v.renderAll();
      toast(`✓ ${clean} 팔로우 목록에 추가됨`);
    },
    addFollowFromInput: () => {
      const inp = document.getElementById('jmos-add-ticker-input');
      if (!inp) return;
      window.JMOS.addFollow(inp.value);
    },
    removeFollow: (sym) => {
      JSTATE.follows = JSTATE.follows.filter((f) => f.ticker !== sym);
      saveJsonLS(LS_KEYS.follows, JSTATE.follows);
      if (window.JMOS_V18 && window.JMOS_V18.scheduleCloudPush) window.JMOS_V18.scheduleCloudPush();
      if (JSTATE.activeTicker === sym) JSTATE.activeTicker = (JSTATE.follows[0] && JSTATE.follows[0].ticker) || 'NVDA';
      const v = V(); if (v) v.renderAll();
      toast(`${sym} 팔로우 해제됨`);
    },
    cycleFollowRole: (sym) => {
      const entry = JSTATE.follows.find((f) => f.ticker === sym);
      if (!entry) return;
      entry.role = ROLE_CYCLE[(ROLE_CYCLE.indexOf(entry.role) + 1) % ROLE_CYCLE.length];
      saveJsonLS(LS_KEYS.follows, JSTATE.follows);
      if (window.JMOS_V18 && window.JMOS_V18.scheduleCloudPush) window.JMOS_V18.scheduleCloudPush();
      const v = V(); if (v) v.renderAll();
    },
    setChartMode: (mode) => { JSTATE.chartMode = mode; const v = V(); if (v) v.renderAll(); },
    setNewsScope: (sc) => { JSTATE.newsScope = sc; const v = V(); if (v) v.renderAll(); },
    setNoteTab: (tb) => { JSTATE.noteTab = tb; const v = V(); if (v) v.renderAll(); },
    previewDcf: (sym) => {
      const g = Number(document.getElementById('jmos-sl-g')?.value || 12);
      const m = Number(document.getElementById('jmos-sl-m')?.value || 0);
      const w = Number(document.getElementById('jmos-sl-w')?.value || 9.2);
      const t = Number(document.getElementById('jmos-sl-t')?.value || 2.8);
      if (document.getElementById('jmos-lbl-g')) document.getElementById('jmos-lbl-g').textContent = `${g.toFixed(1)}%`;
      if (document.getElementById('jmos-lbl-m')) document.getElementById('jmos-lbl-m').textContent = `${m >= 0 ? '+' : ''}${m.toFixed(1)}%p`;
      if (document.getElementById('jmos-lbl-w')) document.getElementById('jmos-lbl-w').textContent = `${w.toFixed(1)}%`;
      if (document.getElementById('jmos-lbl-t')) document.getElementById('jmos-lbl-t').textContent = `${t.toFixed(1)}%`;
      JSTATE.dcfCustom[sym] = { g, marginAdj: m, wacc: w, termG: t };
      const snapRow = getSnapMap()[sym] || null;
      const dcf = computeCustomDcf(sym, snapRow, JSTATE.detailCache[sym]);
      if (document.getElementById('jmos-dcf-iv-out')) document.getElementById('jmos-dcf-iv-out').textContent = fmtPx(dcf.myIv);
      const mosEl = document.getElementById('jmos-dcf-mos-out');
      if (mosEl) {
        mosEl.textContent = fmtPct(dcf.myMos);
        mosEl.className = `ob-mono ${dcf.myMos >= 15 ? 'up-txt' : (dcf.myMos <= -10 ? 'down-txt' : '')}`;
      }
    },
    saveCustomDcf: (sym) => {
      window.JMOS.previewDcf(sym);
      saveJsonLS(LS_KEYS.dcfCustom, JSTATE.dcfCustom);
      if (window.JMOS_V18 && window.JMOS_V18.scheduleCloudPush) window.JMOS_V18.scheduleCloudPush();
      toast(`✓ ${sym} 내 다모다란 DCF 가정 저장 완료`);
      const v = V(); if (v) v.renderAll();
    },
    resetCustomDcf: (sym) => {
      delete JSTATE.dcfCustom[sym];
      saveJsonLS(LS_KEYS.dcfCustom, JSTATE.dcfCustom);
      if (window.JMOS_V18 && window.JMOS_V18.scheduleCloudPush) window.JMOS_V18.scheduleCloudPush();
      toast(`${sym} DCF 가정 초기화됨`);
      const v = V(); if (v) v.renderAll();
    },
    submitSaClip: async (sym) => {
      const title = document.getElementById('jmos-sa-title')?.value || '';
      const stance = document.getElementById('jmos-sa-stance')?.value || 'Neutral';
      const target = document.getElementById('jmos-sa-target')?.value || '';
      const summary = document.getElementById('jmos-sa-body')?.value || '';
      const url = document.getElementById('jmos-sa-url')?.value || '';
      await saveSaClipRecord({ ticker: sym, title, source: 'Seeking Alpha', stance, target, summary, url });
    },
    clipStockWireNews: async (sym, idx) => {
      const list = getFollowedNews(sym, JSTATE.newsScope === 'followed' ? 'followed' : 'ticker');
      const item = list[idx];
      if (!item) return;
      const tk = (item.tickers && item.tickers[0]) || sym;
      await saveSaClipRecord({
        ticker: tk,
        title: item.title_ko || item.title,
        source: item.source || 'Stock Wire',
        stance: item.sentiment === 'bullish' ? 'Bullish' : (item.sentiment === 'bearish' ? 'Bearish' : 'Neutral'),
        target: '',
        summary: item.summary_ko || item.title,
        url: item.url || '',
      });
    },
    deleteSaClip: (id) => {
      JSTATE.saClips = JSTATE.saClips.filter((c) => c.id !== id);
      saveJsonLS(LS_KEYS.saClips, JSTATE.saClips);
      const v = V(); if (v) v.renderAll();
      toast('클리핑이 삭제되었습니다.');
    },
    submitStockThesis: async (sym) => {
      const action = document.getElementById('jmos-th-action')?.value || '보유 유지';
      const target = document.getElementById('jmos-th-target')?.value || '';
      const thesis = document.getElementById('jmos-th-thesis')?.value.trim() || '';
      const falsif = document.getElementById('jmos-th-falsif')?.value.trim() || '';
      const isPub = Boolean(document.getElementById('jmos-th-publish')?.checked);
      if (!thesis) { toast('핵심 투자 가설을 입력해 주세요.'); return; }
      const dt = todayStr();
      const dcf = computeCustomDcf(sym, getSnapMap()[sym], JSTATE.detailCache[sym]);
      const relPath = `6. Resources/Stocks/${sym} — JMOS 리서치.md`;
      const v = V();
      const myTarget = target || (dcf.myIv ? fmtPx(dcf.myIv) : '');
      const props = {
        entity: '종목리서치',
        ticker: sym,
        position: action,
        my_target: myTarget,
        dcf_growth_5y: dcf.g,
        dcf_wacc: dcf.wacc,
        thesis: thesis.slice(0, 140),
        updated: dt,
      };
      if (isPub) props.publish = true;
      const entry = `## ${dt} 판단 (${action})\n\n### QLD 대비 투자 가설\n${thesis}\n\n### 내 다모다란 DCF 가정\n- 목표 적정가: ${myTarget || '—'}\n- 5년 성장률: ${dcf.g}% · WACC: ${dcf.wacc}% · 영구성장률: ${dcf.termG}%\n\n### 가설 기각 조건 (Falsification)\n${falsif || '- (기입 예정)'}\n`;
      const msg = `feat(research): update ${sym} J·MOS thesis`;
      if (v.getState().byPath[relPath]) {
        // 새 판단을 맨 위에 쌓고 이전 판단과 직접 적은 글은 그대로 둔다
        const res = await v.patchNoteProps(relPath, props, msg, (body) => `${entry}\n${body.replace(/^\s+/, '')}`);
        reportSaveResult(res, relPath);
      } else {
        await createNoteInVault(relPath, v.serializeFrontmatterJS({ ...props, publish: isPub }, entry), msg);
      }
    },
    submitCaptureModal: async () => {
      const m = JSTATE.captureMode;
      const title = document.getElementById('cap-title')?.value.trim() || '';
      const body = document.getElementById('cap-body')?.value.trim() || '';
      const url = document.getElementById('cap-url')?.value.trim() || '';
      if (!title) { toast('제목을 입력해 주세요.'); return; }
      document.getElementById('jmos-capture-modal')?.classList.remove('open');

      if (m === 'macro') {
        const source = document.getElementById('cap-source')?.value || 'SaveTicker';
        const stance = document.getElementById('cap-stance')?.value || 'neutral';
        await saveMacroClipRecord({ title, source, stance, summary: body, url });
        return;
      }
      if (m === 'sa') {
        const ticker = document.getElementById('cap-ticker')?.value || JSTATE.activeTicker || 'NVDA';
        const stance = document.getElementById('cap-stance')?.value || 'Neutral';
        const target = document.getElementById('cap-target')?.value || '';
        await saveSaClipRecord({ ticker, title, source: 'Seeking Alpha', stance, target, summary: body, url });
        return;
      }
      const v = V();
      const kind = m === 'thought' ? (document.getElementById('cap-stage')?.value || 'thought_temp') : (m === 'ref' ? 'reference' : 'task');
      const imp = document.getElementById('cap-imp')?.value || '일반';
      if (v && v.saveNewInboxNote) {
        const fullBody = url ? `${body}\n\n- 출처: ${url}` : body;
        await v.saveNewInboxNote(kind, title, fullBody, { importance: imp, source: 'J·MOS 빠른 수집함' });
      }
    },
    _internal: {
      JSTATE,
      LS_KEYS,
      KO_NAMES,
      MACRO_KEYWORDS,
      DATA_BASE,
      WORKER_BASE,
      saveJsonLS,
      fetchJsonSafe,
      getSnapMap,
      v15SignalOf,
      v15SigMeta,
      brandLogoHtml,
      renderSigIcon,
      commitNoteToVaultOrQueue,
      createNoteInVault,
      saveMacroClipRecord,
      saveSaClipRecord,
      computeCustomDcf,
      computeQldGuard,
      buildAnalogDialHtml,
      getSuperGems,
      renderVaultRibbon,
      ensureCoreData,
      getAutoMacroNews,
      getUnifiedMacroClips,
      renderLiveTickerTape,
      esc,
      fmtPx,
      fmtPct,
      todayStr,
      nowKstStr,
      sanitizeFilename,
      toast,
    },
  };

  window.addEventListener('jmos:vault-loaded', () => {
    syncQueueToMemory();
    mergeVaultStocksIntoFollows();
    ensureCoreData();
    renderSyncQueueBanner();
  });

  // Sync TradingView chart theme automatically when Dark/Light theme changes
  let lastTvTheme = document.documentElement.getAttribute('data-theme') || 'light';
  new MutationObserver(() => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    if (cur !== lastTvTheme) {
      lastTvTheme = cur;
      const v = V();
      const isAlpha = v && (v.getState().activeTab === 'alpha' || (v.getState().activeTab === 'invest' && v.getState().investSubtab === 'alpha'));
      if (isAlpha && JSTATE.chartMode === 'tradingview' && document.getElementById('jmos-tv-host')) {
        mountTradingViewWidget(JSTATE.activeTicker);
      }
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      syncQueueToMemory();
      ensureCoreData();
      renderSyncQueueBanner();
    });
  } else {
    syncQueueToMemory();
    ensureCoreData();
    renderSyncQueueBanner();
  }
})();
