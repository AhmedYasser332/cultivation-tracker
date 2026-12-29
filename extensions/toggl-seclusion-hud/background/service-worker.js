import '../shared/seclusion-math.js';

const MATH = globalThis.SeclusionHudMath;
const DEFAULT_SERVER_URL = 'https://cult.medolingo.me';

const DEFAULT_PREFS = {
  serverUrl: DEFAULT_SERVER_URL,
  notifyPreMilestone: true,
  notifyMilestoneReached: true,
};

async function loadState() {
  const res = await chrome.storage.local.get([
    'prefs',
    'hudConfig',
    'authNeeded',
    'activeTimer',
    'lastStopped',
    'domClearedAtMs',
    'notifiedKeys',
  ]);
  return {
    prefs: { ...DEFAULT_PREFS, ...(res.prefs || {}) },
    hudConfig: res.hudConfig || null,
    authNeeded: Boolean(res.authNeeded),
    activeTimer: res.activeTimer || null,
    lastStopped: res.lastStopped || null,
    domClearedAtMs: typeof res.domClearedAtMs === 'number' ? res.domClearedAtMs : 0,
    notifiedKeys: Array.isArray(res.notifiedKeys) ? res.notifiedKeys : [],
  };
}

// Serialize state-mutating messages so concurrent TIMER_HEARTBEAT calls never overwrite each other
let stateMutationQueue = Promise.resolve();
function enqueueStateOp(fn) {
  const next = stateMutationQueue.then(fn, fn);
  stateMutationQueue = next.catch(() => {});
  return next;
}

let lastConfigFetchMs = 0;
let refreshInFlight = null;

async function refreshHudConfig() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    lastConfigFetchMs = Date.now();
    const { prefs } = await loadState();
    const baseUrl = String(prefs.serverUrl || DEFAULT_SERVER_URL).replace(/\/+$/, '');
    try {
      const res = await fetch(`${baseUrl}/api/hud/config`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 403) {
        await chrome.storage.local.set({ authNeeded: true });
        return { ok: false, authNeeded: true };
      }
      if (!res.ok) return { ok: false, status: res.status };
      const cfg = await res.json();
      let updatedActiveTimer = null;
      let effectsChanged = false;
      await enqueueStateOp(async () => {
        const cur = await loadState();
        effectsChanged = cur.hudConfig?.effects_revision !== cfg.effects_revision;
        updatedActiveTimer = cur.activeTimer;
        // Race-free late backfill + early-consumption reconciliation when fresh config arrives
        if (updatedActiveTimer && updatedActiveTimer.running) {
          const blkStart = updatedActiveTimer.blockStartMs ?? updatedActiveTimer.effectiveStartMs;
          const reconciled = reconcilePinnedOffers(
            updatedActiveTimer.pinnedSessionOffer || null,
            updatedActiveTimer.pinnedTimedOffer || null,
            cfg,
            blkStart,
            Date.now()
          );
          if (
            reconciled.pinnedSessionOffer !== (updatedActiveTimer.pinnedSessionOffer || null) ||
            reconciled.pinnedTimedOffer !== (updatedActiveTimer.pinnedTimedOffer || null)
          ) {
            updatedActiveTimer = {
              ...updatedActiveTimer,
              pinnedSessionOffer: reconciled.pinnedSessionOffer,
              pinnedTimedOffer: reconciled.pinnedTimedOffer,
            };
          }
        }
        await chrome.storage.local.set({
          hudConfig: cfg,
          authNeeded: false,
          configSyncedAt: Date.now(),
          ...(updatedActiveTimer !== cur.activeTimer ? { activeTimer: updatedActiveTimer } : {}),
        });
      });
      broadcastConfigToTogglTabs(cfg, updatedActiveTimer);
      if (effectsChanged) void updateBadgeAndNotifications();
      return { ok: true, config: cfg, activeTimer: updatedActiveTimer };
    } catch {
      return { ok: false, offline: true };
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

function reconcileOnePinnedOffer(pin, live, blockStartMs, kind, nowMs) {
  let next = pin || null;
  if (next) {
    const endMs = next.ends_at === null || next.ends_at === undefined ? null : Date.parse(next.ends_at);
    const windowStillOpen = endMs === null || !Number.isFinite(endMs) || nowMs < endMs;
    if (live && live.starts_at === next.starts_at && (live.ends_at ?? null) === (next.ends_at ?? null)) {
      next = live;
    } else if (windowStillOpen) {
      // Offer disappeared before its window expired -> it was consumed/exhausted early; clear stale pin!
      next = null;
    }
  }
  if (!next && MATH.shouldPinOfferForSession(live, blockStartMs, kind)) {
    next = live;
  }
  return next;
}

function reconcilePinnedOffers(pinnedSession, pinnedTimed, cfg, blockStartMs, nowMs) {
  const safeCfg = cfg || {};
  return {
    pinnedSessionOffer: reconcileOnePinnedOffer(pinnedSession, safeCfg.session_offer || null, blockStartMs, 'session', nowMs),
    pinnedTimedOffer: reconcileOnePinnedOffer(pinnedTimed, safeCfg.timed_offer || null, blockStartMs, 'timed', nowMs),
  };
}

async function broadcastConfigToTogglTabs(config, activeTimerOverride) {
  try {
    const tabs = await chrome.tabs.query({ url: 'https://track.toggl.com/*' });
    for (const tab of tabs) {
      if (tab.id !== undefined) {
        chrome.tabs
          .sendMessage(tab.id, {
            type: 'HUD_CONFIG_UPDATED',
            config,
            ...(activeTimerOverride !== undefined ? { activeTimer: activeTimerOverride } : {}),
          })
          .catch(() => {});
      }
    }
  } catch {
    // ignore if no matching tabs
  }
}

async function updateBadgeAndNotifications() {
  const state = await loadState();
  const timer = state.activeTimer;
  const nowMs = Date.now();
  const cfg = state.hudConfig || {};
  const graceMin = cfg;

  if (!timer || !timer.running || !timer.effectiveStartMs) {
    const effectiveStopped = MATH.resolveEffectiveLastStopped(
      state.lastStopped,
      cfg,
      nowMs,
      graceMin,
      state.domClearedAtMs
    );
    const grace = MATH.computeGraceWindowState(effectiveStopped, nowMs, graceMin, cfg.qi_brackets);
    if (grace.active) {
      const remMin = Math.max(1, Math.ceil(grace.remainingSeconds / 60));
      await chrome.action.setBadgeText({ text: `${remMin}m` });
      await chrome.action.setBadgeBackgroundColor({ color: '#C9A24D' });
    } else {
      await chrome.action.setBadgeText({ text: '' });
    }
    return;
  }

  // Only expire activeTimer if NO Toggl Track tab is open anymore (background tabs get Chrome-throttled!)
  if (timer.updatedAtMs && nowMs - timer.updatedAtMs > 120_000) {
    let hasOpenTogglTab = false;
    try {
      const tabs = await chrome.tabs.query({ url: 'https://track.toggl.com/*' });
      hasOpenTogglTab = Array.isArray(tabs) && tabs.length > 0;
    } catch {
      hasOpenTogglTab = true;
    }
    if (!hasOpenTogglTab) {
      await chrome.storage.local.set({ activeTimer: null });
      await chrome.action.setBadgeText({ text: '' });
      return;
    }
  }

  const elapsedSeconds = Math.max(0, Math.floor((nowMs - timer.effectiveStartMs) / 1000));
  const resolvedOffers = MATH.resolveSessionBuffOffers(cfg, timer, true);
  const progress = MATH.computeHudProgress({
    elapsedSeconds,
    qiBrackets: cfg.qi_brackets,
    stoneBrackets: cfg.stone_brackets,
    projectWeight: MATH.resolveProjectWeightByName(timer.projectName, cfg),
    stoneWeightCap: cfg.stone_project_weight_cap,
    daoHeartBonusPct: cfg.dao_heart_bonus_pct,
    innerWorldQiBonusPct: cfg.inner_world_qi_bonus_pct,
    innerWorldStoneBonusPct: cfg.inner_world_stones_bonus_pct ?? cfg.inner_world_stone_bonus_pct,
    sessionOffer: resolvedOffers.sessionOffer, timedOffer: resolvedOffers.timedOffer,
    startAtMs: timer?.blockStartMs ?? timer?.effectiveStartMs, endAtMs: nowMs,
    qiMultiplier: (cfg.meridian_elixir_charges || 0) > 0 && elapsedSeconds >= 900 ? 1.25 : 1.0,
    elixirQiCap: cfg.meridian_elixir_qi_cap,
  });

  const mins = Math.floor(elapsedSeconds / 60);
  const badgeText = progress.isUrgentPush
    ? `-${Math.ceil((progress.secondsToNextMilestone || 60) / 60)}m`
    : mins >= 60
      ? `${(mins / 60).toFixed(1)}h`
      : `${mins}m`;

  await chrome.action.setBadgeText({ text: badgeText });
  await chrome.action.setBadgeBackgroundColor({
    color: progress.isUrgentPush ? '#C9A24D' : '#1D7A63',
  });

  const sessionKey = String(timer.sessionKey || timer.effectiveStartMs);
  const notified = new Set(state.notifiedKeys);
  let changed = false;

  if (state.prefs.notifyPreMilestone && progress.isUrgentPush && progress.nextMilestoneMin) {
    const key = `${sessionKey}:pre:${progress.nextMilestoneMin}`;
    if (!notified.has(key)) {
      notified.add(key);
      changed = true;
      chrome.notifications.create(key, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
        title: 'شدّ حيلك — اقتربت من القفزة!',
        message: `متبقي أقل من 10 دقائق على محطة ${progress.nextMilestoneLabel} (مضاعف ×${(progress.nextQiMult || 1).toFixed(2)})`,
      });
    }
  }

  if (state.prefs.notifyMilestoneReached) {
    for (let i = 0; i < MATH.CHECKPOINTS_MIN.length; i += 1) {
      const cp = MATH.CHECKPOINTS_MIN[i];
      if (elapsedSeconds >= cp * 60 && elapsedSeconds < cp * 60 + 180) {
        const key = `${sessionKey}:hit:${cp}`;
        if (!notified.has(key)) {
          notified.add(key);
          changed = true;
          chrome.notifications.create(key, {
            type: 'basic',
            iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
            title: `مبارك! بلغت محطة ${MATH.CHECKPOINT_LABELS[i]}`,
            message: `المضاعف الحالي ×${progress.currentQiMult.toFixed(2)} — واصل الخلوة بثبات.`,
          });
        }
      }
    }
  }

  if (changed) {
    const trimmed = Array.from(notified).slice(-40);
    await chrome.storage.local.set({ notifiedKeys: trimmed });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('hud-tick', { periodInMinutes: 1 });
  chrome.alarms.create('config-refresh', { periodInMinutes: 2 });
  // Preserve any valid recent lastStopped across extension reloads; only prune stale entries (> 60m old)
  loadState()
    .then((state) => {
      const nowMs = Date.now();
      const keepStopped =
        state.lastStopped &&
        typeof state.lastStopped.stoppedAtMs === 'number' &&
        nowMs - state.lastStopped.stoppedAtMs <= 3_600_000 &&
        Number(state.lastStopped.totalSeconds || 0) >= 10
          ? state.lastStopped
          : null;
      return chrome.storage.local.set({ activeTimer: null, lastStopped: keepStopped });
    })
    .catch(() => {});
  void refreshHudConfig();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create('hud-tick', { periodInMinutes: 1 });
  chrome.alarms.create('config-refresh', { periodInMinutes: 2 });
  void refreshHudConfig();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'config-refresh') {
    void refreshHudConfig();
  } else if (alarm.name === 'hud-tick') {
    void loadState().then(({ hudConfig }) => {
      if (hudConfig?.today_iso && MATH.localDate(Date.now(), hudConfig.iana_timezone) !== hudConfig.today_iso) {
        return refreshHudConfig();
      }
    });
    void updateBadgeAndNotifications();
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (!msg || typeof msg.type !== 'string') {
      sendResponse({ ok: false });
      return;
    }

    if (msg.type === 'GET_HUD_STATE') {
      const state = await loadState();
      sendResponse({ ok: true, ...state });
      return;
    }

    if (msg.type === 'REFRESH_CONFIG') {
      const res = await refreshHudConfig();
      sendResponse(res);
      return;
    }

    if (msg.type === 'REFRESH_CONFIG_IF_STALE') {
      const minIntervalMs = msg.forceFast ? 1500 : 3000;
      if (Date.now() - lastConfigFetchMs < minIntervalMs) {
        const state = await loadState();
        sendResponse({ ok: true, skipped: true, config: state.hudConfig, activeTimer: state.activeTimer });
        return;
      }
      const res = await refreshHudConfig();
      sendResponse(res);
      return;
    }

    if (msg.type === 'RESET_STITCH') {
      await enqueueStateOp(async () => {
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
        await updateBadgeAndNotifications();
      });
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'TIMER_HEARTBEAT') {
      const responsePayload = await enqueueStateOp(async () => {
        const state = await loadState();
        const cfg = state.hudConfig || {};
        const nowMs = Date.now();
        const senderTabId = sender && sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null;

        if (msg.running) {
          const rawElapsedSeconds = Math.max(0, Math.floor(msg.rawElapsedSeconds || 0));
          const incomingRawStartMs = nowMs - rawElapsedSeconds * 1000;
          const graceMin = cfg;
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
              graceMinutes: graceMin,
              settleBufferMs: 0,
            });
            nextLastStopped = recRun.lastStopped;
            if (recRun.action === 'clear') {
              nextDomClearedAtMs = nowMs;
            }
          }
          const effectiveStopped =
            domSync && domSync.scanned
              ? nextLastStopped
              : MATH.resolveEffectiveLastStopped(nextLastStopped, cfg, nowMs, graceMin, nextDomClearedAtMs);

          if (state.activeTimer && state.activeTimer.running) {
            const prevProjNorm = MATH.normalizeProjectName(state.activeTimer.projectName);
            const nextProjNorm = MATH.normalizeProjectName(incomingProj);
            const projectChanged =
              contextRule === 'same_project' &&
              Boolean(prevProjNorm) &&
              Boolean(nextProjNorm) &&
              prevProjNorm !== nextProjNorm;
            carryover = projectChanged ? 0 : state.activeTimer.carryoverSeconds || 0;
            sessionKey = projectChanged ? String(nowMs) : state.activeTimer.sessionKey || sessionKey;

            if (domSync && domSync.scanned) {
              const adaptedCarry = effectiveStopped
                ? MATH.computeStitchedCarryover(
                    effectiveStopped,
                    incomingProj,
                    nowMs,
                    graceMin,
                    contextRule,
                    incomingRawStartMs
                  )
                : 0;
              carryover = adaptedCarry;
              if (adaptedCarry > 0 && effectiveStopped && effectiveStopped.sessionKey) {
                sessionKey = effectiveStopped.sessionKey;
              }
            } else if (
              carryover === 0 &&
              !prevProjNorm &&
              nextProjNorm &&
              rawElapsedSeconds <= 90 &&
              effectiveStopped
            ) {
              const lateCarry = MATH.computeStitchedCarryover(
                effectiveStopped,
                incomingProj,
                nowMs,
                graceMin,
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
              carryover = MATH.computeStitchedCarryover(
                effectiveStopped,
                incomingProj,
                nowMs,
                graceMin,
                contextRule,
                incomingRawStartMs
              );
              if (carryover > 0) {
                sessionKey = effectiveStopped.sessionKey || sessionKey;
              }
            } else if (effectiveStopped.carryoverSeconds) {
              carryover = effectiveStopped.carryoverSeconds;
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
          const reconciledPins = reconcilePinnedOffers(basePinnedSession, basePinnedTimed, cfg, blockStartMs, nowMs);
          const pinnedSessionOffer = reconciledPins.pinnedSessionOffer;
          const pinnedTimedOffer = reconciledPins.pinnedTimedOffer;

          const nextTimer = {
            running: true,
            tabId: senderTabId,
            rawStartMs: incomingRawStartMs,
            rawElapsedSeconds,
            carryoverSeconds: carryover,
            effectiveStartMs,
            blockStartMs,
            pinnedSessionOffer,
            pinnedTimedOffer,
            projectName: msg.projectName || '',
            description: msg.description || '',
            sessionKey,
            updatedAtMs: nowMs,
          };
          await chrome.storage.local.set({
            activeTimer: nextTimer,
            lastStopped: nextLastStopped,
            domClearedAtMs: nextDomClearedAtMs,
          });
          await updateBadgeAndNotifications();
          return {
            ok: true,
            activeTimer: nextTimer,
            lastStopped: nextLastStopped,
            domClearedAtMs: nextDomClearedAtMs,
            hudConfig: state.hudConfig,
          };
        }

        // Timer reported stopped: ignore non-owning tabs while owner heartbeat is fresh (< 15s)
        if (state.activeTimer && state.activeTimer.running) {
          const isDifferentTab =
            senderTabId !== null &&
            state.activeTimer.tabId !== null &&
            senderTabId !== state.activeTimer.tabId;
          const isOwnerFresh =
            state.activeTimer.updatedAtMs && nowMs - state.activeTimer.updatedAtMs < 15_000;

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
          const computedTotal = Math.max(
            0,
            Math.floor((effectiveStopMs - state.activeTimer.effectiveStartMs) / 1000)
          );
          const snappedTotal =
            snapped && typeof snapped.totalSeconds === 'number' && Number.isFinite(snapped.totalSeconds)
              ? Math.max(0, Math.floor(snapped.totalSeconds))
              : 0;
          const finalTotal = Math.max(computedTotal, snappedTotal);
          const nextStopped = {
            stoppedAtMs: effectiveStopMs,
            blockStartMs: state.activeTimer.blockStartMs,
            pinnedSessionOffer: state.activeTimer.pinnedSessionOffer || null,
            pinnedTimedOffer: state.activeTimer.pinnedTimedOffer || null,
            totalSeconds: finalTotal,
            carryoverSeconds: state.activeTimer.carryoverSeconds || (snapped ? Number(snapped.carryoverSeconds || 0) : 0),
            rawStartMs: state.activeTimer.rawStartMs || (snapped ? snapped.rawStartMs || null : null),
            projectName: state.activeTimer.projectName || (snapped ? String(snapped.projectName || '') : ''),
            sessionKey: state.activeTimer.sessionKey || (snapped ? String(snapped.sessionKey || '') : '') || String(effectiveStopMs),
          };
          await chrome.storage.local.set({
            activeTimer: null,
            lastStopped: nextStopped,
          });
          await updateBadgeAndNotifications();
          return {
            ok: true,
            activeTimer: null,
            lastStopped: nextStopped,
            domClearedAtMs: state.domClearedAtMs || 0,
            hudConfig: state.hudConfig,
          };
        }

        // Fallback: if SW lost activeTimer but content script captured stoppedSession
        const fallbackSnap = msg.stoppedSession && typeof msg.stoppedSession === 'object' ? msg.stoppedSession : null;
        if (fallbackSnap && Number(fallbackSnap.totalSeconds || 0) >= 10) {
          const effectiveStopMs =
            typeof msg.stoppedAtMs === 'number' && Number.isFinite(msg.stoppedAtMs)
              ? Math.min(nowMs, msg.stoppedAtMs)
              : nowMs;
          const nextStopped = {
            stoppedAtMs: effectiveStopMs,
            blockStartMs: typeof fallbackSnap.blockStartMs === 'number' ? fallbackSnap.blockStartMs : (typeof fallbackSnap.rawStartMs === 'number' ? fallbackSnap.rawStartMs : null),
            pinnedSessionOffer: fallbackSnap.pinnedSessionOffer || null,
            pinnedTimedOffer: fallbackSnap.pinnedTimedOffer || null,
            totalSeconds: Math.max(0, Math.floor(Number(fallbackSnap.totalSeconds))),
            carryoverSeconds: Math.max(0, Math.floor(Number(fallbackSnap.carryoverSeconds || 0))),
            rawStartMs: typeof fallbackSnap.rawStartMs === 'number' ? fallbackSnap.rawStartMs : null,
            projectName: String(fallbackSnap.projectName || ''),
            sessionKey: String(fallbackSnap.sessionKey || effectiveStopMs),
          };
          await chrome.storage.local.set({
            activeTimer: null,
            lastStopped: nextStopped,
          });
          await updateBadgeAndNotifications();
          return {
            ok: true,
            activeTimer: null,
            lastStopped: nextStopped,
            domClearedAtMs: state.domClearedAtMs || 0,
            hudConfig: state.hudConfig,
          };
        }

        const domSyncStopped = msg.domSync && typeof msg.domSync === 'object' ? msg.domSync : null;
        if (domSyncStopped && domSyncStopped.scanned) {
          const graceMin = cfg;
          const rec = MATH.reconcileStoppedWithDomBlock({
            localLastStopped: state.lastStopped,
            domScanned: true,
            domLatestBlock: domSyncStopped.latestBlock || null,
            nowMs,
            graceMinutes: graceMin,
          });
          if (rec.action === 'clear' || rec.action === 'update') {
            const nextClearedAt = rec.action === 'clear' ? nowMs : state.domClearedAtMs || 0;
            await chrome.storage.local.set({
              activeTimer: null,
              lastStopped: rec.lastStopped,
              domClearedAtMs: nextClearedAt,
            });
            await updateBadgeAndNotifications();
            return {
              ok: true,
              activeTimer: null,
              lastStopped: rec.lastStopped,
              domClearedAtMs: nextClearedAt,
              hudConfig: state.hudConfig,
            };
          }
        }
        return {
          ok: true,
          activeTimer: null,
          lastStopped: state.lastStopped,
          domClearedAtMs: state.domClearedAtMs || 0,
          hudConfig: state.hudConfig,
        };
      });
      sendResponse(responsePayload);
      return;
    }

    sendResponse({ ok: false });
  })();
  return true;
});
