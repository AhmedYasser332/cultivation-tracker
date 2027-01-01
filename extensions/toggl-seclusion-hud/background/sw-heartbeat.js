/* Running/stopped timer heartbeat reconciliation and stitch-reset handlers. */
import { loadState, reconcilePinnedOffers } from './sw-state.js';
import { updateBadgeAndNotifications } from './sw-notifications.js';

export async function handleResetStitch(MATH) {
  const state = await loadState();
  const cfg = state.hudConfig || {};
  const nowMs = Date.now();
  const resetStartMs = state.activeTimer
    ? nowMs - (state.activeTimer.rawElapsedSeconds || 0) * 1000
    : nowMs;
  const nextTimer = state.activeTimer
    ? {
        ...state.activeTimer,
        carryoverSeconds: 0,
        carryoverSegments: [],
        effectiveStartMs: resetStartMs,
        blockStartMs: resetStartMs,
        pinnedSessionOffer: MATH.shouldPinOfferForSession(cfg.session_offer, resetStartMs, 'session')
          ? cfg.session_offer
          : null,
        pinnedTimedOffer: MATH.shouldPinOfferForSession(cfg.timed_offer, resetStartMs, 'timed')
          ? cfg.timed_offer
          : null,
      }
    : null;
  await chrome.storage.local.set({ lastStopped: null, domClearedAtMs: nowMs, activeTimer: nextTimer });
  await updateBadgeAndNotifications(MATH);
}

async function handleRunningHeartbeat(msg, senderTabId, state, cfg, nowMs, MATH) {
  const rawElapsedSeconds = Math.max(0, Math.floor(msg.rawElapsedSeconds || 0));
  const incomingRawStartMs = nowMs - rawElapsedSeconds * 1000;
  const contextRule = cfg.context_rule || 'same_project';
  const incomingProj = String(msg.projectName || '').trim();
  let carryover = 0;
  let sessionKey = String(nowMs);

  const domSync = msg.domSync && typeof msg.domSync === 'object' ? msg.domSync : null;
  let nextLastStopped = state.lastStopped;
  let nextDomClearedAtMs = state.domClearedAtMs || 0;
  if (domSync && domSync.scanned) {
    const recRun = MATH.reconcileStoppedWithDomBlock({
      localLastStopped: state.lastStopped,
      domScanned: true,
      domLatestBlock: domSync.latestBlock || null,
      nowMs: incomingRawStartMs,
      graceMinutes: cfg,
      settleBufferMs: 0,
    });
    nextLastStopped = recRun.lastStopped;
    if (recRun.action === 'clear') nextDomClearedAtMs = nowMs;
  }

  const effectiveStopped =
    domSync && domSync.scanned
      ? nextLastStopped
      : MATH.resolveEffectiveLastStopped(nextLastStopped, cfg, nowMs, cfg, nextDomClearedAtMs);

  let isSameReload = false;
  if (state.activeTimer && state.activeTimer.running) {
    const prevProjNorm = MATH.normalizeProjectName(state.activeTimer.projectName);
    const nextProjNorm = MATH.normalizeProjectName(incomingProj);
    const isLateProjectFill =
      (state.activeTimer.carryoverSeconds || 0) === 0 &&
      !prevProjNorm &&
      Boolean(nextProjNorm) &&
      rawElapsedSeconds <= 90;
    const projectChanged =
      !isLateProjectFill &&
      !Boolean(effectiveStopped && effectiveStopped.projectUnknown) &&
      !MATH.areProjectsCompatible(state.activeTimer.projectName, incomingProj, contextRule);
    carryover = projectChanged ? 0 : state.activeTimer.carryoverSeconds || 0;
    sessionKey = projectChanged ? String(nowMs) : state.activeTimer.sessionKey || sessionKey;

    if (domSync && domSync.scanned) {
      carryover = effectiveStopped
        ? MATH.computeStitchedCarryover(effectiveStopped, incomingProj, nowMs, cfg, contextRule, incomingRawStartMs)
        : 0;
      if (carryover > 0 && effectiveStopped && effectiveStopped.sessionKey) {
        sessionKey = effectiveStopped.sessionKey;
      }
    } else if (isLateProjectFill && effectiveStopped) {
      const lateCarry = MATH.computeStitchedCarryover(
        effectiveStopped,
        incomingProj,
        nowMs,
        cfg,
        contextRule,
        incomingRawStartMs
      );
      if (lateCarry > 0) {
        carryover = lateCarry;
        sessionKey = effectiveStopped.sessionKey || sessionKey;
      }
    }
  } else if (effectiveStopped) {
    const incomingElapsedMs = Math.max(0, nowMs - incomingRawStartMs);
    const isSameTimerReload =
      (incomingElapsedMs >= 10_000 &&
        effectiveStopped.rawStartMs &&
        Math.abs(incomingRawStartMs - effectiveStopped.rawStartMs) < 5_000) ||
      incomingRawStartMs < effectiveStopped.stoppedAtMs - 4_000;
    if (!isSameTimerReload) {
      carryover = MATH.computeStitchedCarryover(effectiveStopped, incomingProj, nowMs, cfg, contextRule, incomingRawStartMs);
      if (carryover > 0) sessionKey = effectiveStopped.sessionKey || sessionKey;
    } else if (effectiveStopped.carryoverSeconds) {
      carryover = effectiveStopped.carryoverSeconds;
      isSameReload = true;
      sessionKey = effectiveStopped.sessionKey || sessionKey;
    }
  }

  const totalSeconds = rawElapsedSeconds + carryover;
  const effectiveStartMs = nowMs - totalSeconds * 1000;
  const prevBlockStartMs =
    state.activeTimer && state.activeTimer.running && state.activeTimer.sessionKey === sessionKey
      ? (state.activeTimer.blockStartMs ?? null)
      : null;
  const stabilizedRawStartMs =
    prevBlockStartMs !== null && Math.abs(incomingRawStartMs - prevBlockStartMs) <= 3_000
      ? prevBlockStartMs
      : incomingRawStartMs;
  const blockStartMs = carryover
    ? (effectiveStopped?.blockStartMs ?? effectiveStopped?.rawStartMs ?? state.activeTimer?.blockStartMs ?? effectiveStartMs)
    : stabilizedRawStartMs;

  const sameSessionIdentity =
    Boolean(state.activeTimer && state.activeTimer.running) &&
    state.activeTimer.sessionKey === sessionKey &&
    Math.abs((state.activeTimer.blockStartMs ?? state.activeTimer.effectiveStartMs ?? 0) - blockStartMs) <= 10_000;

  const basePinnedSession = sameSessionIdentity
    ? (state.activeTimer.pinnedSessionOffer || null)
    : (carryover > 0 ? (effectiveStopped?.pinnedSessionOffer || null) : null);
  const basePinnedTimed = sameSessionIdentity
    ? (state.activeTimer.pinnedTimedOffer || null)
    : (carryover > 0 ? (effectiveStopped?.pinnedTimedOffer || null) : null);
  const reconciledPins = reconcilePinnedOffers(basePinnedSession, basePinnedTimed, cfg, blockStartMs, nowMs, MATH);

  const segmentSources = isSameReload
    ? [effectiveStopped?.carryoverSegments, effectiveStopped?.segments, state.activeTimer?.carryoverSegments]
    : [effectiveStopped?.segments, state.activeTimer?.carryoverSegments];
  const resolvedCarryoverSegments = MATH.resolveCarryoverSegments(
    carryover,
    segmentSources,
    effectiveStopped?.projectName || ''
  );

  const nextTimer = {
    running: true,
    tabId: senderTabId,
    isTimerPage: msg.isTimerPage !== false,
    rawStartMs: incomingRawStartMs,
    rawElapsedSeconds,
    carryoverSeconds: carryover,
    carryoverSegments: resolvedCarryoverSegments,
    effectiveStartMs,
    blockStartMs,
    pinnedSessionOffer: reconciledPins.pinnedSessionOffer,
    pinnedTimedOffer: reconciledPins.pinnedTimedOffer,
    projectName: incomingProj,
    description: msg.description || '',
    sessionKey,
    updatedAtMs: nowMs,
    lastConfirmedRunningAtMs: nowMs,
  };
  await chrome.storage.local.set({
    activeTimer: nextTimer,
    lastStopped: nextLastStopped,
    domClearedAtMs: nextDomClearedAtMs,
  });
  await updateBadgeAndNotifications(MATH);
  return {
    ok: true,
    activeTimer: nextTimer,
    lastStopped: nextLastStopped,
    domClearedAtMs: nextDomClearedAtMs,
    hudConfig: state.hudConfig,
  };
}

export async function handleTimerHeartbeat(msg, senderTabId, MATH) {
  const state = await loadState();
  const cfg = state.hudConfig || {};
  const nowMs = Date.now();

  if (msg.running) {
    return handleRunningHeartbeat(msg, senderTabId, state, cfg, nowMs, MATH);
  }

  if (state.activeTimer && state.activeTimer.running) {
    const isDifferentTab =
      senderTabId !== null && state.activeTimer.tabId !== null && senderTabId !== state.activeTimer.tabId;
    const isOwnerFresh = state.activeTimer.updatedAtMs && nowMs - state.activeTimer.updatedAtMs < 15_000;
    if (isDifferentTab && isOwnerFresh) {
      return {
        ok: true,
        activeTimer: state.activeTimer,
        lastStopped: state.lastStopped,
        domClearedAtMs: state.domClearedAtMs || 0,
        hudConfig: state.hudConfig,
      };
    }

    const snapped = msg.stoppedSession && typeof msg.stoppedSession === 'object' ? msg.stoppedSession : null;
    const effectiveStopMs =
      typeof msg.stoppedAtMs === 'number' && Number.isFinite(msg.stoppedAtMs)
        ? Math.min(nowMs, Math.max(state.activeTimer.effectiveStartMs, msg.stoppedAtMs))
        : nowMs;
    const computedTotal = Math.max(0, Math.floor((effectiveStopMs - state.activeTimer.effectiveStartMs) / 1000));
    const snappedTotal =
      snapped && typeof snapped.totalSeconds === 'number' && Number.isFinite(snapped.totalSeconds)
        ? Math.max(0, Math.floor(snapped.totalSeconds))
        : 0;
    const finalTotal = Math.max(computedTotal, snappedTotal);
    const carrySec = state.activeTimer.carryoverSeconds || (snapped ? Number(snapped.carryoverSeconds || 0) : 0);
    const priorSegments = MATH.trimSegmentsToSeconds(state.activeTimer.carryoverSegments, carrySec);
    const finalProj = state.activeTimer.projectName || (snapped ? String(snapped.projectName || '') : '');
    const nextStopped = {
      stoppedAtMs: effectiveStopMs,
      blockStartMs: state.activeTimer.blockStartMs,
      pinnedSessionOffer: state.activeTimer.pinnedSessionOffer || null,
      pinnedTimedOffer: state.activeTimer.pinnedTimedOffer || null,
      totalSeconds: finalTotal,
      carryoverSeconds: carrySec,
      carryoverSegments: priorSegments,
      rawStartMs: state.activeTimer.rawStartMs || (snapped ? snapped.rawStartMs || null : null),
      projectName: finalProj,
      segments: MATH.buildStoppedSegments(priorSegments, carrySec, finalTotal, finalProj),
      sessionKey: state.activeTimer.sessionKey || (snapped ? String(snapped.sessionKey || '') : '') || String(effectiveStopMs),
    };
    await chrome.storage.local.set({ activeTimer: null, lastStopped: nextStopped });
    await updateBadgeAndNotifications(MATH);
    return { ok: true, activeTimer: null, lastStopped: nextStopped, domClearedAtMs: state.domClearedAtMs || 0, hudConfig: state.hudConfig };
  }

  const fallbackSnap = msg.stoppedSession && typeof msg.stoppedSession === 'object' ? msg.stoppedSession : null;
  if (fallbackSnap && Number(fallbackSnap.totalSeconds || 0) >= 10) {
    const effectiveStopMs =
      typeof msg.stoppedAtMs === 'number' && Number.isFinite(msg.stoppedAtMs) ? Math.min(nowMs, msg.stoppedAtMs) : nowMs;
    const fallbackTotal = Math.max(0, Math.floor(Number(fallbackSnap.totalSeconds)));
    const fallbackCarrySec = Math.max(0, Math.floor(Number(fallbackSnap.carryoverSeconds || 0)));
    const fallbackPriorSegs = MATH.trimSegmentsToSeconds(fallbackSnap.carryoverSegments, fallbackCarrySec);
    const fallbackProj = String(fallbackSnap.projectName || '');
    const nextStopped = {
      stoppedAtMs: effectiveStopMs,
      blockStartMs: typeof fallbackSnap.blockStartMs === 'number' ? fallbackSnap.blockStartMs : (typeof fallbackSnap.rawStartMs === 'number' ? fallbackSnap.rawStartMs : null),
      pinnedSessionOffer: fallbackSnap.pinnedSessionOffer || null,
      pinnedTimedOffer: fallbackSnap.pinnedTimedOffer || null,
      totalSeconds: fallbackTotal,
      carryoverSeconds: fallbackCarrySec,
      carryoverSegments: fallbackPriorSegs,
      rawStartMs: typeof fallbackSnap.rawStartMs === 'number' ? fallbackSnap.rawStartMs : null,
      projectName: fallbackProj,
      segments: MATH.buildStoppedSegments(fallbackPriorSegs, fallbackCarrySec, fallbackTotal, fallbackProj),
      sessionKey: String(fallbackSnap.sessionKey || effectiveStopMs),
    };
    await chrome.storage.local.set({ activeTimer: null, lastStopped: nextStopped });
    await updateBadgeAndNotifications(MATH);
    return { ok: true, activeTimer: null, lastStopped: nextStopped, domClearedAtMs: state.domClearedAtMs || 0, hudConfig: state.hudConfig };
  }

  const domSyncStopped = msg.domSync && typeof msg.domSync === 'object' ? msg.domSync : null;
  if (domSyncStopped && domSyncStopped.scanned) {
    const rec = MATH.reconcileStoppedWithDomBlock({
      localLastStopped: state.lastStopped,
      domScanned: true,
      domLatestBlock: domSyncStopped.latestBlock || null,
      nowMs,
      graceMinutes: cfg,
    });
    if (rec.action === 'clear' || rec.action === 'update') {
      const nextClearedAt = rec.action === 'clear' ? nowMs : state.domClearedAtMs || 0;
      await chrome.storage.local.set({ activeTimer: null, lastStopped: rec.lastStopped, domClearedAtMs: nextClearedAt });
      await updateBadgeAndNotifications(MATH);
      return { ok: true, activeTimer: null, lastStopped: rec.lastStopped, domClearedAtMs: nextClearedAt, hudConfig: state.hudConfig };
    }
  }

  return { ok: true, activeTimer: null, lastStopped: state.lastStopped, domClearedAtMs: state.domClearedAtMs || 0, hudConfig: state.hudConfig };
}
