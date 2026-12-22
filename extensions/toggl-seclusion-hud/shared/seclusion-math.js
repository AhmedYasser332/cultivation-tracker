/* Shared pure seclusion curve math for MV3 content script, service worker, popup, and Vitest parity test. */
(function (root) {
  const BASE_QI_PER_MIN = 1.5;
  const BASE_STONES_PER_MIN = 1.0;

  const DEFAULT_QI_BRACKETS = [
    { start_min: 0, end_min: 30, mult: 0.7 },
    { start_min: 30, end_min: 60, mult: 1.3 },
    { start_min: 60, end_min: 90, mult: 1.75 },
    { start_min: 90, end_min: 120, mult: 2.05 },
    { start_min: 120, end_min: 150, mult: 2.35 },
    { start_min: 150, end_min: 180, mult: 2.65 },
    { start_min: 180, end_min: 210, mult: 3.0 },
    { start_min: 210, end_min: 240, mult: 3.4 },
    { start_min: 240, end_min: null, mult: 1.0 },
  ];

  const DEFAULT_STONE_BRACKETS = [
    { start_min: 0, end_min: 30, mult: 0.5 },
    { start_min: 30, end_min: 60, mult: 1.2 },
    { start_min: 60, end_min: 90, mult: 1.3 },
    { start_min: 90, end_min: 120, mult: 1.4 },
    { start_min: 120, end_min: 150, mult: 1.45 },
    { start_min: 150, end_min: 180, mult: 1.55 },
    { start_min: 180, end_min: 210, mult: 1.6 },
    { start_min: 210, end_min: 240, mult: 1.7 },
    { start_min: 240, end_min: null, mult: 0.8 },
  ];

  const CHECKPOINTS_MIN = [30, 60, 90, 120, 150, 180, 210, 240];
  const CHECKPOINT_LABELS = ['30د', '1س', '1.5س', '2س', '2.5س', '3س', '3.5س', '4س'];

  function evaluateBracketIntegral(durationMinutes, brackets) {
    if (!Number.isFinite(durationMinutes) || durationMinutes <= 0 || !Array.isArray(brackets) || brackets.length === 0) {
      return 0;
    }
    let total = 0;
    for (let i = 0; i < brackets.length; i += 1) {
      const b = brackets[i];
      const upper = b.end_min === null ? durationMinutes : Math.min(durationMinutes, b.end_min);
      const minsInBracket = Math.max(0, upper - b.start_min);
      if (minsInBracket > 0) {
        total += minsInBracket * b.mult;
      }
    }
    return total;
  }

  function findBracketAtMinute(minute, brackets) {
    if (!Array.isArray(brackets) || brackets.length === 0) return null;
    for (let i = 0; i < brackets.length; i += 1) {
      const b = brackets[i];
      if (minute >= b.start_min && (b.end_min === null || minute < b.end_min)) {
        return b;
      }
    }
    return brackets[brackets.length - 1] || null;
  }

  function formatHms(totalSeconds) {
    const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
  }

  function resolveProjectWeightByName(projectName, config) {
    if (!projectName || !config || !Array.isArray(config.toggl_projects)) return 1.0;
    const norm = String(projectName).trim().toLowerCase();
    const match = config.toggl_projects.find((p) => String(p.name || '').trim().toLowerCase() === norm);
    if (!match) return 1.0;
    const w = config.project_weights && config.project_weights[String(match.project_id)];
    return typeof w === 'number' && Number.isFinite(w) ? w : 1.0;
  }

  function computeHudProgress(params) {
    const elapsedSeconds = Math.max(0, Math.floor(params.elapsedSeconds || 0));
    const elapsedMinutes = elapsedSeconds / 60;
    const qiBrackets = Array.isArray(params.qiBrackets) && params.qiBrackets.length > 0 ? params.qiBrackets : DEFAULT_QI_BRACKETS;
    const stoneBrackets = Array.isArray(params.stoneBrackets) && params.stoneBrackets.length > 0 ? params.stoneBrackets : DEFAULT_STONE_BRACKETS;
    const projectWeight = typeof params.projectWeight === 'number' && Number.isFinite(params.projectWeight) ? params.projectWeight : 1.0;
    const stoneCap = typeof params.stoneWeightCap === 'number' && Number.isFinite(params.stoneWeightCap) ? params.stoneWeightCap : 1.25;
    const daoHeartBonusPct = Math.max(0, Number(params.daoHeartBonusPct || 0));
    const qiMultiplier = typeof params.qiMultiplier === 'number' && params.qiMultiplier > 0 ? params.qiMultiplier : 1.0;

    const qiCur = findBracketAtMinute(elapsedMinutes, qiBrackets);
    const stCur = findBracketAtMinute(elapsedMinutes, stoneBrackets);
    const nextIdx = CHECKPOINTS_MIN.findIndex((cp) => elapsedSeconds < cp * 60);
    const nextMilestoneMin = nextIdx >= 0 ? CHECKPOINTS_MIN[nextIdx] : null;
    const nextMilestoneLabel = nextIdx >= 0 ? CHECKPOINT_LABELS[nextIdx] : null;
    const secondsToNextMilestone = nextMilestoneMin !== null ? nextMilestoneMin * 60 - elapsedSeconds : null;
    const nextQiBracket = nextMilestoneMin !== null ? findBracketAtMinute(nextMilestoneMin, qiBrackets) : null;

    const qiIntegral = evaluateBracketIntegral(elapsedMinutes, qiBrackets);
    const stoneIntegral = evaluateBracketIntegral(elapsedMinutes, stoneBrackets);
    const baseQi = projectWeight * BASE_QI_PER_MIN * qiIntegral * qiMultiplier;
    const estimatedQi = Math.round(baseQi * (1 + daoHeartBonusPct / 100));
    const estimatedStones = Math.round(Math.min(projectWeight, stoneCap) * BASE_STONES_PER_MIN * stoneIntegral);

    return {
      elapsedSeconds,
      elapsedMinutes,
      currentQiMult: qiCur ? qiCur.mult : 1.0,
      currentStoneMult: stCur ? stCur.mult : 1.0,
      nextMilestoneMin,
      nextMilestoneLabel,
      nextQiMult: nextQiBracket ? nextQiBracket.mult : null,
      secondsToNextMilestone,
      isUrgentPush: secondsToNextMilestone !== null && secondsToNextMilestone > 0 && secondsToNextMilestone <= 600,
      isPastFourHours: elapsedSeconds >= 14400,
      estimatedQi,
      estimatedStones,
    };
  }

  function computeStitchedCarryover(lastStopped, newProjectName, nowMs, graceMinutes, contextRule) {
    if (!lastStopped || !lastStopped.stoppedAtMs || !lastStopped.totalSeconds) return 0;
    const gapMs = Math.max(0, nowMs - lastStopped.stoppedAtMs);
    const parsedGrace = graceMinutes === null || graceMinutes === undefined ? 7 : Number(graceMinutes);
    const maxGapMs = Math.max(0, Number.isFinite(parsedGrace) ? parsedGrace : 7) * 60000;
    if (gapMs > maxGapMs) return 0;
    if (contextRule === 'same_project') {
      const prevProj = String(lastStopped.projectName || '').trim().toLowerCase();
      const nextProj = String(newProjectName || '').trim().toLowerCase();
      if (prevProj !== nextProj) return 0;
    }
    return Math.max(0, Math.floor(lastStopped.totalSeconds));
  }

  const api = {
    BASE_QI_PER_MIN,
    BASE_STONES_PER_MIN,
    DEFAULT_QI_BRACKETS,
    DEFAULT_STONE_BRACKETS,
    CHECKPOINTS_MIN,
    CHECKPOINT_LABELS,
    evaluateBracketIntegral,
    findBracketAtMinute,
    formatHms,
    resolveProjectWeightByName,
    computeHudProgress,
    computeStitchedCarryover,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SeclusionHudMath = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
