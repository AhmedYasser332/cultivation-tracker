/* MV3 Service Worker entry: lifecycle alarms, message router, and tab-departure cleanup. */
import '../shared/seclusion-math-core.js';
import '../shared/seclusion-buff-copy.js';
import '../shared/seclusion-stitch.js';
import '../shared/seclusion-math.js';
import { enqueueStateOp, isConfigFetchRecent, loadState, refreshHudConfig } from './sw-state.js';
import { updateBadgeAndNotifications } from './sw-notifications.js';
import { handleResetStitch, handleTimerHeartbeat } from './sw-heartbeat.js';

const MATH = globalThis.SeclusionHudMath;
const triggerRefresh = () => refreshHudConfig(MATH, () => updateBadgeAndNotifications(MATH));

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('hud-tick', { periodInMinutes: 1 });
  chrome.alarms.create('config-refresh', { periodInMinutes: 2 });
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
  void triggerRefresh();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create('hud-tick', { periodInMinutes: 1 });
  chrome.alarms.create('config-refresh', { periodInMinutes: 2 });
  void triggerRefresh();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'config-refresh') {
    void triggerRefresh();
  } else if (alarm.name === 'hud-tick') {
    void loadState().then(({ hudConfig }) => {
      if (hudConfig?.today_iso && MATH.localDate(Date.now(), hudConfig.iana_timezone) !== hudConfig.today_iso) {
        return triggerRefresh();
      }
      return undefined;
    });
    void updateBadgeAndNotifications(MATH);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (!msg || typeof msg.type !== 'string') {
      sendResponse({ ok: false });
      return;
    }

    if (msg.type === 'GET_HUD_STATE') {
      sendResponse({ ok: true, ...(await loadState()) });
      return;
    }

    if (msg.type === 'REFRESH_CONFIG') {
      sendResponse(await triggerRefresh());
      return;
    }

    if (msg.type === 'REFRESH_CONFIG_IF_STALE') {
      const minIntervalMs = msg.forceFast ? 1500 : 3000;
      if (isConfigFetchRecent(minIntervalMs)) {
        const state = await loadState();
        sendResponse({ ok: true, skipped: true, config: state.hudConfig, activeTimer: state.activeTimer });
        return;
      }
      sendResponse(await triggerRefresh());
      return;
    }

    if (msg.type === 'RESET_STITCH') {
      await enqueueStateOp(() => handleResetStitch(MATH));
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'TIMER_HEARTBEAT') {
      const senderTabId = sender && sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null;
      const payload = await enqueueStateOp(() => handleTimerHeartbeat(msg, senderTabId, MATH));
      sendResponse(payload);
      return;
    }

    sendResponse({ ok: false });
  })();
  return true;
});

async function clearTimerIfOwnerLeftToggl(tabId, removed) {
  const state = await loadState();
  if (!state.activeTimer || !state.activeTimer.running) return;
  if (state.activeTimer.tabId !== tabId) return;
  const tabs = await chrome.tabs.query({ url: 'https://track.toggl.com/*' }).catch(() => []);
  if (!removed && Array.isArray(tabs) && tabs.some((tab) => tab.id === tabId)) return;
  const hasOtherTimerTab =
    Array.isArray(tabs) &&
    tabs.some((tab) => tab.id !== tabId && Boolean(tab.url && MATH.isTogglTimerPageUrl(tab.url)));
  if (!hasOtherTimerTab) {
    await chrome.storage.local.set({ activeTimer: null });
    await updateBadgeAndNotifications(MATH);
  }
}

chrome.tabs.onRemoved.addListener((removedTabId) => {
  void enqueueStateOp(() => clearTimerIfOwnerLeftToggl(removedTabId, true));
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!changeInfo || (changeInfo.status !== 'loading' && typeof changeInfo.url !== 'string')) return;
  void enqueueStateOp(() => clearTimerIfOwnerLeftToggl(tabId, false));
});
