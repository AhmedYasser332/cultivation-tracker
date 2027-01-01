const MATH = globalThis.SeclusionHudMath;

let state = null;

function render() {
  if (!state) return;
  const cfg = state.hudConfig || {};
  const timer = state.activeTimer;
  const nowMs = Date.now();
  const graceMin = cfg;
  const running = Boolean(timer && timer.running && timer.effectiveStartMs);
  const elapsedSeconds = running
    ? Math.max(0, Math.floor((nowMs - timer.effectiveStartMs) / 1000))
    : 0;
  const carryoverSeconds = running ? Math.max(0, Math.floor(timer.carryoverSeconds || 0)) : 0;

  const effectiveStopped = !running
    ? MATH.resolveEffectiveLastStopped(state.lastStopped, cfg, nowMs, graceMin, state.domClearedAtMs)
    : null;
  const graceState = !running
    ? MATH.computeGraceWindowState(effectiveStopped, nowMs, graceMin, cfg.qi_brackets)
    : { active: false, remainingSeconds: 0, totalGraceSeconds: MATH.graceForGap(cfg, nowMs, nowMs) * 60, carryoverSeconds: 0, projectName: '', preservedQiMult: 1.0 };

  const projMeta = MATH.resolveProjectMetaByName(timer?.projectName, cfg);
  const resolvedOffers = MATH.resolveSessionBuffOffers(cfg, timer, running);
  const liveSeconds = running ? Math.max(0, elapsedSeconds - carryoverSeconds) : 0;
  const prog = MATH.computeHudProgress({
    elapsedSeconds,
    liveSeconds,
    segments: running && Array.isArray(timer?.carryoverSegments) ? timer.carryoverSegments : undefined,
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
    startAtMs: running ? (timer?.blockStartMs ?? timer?.effectiveStartMs) : undefined,
    endAtMs: nowMs,
    qiMultiplier: (cfg.meridian_elixir_charges || 0) > 0 && elapsedSeconds >= 900 ? 1.25 : 1.0,
    elixirQiCap: cfg.meridian_elixir_qi_cap,
  });
  const buffSummary = MATH.summarizeHudBuffs({
    cfg,
    prog,
    running,
    nowMs,
    sessionOffer: resolvedOffers.sessionOffer,
    timedOffer: resolvedOffers.timedOffer,
  });

  const timerDisplay = document.getElementById('timer-display');
  if (running) {
    timerDisplay.textContent = MATH.formatHms(elapsedSeconds);
    timerDisplay.style.color = '';
  } else if (graceState.active) {
    timerDisplay.textContent = `⏳ ${MATH.formatMmSs(graceState.remainingSeconds)}`;
    timerDisplay.style.color = '#C9A24D';
  } else {
    timerDisplay.textContent = '00:00:00';
    timerDisplay.style.color = '';
  }

  document.getElementById('status-sub').textContent = running
    ? `${projMeta.name ? `${projMeta.name}${projMeta.matched ? ` (×${projMeta.weight.toFixed(1)})` : ''}` : 'خلوة تركيز نشطة'}${carryoverSeconds > 0 ? ` · مدمج +${MATH.formatHms(carryoverSeconds)}` : ''}`
    : graceState.active
      ? `استراحة مسموحة · الدمج محفوظ (${MATH.formatHms(graceState.carryoverSeconds)})`
      : 'لا يوجد مؤقت نشط على Toggl الآن';

  const authBanner = document.getElementById('auth-banner');
  authBanner.classList.toggle('hidden', !state.authNeeded);
  const siteLink = document.getElementById('open-site-link');
  siteLink.href = state.prefs.serverUrl || 'https://cult.medolingo.me';

  const grid = document.getElementById('checkpoints');
  grid.innerHTML = '';
  const cpSec = running ? elapsedSeconds : graceState.active ? graceState.carryoverSeconds : 0;
  MATH.CHECKPOINTS_MIN.forEach((cpMin, idx) => {
    const cell = document.createElement('div');
    const done = cpSec >= cpMin * 60;
    const isNext = running && prog.nextMilestoneMin === cpMin;
    cell.className = `cp${done ? ' done' : isNext ? ' next' : ''}`;
    cell.textContent = MATH.CHECKPOINT_LABELS[idx];
    grid.appendChild(cell);
  });

  const promptEl = document.getElementById('prompt-box');
  promptEl.classList.toggle('urgent', (running && prog.isUrgentPush) || (!running && graceState.active));
  if (!running && graceState.active) {
    promptEl.textContent = `ابدأ جلسة جديدة قبل 00:00 ليُكمل النمو من ${MATH.formatHms(graceState.carryoverSeconds)} (مضاعف ×${graceState.preservedQiMult.toFixed(2)})`;
  } else if (!running) {
    promptEl.textContent = 'افتح track.toggl.com وابدأ مؤقت التركيز لرصد المحطات تلقائياً.';
  } else if (prog.isPastFourHours) {
    promptEl.textContent = 'تجاوزت 4 ساعات — عمل رائع! خذ استراحة حقيقية قريباً.';
  } else if (prog.secondsToNextMilestone !== null) {
    const prefix = prog.isUrgentPush ? 'شدّ حيلك! ' : '';
    promptEl.textContent = `${prefix}متبقي ${MATH.formatHms(prog.secondsToNextMilestone)} على محطة ${prog.nextMilestoneLabel} (×${(prog.nextQiMult || 1).toFixed(2)})`;
  }

  document.getElementById('mult-display').textContent = !running && graceState.active
    ? `يُكمل على: ×${graceState.preservedQiMult.toFixed(2)} Qi`
    : `المضاعف: ×${prog.currentQiMult.toFixed(2)} Qi`;
  document.getElementById('est-display').textContent = !running && graceState.active
    ? `محفوظ ${MATH.formatHms(graceState.carryoverSeconds)}`
    : `≈ +${prog.estimatedQi} Qi · +${prog.estimatedStones} حجر`;
  document.getElementById('grace-info').textContent = `سماح الراحة: ${graceState.totalGraceSeconds / 60}د${cfg.extended_sandglass_active ? ' (ساعة الرمل)' : ''}`;

  const buffsSection = document.getElementById('buffs-section');
  const buffsList = document.getElementById('buffs-list');
  const buffsBreakdown = document.getElementById('buffs-breakdown');
  if (buffsSection && buffsList && buffsBreakdown) {
    buffsSection.classList.toggle('hidden', !buffSummary.hasCards);
    const totalExtra = (prog.sessionExtra || 0) + (prog.timedExtra || 0);
    buffsBreakdown.textContent = running && totalExtra > 0 ? `${prog.normalQi}+${totalExtra} Qi` : '';
    buffsList.textContent = '';
    for (const card of buffSummary.cards) {
      const el = document.createElement('div');
      el.className = `buff-card ${card.tone}`;
      const top = document.createElement('div');
      top.className = 'buff-top';
      const titleEl = document.createElement('span');
      titleEl.className = 'buff-title';
      titleEl.textContent = card.title;
      const badgeEl = document.createElement('span');
      badgeEl.className = 'buff-badge';
      badgeEl.textContent = card.badge;
      top.append(titleEl, badgeEl);
      const detailEl = document.createElement('div');
      detailEl.className = 'buff-detail';
      detailEl.textContent = card.detail;
      el.append(top, detailEl);
      buffsList.appendChild(el);
    }
  }
}

function syncPrefsUi() {
  if (!state) return;
  document.getElementById('pref-pre').checked = Boolean(state.prefs.notifyPreMilestone);
  document.getElementById('pref-hit').checked = Boolean(state.prefs.notifyMilestoneReached);
  document.getElementById('pref-url').value = state.prefs.serverUrl || 'https://cult.medolingo.me';
}

async function savePrefs() {
  const nextPrefs = {
    serverUrl: document.getElementById('pref-url').value.trim() || 'https://cult.medolingo.me',
    notifyPreMilestone: document.getElementById('pref-pre').checked,
    notifyMilestoneReached: document.getElementById('pref-hit').checked,
  };
  await chrome.storage.local.set({ prefs: nextPrefs });
  if (state) state.prefs = nextPrefs;
}

document.getElementById('pref-pre').addEventListener('change', () => void savePrefs());
document.getElementById('pref-hit').addEventListener('change', () => void savePrefs());
document.getElementById('btn-sync').addEventListener('click', async () => {
  await savePrefs();
  chrome.runtime.sendMessage({ type: 'REFRESH_CONFIG' }, () => {
    load();
  });
});
document.getElementById('btn-reset-stitch').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'RESET_STITCH' }, () => load());
});

function load() {
  chrome.runtime.sendMessage({ type: 'GET_HUD_STATE' }, (res) => {
    if (chrome.runtime.lastError || !res || !res.ok) return;
    state = res;
    syncPrefsUi();
    render();
  });
}

load();
chrome.runtime.sendMessage({ type: 'REFRESH_CONFIG_IF_STALE', forceFast: true }, () => {
  if (!chrome.runtime.lastError) load();
});
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !state) return;
  let prefsUpdated = false;
  let dirty = false;
  for (const key of ['activeTimer', 'lastStopped', 'hudConfig', 'authNeeded', 'domClearedAtMs', 'prefs']) {
    if (Object.prototype.hasOwnProperty.call(changes, key)) {
      if (key === 'prefs') {
        state.prefs = { ...state.prefs, ...(changes.prefs.newValue || {}) };
        prefsUpdated = true;
      } else {
        state[key] = changes[key].newValue ?? (key === 'domClearedAtMs' ? 0 : key === 'authNeeded' ? false : null);
      }
      dirty = true;
    }
  }
  if (prefsUpdated) syncPrefsUi();
  if (dirty) render();
});
window.setInterval(render, 1000);
