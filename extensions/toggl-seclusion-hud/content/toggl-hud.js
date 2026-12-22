/* Native Inline Shadow-DOM Arabic RTL Seclusion HUD docked directly inside track.toggl.com header (0 Toggl API calls). */
(function () {
  const MATH = globalThis.SeclusionHudMath;
  if (!MATH || document.getElementById('cultivation-seclusion-hud-host')) return;

  const HMS_RE = /\b(\d{1,2}):([0-5]\d):([0-5]\d)\b/;
  let hudConfig = null;
  let activeTimer = null;
  let collapsed = false;
  let lastHeartbeatSentMs = 0;
  let lastDomRunning = null;
  let missStreak = 0;
  let currentTheme = 'light';
  let mountDebounceId = null;
  let lastHref = location.href;
  let lastAnchorRetryMs = 0;

  function parseHmsToSeconds(text) {
    const m = HMS_RE.exec(String(text || ''));
    if (!m) return null;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }

  function findLeafHmsSeconds(rootEl) {
    const candidates = rootEl.querySelectorAll('span, time, input, button, div');
    for (const el of candidates) {
      if (el.children.length > 0 && el.tagName !== 'BUTTON') continue;
      const val = el.tagName === 'INPUT' ? el.value : el.textContent;
      const sec = parseHmsToSeconds(val);
      if (sec !== null) return sec;
    }
    return null;
  }

  function detectProjectInTimerBar(searchRoot) {
    if (!searchRoot) return '';
    // 1. Exact normalized match against known Toggl projects from /api/hud/config (strips "• " prefix cleanly)
    const known = hudConfig && Array.isArray(hudConfig.toggl_projects) ? hudConfig.toggl_projects : [];
    if (known.length > 0) {
      const knownByNorm = new Map();
      for (const p of known) {
        const norm = MATH.normalizeProjectName(p && p.name);
        if (norm) knownByNorm.set(norm, String(p.name).trim());
      }
      const pills = searchRoot.querySelectorAll('button, [role="button"], span, a, div');
      for (const el of pills) {
        if (el.children.length > 3) continue;
        const txt = String(el.textContent || '').trim();
        if (!txt || txt.length > 90) continue;
        const norm = MATH.normalizeProjectName(txt);
        if (knownByNorm.has(norm)) {
          return knownByNorm.get(norm);
        }
      }
    }

    // 2. Fallback to semantic project button selector
    const projEl = searchRoot.querySelector(
      '[data-testid*="project" i], button[aria-label*="project" i]'
    );
    const rawProj = projEl ? String(projEl.textContent || '').trim() : '';
    const cleaned = rawProj.replace(/^[\s\u2022\u00B7\u25CF\u25AA\u25B8\-–—]+/, '').trim();
    if (!cleaned || cleaned === '+ Project' || cleaned === 'Project' || cleaned === 'Create a project') {
      return '';
    }
    return cleaned;
  }

  function detectTogglDomTimer() {
    const stopBtn = document.querySelector(
      'button[aria-label*="Stop" i], button[title*="Stop" i], [data-testid*="stop-timer" i]'
    );
    if (!stopBtn) {
      return { running: false, rawElapsedSeconds: 0, projectName: '', description: '' };
    }

    let container = stopBtn.closest('header, form, [data-testid*="timer" i]') || stopBtn.parentElement;
    let rawElapsedSeconds = null;
    let probe = stopBtn.parentElement;
    for (let depth = 0; probe && depth < 6 && probe !== document.body; depth += 1) {
      const sec = findLeafHmsSeconds(probe);
      if (sec !== null) {
        rawElapsedSeconds = sec;
        container = probe;
        break;
      }
      probe = probe.parentElement;
    }

    if (rawElapsedSeconds === null && container) {
      rawElapsedSeconds = findLeafHmsSeconds(container);
    }
    if (rawElapsedSeconds === null) {
      const fallback = parseHmsToSeconds(document.title);
      rawElapsedSeconds = fallback !== null ? fallback : 0;
    }

    const searchRoot =
      (container && container.closest('header, form, [data-testid*="timer" i]')) ||
      (stopBtn.parentElement && stopBtn.parentElement.parentElement) ||
      container;
    const descInput = searchRoot
      ? searchRoot.querySelector(
          'input[placeholder*="working on" i], input[aria-label*="description" i], [data-testid*="description" i]'
        )
      : null;
    const description = descInput ? String(descInput.value || descInput.textContent || '').trim() : '';
    const projectName = detectProjectInTimerBar(searchRoot);

    return { running: true, rawElapsedSeconds, projectName, description };
  }

  function detectTogglTheme() {
    try {
      const sampleEl = document.querySelector('main, [role="main"]') || document.body;
      let el = sampleEl;
      for (let i = 0; i < 4 && el; i += 1) {
        const bg = getComputedStyle(el).backgroundColor;
        const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        if (m) {
          const alpha = m[4] === undefined ? 1 : Number(m[4]);
          if (alpha > 0.15) {
            const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
            return lum < 140 ? 'dark' : 'light';
          }
        }
        el = el.parentElement;
      }
    } catch {
      // Fallback light
    }
    return 'light';
  }

  function findInlineAnchorRow() {
    // Target Toggl's "Today · WEEK TOTAL · Calendar / List view" sub-header strip
    const candidates = document.querySelectorAll('span, div, p');
    for (const el of candidates) {
      if (el.children.length > 2) continue;
      const txt = String(el.textContent || '').trim();
      if (txt === 'WEEK TOTAL' || txt.startsWith('WEEK TOTAL')) {
        // Walk up to the full horizontal toolbar row (width >= 500px, height 36..96px)
        let row = el.parentElement;
        for (let depth = 0; row && depth < 6 && row !== document.body; depth += 1) {
          const rect = row.getBoundingClientRect();
          if (rect.width >= 480 && rect.height >= 36 && rect.height <= 96) {
            return row;
          }
          row = row.parentElement;
        }
      }
    }
    return null;
  }

  // Create Shadow-DOM host ONCE
  const host = document.createElement('div');
  host.id = 'cultivation-seclusion-hud-host';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    :host {
      display: block;
      width: 100%;
      direction: rtl;
      font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif;
      box-sizing: border-box;
    }
    .bar {
      --bg: #FFFFFF;
      --bg-soft: #F7F8FA;
      --border: #E5E7EB;
      --ink: #1F2937;
      --muted: #6B7280;
      --jade: #146C55;
      --jade-bg: #ECFDF5;
      --jade-border: #A7F3D0;
      --gold: #B45309;
      --gold-bg: #FFFBEB;
      --gold-border: #FCD34D;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      padding: 7px 14px;
      background: var(--bg);
      color: var(--ink);
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      line-height: 1.35;
      box-sizing: border-box;
    }
    .bar.dark {
      --bg: #151A19;
      --bg-soft: #1D2523;
      --border: #2A3834;
      --ink: #F1F5F3;
      --muted: #98ABA4;
      --jade: #3DD5A8;
      --jade-bg: #122E27;
      --jade-border: #1F5B4B;
      --gold: #F2CC67;
      --gold-bg: #2C2412;
      --gold-border: #8C6D23;
    }
    .bar.urgent {
      background: var(--gold-bg);
      border-bottom-color: var(--gold-border);
    }
    .bar.collapsed {
      padding: 4px 14px;
    }
    .hidden { display: none !important; }
    .group {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px 8px;
      min-width: 0;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: var(--muted);
      flex-shrink: 0;
    }
    .dot.live { background: var(--jade); }
    .urgent .dot.live { background: var(--gold); }
    .timer {
      font-variant-numeric: tabular-nums;
      font-weight: 800;
      font-size: 13px;
      direction: ltr;
      color: var(--ink);
    }
    .urgent .timer { color: var(--gold); }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--bg-soft);
      color: var(--ink);
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
    }
    .pill.jade {
      background: var(--jade-bg);
      border-color: var(--jade-border);
      color: var(--jade);
    }
    .pill.gold {
      background: var(--gold-bg);
      border-color: var(--gold-border);
      color: var(--gold);
    }
    .cp-strip {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      flex-wrap: nowrap;
    }
    .cp {
      padding: 2px 6px;
      border-radius: 6px;
      font-size: 10px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      background: var(--bg-soft);
      color: var(--muted);
      border: 1px solid var(--border);
    }
    .cp.done {
      background: var(--jade);
      color: #FFFFFF;
      border-color: var(--jade);
    }
    .bar.dark .cp.done {
      color: #091713;
    }
    .cp.next {
      border-color: var(--gold);
      color: var(--gold);
      background: var(--gold-bg);
    }
    .prompt {
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .urgent .prompt { color: var(--gold); }
    .btn {
      background: var(--bg-soft);
      color: var(--ink);
      border: 1px solid var(--border);
      border-radius: 7px;
      padding: 3px 8px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .btn:hover { border-color: var(--jade); color: var(--jade); }
  `;

  const bar = document.createElement('div');
  bar.className = 'bar';

  // Left/Start group: dot + timer + project pill + multiplier + estimated Qi/Stones
  const startGroup = document.createElement('div');
  startGroup.className = 'group';
  const dotEl = document.createElement('span');
  dotEl.className = 'dot';
  const timerEl = document.createElement('span');
  timerEl.className = 'timer';
  const projPill = document.createElement('span');
  projPill.className = 'pill';
  const multPill = document.createElement('span');
  multPill.className = 'pill jade';
  const estPill = document.createElement('span');
  estPill.className = 'pill';
  estPill.dir = 'ltr';
  startGroup.append(dotEl, timerEl, projPill, multPill, estPill);

  // Middle group: 8 half-hour milestones + countdown prompt
  const midGroup = document.createElement('div');
  midGroup.className = 'group';
  const cpStrip = document.createElement('div');
  cpStrip.className = 'cp-strip';
  const cpCells = MATH.CHECKPOINT_LABELS.map((label) => {
    const cell = document.createElement('span');
    cell.className = 'cp';
    cell.textContent = label;
    cpStrip.appendChild(cell);
    return cell;
  });
  const promptEl = document.createElement('span');
  promptEl.className = 'prompt';
  midGroup.append(cpStrip, promptEl);

  // End group: Tribulation daily progress + stitch reset + collapse button
  const endGroup = document.createElement('div');
  endGroup.className = 'group';
  const tribPill = document.createElement('span');
  tribPill.className = 'pill';
  const stitchBtn = document.createElement('button');
  stitchBtn.type = 'button';
  stitchBtn.className = 'btn hidden';
  stitchBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'RESET_STITCH' }, () => {
      if (activeTimer) {
        activeTimer.carryoverSeconds = 0;
        activeTimer.effectiveStartMs = Date.now() - (activeTimer.rawElapsedSeconds || 0) * 1000;
        render();
      }
    });
  });
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'btn';
  toggleBtn.textContent = 'طي';
  toggleBtn.addEventListener('click', () => {
    collapsed = !collapsed;
    render();
  });
  endGroup.append(tribPill, stitchBtn, toggleBtn);

  bar.append(startGroup, midGroup, endGroup);
  shadow.append(style, bar);

  function mountHostInPlace() {
    const anchorRow = findInlineAnchorRow();
    if (anchorRow && anchorRow.parentElement) {
      if (host.previousElementSibling !== anchorRow) {
        host.style.cssText = 'position:relative;z-index:20;width:100%;';
        anchorRow.insertAdjacentElement('afterend', host);
      }
      return;
    }
    // Fallback: slim sticky top strip inside main/body (never a floating bottom-left black popup)
    const fallbackContainer = document.querySelector('main, [role="main"]') || document.body;
    if (fallbackContainer && host.parentElement !== fallbackContainer) {
      host.style.cssText = 'position:sticky;top:0;z-index:2147483640;width:100%;';
      fallbackContainer.prepend(host);
    }
  }

  function scheduleMount() {
    if (mountDebounceId !== null) return;
    mountDebounceId = window.setTimeout(() => {
      mountDebounceId = null;
      mountHostInPlace();
      currentTheme = detectTogglTheme();
      render();
    }, 250);
  }

  const observer = new MutationObserver(() => {
    const hrefChanged = location.href !== lastHref;
    if (hrefChanged) {
      lastHref = location.href;
      scheduleMount();
      return;
    }
    if (!document.contains(host)) {
      scheduleMount();
    } else if (host.style.position === 'sticky' && Date.now() - lastAnchorRetryMs >= 4000) {
      lastAnchorRetryMs = Date.now();
      scheduleMount();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  mountHostInPlace();

  function render() {
    currentTheme = detectTogglTheme();
    const running = Boolean(activeTimer && activeTimer.running);
    const elapsedSeconds = running
      ? Math.max(0, Math.floor((Date.now() - activeTimer.effectiveStartMs) / 1000))
      : 0;
    const cfg = hudConfig || {};
    const projMeta = MATH.resolveProjectMetaByName(activeTimer?.projectName, cfg);
    const prog = MATH.computeHudProgress({
      elapsedSeconds,
      qiBrackets: cfg.qi_brackets,
      stoneBrackets: cfg.stone_brackets,
      projectWeight: projMeta.weight,
      stoneWeightCap: cfg.stone_project_weight_cap,
      daoHeartBonusPct: cfg.dao_heart_bonus_pct,
      innerWorldQiBonusPct: cfg.inner_world_qi_bonus_pct,
      innerWorldStoneBonusPct: cfg.inner_world_stones_bonus_pct ?? cfg.inner_world_stone_bonus_pct,
      qiMultiplier: (cfg.meridian_elixir_charges || 0) > 0 && elapsedSeconds >= 900 ? 1.25 : 1.0,
      elixirQiCap: cfg.meridian_elixir_qi_cap,
    });

    bar.className = `bar${currentTheme === 'dark' ? ' dark' : ''}${prog.isUrgentPush && running ? ' urgent' : ''}${collapsed ? ' collapsed' : ''}`;
    dotEl.className = `dot${running ? ' live' : ''}`;
    toggleBtn.textContent = collapsed ? 'توسيع' : 'طي';

    timerEl.textContent = running ? MATH.formatHms(elapsedSeconds) : '00:00:00';

    if (running) {
      const label = projMeta.name || 'خلوة نشطة';
      const wSuffix = projMeta.matched ? ` ×${projMeta.weight.toFixed(1)}` : '';
      projPill.textContent = `${label}${wSuffix}`;
      projPill.className = 'pill';
    } else {
      projPill.textContent = 'محراب الصقل — في انتظار التايمر';
      projPill.className = 'pill';
    }

    multPill.textContent = `×${prog.currentQiMult.toFixed(2)} Qi`;
    estPill.textContent = running
      ? `≈ +${prog.estimatedQi} Qi · +${prog.estimatedStones} حجر`
      : `سماح الراحة: ${cfg.micro_break_grace_minutes ?? 7}د`;

    midGroup.className = collapsed ? 'group hidden' : 'group';

    if (!collapsed) {
      MATH.CHECKPOINTS_MIN.forEach((cpMin, idx) => {
        const done = running && elapsedSeconds >= cpMin * 60;
        const isNext = running && prog.nextMilestoneMin === cpMin;
        cpCells[idx].className = `cp${done ? ' done' : isNext ? ' next' : ''}`;
      });

      if (!running) {
        promptEl.textContent = 'ابدأ مؤقت Toggl لمتابعة المحطات تلقائياً';
      } else if (prog.isPastFourHours) {
        promptEl.textContent = 'تجاوزت 4 ساعات — يُنصح باستراحة قريباً';
      } else if (prog.secondsToNextMilestone !== null) {
        const prefix = prog.isUrgentPush ? 'شدّ شوية! ' : '';
        promptEl.textContent = `${prefix}${MATH.formatHms(prog.secondsToNextMilestone)} ← ${prog.nextMilestoneLabel} (×${(prog.nextQiMult || 1).toFixed(2)})`;
      }
    }

    // Daily Focus Tribulation progress (synced completed + live active seconds, respecting disabled/rest/leave)
    const reqMin = Number(cfg.tribulation_daily_min_minutes || 0);
    if (cfg.tribulation_enabled !== false && reqMin > 0 && !collapsed) {
      if (cfg.tribulation_is_rest_day || cfg.tribulation_leave_active) {
        tribPill.className = 'pill jade';
        tribPill.textContent = cfg.tribulation_leave_active
          ? 'المحنة: إجازة تاليسمان ✓'
          : 'المحنة: يوم راحة ✓';
      } else {
        const baseTodaySec =
          cfg.today_active_seconds !== undefined
            ? Number(cfg.today_active_seconds || 0)
            : Number(cfg.today_focus_minutes || 0) * 60;
        // Add only current unsynced raw timer seconds (avoid double-counting stitched carryover already synced)
        const liveUnsyncedSec = running
          ? Math.max(0, Math.floor((Date.now() - (activeTimer.rawStartMs || activeTimer.effectiveStartMs)) / 1000))
          : 0;
        const liveTotalMin = Math.floor((baseTodaySec + liveUnsyncedSec) / 60);
        const met = liveTotalMin >= reqMin;
        tribPill.className = `pill ${met ? 'jade' : 'gold'}`;
        tribPill.textContent = met
          ? `المحنة: ${liveTotalMin}/${reqMin}د ✓`
          : `المحنة: ${liveTotalMin}/${reqMin}د`;
      }
    } else {
      tribPill.className = 'pill hidden';
    }

    if (running && (activeTimer.carryoverSeconds || 0) > 0 && !collapsed) {
      stitchBtn.className = 'btn';
      stitchBtn.textContent = `تصفير الدمج (+${MATH.formatHms(activeTimer.carryoverSeconds)})`;
    } else {
      stitchBtn.className = 'btn hidden';
    }
  }

  function tick() {
    if (!document.contains(host)) {
      mountHostInPlace();
    }
    const domState = detectTogglDomTimer();
    const now = Date.now();

    // Anti-flicker 3s debounce on running -> stopped transitions without freezing live render
    let effectiveDomRunning = domState.running;
    if (domState.running) {
      missStreak = 0;
    } else if (lastDomRunning === true) {
      missStreak += 1;
      if (missStreak < 3) {
        render();
        return;
      }
      effectiveDomRunning = false;
    }

    const runningChanged = lastDomRunning !== null && lastDomRunning !== effectiveDomRunning;
    lastDomRunning = effectiveDomRunning;

    if (runningChanged || now - lastHeartbeatSentMs >= 5000) {
      lastHeartbeatSentMs = now;
      try {
        chrome.runtime.sendMessage(
          { type: 'TIMER_HEARTBEAT', ...domState, running: effectiveDomRunning },
          (res) => {
            if (chrome.runtime.lastError || !res) return;
            if (res.hudConfig) hudConfig = res.hudConfig;
            activeTimer = res.activeTimer || null;
            render();
          }
        );
      } catch {
        // Extension reloaded
      }
    } else {
      render();
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'HUD_CONFIG_UPDATED' && msg.config) {
      hudConfig = msg.config;
      render();
    }
  });

  chrome.runtime.sendMessage({ type: 'GET_HUD_STATE' }, (res) => {
    if (!chrome.runtime.lastError && res && res.ok) {
      hudConfig = res.hudConfig;
      activeTimer = res.activeTimer;
    }
    render();
    tick();
  });

  window.setInterval(tick, 1000);
})();
