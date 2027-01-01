/* Background storage queue, config sync, and pinned-offer reconciliation. */
const DEFAULT_SERVER_URL = 'https://cult.medolingo.me';

const DEFAULT_PREFS = {
  serverUrl: DEFAULT_SERVER_URL,
  notifyPreMilestone: true,
  notifyMilestoneReached: true,
};

let stateMutationQueue = Promise.resolve();
let lastConfigFetchMs = 0;
let refreshInFlight = null;

export function enqueueStateOp(fn) {
  const next = stateMutationQueue.then(fn, fn);
  stateMutationQueue = next.catch(() => {});
  return next;
}

export function isConfigFetchRecent(minIntervalMs) {
  return Date.now() - lastConfigFetchMs < minIntervalMs;
}

export async function loadState() {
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

function reconcileOnePinnedOffer(pin, live, blockStartMs, kind, nowMs, MATH) {
  let next = pin || null;
  if (next) {
    const endMs = next.ends_at === null || next.ends_at === undefined ? null : Date.parse(next.ends_at);
    const windowStillOpen = endMs === null || !Number.isFinite(endMs) || nowMs < endMs;
    if (live && live.starts_at === next.starts_at && (live.ends_at ?? null) === (next.ends_at ?? null)) {
      next = live;
    } else if (windowStillOpen) {
      next = null;
    }
  }
  if (!next && MATH.shouldPinOfferForSession(live, blockStartMs, kind)) {
    next = live;
  }
  return next;
}

export function reconcilePinnedOffers(pinnedSession, pinnedTimed, cfg, blockStartMs, nowMs, MATH) {
  const safeCfg = cfg || {};
  return {
    pinnedSessionOffer: reconcileOnePinnedOffer(pinnedSession, safeCfg.session_offer || null, blockStartMs, 'session', nowMs, MATH),
    pinnedTimedOffer: reconcileOnePinnedOffer(pinnedTimed, safeCfg.timed_offer || null, blockStartMs, 'timed', nowMs, MATH),
  };
}

export async function broadcastConfigToTogglTabs(config, activeTimerOverride) {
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

export async function refreshHudConfig(MATH, onEffectsChanged) {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    lastConfigFetchMs = Date.now();
    const { prefs } = await loadState();
    const baseUrl = String(prefs.serverUrl || DEFAULT_SERVER_URL).replace(/\/+$/, '');
    let res;
    try {
      res = await fetch(`${baseUrl}/api/hud/config`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
    } catch {
      return { ok: false, offline: true };
    }

    if (res.status === 401 || res.status === 403) {
      await chrome.storage.local.set({ authNeeded: true });
      return { ok: false, authNeeded: true };
    }
    if (!res.ok) return { ok: false, status: res.status };

    let cfg;
    try {
      cfg = await res.json();
    } catch {
      return { ok: false, invalidPayload: true };
    }

    let updatedActiveTimer = null;
    let effectsChanged = false;
    await enqueueStateOp(async () => {
      const cur = await loadState();
      effectsChanged = cur.hudConfig?.effects_revision !== cfg.effects_revision;
      updatedActiveTimer = cur.activeTimer;
      if (updatedActiveTimer && updatedActiveTimer.running) {
        const blkStart = updatedActiveTimer.blockStartMs ?? updatedActiveTimer.effectiveStartMs;
        const reconciled = reconcilePinnedOffers(
          updatedActiveTimer.pinnedSessionOffer || null,
          updatedActiveTimer.pinnedTimedOffer || null,
          cfg,
          blkStart,
          Date.now(),
          MATH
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
    if (effectsChanged && typeof onEffectsChanged === 'function') void onEffectsChanged();
    return { ok: true, config: cfg, activeTimer: updatedActiveTimer };
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}
