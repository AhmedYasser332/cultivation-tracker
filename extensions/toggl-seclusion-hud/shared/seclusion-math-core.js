/* Core seclusion curve math, segment weighting, and offer resolution (MV3 + Node). */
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
      if (minsInBracket > 0) total += minsInBracket * b.mult;
    }
    return total;
  }

  function findBracketAtMinute(minute, brackets) {
    if (!Array.isArray(brackets) || brackets.length === 0) return null;
    for (let i = 0; i < brackets.length; i += 1) {
      const b = brackets[i];
      if (minute >= b.start_min && (b.end_min === null || minute < b.end_min)) return b;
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

  function formatMmSs(totalSeconds) {
    const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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

  const formatters = new Map();
  function localDate(ms, zone) {
    if (!Number.isFinite(ms)) return '';
    const tz = zone || 'Africa/Cairo';
    if (!formatters.has(tz)) {
      formatters.set(tz, new Intl.DateTimeFormat('sv-SE', {
        timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      }));
    }
    return formatters.get(tz).format(ms);
  }

  function graceForGap(config, stop, start) {
    if (config && typeof config === 'object') {
      const base = config.base_micro_break_grace_minutes ?? config.micro_break_grace_minutes ?? 7;
      const byDate = config.grace_by_date || {};
      return Math.max(
        base,
        byDate[localDate(stop, config.iana_timezone)] || 0,
        byDate[localDate(start, config.iana_timezone)] || 0
      );
    }
    return Math.max(0, Number.isFinite(Number(config ?? 7)) ? Number(config ?? 7) : 7);
  }

  function trimSegmentsToSeconds(segments, maxSeconds) {
    const cap = Math.max(0, Math.floor(Number(maxSeconds || 0)));
    if (cap <= 0 || !Array.isArray(segments) || segments.length === 0) return [];
    const out = [];
    let remaining = cap;
    for (let i = 0; i < segments.length && remaining > 0; i += 1) {
      const seg = segments[i];
      if (!seg) continue;
      const sec = Math.max(0, Math.floor(Number(seg.durationSeconds || 0)));
      if (sec <= 0) continue;
      const take = Math.min(sec, remaining);
      out.push({ durationSeconds: take, projectName: String(seg.projectName || '').trim() });
      remaining -= take;
    }
    return out;
  }

  function resolveCarryoverSegments(carryoverSeconds, sources, fallbackProjectName) {
    const cap = Math.max(0, Math.floor(Number(carryoverSeconds || 0)));
    if (cap <= 0) return [];
    if (Array.isArray(sources)) {
      for (let i = 0; i < sources.length; i += 1) {
        const list = sources[i];
        if (Array.isArray(list) && list.length > 0) {
          const trimmed = trimSegmentsToSeconds(list, cap);
          if (trimmed.length > 0) return trimmed;
        }
      }
    }
    return [{ durationSeconds: cap, projectName: String(fallbackProjectName || '').trim() }];
  }

  function buildStoppedSegments(priorSegments, priorCapSeconds, totalSeconds, liveProjectName) {
    const total = Math.max(0, Math.floor(Number(totalSeconds || 0)));
    const prior = trimSegmentsToSeconds(priorSegments, priorCapSeconds);
    const priorSum = prior.reduce((acc, s) => acc + s.durationSeconds, 0);
    const livePortion = Math.max(0, total - priorSum);
    const proj = String(liveProjectName || '').trim();
    if (livePortion > 0) return [...prior, { durationSeconds: livePortion, projectName: proj }];
    if (prior.length > 0) return prior;
    return total > 0 ? [{ durationSeconds: total, projectName: proj }] : [];
  }

  function areProjectsCompatible(prevProjectName, nextProjectName, contextRule) {
    if (contextRule !== 'same_project') return true;
    return normalizeProjectName(prevProjectName) === normalizeProjectName(nextProjectName);
  }

  function isTogglTimerPageUrl(url) {
    if (typeof url !== 'string' || !url) return false;
    try {
      const parsed = new URL(url);
      if (parsed.origin !== 'https://track.toggl.com') return false;
      const path = parsed.pathname.toLowerCase();
      if (/^\/(?:\d+\/)?(reports|insights|analytics|projects|clients|team|organization|settings|billing|profile)(\/|$)/.test(path)) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function computeEffectiveWeights(segments, liveSeconds, liveProjectWeight, stoneCap, config) {
    const safeCap = typeof stoneCap === 'number' && Number.isFinite(stoneCap) ? stoneCap : 1.25;
    const safeLiveWeight =
      typeof liveProjectWeight === 'number' && Number.isFinite(liveProjectWeight) ? liveProjectWeight : 1.0;
    const safeLiveSec = Math.max(0, Math.floor(Number(liveSeconds || 0)));

    let totalSeconds = 0;
    let qiWeightedSeconds = 0;
    let stoneWeightedSeconds = 0;

    if (Array.isArray(segments)) {
      for (let i = 0; i < segments.length; i += 1) {
        const seg = segments[i];
        if (!seg) continue;
        const sec = Math.max(0, Math.floor(Number(seg.durationSeconds || 0)));
        if (sec <= 0) continue;
        const segWeight =
          typeof seg.weight === 'number' && Number.isFinite(seg.weight)
            ? seg.weight
            : resolveProjectWeightByName(seg.projectName, config);
        if (segWeight <= 0) continue;
        totalSeconds += sec;
        qiWeightedSeconds += sec * segWeight;
        stoneWeightedSeconds += sec * Math.min(segWeight, safeCap);
      }
    }

    if (safeLiveSec > 0 && safeLiveWeight > 0) {
      totalSeconds += safeLiveSec;
      qiWeightedSeconds += safeLiveSec * safeLiveWeight;
      stoneWeightedSeconds += safeLiveSec * Math.min(safeLiveWeight, safeCap);
    }

    if (totalSeconds <= 0) {
      return {
        totalSeconds: 0,
        avgQiWeight: safeLiveWeight,
        avgStoneWeight: Math.min(safeLiveWeight, safeCap),
      };
    }

    return {
      totalSeconds,
      avgQiWeight: qiWeightedSeconds / totalSeconds,
      avgStoneWeight: stoneWeightedSeconds / totalSeconds,
    };
  }

  function computeHudProgress(params) {
    const elapsedSeconds = Math.max(0, Math.floor(params.elapsedSeconds || 0));
    const elapsedMinutes = elapsedSeconds / 60;
    const qiBrackets = Array.isArray(params.qiBrackets) && params.qiBrackets.length > 0 ? params.qiBrackets : DEFAULT_QI_BRACKETS;
    const stoneBrackets = Array.isArray(params.stoneBrackets) && params.stoneBrackets.length > 0 ? params.stoneBrackets : DEFAULT_STONE_BRACKETS;
    const projectWeight = typeof params.projectWeight === 'number' && Number.isFinite(params.projectWeight) ? params.projectWeight : 1.0;
    const stoneCap = typeof params.stoneWeightCap === 'number' && Number.isFinite(params.stoneWeightCap) ? params.stoneWeightCap : 1.25;
    const hasSegments = Array.isArray(params.segments) && params.segments.length > 0;
    const liveSeconds =
      typeof params.liveSeconds === 'number' && Number.isFinite(params.liveSeconds)
        ? Math.max(0, Math.floor(params.liveSeconds))
        : hasSegments
          ? Math.max(
              0,
              elapsedSeconds -
                params.segments.reduce((acc, seg) => acc + Math.max(0, Math.floor(Number((seg && seg.durationSeconds) || 0))), 0)
            )
          : elapsedSeconds;
    const effectiveWeights = hasSegments
      ? computeEffectiveWeights(params.segments, liveSeconds, projectWeight, stoneCap, params.config)
      : { avgQiWeight: projectWeight, avgStoneWeight: Math.min(projectWeight, stoneCap) };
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

    const normalQi = Math.round(
      effectiveWeights.avgQiWeight * BASE_QI_PER_MIN * qiIntegral * (1 + (daoHeartBonusPct + innerWorldQiBonusPct) / 100)
    );
    const elixirBonus = qiMultiplier > 1 ? Math.min(elixirQiCap, Math.round(normalQi * (qiMultiplier - 1))) : 0;
    const session = params.sessionOffer === undefined ? params.session_offer : params.sessionOffer;
    const timed = params.timedOffer ?? params.timed_offer;
    const start = params.startAtMs ?? (params.endAtMs ?? NaN) - elapsedSeconds * 1000;
    const end = params.endAtMs ?? start + elapsedSeconds * 1000;
    const nowRef = Number.isFinite(end) ? end : Date.now();
    const running = elapsedSeconds > 0 || (Number.isFinite(params.startAtMs) && Number.isFinite(params.endAtMs));
    const secondsUntilMin15 = Math.max(0, 900 - elapsedSeconds);

    let sessionStatus = 'none';
    let sessionExtra = 0;
    let projectedSessionExtra = 0;
    if (session && session.charges > 0) {
      const offerStart = Date.parse(session.starts_at);
      const offerEnd = session.ends_at === null ? null : Date.parse(session.ends_at);
      const rawProjected = Math.min(session.cap, Math.round(normalQi * (session.mult_milli - 1000) / 1000));
      if (!running) {
        if (offerEnd !== null && nowRef >= offerEnd) sessionStatus = 'expired';
        else if (nowRef < offerStart) sessionStatus = 'scheduled';
        else sessionStatus = 'ready';
      } else {
        const matchTs = session.match_by === 'start_at' ? start : end;
        if (offerEnd !== null && start >= offerEnd) sessionStatus = 'expired';
        else if (matchTs < offerStart) sessionStatus = 'armed_for_next';
        else if (elapsedSeconds < 900) {
          sessionStatus = 'waiting_15m';
          projectedSessionExtra = rawProjected;
        } else {
          sessionStatus = 'active';
          sessionExtra = rawProjected;
          projectedSessionExtra = rawProjected;
        }
      }
    } else if (session === undefined && elixirBonus > 0) {
      sessionStatus = elapsedSeconds >= 900 ? 'active' : 'waiting_15m';
      sessionExtra = elapsedSeconds >= 900 ? elixirBonus : 0;
      projectedSessionExtra = elixirBonus;
    }

    let timedStatus = 'none';
    let timedExtra = 0;
    let projectedTimedExtra = 0;
    if (timed && timed.remainingQi > 0) {
      const offerStart = Date.parse(timed.starts_at);
      const offerEnd = Date.parse(timed.ends_at);
      const rawProjected = Math.min(timed.remainingQi, Math.round(normalQi * timed.bp / 10000));
      if (!running) {
        if (nowRef >= offerEnd) timedStatus = 'expired';
        else if (nowRef < offerStart) timedStatus = 'scheduled';
        else timedStatus = 'ready';
      } else if (start >= offerEnd) timedStatus = 'expired';
      else if (start < offerStart) timedStatus = 'armed_for_next';
      else if (elapsedSeconds < 900) {
        timedStatus = 'waiting_15m';
        projectedTimedExtra = rawProjected;
      } else {
        timedStatus = 'active';
        timedExtra = rawProjected;
        projectedTimedExtra = rawProjected;
      }
    }

    const estimatedQi = normalQi + sessionExtra + timedExtra;
    const stones = Math.round(effectiveWeights.avgStoneWeight * BASE_STONES_PER_MIN * stoneIntegral);
    const estimatedStones = Math.round(stones * (100 + innerWorldStoneBonusPct) / 100);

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
      normalQi,
      sessionExtra,
      timedExtra,
      projectedSessionExtra,
      projectedTimedExtra,
      sessionStatus,
      timedStatus,
      secondsUntilMin15,
      estimatedQi,
      estimatedStones,
    };
  }

  function shouldPinOfferForSession(offer, blockStartMs, kind) {
    if (!offer || !Number.isFinite(blockStartMs)) return false;
    const startMs = Date.parse(offer.starts_at);
    const endMs = offer.ends_at === null || offer.ends_at === undefined ? null : Date.parse(offer.ends_at);
    if (!Number.isFinite(startMs)) return false;
    if (kind === 'session') {
      if (!(Number(offer.charges || 0) > 0)) return false;
      const startOk = offer.match_by === 'end_at' ? true : startMs <= blockStartMs;
      const endOk = endMs === null || blockStartMs < endMs;
      return startOk && endOk;
    }
    if (kind === 'timed') {
      if (!(Number(offer.remainingQi || 0) > 0) || endMs === null || !Number.isFinite(endMs)) return false;
      return startMs <= blockStartMs && blockStartMs < endMs;
    }
    return false;
  }

  function resolveSessionBuffOffers(cfg, activeTimer, running) {
    const safeCfg = cfg || {};
    const liveSession = safeCfg.session_offer || null;
    const liveTimed = safeCfg.timed_offer || null;
    if (!running || !activeTimer) {
      return { sessionOffer: liveSession, timedOffer: liveTimed };
    }
    return {
      sessionOffer: activeTimer.pinnedSessionOffer || liveSession,
      timedOffer: activeTimer.pinnedTimedOffer || liveTimed,
    };
  }

  const coreApi = {
    BASE_QI_PER_MIN,
    BASE_STONES_PER_MIN,
    DEFAULT_QI_BRACKETS,
    DEFAULT_STONE_BRACKETS,
    CHECKPOINTS_MIN,
    CHECKPOINT_LABELS,
    normalizeProjectName,
    trimSegmentsToSeconds,
    resolveCarryoverSegments,
    buildStoppedSegments,
    areProjectsCompatible,
    isTogglTimerPageUrl,
    computeEffectiveWeights,
    evaluateBracketIntegral,
    findBracketAtMinute,
    formatHms,
    formatMmSs,
    resolveProjectMetaByName,
    resolveProjectWeightByName,
    computeHudProgress,
    graceForGap,
    localDate,
    shouldPinOfferForSession,
    resolveSessionBuffOffers,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = coreApi;
  if (root) root.SeclusionHudCore = coreApi;
})(typeof globalThis !== 'undefined' ? globalThis : self);
