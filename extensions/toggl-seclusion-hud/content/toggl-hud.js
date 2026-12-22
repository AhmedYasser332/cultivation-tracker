/* Shadow-DOM Arabic RTL Seclusion Momentum HUD injected onto track.toggl.com (0 Toggl API calls). */
(function () {
  const MATH = globalThis.SeclusionHudMath;
  if (!MATH || document.getElementById('cultivation-seclusion-hud-host')) return;

  const HMS_RE = /\b(\d{1,2}):([0-5]\d):([0-5]\d)\b/;
  let hudConfig = null;
  let activeTimer = null;
  let collapsed = false;
  let lastHeartbeatSentMs = 0;
  let lastDomRunning = null;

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

  function detectTogglDomTimer() {
    const stopBtn = document.querySelector(
      'button[aria-label*="Stop" i], button[title*="Stop" i], [data-testid*="stop-timer" i]'
    );
    if (!stopBtn) {
      return { running: false, rawElapsedSeconds: 0, projectName: '', description: '' };
    }

    // Walk up to the smallest ancestor containing both stopBtn and an HH:MM:SS node (avoids scanning past entry rows)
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

    const searchRoot = (container && container.closest('header, form, [data-testid*="timer" i]')) || container || document;
    const descInput = searchRoot.querySelector(
      'input[placeholder*="working on" i], input[aria-label*="description" i], [data-testid*="description" i]'
    );
    const description = descInput ? String(descInput.value || descInput.textContent || '').trim() : '';

    const projEl = searchRoot.querySelector(
      '[data-testid*="project" i], button[aria-label*="project" i]'
    );
    const rawProj = projEl ? String(projEl.textContent || '').trim() : '';
    const projectName = rawProj && rawProj !== '+ Project' && rawProj !== 'Project' ? rawProj : '';

    return { running: true, rawElapsedSeconds, projectName, description };
  }

  // Mount Shadow-DOM HUD host ONCE (in-place DOM updates so buttons never drop clicks on 1s ticks)
  const host = document.createElement('div');
  host.id = 'cultivation-seclusion-hud-host';
  host.style.cssText = 'position:fixed;bottom:14px;left:14px;z-index:2147483640;direction:rtl;font-family:system-ui,-apple-system,Segoe UI,sans-serif;';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    .hud {
      background: #0F1715;
      color: #F3F0E7;
      border: 1px solid #2A433D;
      border-radius: 14px;
      padding: 10px 12px;
      width: 340px;
      max-width: calc(100vw - 28px);
      box-shadow: 0 12px 32px rgba(0,0,0,0.45);
      font-size: 12px;
      box-sizing: border-box;
    }
    .hud.urgent { border-color: #D4AF37; background: #1C1910; }
    .hud.collapsed { width: auto; padding: 6px 10px; }
    .hidden { display: none !important; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .title { font-weight: 700; color: #3DD5A8; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .timer { font-variant-numeric: tabular-nums; font-weight: 800; font-size: 15px; direction: ltr; color: #FFFFFF; }
    .urgent .timer { color: #F2CC67; }
    .btn {
      background: #1B2B27; color: #DDE7E3; border: 1px solid #2F4B44;
      border-radius: 8px; padding: 3px 8px; font-size: 11px; cursor: pointer; flex-shrink: 0;
    }
    .btn:hover { background: #263E38; }
    .grid { display: grid; grid-template-columns: repeat(8, 1fr); gap: 3px; margin-top: 8px; }
    .cp {
      text-align: center; padding: 3px 0; border-radius: 6px;
      font-size: 10px; font-weight: 700; background: #1A2421; color: #879B94; border: 1px solid #263832;
    }
    .cp.done { background: #1D7A63; color: #FFFFFF; border-color: #29A687; }
    .cp.next { border-color: #D4AF37; color: #F2CC67; }
    .meta { margin-top: 7px; display: flex; justify-content: space-between; font-size: 11px; color: #C2D0CB; }
    .prompt {
      margin-top: 6px; padding: 5px 8px; border-radius: 8px;
      background: #16221F; color: #D7E5E0; font-size: 11px; font-weight: 600;
    }
    .urgent .prompt { background: #332A12; color: #F7D77B; }
    .stitch { margin-top: 5px; font-size: 10px; color: #A6B8B2; display: flex; justify-content: space-between; align-items: center; }
  `;

  const box = document.createElement('div');
  box.className = 'hud';

  const topRow = document.createElement('div');
  topRow.className = 'row';
  const titleEl = document.createElement('div');
  titleEl.className = 'title';
  const rightRow = document.createElement('div');
  rightRow.className = 'row';
  const timeEl = document.createElement('span');
  timeEl.className = 'timer';
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'btn';
  toggleBtn.textContent = 'طي';
  toggleBtn.addEventListener('click', () => {
    collapsed = !collapsed;
    render();
  });
  rightRow.append(timeEl, toggleBtn);
  topRow.append(titleEl, rightRow);

  const bodyWrap = document.createElement('div');

  const gridEl = document.createElement('div');
  gridEl.className = 'grid';
  const cpCells = MATH.CHECKPOINT_LABELS.map((label) => {
    const cell = document.createElement('div');
    cell.className = 'cp';
    cell.textContent = label;
    gridEl.appendChild(cell);
    return cell;
  });

  const metaEl = document.createElement('div');
  metaEl.className = 'meta';
  const multEl = document.createElement('span');
  const estEl = document.createElement('span');
  estEl.dir = 'ltr';
  metaEl.append(multEl, estEl);

  const promptEl = document.createElement('div');
  promptEl.className = 'prompt';

  const stitchRow = document.createElement('div');
  stitchRow.className = 'stitch hidden';
  const stitchInfo = document.createElement('span');
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'btn';
  resetBtn.textContent = 'تصفير الدمج';
  resetBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'RESET_STITCH' }, () => {
      if (activeTimer) {
        activeTimer.carryoverSeconds = 0;
        activeTimer.effectiveStartMs = Date.now() - (activeTimer.rawElapsedSeconds || 0) * 1000;
        render();
      }
    });
  });
  stitchRow.append(stitchInfo, resetBtn);

  bodyWrap.append(gridEl, metaEl, promptEl, stitchRow);
  box.append(topRow, bodyWrap);
  shadow.append(style, box);
  document.documentElement.appendChild(host);

  function render() {
    const running = Boolean(activeTimer && activeTimer.running);
    const elapsedSeconds = running
      ? Math.max(0, Math.floor((Date.now() - activeTimer.effectiveStartMs) / 1000))
      : 0;
    const cfg = hudConfig || {};
    const prog = MATH.computeHudProgress({
      elapsedSeconds,
      qiBrackets: cfg.qi_brackets,
      stoneBrackets: cfg.stone_brackets,
      projectWeight: MATH.resolveProjectWeightByName(activeTimer?.projectName, cfg),
      stoneWeightCap: cfg.stone_project_weight_cap,
      daoHeartBonusPct: cfg.dao_heart_bonus_pct,
      qiMultiplier: (cfg.meridian_elixir_charges || 0) > 0 ? 1.25 : 1.0,
    });

    box.className = `hud${prog.isUrgentPush && running ? ' urgent' : ''}${collapsed ? ' collapsed' : ''}`;
    bodyWrap.className = collapsed ? 'hidden' : '';
    toggleBtn.textContent = collapsed ? 'توسيع' : 'طي';

    if (collapsed) {
      titleEl.className = 'title hidden';
      timeEl.textContent = running ? `${MATH.formatHms(elapsedSeconds)} · ×${prog.currentQiMult.toFixed(2)}` : 'محراب الصقل';
      return;
    }

    titleEl.className = 'title';
    titleEl.textContent = running ? (activeTimer.projectName || 'خلوة نشطة') : 'محراب الصقل — في انتظار التايمر';
    timeEl.textContent = running ? MATH.formatHms(elapsedSeconds) : '00:00:00';

    MATH.CHECKPOINTS_MIN.forEach((cpMin, idx) => {
      const done = running && elapsedSeconds >= cpMin * 60;
      const isNext = running && prog.nextMilestoneMin === cpMin;
      cpCells[idx].className = `cp${done ? ' done' : isNext ? ' next' : ''}`;
    });

    multEl.textContent = `المضاعف: ×${prog.currentQiMult.toFixed(2)} Qi`;
    estEl.textContent = running
      ? `≈ +${prog.estimatedQi} Qi · +${prog.estimatedStones} حجر`
      : `سماح الراحة: ${cfg.micro_break_grace_minutes ?? 7}د`;

    if (!running) {
      promptEl.textContent = 'ابدأ مؤقت Toggl لرصد محطات الـ 30 دقيقة تلقائياً (0 استهلاك API).';
    } else if (prog.isPastFourHours) {
      promptEl.textContent = 'تجاوزت 4 ساعات متواصلة — ممتاز! يُنصح باستراحة حقيقية قريباً.';
    } else if (prog.secondsToNextMilestone !== null) {
      const prefix = prog.isUrgentPush ? 'شدّ شوية! ' : '';
      promptEl.textContent = `${prefix}متبقي ${MATH.formatHms(prog.secondsToNextMilestone)} على محطة ${prog.nextMilestoneLabel} (×${(prog.nextQiMult || 1).toFixed(2)})`;
    }

    if (running && (activeTimer.carryoverSeconds || 0) > 0) {
      stitchRow.className = 'stitch';
      stitchInfo.textContent = `مدمج مع جلسة سابقة (+${MATH.formatHms(activeTimer.carryoverSeconds)})`;
    } else {
      stitchRow.className = 'stitch hidden';
    }
  }

  function tick() {
    const domState = detectTogglDomTimer();
    const now = Date.now();
    const runningChanged = lastDomRunning !== null && lastDomRunning !== domState.running;
    lastDomRunning = domState.running;

    if (runningChanged || now - lastHeartbeatSentMs >= 5000) {
      lastHeartbeatSentMs = now;
      try {
        chrome.runtime.sendMessage({ type: 'TIMER_HEARTBEAT', ...domState }, (res) => {
          if (chrome.runtime.lastError || !res) return;
          if (res.hudConfig) hudConfig = res.hudConfig;
          activeTimer = res.activeTimer || null;
          render();
        });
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
