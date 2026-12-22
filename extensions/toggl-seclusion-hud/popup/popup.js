const MATH = globalThis.SeclusionHudMath;

let state = null;

function render() {
  if (!state) return;
  const cfg = state.hudConfig || {};
  const timer = state.activeTimer;
  const running = Boolean(timer && timer.running && timer.effectiveStartMs);
  const elapsedSeconds = running
    ? Math.max(0, Math.floor((Date.now() - timer.effectiveStartMs) / 1000))
    : 0;

  const projMeta = MATH.resolveProjectMetaByName(timer?.projectName, cfg);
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

  document.getElementById('timer-display').textContent = running ? MATH.formatHms(elapsedSeconds) : '00:00:00';
  document.getElementById('status-sub').textContent = running
    ? projMeta.name
      ? `${projMeta.name}${projMeta.matched ? ` (×${projMeta.weight.toFixed(1)})` : ''}`
      : 'خلوة تركيز نشطة'
    : 'لا يوجد مؤقت نشط على Toggl الآن';

  const authBanner = document.getElementById('auth-banner');
  authBanner.classList.toggle('hidden', !state.authNeeded);
  const siteLink = document.getElementById('open-site-link');
  siteLink.href = state.prefs.serverUrl || 'https://cult.medolingo.me';

  const grid = document.getElementById('checkpoints');
  grid.innerHTML = '';
  MATH.CHECKPOINTS_MIN.forEach((cpMin, idx) => {
    const cell = document.createElement('div');
    const done = running && elapsedSeconds >= cpMin * 60;
    const isNext = running && prog.nextMilestoneMin === cpMin;
    cell.className = `cp${done ? ' done' : isNext ? ' next' : ''}`;
    cell.textContent = MATH.CHECKPOINT_LABELS[idx];
    grid.appendChild(cell);
  });

  const promptEl = document.getElementById('prompt-box');
  promptEl.classList.toggle('urgent', running && prog.isUrgentPush);
  if (!running) {
    promptEl.textContent = 'افتح track.toggl.com وابدأ مؤقت التركيز لرصد المحطات تلقائياً.';
  } else if (prog.isPastFourHours) {
    promptEl.textContent = 'تجاوزت 4 ساعات — عمل رائع! خذ استراحة حقيقية قريباً.';
  } else if (prog.secondsToNextMilestone !== null) {
    const prefix = prog.isUrgentPush ? 'شدّ حيلك! ' : '';
    promptEl.textContent = `${prefix}متبقي ${MATH.formatHms(prog.secondsToNextMilestone)} على محطة ${prog.nextMilestoneLabel} (×${(prog.nextQiMult || 1).toFixed(2)})`;
  }

  document.getElementById('mult-display').textContent = `المضاعف: ×${prog.currentQiMult.toFixed(2)} Qi`;
  document.getElementById('est-display').textContent = `≈ +${prog.estimatedQi} Qi · +${prog.estimatedStones} حجر`;
  document.getElementById('grace-info').textContent = `سماح الراحة: ${cfg.micro_break_grace_minutes ?? 7}د${cfg.extended_sandglass_active ? ' (ساعة الرمل)' : ''}`;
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
window.setInterval(render, 1000);
