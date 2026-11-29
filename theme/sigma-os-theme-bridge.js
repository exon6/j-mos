/*!
 * SIGMA OS × TRUTHLINE v15.12 Theme Bridge
 * - Attaches 100K Nebula Flux (Dark) / 0-Particle Contour+Silk Aurora (Light) & Global Click Pulse
 * - Directly connects to Sigma OS's native #btn-theme-toggle (zero duplicate theme toggle UI)
 * - Mounts a non-intrusive collapsible bottom-right Mini Theme Dock (✦) for glass, calm/active/off motion, shader mode & pulse
 */
(function () {
  'use strict';

  const KEY = 'sigma_v15_cfg';
  const NATIVE_THEME_KEY = 'sigma_web_theme_v2';

  const savedV15 = (() => {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; }
  })();
  const nativeSavedTheme = localStorage.getItem(NATIVE_THEME_KEY);

  const cfg = Object.assign({
    theme: nativeSavedTheme || savedV15.theme || 'dark',
    glass: 'translucent',
    mode: 'nebula',
    density: 100000,
    motion: 'calm', // Reading-focused 24% speed default; 1-click toggle to active / off
    collapsed: false
  }, savedV15);
  if (nativeSavedTheme === 'dark' || nativeSavedTheme === 'light') {
    cfg.theme = nativeSavedTheme;
  }

  let engine = null;
  let syncingAttr = false;

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(cfg));
      localStorage.setItem(NATIVE_THEME_KEY, cfg.theme);
    } catch (_) {}
  }

  function syncNativeThemeBtn() {
    const btn = document.getElementById('btn-theme-toggle');
    if (!btn) return;
    btn.setAttribute('data-pulse-color', 'violet');
    btn.textContent = cfg.theme === 'dark' ? '🌙 다크 100K' : '☀️ 화이트 등고선';
    btn.title = '다크 100K 성운 플럭스 / 화이트 등고선·실크 오로라 전환';
  }

  function syncDock() {
    const dock = document.getElementById('sigma-v15-dock');
    if (!dock) return;
    dock.classList.toggle('collapsed', !!cfg.collapsed);
    const themeBtn = dock.querySelector('[data-dk="theme"]');
    const glassBtn = dock.querySelector('[data-dk="glass"]');
    const motionBtn = dock.querySelector('[data-dk="motion"]');
    const modeBtn = dock.querySelector('[data-dk="mode"]');
    if (themeBtn) themeBtn.textContent = cfg.theme === 'dark' ? '🌙 다크 100K' : '☀️ 화이트 등고선';
    if (glassBtn) glassBtn.textContent = cfg.glass === 'translucent' ? '유리: 투명' : '유리: 표준';
    if (motionBtn) motionBtn.textContent = cfg.motion === 'active' ? '모션: 역동' : (cfg.motion === 'calm' ? '모션: 집중읽기' : '모션: 끄기');
    if (modeBtn) {
      modeBtn.style.display = cfg.theme === 'dark' ? 'inline-block' : 'none';
      modeBtn.textContent = cfg.mode === 'nebula' ? '성운' : (cfg.mode === 'wave' ? '파형' : '링 오브');
    }
  }

  function apply() {
    syncingAttr = true;
    document.documentElement.setAttribute('data-theme', cfg.theme);
    document.documentElement.setAttribute('data-glass', cfg.glass);
    document.body.classList.add('sigma-v15-active');
    syncingAttr = false;

    if (engine) {
      engine.setTheme(cfg.theme);
      engine.setMode(cfg.mode);
      engine.setDensity(cfg.density);
      engine.setMotion(cfg.motion);
    }
    syncNativeThemeBtn();
    syncDock();
    save();
  }

  function mountDock() {
    if (document.getElementById('sigma-v15-dock')) return;
    const hasNativeToggle = !!document.getElementById('btn-theme-toggle');
    const dock = document.createElement('div');
    dock.id = 'sigma-v15-dock';
    dock.setAttribute('aria-label', 'Sigma OS v15.12 테마 컨트롤');
    dock.innerHTML = `
      <button class="dk-btn active" type="button" data-dk="toggle" title="테마 독 접기/펼치기">✦</button>
      ${hasNativeToggle ? '' : '<button class="dk-btn dk-extra" type="button" data-dk="theme" data-pulse-color="violet"></button>'}
      <button class="dk-btn dk-extra" type="button" data-dk="glass"></button>
      <button class="dk-btn dk-extra" type="button" data-dk="motion"></button>
      <button class="dk-btn dk-extra" type="button" data-dk="mode"></button>
      <button class="dk-btn dk-extra" type="button" data-dk="pulse" data-pulse-color="violet" title="전역 펄스 방출">⚡</button>
    `;
    document.body.appendChild(dock);

    dock.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dk]');
      if (!btn) return;
      const act = btn.dataset.dk;
      if (act === 'toggle') cfg.collapsed = !cfg.collapsed;
      else if (act === 'theme') cfg.theme = cfg.theme === 'dark' ? 'light' : 'dark';
      else if (act === 'glass') cfg.glass = cfg.glass === 'translucent' ? 'standard' : 'translucent';
      else if (act === 'motion') cfg.motion = cfg.motion === 'calm' ? 'active' : (cfg.motion === 'active' ? 'off' : 'calm');
      else if (act === 'mode') cfg.mode = cfg.mode === 'nebula' ? 'wave' : (cfg.mode === 'wave' ? 'orb' : 'nebula');
      else if (act === 'pulse' && engine) engine.triggerPulse(window.innerWidth * 0.5, window.innerHeight * 0.45, 'violet');
      apply();
    });
  }

  function observeNativeThemeChanges() {
    const observer = new MutationObserver(() => {
      if (syncingAttr) return;
      const current = document.documentElement.getAttribute('data-theme');
      if ((current === 'dark' || current === 'light') && current !== cfg.theme) {
        cfg.theme = current;
        if (engine) engine.setTheme(cfg.theme);
        syncNativeThemeBtn();
        syncDock();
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
        density: cfg.density,
        motion: cfg.motion
      });
      window.SigmaBgEngine = engine;
    }
    mountDock();
    observeNativeThemeChanges();
    apply();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
