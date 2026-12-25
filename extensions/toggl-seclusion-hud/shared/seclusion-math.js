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

  function normalizeProjectName(raw) {
    return String(raw || '')
      .replace(/^[\s\u2022\u00B7\u25CF\u25AA\u25B8\-–—]+/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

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

  function resolveProjectMetaByName(projectName, config) {
    const norm = normalizeProjectName(projectName);
    if (!norm || !config || !Array.isArray(config.toggl_projects)) {
      return { name: String(projectName || '').trim(), weight: 1.0, color: null, matched: false };
    }
    const match = config.toggl_projects.find((p) => normalizeProjectName(p && p.name) === norm);
    if (!match) {
      return { name: String(projectName || '').trim(), weight: 1.0, color: null, matched: false };
    }
    const rawW = config.project_weights && config.project_weights[String(match.project_id)];
    const weight = typeof rawW === 'number' && Number.isFinite(rawW) ? rawW : 1.0;
    return {
      name: String(match.name || projectName).trim(),
      weight,
      color: match.color || null,
      matched: true,
    };
  }

  function resolveProjectWeightByName(projectName, config) {
    return resolveProjectMetaByName(projectName, config).weight;
  }

  function computeHudProgress(params) {
    const elapsedSeconds = Math.max(0, Math.floor(params.elapsedSeconds || 0));
    const elapsedMinutes = elapsedSeconds / 60;
    const qiBrackets = Array.isArray(params.qiBrackets) && params.qiBrackets.length > 0 ? params.qiBrackets : DEFAULT_QI_BRACKETS;
    const stoneBrackets = Array.isArray(params.stoneBrackets) && params.stoneBrackets.length > 0 ? params.stoneBrackets : DEFAULT_STONE_BRACKETS;
    const projectWeight = typeof params.projectWeight === 'number' && Number.isFinite(params.projectWeight) ? params.projectWeight : 1.0;
    const stoneCap = typeof params.stoneWeightCap === 'number' && Number.isFinite(params.stoneWeightCap) ? params.stoneWeightCap : 1.25;
    const daoHeartBonusPct = Math.max(0, Number(params.daoHeartBonusPct || 0));
    const innerWorldQiBonusPct = Math.max(0, Number(params.innerWorldQiBonusPct || 0));
    const innerWorldStoneBonusPct = Math.max(0, Number(params.innerWorldStoneBonusPct || 0));
    const qiMultiplier = typeof params.qiMultiplier === 'number' && params.qiMultiplier > 0 ? params.qiMultiplier : 1.0;
    const elixirQiCap =
      typeof params.elixirQiCap === 'number' && Number.isFinite(params.elixirQiCap)
        ? Math.max(0, Math.round(params.elixirQiCap))
        : 250;

    const qiCur = findBracketAtMinute(elapsedMinutes, qiBrackets);
    const stCur = findBracketAtMinute(elapsedMinutes, stoneBrackets);
    const nextIdx = CHECKPOINTS_MIN.findIndex((cp) => elapsedSeconds < cp * 60);
    const nextMilestoneMin = nextIdx >= 0 ? CHECKPOINTS_MIN[nextIdx] : null;
    const nextMilestoneLabel = nextIdx >= 0 ? CHECKPOINT_LABELS[nextIdx] : null;
    const secondsToNextMilestone = nextMilestoneMin !== null ? nextMilestoneMin * 60 - elapsedSeconds : null;
    const nextQiBracket = nextMilestoneMin !== null ? findBracketAtMinute(nextMilestoneMin, qiBrackets) : null;

    const qiIntegral = evaluateBracketIntegral(elapsedMinutes, qiBrackets);
    const stoneIntegral = evaluateBracketIntegral(elapsedMinutes, stoneBrackets);

    // Exact parity with SQL internal.reconcile_toggl_blocks (post-bonus capped Meridian Elixir + Inner World passives)
    const normalQi = Math.round(
      projectWeight * BASE_QI_PER_MIN * qiIntegral * (1 + (daoHeartBonusPct + innerWorldQiBonusPct) / 100)
    );
    const elixirBonus =
      qiMultiplier > 1 ? Math.min(elixirQiCap, Math.round(normalQi * (qiMultiplier - 1))) : 0;
    const estimatedQi = normalQi + elixirBonus;
    const estimatedStones = Math.round(
      Math.min(projectWeight, stoneCap) *
        BASE_STONES_PER_MIN *
        stoneIntegral *
        (1 + innerWorldStoneBonusPct / 100)
    );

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

  function computeStitchedCarryover(lastStopped, newProjectName, nowMs, graceMinutes, contextRule, incomingRawStartMs) {
    if (!lastStopped || !lastStopped.stoppedAtMs || !lastStopped.totalSeconds) return 0;
    // Reject micro-blips (< 10s) from polluting stitched sessions
    if (lastStopped.totalSeconds < 10) return 0;
    // Reject same-timer reload or overlapping start timestamps (clock-skew & 3s debounce tolerant)
    if (typeof incomingRawStartMs === 'number' && Number.isFinite(incomingRawStartMs)) {
      const incomingElapsedMs = Math.max(0, nowMs - incomingRawStartMs);
      if (
        incomingElapsedMs >= 10_000 &&
        lastStopped.rawStartMs &&
        Math.abs(incomingRawStartMs - lastStopped.rawStartMs) < 5000
      ) {
        return 0;
      }
      if (incomingRawStartMs < lastStopped.stoppedAtMs - 4000) {
        return 0;
      }
    }
    const gapAnchorMs =
      typeof incomingRawStartMs === 'number' && Number.isFinite(incomingRawStartMs)
        ? incomingRawStartMs
        : nowMs;
    const gapMs = Math.max(0, gapAnchorMs - lastStopped.stoppedAtMs);
    const parsedGrace = graceMinutes === null || graceMinutes === undefined ? 7 : Number(graceMinutes);
    const maxGapMs = Math.max(0, Number.isFinite(parsedGrace) ? parsedGrace : 7) * 60000;
    if (gapMs > maxGapMs) return 0;
    if (contextRule === 'same_project') {
      const prevProj = normalizeProjectName(lastStopped.projectName);
      const nextProj = normalizeProjectName(newProjectName);
      if (prevProj && nextProj && prevProj !== nextProj) return 0;
      if (Boolean(prevProj) !== Boolean(nextProj)) return 0;
    }
    return Math.max(0, Math.floor(lastStopped.totalSeconds));
  }

  function computeGraceWindowState(lastStopped, nowMs, graceMinutes, qiBrackets) {
    const parsedGrace = graceMinutes === null || graceMinutes === undefined ? 7 : Number(graceMinutes);
    const totalGraceSeconds = Math.max(0, Math.floor((Number.isFinite(parsedGrace) ? parsedGrace : 7) * 60));
    if (
      !lastStopped ||
      !lastStopped.stoppedAtMs ||
      !lastStopped.totalSeconds ||
      lastStopped.totalSeconds < 10 ||
      totalGraceSeconds <= 0
    ) {
      return {
        active: false,
        remainingSeconds: 0,
        totalGraceSeconds,
        carryoverSeconds: 0,
        projectName: '',
        preservedQiMult: 1.0,
      };
    }
    const elapsedGapSec = Math.max(0, Math.floor((nowMs - lastStopped.stoppedAtMs) / 1000));
    const remainingSeconds = Math.max(0, totalGraceSeconds - elapsedGapSec);
    if (remainingSeconds <= 0) {
      return {
        active: false,
        remainingSeconds: 0,
        totalGraceSeconds,
        carryoverSeconds: 0,
        projectName: '',
        preservedQiMult: 1.0,
      };
    }
    const carryoverSeconds = Math.max(0, Math.floor(lastStopped.totalSeconds));
    const brackets = Array.isArray(qiBrackets) && qiBrackets.length > 0 ? qiBrackets : DEFAULT_QI_BRACKETS;
    const curBracket = findBracketAtMinute(carryoverSeconds / 60, brackets);
    return {
      active: true,
      remainingSeconds,
      totalGraceSeconds,
      carryoverSeconds,
      projectName: String(lastStopped.projectName || '').trim(),
      preservedQiMult: curBracket ? curBracket.mult : 1.0,
    };
  }

  function resolveEffectiveLastStopped(localLastStopped, hudConfig, nowMs, graceMinutes) {
    const parsedGrace = graceMinutes === null || graceMinutes === undefined ? 7 : Number(graceMinutes);
    const maxGapMs = Math.max(0, Number.isFinite(parsedGrace) ? parsedGrace : 7) * 60000;
    const localValid =
      localLastStopped &&
      typeof localLastStopped.stoppedAtMs === 'number' &&
      Number.isFinite(localLastStopped.stoppedAtMs) &&
      Number(localLastStopped.totalSeconds || 0) >= 10 &&
      nowMs - localLastStopped.stoppedAtMs <= maxGapMs;

    let srvStopped = null;
    if (hudConfig && hudConfig.latest_block_end_at && Number(hudConfig.latest_block_active_seconds || 0) >= 10) {
      const srvEndMs = Date.parse(hudConfig.latest_block_end_at);
      if (Number.isFinite(srvEndMs) && nowMs - srvEndMs >= 0 && nowMs - srvEndMs <= maxGapMs) {
        srvStopped = {
          stoppedAtMs: srvEndMs,
          totalSeconds: Math.floor(Number(hudConfig.latest_block_active_seconds)),
          carryoverSeconds: 0,
          rawStartMs: null,
          projectName: '',
          sessionKey: `srv-${srvEndMs}`,
        };
      }
    }

    if (localValid && srvStopped) {
      return localLastStopped.stoppedAtMs >= srvStopped.stoppedAtMs ? localLastStopped : srvStopped;
    }
    if (localValid) return localLastStopped;
    return srvStopped;
  }

  function classifyTimerControlLabel(rawLabel) {
    const text = String(rawLabel || '').trim();
    if (!text) return 'none';
    const norm = text.replace(/[_/:-]+/g, ' ').replace(/\s+/g, ' ').trim();
    // Reject mode switchers and unrelated words (e.g. "Stopwatch mode", "Manual mode", "Desktop")
    if (/\b(stopwatch|manual|mode|switch|desktop|split|delete|pin|favorite|continue|project|tag|billable)\b/i.test(norm)) {
      return 'none';
    }
    const hasStop = /\bstop\b/i.test(norm);
    const hasStart = /\b(start|play)\b/i.test(norm);
    if (hasStop && hasStart) return 'ambiguous';
    if (hasStop) return 'stop';
    if (hasStart) return 'start';
    return 'none';
  }

  function classifyTimerButtonColor(cssColor) {
    const m = String(cssColor || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return 'none';
    const alpha = m[4] === undefined ? 1 : Number(m[4]);
    if (!Number.isFinite(alpha) || alpha < 0.35) return 'none';
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    // Toggl running Stop button: coral / red (high R, noticeably lower G & B)
    if (r >= 165 && r - g >= 35 && r - b >= 50) return 'stop';
    // Toggl idle Start/Play button: purple / magenta (high B & R, lower G)
    if (b >= 120 && r >= 100 && b - g >= 20) return 'start';
    return 'none';
  }

  function resolveTopTimerRunningState(signals) {
    const s = signals || {};
    const hasIdle = Boolean(s.hasIdlePlaceholder);
    const hasRunningPh = Boolean(s.hasRunningPlaceholder);
    const topSec = typeof s.topBarSeconds === 'number' && Number.isFinite(s.topBarSeconds) ? s.topBarSeconds : 0;
    const titleSec = typeof s.titleSeconds === 'number' && Number.isFinite(s.titleSeconds) ? s.titleSeconds : null;
    const hasStop = Boolean(s.hasStopBtn);
    const hasStart = Boolean(s.hasStartBtn);
    const editing = Boolean(s.editing);

    // 1. Tab title actively carries live H:MM:SS (Toggl only puts HMS in document.title while a timer runs)
    if (titleSec !== null && !hasIdle) return true;
    // 2. Top timer bar displays non-zero duration without idle "What are you working on?" prompt
    if (topSec > 0 && !hasIdle) return true;
    // 3. First second (0:00:00) right after Start: "Add a description" / explicit Stop / active duration edit
    if (!hasIdle && (hasRunningPh || (hasStop && !hasStart) || editing)) return true;
    // 4. Unmistakably idle ("What are you working on?" or Start button at 0:00:00)
    if (hasIdle || (hasStart && !hasStop)) return false;
    return false;
  }

  function formatMmSs(totalSeconds) {
    const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  const api = {
    BASE_QI_PER_MIN,
    BASE_STONES_PER_MIN,
    DEFAULT_QI_BRACKETS,
    DEFAULT_STONE_BRACKETS,
    CHECKPOINTS_MIN,
    CHECKPOINT_LABELS,
    normalizeProjectName,
    evaluateBracketIntegral,
    findBracketAtMinute,
    formatHms,
    formatMmSs,
    resolveProjectMetaByName,
    resolveProjectWeightByName,
    computeHudProgress,
    computeStitchedCarryover,
    computeGraceWindowState,
    resolveEffectiveLastStopped,
    classifyTimerControlLabel,
    classifyTimerButtonColor,
    resolveTopTimerRunningState,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SeclusionHudMath = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
