/*!
 * TRUTH OS × TRUTHLINE v15.12 Theme Bridge
 * - Locked 100K Nebula Flux (Dark) / 0-Particle Contour+Silk Aurora (Light) & Active Motion
 * - Syncs header pill segmented controls ([투명 | 표준 | 불투명] + [다크 | 화이트])
 * - Collapsible bottom-right mini dock (✦) for Dark Shader mode (성운 / 파형 / 링 오브) & Global Pulse
 * - Smoothly migrates legacy sigma_v15_cfg without touching any Vault/Drive/PAT keys
 */
(function () {
  'use strict';

  const KEY = 'truth_os_v16_cfg';
  const GLASS_VER_KEY = 'tl_glass_ver';
  const GLASS_VER = '15.13';
  const THEME_DEFAULT_VER_KEY = 'jmos_theme_default_ver';
  const THEME_DEFAULT_VER = '19.3-light';
  const LEGACY_KEY = 'truth_os_v15_cfg';
  const OLDER_KEY = 'sigma_v15_cfg';
  const NATIVE_THEME_KEY = 'sigma_web_theme_v2';
  const VALID_GLASS = ['translucent', 'standard', 'opaque'];
  const FIXED_DENSITY = 100000;
  const FIXED_MOTION = 'active';

  function loadCfg() {
    let raw = {};
    let isMigratedV1513 = false;
    try {
      const current = localStorage.getItem(KEY);
      if (current) {
        raw = JSON.parse(current) || {};
      } else {
        const legacy = localStorage.getItem(LEGACY_KEY) || localStorage.getItem(OLDER_KEY);
        raw = JSON.parse(legacy || '{}') || {};
      }
      isMigratedV1513 = localStorage.getItem(GLASS_VER_KEY) === GLASS_VER;
      if (!isMigratedV1513) {
        localStorage.setItem(GLASS_VER_KEY, GLASS_VER);
      }
    } catch (_) {
      raw = {};
    }
    let isMigratedTheme = false;
    try {
      isMigratedTheme = localStorage.getItem(THEME_DEFAULT_VER_KEY) === THEME_DEFAULT_VER;
      if (!isMigratedTheme) {
        localStorage.setItem(THEME_DEFAULT_VER_KEY, THEME_DEFAULT_VER);
        localStorage.setItem(NATIVE_THEME_KEY, 'light');
      }
    } catch (_) {}
    const nativeTheme = localStorage.getItem(NATIVE_THEME_KEY);
    const theme = !isMigratedTheme
      ? 'light'
      : ((nativeTheme === 'dark' || nativeTheme === 'light')
        ? nativeTheme
        : (raw.theme === 'dark' ? 'dark' : 'light'));
    // Default glass for v15.13+ is 'standard'; honor saved glass once migrated to v15.13
    const glass = (isMigratedV1513 && VALID_GLASS.includes(raw.glass)) ? raw.glass : 'standard';
    const mode = (raw.mode === 'nebula' || raw.mode === 'wave' || raw.mode === 'orb') ? raw.mode : 'nebula';
    return {
      theme,
      glass,
      mode,
      density: FIXED_DENSITY,
      motion: FIXED_MOTION,
      collapsed: !!raw.collapsed
    };
  }

  const cfg = loadCfg();
  let engine = null;
  let syncingAttr = false;

  function save() {
    try {
      const payload = JSON.stringify({
        theme: cfg.theme,
        glass: cfg.glass,
        mode: cfg.mode,
        collapsed: cfg.collapsed
      });
      localStorage.setItem(KEY, payload);
      localStorage.setItem(LEGACY_KEY, payload);
      localStorage.setItem(NATIVE_THEME_KEY, cfg.theme);
    } catch (_) {}
  }

  function syncControls() {
    document.querySelectorAll('[data-set-theme]').forEach((b) => {
      b.classList.toggle('active', b.dataset.setTheme === cfg.theme);
    });
    document.querySelectorAll('[data-set-glass]').forEach((b) => {
      b.classList.toggle('active', b.dataset.setGlass === cfg.glass);
    });
    const quickThemeBtn = document.getElementById('btn-jmos-theme-toggle');
    if (quickThemeBtn) {
      quickThemeBtn.textContent = cfg.theme === 'dark' ? '☀' : '☾';
      quickThemeBtn.title = cfg.theme === 'dark' ? '화이트 테마로 전환' : '다크 테마로 전환';
    }

    const dock = document.getElementById('sigma-v15-dock');
    if (!dock) return;
    dock.classList.toggle('collapsed', !!cfg.collapsed);

    const shaderWrap = dock.querySelector('[data-dk-shader-wrap]');
    if (shaderWrap) shaderWrap.style.display = cfg.theme === 'dark' ? 'inline-flex' : 'none';
    dock.querySelectorAll('[data-dk-shader]').forEach((b) => {
      b.classList.toggle('active', b.dataset.dkShader === cfg.mode);
    });

    const mobTheme = dock.querySelector('[data-dk="theme"]');
    const mobGlass = dock.querySelector('[data-dk="glass"]');
    if (mobTheme) mobTheme.textContent = cfg.theme === 'dark' ? '다크' : '화이트';
    if (mobGlass) mobGlass.textContent = cfg.glass === 'translucent' ? '투명' : (cfg.glass === 'standard' ? '표준' : '불투명');
  }

  function apply() {
    if (!VALID_GLASS.includes(cfg.glass)) cfg.glass = 'standard';
    cfg.density = FIXED_DENSITY;
    cfg.motion = FIXED_MOTION;

    syncingAttr = true;
    document.documentElement.setAttribute('data-theme', cfg.theme);
    document.documentElement.setAttribute('data-glass', cfg.glass);
    document.body.classList.add('sigma-v15-active');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', cfg.theme === 'dark' ? '#0B0F1C' : '#F7F8FC');
    syncingAttr = false;

    if (engine) {
      engine.setTheme(cfg.theme);
      engine.setMode(cfg.mode);
      engine.setDensity(FIXED_DENSITY);
      engine.setMotion(FIXED_MOTION);
    }
    syncControls();
    save();
  }

  function mountDock() {
    if (document.getElementById('sigma-v15-dock')) return;
    const dock = document.createElement('div');
    dock.id = 'sigma-v15-dock';
    dock.setAttribute('aria-label', 'J·MOS 셰이더 및 펄스 컨트롤');
    dock.innerHTML = `
      <button class="dk-btn active" type="button" data-dk="toggle" title="셰이더 독 접기/펼치기">✦</button>
      <span class="dk-extra" data-dk-shader-wrap style="display:inline-flex; gap:3px;">
        <button class="dk-btn" type="button" data-dk-shader="nebula" data-pulse-color="violet">성운</button>
        <button class="dk-btn" type="button" data-dk-shader="wave" data-pulse-color="violet">파형</button>
        <button class="dk-btn" type="button" data-dk-shader="orb" data-pulse-color="violet">링 오브</button>
      </span>
      <button class="dk-btn dk-extra dk-mobile-only" type="button" data-dk="glass"></button>
      <button class="dk-btn dk-extra dk-mobile-only" type="button" data-dk="theme" data-pulse-color="violet"></button>
      <button class="dk-btn dk-extra" type="button" data-dk="pulse" data-pulse-color="violet" title="전역 펄스 방출">⚡</button>
    `;
    document.body.appendChild(dock);

    dock.addEventListener('click', (e) => {
      const shBtn = e.target.closest('[data-dk-shader]');
      if (shBtn) {
        cfg.mode = shBtn.dataset.dkShader;
        apply();
        return;
      }
      const btn = e.target.closest('[data-dk]');
      if (!btn) return;
      const act = btn.dataset.dk;
      if (act === 'toggle') cfg.collapsed = !cfg.collapsed;
      else if (act === 'theme') cfg.theme = cfg.theme === 'dark' ? 'light' : 'dark';
      else if (act === 'glass') {
        const idx = VALID_GLASS.indexOf(cfg.glass);
        cfg.glass = VALID_GLASS[(idx + 1) % VALID_GLASS.length];
      } else if (act === 'pulse' && engine) {
        engine.triggerPulse(window.innerWidth * 0.5, window.innerHeight * 0.45, 'violet');
      }
      apply();
    });
  }

  function bindHeaderControls() {
    document.addEventListener('click', (e) => {
      const quickT = e.target.closest('#btn-jmos-theme-toggle');
      if (quickT) {
        cfg.theme = cfg.theme === 'dark' ? 'light' : 'dark';
        apply();
        return;
      }
      const t = e.target.closest('[data-set-theme],[data-set-glass]');
      if (!t) return;
      if (t.dataset.setTheme) {
        cfg.theme = t.dataset.setTheme === 'light' ? 'light' : 'dark';
        apply();
      } else if (t.dataset.setGlass) {
        cfg.glass = VALID_GLASS.includes(t.dataset.setGlass) ? t.dataset.setGlass : 'translucent';
        apply();
      }
    });
  }

  function observeNativeThemeChanges() {
    const observer = new MutationObserver(() => {
      if (syncingAttr) return;
      const current = document.documentElement.getAttribute('data-theme');
      if ((current === 'dark' || current === 'light') && current !== cfg.theme) {
        cfg.theme = current;
        if (engine) engine.setTheme(cfg.theme);
        syncControls();
        save();
      }
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  function boot() {
    if (typeof window.TruthlineBgEngine === 'function') {
      engine = new window.TruthlineBgEngine({
        theme: cfg.theme,
        mode: cfg.mode,
        density: FIXED_DENSITY,
        motion: FIXED_MOTION
      });
      window.TruthOsBgEngine = engine;
      window.SigmaBgEngine = engine;
    }
    mountDock();
    bindHeaderControls();
    observeNativeThemeChanges();
    apply();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
