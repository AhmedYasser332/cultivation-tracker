/* Native Inline Shadow-DOM Arabic RTL Seclusion HUD orchestrator for track.toggl.com (0 Toggl API calls). */
(function () {
  const MATH = globalThis.SeclusionHudMath;
  const STYLES = globalThis.TogglHudStyles;
  const SCANNER_MOD = globalThis.TogglHudDomScanner;
  const VIEW_MOD = globalThis.TogglHudView;
  if (!MATH || !STYLES || !SCANNER_MOD || !VIEW_MOD || document.getElementById('cultivation-seclusion-hud-host')) return;

  let hudConfig = null;
  let activeTimer = null;
  let lastStopped = null;
  let domClearedAtMs = 0;
  let lastDomSync = { scanned: false, latestBlock: null, reason: 'init' };
  let heartbeatSeq = 0;
  let lastKnownSession = null;
  let pendingStopClickAtMs = null;
  let contextInvalidated = false;
  let firstMissAtMs = null;
  let liveDomState = { running: false, hasTimerBar: false, hasStartBtn: false, rawElapsedSeconds: 0, projectName: '', description: '', editing: false };
  let collapsed = false;
  let lastHeartbeatSentMs = 0;
  let lastSentRawElapsed = -1;
  let lastSentProject = '';
  let lastDomRunning = null;
  let missStreak = 0;
  let mountDebounceId = null;
  let lastHref = location.href;
  let lastAnchorRetryMs = 0;

  const scanner = SCANNER_MOD.createDomScanner(MATH, () => ({ hudConfig, activeTimer, liveDomState }));

  const view = VIEW_MOD.createHudView(MATH, STYLES.HUD_STYLES_CSS, {
    onResetStitch() {
      if (contextInvalidated) { location.reload(); return; }
      try {
        chrome.runtime.sendMessage({ type: 'RESET_STITCH' }, () => {
          if (chrome.runtime.lastError) return;
          lastStopped = null;
          lastKnownSession = null;
          if (activeTimer) {
            const resetStartMs = Date.now() - (liveDomState.rawElapsedSeconds || 0) * 1000;
            activeTimer.carryoverSeconds = 0;
            activeTimer.carryoverSegments = [];
            activeTimer.effectiveStartMs = resetStartMs;
            activeTimer.blockStartMs = resetStartMs;
            activeTimer.pinnedSessionOffer = MATH.shouldPinOfferForSession(hudConfig?.session_offer, resetStartMs, 'session')
              ? hudConfig.session_offer
              : null;
            activeTimer.pinnedTimedOffer = MATH.shouldPinOfferForSession(hudConfig?.timed_offer, resetStartMs, 'timed')
              ? hudConfig.timed_offer
              : null;
          }
          render();
        });
      } catch {
        contextInvalidated = true;
        render();
      }
    },
    onToggleCollapse() {
      collapsed = !collapsed;
      try { chrome.storage.local.set({ hudCollapsed: collapsed }); } catch { /* ignore */ }
      view.mountInPlace(scanner, collapsed, true);
      render();
    },
  });

  function render() {
    const mountMode = view.getMountMode();
    const theme = scanner.detectTogglTheme();
    const domRunning = Boolean(liveDomState && liveDomState.running);
    const bgRunning = Boolean(activeTimer && activeTimer.running && activeTimer.effectiveStartMs);
    const running = domRunning || (mountMode === 'corner-pill' && bgRunning);
    const nowMs = Date.now();
    const rawSeconds = domRunning
      ? liveDomState.rawElapsedSeconds
      : running && activeTimer
        ? Math.max(0, Math.floor((nowMs - (activeTimer.rawStartMs || activeTimer.effectiveStartMs)) / 1000))
        : 0;

    const cfg = hudConfig || {};
    const contextRule = cfg.context_rule || 'same_project';
    const liveProjName = (domRunning ? liveDomState.projectName : '') || (activeTimer && activeTimer.projectName) || '';

    const effectiveStopped =
      lastDomSync.scanned || mountMode !== 'corner-pill'
        ? lastStopped
        : MATH.resolveEffectiveLastStopped(lastStopped, cfg, nowMs, cfg, domClearedAtMs);

    let carryoverSeconds = running && activeTimer ? Math.max(0, Math.floor(activeTimer.carryoverSeconds || 0)) : 0;
    if (running && carryoverSeconds === 0 && effectiveStopped) {
      const instantCarry = MATH.computeStitchedCarryover(
        effectiveStopped, liveProjName, nowMs, cfg, contextRule, nowMs - rawSeconds * 1000
      );
      if (instantCarry > 0) carryoverSeconds = instantCarry;
    }
    if (
      carryoverSeconds > 0 &&
      domRunning &&
      activeTimer &&
      !Boolean(effectiveStopped && effectiveStopped.projectUnknown) &&
      !MATH.areProjectsCompatible(activeTimer.projectName, liveDomState.projectName, contextRule)
    ) {
      carryoverSeconds = 0;
    }

    const graceState = !running
      ? MATH.computeGraceWindowState(effectiveStopped, nowMs, cfg, cfg.qi_brackets)
      : { active: false, remainingSeconds: 0, totalGraceSeconds: MATH.graceForGap(cfg, nowMs, nowMs) * 60, carryoverSeconds: 0, projectName: '', preservedQiMult: 1.0 };

    const effectiveSeconds = running ? rawSeconds + carryoverSeconds : 0;
    const carryoverSegments = running && carryoverSeconds > 0
      ? MATH.resolveCarryoverSegments(
          carryoverSeconds,
          [activeTimer?.carryoverSegments, effectiveStopped?.segments],
          effectiveStopped?.projectName || ''
        )
      : undefined;
    const projMeta = MATH.resolveProjectMetaByName(liveProjName, cfg);
    const resolvedOffers = MATH.resolveSessionBuffOffers(cfg, activeTimer, running);
    const sessionStartMs = running
      ? (carryoverSeconds
          ? (effectiveStopped?.blockStartMs ?? effectiveStopped?.rawStartMs ?? activeTimer?.blockStartMs ?? nowMs - effectiveSeconds * 1000)
          : (activeTimer?.running && typeof activeTimer.blockStartMs === 'number' ? activeTimer.blockStartMs : nowMs - rawSeconds * 1000))
      : undefined;
    const prog = MATH.computeHudProgress({
      elapsedSeconds: effectiveSeconds,
      liveSeconds: running ? rawSeconds : 0,
      segments: carryoverSegments,
      config: cfg,
      qiBrackets: cfg.qi_brackets,
      stoneBrackets: cfg.stone_brackets,
      projectWeight: projMeta.weight,
      stoneWeightCap: cfg.stone_project_weight_cap,
      daoHeartBonusPct: cfg.dao_heart_bonus_pct,
      innerWorldQiBonusPct: cfg.inner_world_qi_bonus_pct,
      innerWorldStoneBonusPct: cfg.inner_world_stones_bonus_pct ?? cfg.inner_world_stone_bonus_pct,
      sessionOffer: resolvedOffers.sessionOffer,
      timedOffer: resolvedOffers.timedOffer,
      startAtMs: sessionStartMs,
      endAtMs: nowMs,
      qiMultiplier: (cfg.meridian_elixir_charges || 0) > 0 && effectiveSeconds >= 900 ? 1.25 : 1.0,
      elixirQiCap: cfg.meridian_elixir_qi_cap,
    });
    const buffSummary = MATH.summarizeHudBuffs({
      cfg, prog, running, nowMs,
      sessionOffer: resolvedOffers.sessionOffer,
      timedOffer: resolvedOffers.timedOffer,
    });

    view.render({
      theme, collapsed, contextInvalidated, running, rawSeconds, carryoverSeconds,
      effectiveSeconds, graceState, projMeta, prog, buffSummary, cfg,
    });
  }

  function scheduleMount() {
    if (mountDebounceId !== null) return;
    mountDebounceId = window.setTimeout(() => {
      mountDebounceId = null;
      view.mountInPlace(scanner, collapsed, false);
      render();
    }, 220);
  }

  const observer = new MutationObserver(() => {
    if (view.isMountingNow()) return;
    if (location.href !== lastHref) {
      lastHref = location.href;
      scheduleMount();
      return;
    }
    if (!document.contains(view.host)) {
      scheduleMount();
    } else if (view.getMountMode() === 'corner-pill' && Date.now() - lastAnchorRetryMs >= 2000) {
      lastAnchorRetryMs = Date.now();
      scheduleMount();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  view.mountInPlace(scanner, collapsed, true);

  function buildSessionSnapshot(domState, nowMs) {
    const cfg = hudConfig || {};
    const contextRule = cfg.context_rule || 'same_project';
    const rawSec = Math.max(0, Math.floor(domState.rawElapsedSeconds || 0));
    let carrySec = activeTimer && activeTimer.running ? Math.max(0, Math.floor(activeTimer.carryoverSeconds || 0)) : 0;
    if (carrySec === 0 && lastKnownSession && lastKnownSession.carryoverSeconds > 0 && lastDomRunning === true) {
      carrySec = lastKnownSession.carryoverSeconds;
    }
    if (carrySec === 0) {
      const effectiveStopped = MATH.resolveEffectiveLastStopped(lastStopped, cfg, nowMs, cfg);
      if (effectiveStopped) {
        const instantCarry = MATH.computeStitchedCarryover(
          effectiveStopped, domState.projectName || '', nowMs, cfg, contextRule, nowMs - rawSec * 1000
        );
        if (instantCarry > 0) carrySec = instantCarry;
      }
    }
    const totalSec = rawSec + carrySec;
    const rawStartMs = nowMs - rawSec * 1000;
    const carryoverSegments = MATH.resolveCarryoverSegments(
      carrySec,
      [activeTimer?.carryoverSegments, lastKnownSession?.carryoverSegments, lastStopped?.segments],
      lastStopped?.projectName || ''
    );
    const blockStartMs =
      (activeTimer && typeof activeTimer.blockStartMs === 'number' ? activeTimer.blockStartMs : null) ??
      (lastKnownSession && typeof lastKnownSession.blockStartMs === 'number' ? lastKnownSession.blockStartMs : null) ??
      (carrySec > 0 ? nowMs - totalSec * 1000 : rawStartMs);
    return {
      rawElapsedSeconds: rawSec,
      carryoverSeconds: carrySec,
      carryoverSegments,
      totalSeconds: totalSec,
      rawStartMs,
      effectiveStartMs: nowMs - totalSec * 1000,
      blockStartMs,
      pinnedSessionOffer: (activeTimer && activeTimer.pinnedSessionOffer) || (lastKnownSession && lastKnownSession.pinnedSessionOffer) || null,
      pinnedTimedOffer: (activeTimer && activeTimer.pinnedTimedOffer) || (lastKnownSession && lastKnownSession.pinnedTimedOffer) || null,
      projectName: domState.projectName || (activeTimer && activeTimer.projectName) || '',
      sessionKey: (activeTimer && activeTimer.sessionKey) || (lastKnownSession && lastKnownSession.sessionKey) || String(nowMs),
      updatedAtMs: nowMs,
    };
  }

  function requestFreshHudConfig(forceFast) {
    if (contextInvalidated || !chrome.runtime || !chrome.runtime.id) return;
    try {
      chrome.runtime.sendMessage({ type: 'REFRESH_CONFIG_IF_STALE', forceFast: Boolean(forceFast) }, (res) => {
        if (chrome.runtime.lastError) {
          if (/invalidated/i.test(String(chrome.runtime.lastError.message || ''))) {
            contextInvalidated = true;
            render();
          }
          return;
        }
        if (!res || !res.ok) return;
        if (res.config) hudConfig = res.config;
        if (res.activeTimer) activeTimer = res.activeTimer;
        render();
      });
    } catch {
      contextInvalidated = true;
      render();
    }
  }

  function tick() {
    if (!chrome.runtime || !chrome.runtime.id) {
      contextInvalidated = true;
      render();
      return;
    }
    if (!document.contains(view.host)) view.mountInPlace(scanner, collapsed, true);

    const domState = scanner.detectTogglDomTimer();
    const now = Date.now();
    if (!domState.running && !domState.hasTimerBar) { render(); return; }

    let effectiveDomRunning = domState.running;
    let stoppedAtMs = null;
    let stoppedSessionPayload = null;
    if (domState.running) {
      missStreak = 0;
      firstMissAtMs = null;
      pendingStopClickAtMs = null;
      liveDomState = domState;
      lastKnownSession = buildSessionSnapshot(domState, now);
    } else if (lastDomRunning === true || pendingStopClickAtMs !== null) {
      if (domState.barScrolledOut && pendingStopClickAtMs === null) { render(); return; }
      if (firstMissAtMs === null) firstMissAtMs = pendingStopClickAtMs || now;
      missStreak += 1;
      if (!(domState.hasStartBtn || pendingStopClickAtMs !== null || missStreak >= 2)) { render(); return; }

      effectiveDomRunning = false;
      stoppedAtMs = firstMissAtMs;
      let finalSnap = lastKnownSession;
      if (!finalSnap && activeTimer && activeTimer.running && activeTimer.effectiveStartMs) {
        const computedTotal = Math.max(0, Math.floor((stoppedAtMs - activeTimer.effectiveStartMs) / 1000));
        finalSnap = {
          rawElapsedSeconds: Math.max(0, computedTotal - (activeTimer.carryoverSeconds || 0)),
          carryoverSeconds: activeTimer.carryoverSeconds || 0,
          carryoverSegments: activeTimer.carryoverSegments || [],
          totalSeconds: computedTotal,
          rawStartMs: activeTimer.rawStartMs || null,
          effectiveStartMs: activeTimer.effectiveStartMs,
          blockStartMs: typeof activeTimer.blockStartMs === 'number' ? activeTimer.blockStartMs : activeTimer.effectiveStartMs,
          pinnedSessionOffer: activeTimer.pinnedSessionOffer || null,
          pinnedTimedOffer: activeTimer.pinnedTimedOffer || null,
          projectName: activeTimer.projectName || liveDomState.projectName || '',
          sessionKey: activeTimer.sessionKey || String(stoppedAtMs),
          updatedAtMs: stoppedAtMs,
        };
      }
      if (finalSnap) {
        const extraSec = Math.max(0, Math.floor((stoppedAtMs - (finalSnap.updatedAtMs || stoppedAtMs)) / 1000));
        const totalSec = Math.max(
          finalSnap.totalSeconds + extraSec,
          activeTimer && activeTimer.running && activeTimer.effectiveStartMs
            ? Math.max(0, Math.floor((stoppedAtMs - activeTimer.effectiveStartMs) / 1000))
            : 0
        );
        stoppedSessionPayload = { ...finalSnap, totalSeconds: totalSec };
        if (totalSec >= 10) {
          const carrySec = finalSnap.carryoverSeconds || 0;
          const priorSegs = MATH.trimSegmentsToSeconds(finalSnap.carryoverSegments, carrySec);
          const finalProj = finalSnap.projectName || '';
          lastStopped = {
            stoppedAtMs,
            blockStartMs: typeof finalSnap.blockStartMs === 'number' ? finalSnap.blockStartMs : (finalSnap.rawStartMs || null),
            pinnedSessionOffer: finalSnap.pinnedSessionOffer || null,
            pinnedTimedOffer: finalSnap.pinnedTimedOffer || null,
            totalSeconds: totalSec,
            carryoverSeconds: carrySec,
            carryoverSegments: priorSegs,
            rawStartMs: finalSnap.rawStartMs || null,
            projectName: finalProj,
            segments: MATH.buildStoppedSegments(priorSegs, carrySec, totalSec, finalProj),
            sessionKey: finalSnap.sessionKey || String(stoppedAtMs),
          };
        }
      }
      scanner.resetCaches();
      firstMissAtMs = null;
      pendingStopClickAtMs = null;
      missStreak = 0;
      lastKnownSession = null;
      activeTimer = null;
      liveDomState = domState;
    } else {
      liveDomState = domState;
    }

    const prevDomRunning = lastDomRunning;
    const runningChanged = lastDomRunning !== null && lastDomRunning !== effectiveDomRunning;
    lastDomRunning = effectiveDomRunning;
    if (runningChanged && effectiveDomRunning && prevDomRunning === false) requestFreshHudConfig(true);

    let domSyncChanged = false;
    const cfg = hudConfig || {};
    const contextRule = cfg.context_rule || 'same_project';
    const domScan = scanner.scanTodayCompletedEntriesFromDom(now, {
      running: effectiveDomRunning,
      rawElapsedSeconds: domState.rawElapsedSeconds,
    });
    lastDomSync = domScan;
    view.host.dataset.scan = domScan.reason || (domScan.scanned ? 'ok' : 'no-today-hdr');

    if (domScan.scanned) {
      if (!effectiveDomRunning) {
        const rec = MATH.reconcileStoppedWithDomBlock({
          localLastStopped: lastStopped, domScanned: true, domLatestBlock: domScan.latestBlock, nowMs: now, graceMinutes: cfg,
        });
        if (rec.action === 'clear' || rec.action === 'update') {
          lastStopped = rec.lastStopped;
          if (rec.action === 'clear') domClearedAtMs = now;
          domSyncChanged = true;
        }
      } else {
        const incomingRawStartMs = now - Math.max(0, Math.floor(domState.rawElapsedSeconds || 0)) * 1000;
        const recForRun = MATH.reconcileStoppedWithDomBlock({
          localLastStopped: lastStopped, domScanned: true, domLatestBlock: domScan.latestBlock,
          nowMs: incomingRawStartMs, graceMinutes: cfg, settleBufferMs: 0,
        });
        if (recForRun.action === 'clear' || recForRun.action === 'update') {
          lastStopped = recForRun.lastStopped;
          if (recForRun.action === 'clear') domClearedAtMs = now;
          domSyncChanged = true;
        }
        const nextCarry = lastStopped
          ? MATH.computeStitchedCarryover(lastStopped, domState.projectName || '', now, cfg, contextRule, incomingRawStartMs)
          : 0;
        if (activeTimer && activeTimer.running && Math.abs((activeTimer.carryoverSeconds || 0) - nextCarry) > 2) {
          activeTimer.carryoverSeconds = nextCarry;
          activeTimer.carryoverSegments = MATH.resolveCarryoverSegments(
            nextCarry, [lastStopped?.segments, activeTimer.carryoverSegments], lastStopped?.projectName || ''
          );
          activeTimer.effectiveStartMs = incomingRawStartMs - nextCarry * 1000;
          domSyncChanged = true;
        }
      }
    }

    const expectedSec = lastSentRawElapsed >= 0
      ? lastSentRawElapsed + Math.round((now - lastHeartbeatSentMs) / 1000)
      : domState.rawElapsedSeconds;
    const manualEditDetected = effectiveDomRunning && !domState.editing && lastSentRawElapsed >= 0 && Math.abs(domState.rawElapsedSeconds - expectedSec) > 3;
    const projectChanged = effectiveDomRunning && domState.projectName !== lastSentProject;

    if (runningChanged || domSyncChanged || manualEditDetected || projectChanged || now - lastHeartbeatSentMs >= 5000) {
      lastHeartbeatSentMs = now;
      lastSentRawElapsed = effectiveDomRunning ? domState.rawElapsedSeconds : -1;
      lastSentProject = effectiveDomRunning ? domState.projectName : '';
      const reqSeq = ++heartbeatSeq;
      try {
        chrome.runtime.sendMessage(
          {
            type: 'TIMER_HEARTBEAT', ...domState, running: effectiveDomRunning,
            isTimerPage: view.getMountMode() !== 'corner-pill', stoppedAtMs,
            stoppedSession: stoppedSessionPayload, domSync: domScan,
          },
          (res) => {
            if (chrome.runtime.lastError) {
              if (/invalidated/i.test(String(chrome.runtime.lastError.message || ''))) {
                contextInvalidated = true;
                render();
              }
              return;
            }
            if (!res || reqSeq < heartbeatSeq) return;
            if (res.hudConfig) hudConfig = res.hudConfig;
            if (typeof res.domClearedAtMs === 'number') domClearedAtMs = res.domClearedAtMs;
            activeTimer = res.activeTimer || null;
            if (res.lastStopped) lastStopped = res.lastStopped;
            else if (!stoppedSessionPayload && 'lastStopped' in res) lastStopped = null;
            render();
          }
        );
      } catch {
        contextInvalidated = true;
        render();
      }
    } else {
      render();
    }
  }

  document.addEventListener('click', (ev) => {
    if (contextInvalidated) return;
    const timerBar = scanner.findFullTopTimerBar(null);
    if (!timerBar || !ev.target || !timerBar.contains(ev.target)) return;
    const curDom = scanner.detectTogglDomTimer();
    if (curDom.running) {
      lastKnownSession = buildSessionSnapshot(curDom, Date.now());
      lastDomRunning = true;
    }
    window.setTimeout(tick, 180);
    window.setTimeout(tick, 500);
  }, true);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !contextInvalidated) {
      requestFreshHudConfig(false);
      tick();
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'HUD_CONFIG_UPDATED' && msg.config) {
      hudConfig = msg.config;
      if (msg.activeTimer !== undefined) activeTimer = msg.activeTimer;
      render();
    }
  });

  chrome.storage.local.get(['hudCollapsed'], (stored) => {
    if (!chrome.runtime.lastError && stored && typeof stored.hudCollapsed === 'boolean') collapsed = stored.hudCollapsed;
    chrome.runtime.sendMessage({ type: 'GET_HUD_STATE' }, (res) => {
      if (!chrome.runtime.lastError && res && res.ok) {
        hudConfig = res.hudConfig;
        activeTimer = res.activeTimer;
        lastStopped = res.lastStopped || null;
        domClearedAtMs = typeof res.domClearedAtMs === 'number' ? res.domClearedAtMs : 0;
      }
      view.mountInPlace(scanner, collapsed, true);
      render();
      tick();
    });
  });

  window.setInterval(tick, 1000);
})();
