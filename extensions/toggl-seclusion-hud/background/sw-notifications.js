/* Extension badge rendering, stale-timer expiry, and milestone notifications. */
import { loadState } from './sw-state.js';

const NO_TAB_STALE_MS = 120_000;
const IN_TOGGL_NON_TIMER_STALE_MS = 900_000; // 15m ceiling if user is browsing /reports inside Toggl

async function shouldExpireStaleTimer(timer, nowMs, MATH) {
  const confirmedAtMs = timer.lastConfirmedRunningAtMs || timer.updatedAtMs || 0;
  if (!confirmedAtMs || nowMs - confirmedAtMs <= NO_TAB_STALE_MS) return false;

  try {
    const tabs = await chrome.tabs.query({ url: 'https://track.toggl.com/*' });
    if (!Array.isArray(tabs) || tabs.length === 0) return true;

    const ownerTab =
      timer.tabId !== null && timer.tabId !== undefined
        ? tabs.find((tab) => tab.id === timer.tabId)
        : null;

    if (ownerTab) {
      if (ownerTab.url && MATH.isTogglTimerPageUrl(ownerTab.url)) return false;
      // User navigated the owning tab to /reports or /projects: keep alive up to 15m, then expire.
      return nowMs - confirmedAtMs > IN_TOGGL_NON_TIMER_STALE_MS;
    }

    const hasOtherTimerTab = tabs.some((tab) => Boolean(tab.url && MATH.isTogglTimerPageUrl(tab.url)));
    return !hasOtherTimerTab;
  } catch {
    return true;
  }
}

export async function updateBadgeAndNotifications(MATH) {
  const state = await loadState();
  const timer = state.activeTimer;
  const nowMs = Date.now();
  const cfg = state.hudConfig || {};

  if (!timer || !timer.running || !timer.effectiveStartMs) {
    const effectiveStopped = MATH.resolveEffectiveLastStopped(
      state.lastStopped,
      cfg,
      nowMs,
      cfg,
      state.domClearedAtMs
    );
    const grace = MATH.computeGraceWindowState(effectiveStopped, nowMs, cfg, cfg.qi_brackets);
    if (grace.active) {
      const remMin = Math.max(1, Math.ceil(grace.remainingSeconds / 60));
      await chrome.action.setBadgeText({ text: `${remMin}m` });
      await chrome.action.setBadgeBackgroundColor({ color: '#C9A24D' });
    } else {
      await chrome.action.setBadgeText({ text: '' });
    }
    return;
  }

  if (await shouldExpireStaleTimer(timer, nowMs, MATH)) {
    await chrome.storage.local.set({ activeTimer: null });
    await chrome.action.setBadgeText({ text: '' });
    return;
  }

  const elapsedSeconds = Math.max(0, Math.floor((nowMs - timer.effectiveStartMs) / 1000));
  const carryoverSeconds = Math.max(0, Math.floor(timer.carryoverSeconds || 0));
  const liveSeconds = Math.max(0, elapsedSeconds - carryoverSeconds);
  const resolvedOffers = MATH.resolveSessionBuffOffers(cfg, timer, true);
  const progress = MATH.computeHudProgress({
    elapsedSeconds,
    liveSeconds,
    segments: Array.isArray(timer.carryoverSegments) ? timer.carryoverSegments : undefined,
    config: cfg,
    qiBrackets: cfg.qi_brackets,
    stoneBrackets: cfg.stone_brackets,
    projectWeight: MATH.resolveProjectWeightByName(timer.projectName, cfg),
    stoneWeightCap: cfg.stone_project_weight_cap,
    daoHeartBonusPct: cfg.dao_heart_bonus_pct,
    innerWorldQiBonusPct: cfg.inner_world_qi_bonus_pct,
    innerWorldStoneBonusPct: cfg.inner_world_stones_bonus_pct ?? cfg.inner_world_stone_bonus_pct,
    sessionOffer: resolvedOffers.sessionOffer,
    timedOffer: resolvedOffers.timedOffer,
    startAtMs: timer?.blockStartMs ?? timer?.effectiveStartMs,
    endAtMs: nowMs,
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
    await chrome.storage.local.set({ notifiedKeys: Array.from(notified).slice(-40) });
  }
}
