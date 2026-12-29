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

  // Accept scalar configurations from older installs and cached snapshots.
  function graceForGap(config, stop, start) {
    if (config && typeof config === 'object') {
      const base = config.base_micro_break_grace_minutes ?? config.micro_break_grace_minutes ?? 7;
      const byDate = config.grace_by_date || {};
      return Math.max(base, byDate[localDate(stop, config.iana_timezone)] || 0,
        byDate[localDate(start, config.iana_timezone)] || 0);
    }
    return Math.max(0, Number.isFinite(Number(config ?? 7)) ? Number(config ?? 7) : 7);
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
        if (offerEnd !== null && start >= offerEnd) {
          sessionStatus = 'expired';
        } else if (matchTs < offerStart) {
          sessionStatus = 'armed_for_next';
        } else if (elapsedSeconds < 900) {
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
      } else if (start >= offerEnd) {
        timedStatus = 'expired';
      } else if (start < offerStart) {
        timedStatus = 'armed_for_next';
      } else if (elapsedSeconds < 900) {
        timedStatus = 'waiting_15m';
        projectedTimedExtra = rawProjected;
      } else {
        timedStatus = 'active';
        timedExtra = rawProjected;
        projectedTimedExtra = rawProjected;
      }
    }

    const estimatedQi = normalQi + sessionExtra + timedExtra;
    const stones = Math.round(Math.min(projectWeight, stoneCap) * BASE_STONES_PER_MIN * stoneIntegral);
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
    const pinnedSession = activeTimer.pinnedSessionOffer || null;
    const pinnedTimed = activeTimer.pinnedTimedOffer || null;
    return {
      sessionOffer: pinnedSession || liveSession,
      timedOffer: pinnedTimed || liveTimed,
    };
  }

  function formatShortRemTime(endsAtIso, nowMs) {
    const endMs = Date.parse(endsAtIso);
    if (!Number.isFinite(endMs)) return '';
    const sec = Math.max(0, Math.floor((endMs - nowMs) / 1000));
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    if (hrs > 0) return `${hrs}س ${mins}د`;
    if (mins > 0) return `${mins}د`;
    return `${sec}ث`;
  }

  function summarizeHudBuffs(params) {
    const p = params || {};
    const cfg = p.cfg || {};
    const prog = p.prog || {};
    const running = Boolean(p.running);
    const nowMs = typeof p.nowMs === 'number' && Number.isFinite(p.nowMs) ? p.nowMs : Date.now();
    const session = p.sessionOffer !== undefined ? p.sessionOffer : (cfg.session_offer || null);
    const timed = p.timedOffer !== undefined ? p.timedOffer : (cfg.timed_offer || null);
    const cards = [];
    const pillSegments = [];
    const compactSegments = [];
    const tooltipLines = [];
    let tone = 'muted';

    const sStatus = prog.sessionStatus || 'none';
    if (session && session.charges > 0 && sStatus !== 'none' && sStatus !== 'expired') {
      const title = String(session.title || 'إكسير صفاء المسارات').trim();
      const multStr = `×${(Number(session.mult_milli || 1250) / 1000).toFixed(2)}`;
      const capStr = `+${Math.round(Number(session.cap || 0))} Qi`;
      const chargesStr = Number(session.originalCharges || session.charges) > 1
        ? ` (${session.charges}/${session.originalCharges || session.charges})`
        : '';

      if (sStatus === 'active') {
        const hitCap = prog.sessionExtra >= Number(session.cap || 0);
        const extraStr = `+${prog.sessionExtra} Qi${hitCap ? ' (السقف)' : ''}`;
        pillSegments.push({ text: `${title} `, ltr: `${multStr} · ${extraStr}` });
        compactSegments.push({ text: 'إكسير ', ltr: `${multStr} ${extraStr}` });
        tooltipLines.push(`${title}${chargesStr}: مضاعف ${multStr} (سقف ${capStr}) — يضيف الآن ${extraStr}`);
        cards.push({
          title: `${title}${chargesStr}`,
          badge: `${multStr} · مفعّل`,
          detail: `يضيف الآن ${extraStr} (سقف ${capStr})`,
          tone: 'active',
        });
        tone = 'active';
      } else if (sStatus === 'waiting_15m') {
        const rem15 = formatMmSs(prog.secondsUntilMin15 || 0);
        pillSegments.push({ text: `${title} `, ltr: multStr, tail: ` · يتفعّل عند 15د (باقي `, tailLtr: rem15, end: ')' });
        compactSegments.push({ text: 'إكسير ', ltr: `${multStr} (${rem15})` });
        tooltipLines.push(`${title}${chargesStr}: مضاعف ${multStr} (سقف ${capStr}) — يتفعّل تلقائياً عند بلوغ 15 دقيقة (متبقي ${rem15})`);
        cards.push({
          title: `${title}${chargesStr}`,
          badge: `${multStr} · عند 15د`,
          detail: `متبقي ${rem15} للتفعيل (سقف ${capStr})`,
          tone: 'waiting',
        });
        if (tone !== 'active') tone = 'waiting';
      } else if (sStatus === 'armed_for_next') {
        pillSegments.push({ text: `${title} `, ltr: multStr, tail: ' · محفوظ للجلسة القادمة' });
        compactSegments.push({ text: 'للجلسة القادمة ', ltr: multStr });
        tooltipLines.push(`${title}${chargesStr}: فُعّل بعد بداية الجلسة الحالية، محفوظ للجلسة القادمة (سقف ${capStr})`);
        cards.push({
          title: `${title}${chargesStr}`,
          badge: `${multStr} · للقادمة`,
          detail: `فُعّل بعد بدء الجلسة الحالية — محفوظ للجلسة القادمة (سقف ${capStr})`,
          tone: 'ready',
        });
        if (tone === 'muted') tone = 'ready';
      } else if (sStatus === 'scheduled') {
        if (session.window === 'dawn') {
          pillSegments.push({ text: `${title} `, ltr: multStr, tail: ' · مجدول للفجر ', tailLtr: '04:00–08:00' });
          compactSegments.push({ text: 'فجر ', ltr: multStr });
          tooltipLines.push(`${title}${chargesStr}: مجدول لخلوة الفجر 04:00–08:00 (سقف ${capStr})`);
          cards.push({
            title: `${title}${chargesStr}`,
            badge: `${multStr} · مجدول`,
            detail: `يبدأ تفعيله في نافذة الفجر 04:00–08:00 (سقف ${capStr})`,
            tone: 'waiting',
          });
          if (tone === 'muted') tone = 'waiting';
        } else {
          pillSegments.push({ text: `${title} `, ltr: multStr, tail: ' · جاهز للجلسة القادمة (سقف ', tailLtr: capStr, end: ')' });
          compactSegments.push({ text: 'جاهز ', ltr: multStr });
          tooltipLines.push(`${title}${chargesStr}: مضاعف ${multStr} جاهز لأول جلسة تبدأها (15د فأكثر، سقف ${capStr})`);
          cards.push({
            title: `${title}${chargesStr}`,
            badge: `${multStr} · جاهز`,
            detail: `جاهز للجلسة القادمة (15د فأكثر · سقف ${capStr})`,
            tone: 'ready',
          });
          if (tone === 'muted') tone = 'ready';
        }
      } else if (sStatus === 'ready') {
        pillSegments.push({ text: `${title} `, ltr: multStr, tail: ' · جاهز للجلسة القادمة (سقف ', tailLtr: capStr, end: ')' });
        compactSegments.push({ text: 'جاهز ', ltr: multStr });
        tooltipLines.push(`${title}${chargesStr}: مضاعف ${multStr} جاهز لأول جلسة تبدأها (15د فأكثر، سقف ${capStr})`);
        cards.push({
          title: `${title}${chargesStr}`,
          badge: `${multStr} · جاهز`,
          detail: `جاهز للجلسة القادمة (15د فأكثر · سقف ${capStr})`,
          tone: 'ready',
        });
        if (tone === 'muted') tone = 'ready';
      }
    }

    const tStatus = prog.timedStatus || 'none';
    if (timed && timed.remainingQi > 0 && tStatus !== 'none' && tStatus !== 'expired') {
      const title = String(timed.title || 'كبسولة التركيز العميق').trim();
      const pctStr = `+${Math.round(Number(timed.bp || 0) / 100)}%`;
      const remQiStr = `${Math.round(Number(timed.remainingQi || 0))} Qi`;
      const remTime = formatShortRemTime(timed.ends_at, nowMs);

      if (tStatus === 'active') {
        const extraStr = `+${prog.timedExtra} Qi`;
        pillSegments.push({ text: `${title} `, ltr: `${pctStr} · ${extraStr}` });
        compactSegments.push({ text: 'تركيز ', ltr: `${pctStr} ${extraStr}` });
        tooltipLines.push(`${title}: ${pctStr} (متبقي ${remQiStr}${remTime ? ` · ${remTime}` : ''}) — يضيف الآن ${extraStr}`);
        cards.push({
          title,
          badge: `${pctStr} · مفعّل`,
          detail: `يضيف الآن ${extraStr} · متبقي ${remQiStr}${remTime ? ` (${remTime})` : ''}`,
          tone: 'active',
        });
        tone = 'active';
      } else if (tStatus === 'waiting_15m') {
        const rem15 = formatMmSs(prog.secondsUntilMin15 || 0);
        pillSegments.push({ text: `${title} `, ltr: pctStr, tail: ' · عند 15د (باقي ', tailLtr: rem15, end: ')' });
        compactSegments.push({ text: 'تركيز ', ltr: `${pctStr} (${rem15})` });
        tooltipLines.push(`${title}: ${pctStr} — يتفعّل عند 15د (متبقي ${remQiStr}${remTime ? ` · ${remTime}` : ''})`);
        cards.push({
          title,
          badge: `${pctStr} · عند 15د`,
          detail: `متبقي ${rem15} للتفعيل · متبقي ${remQiStr}${remTime ? ` (${remTime})` : ''}`,
          tone: 'waiting',
        });
        if (tone !== 'active') tone = 'waiting';
      } else if (tStatus === 'armed_for_next') {
        pillSegments.push({ text: `${title} `, ltr: pctStr, tail: ' · للجلسة القادمة' });
        compactSegments.push({ text: 'تركيز ', ltr: pctStr });
        tooltipLines.push(`${title}: فُعّل بعد بدء الجلسة الحالية — يعمل على الجلسات القادمة (${remTime || ''})`);
        cards.push({
          title,
          badge: `${pctStr} · للقادمة`,
          detail: `يعمل على الجلسات القادمة · متبقي ${remQiStr}${remTime ? ` (${remTime})` : ''}`,
          tone: 'ready',
        });
        if (tone === 'muted') tone = 'ready';
      } else if (tStatus === 'ready' || tStatus === 'scheduled') {
        pillSegments.push({ text: `${title} `, ltr: pctStr, tail: ` · باقي ${remTime || ''} (سقف `, tailLtr: remQiStr, end: ')' });
        compactSegments.push({ text: 'تركيز ', ltr: `${pctStr}` });
        tooltipLines.push(`${title}: ${pctStr} جاهز لخلواتك القادمة — متبقي ${remQiStr}${remTime ? ` خلال ${remTime}` : ''}`);
        cards.push({
          title,
          badge: `${pctStr} · مفعّل`,
          detail: `متبقي ${remQiStr}${remTime ? ` خلال ${remTime}` : ''}`,
          tone: 'ready',
        });
        if (tone === 'muted') tone = 'ready';
      }
    }

    if (cfg.extended_sandglass_active) {
      const gMin = Number(cfg.micro_break_grace_minutes || 15);
      cards.push({
        title: 'ساعة الرمل الممدودة',
        badge: `${gMin}د راحة`,
        detail: `سماح الاستراحة بين الجلسات ممدّد إلى ${gMin} دقيقة اليوم`,
        tone: 'ready',
      });
    }

    const totalBonus = (prog.sessionExtra || 0) + (prog.timedExtra || 0);
    const qiTooltip = running && totalBonus > 0
      ? `تفصيل التشي: ${prog.normalQi || 0} أساسي + ${totalBonus} من التعزيزات = ${prog.estimatedQi || 0} Qi`
      : running
        ? `تشي الخلوة التقديري: +${prog.estimatedQi || 0} Qi`
        : '';

    return {
      hasPill: pillSegments.length > 0,
      hasCards: cards.length > 0,
      pillSegments,
      compactSegments,
      tooltip: tooltipLines.join('\n'),
      tone,
      qiTooltip,
      cards,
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
    const parsedGrace = graceForGap(graceMinutes, lastStopped.stoppedAtMs, gapAnchorMs);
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
    const parsedGrace = graceForGap(graceMinutes, lastStopped?.stoppedAtMs, nowMs);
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

  function resolveEffectiveLastStopped(localLastStopped, hudConfig, nowMs, graceMinutes, domClearedAtMs) {
    const parsedGrace = graceForGap(graceMinutes, localLastStopped?.stoppedAtMs, nowMs);
    const maxGapMs = Math.max(0, Number.isFinite(parsedGrace) ? parsedGrace : 7) * 60000;
    const localValid =
      localLastStopped &&
      typeof localLastStopped.stoppedAtMs === 'number' &&
      Number.isFinite(localLastStopped.stoppedAtMs) &&
      Number(localLastStopped.totalSeconds || 0) >= 10 &&
      nowMs - localLastStopped.stoppedAtMs <= maxGapMs;

    // Never let a stale cached server block override an explicit DOM-derived state or resurrect a deleted entry
    const isDomAuthoritativeLocal = Boolean(
      localValid && String(localLastStopped.sessionKey || '').startsWith('dom-')
    );
    const clearedCutoff = typeof domClearedAtMs === 'number' && Number.isFinite(domClearedAtMs) ? domClearedAtMs : 0;

    let srvStopped = null;
    if (
      !isDomAuthoritativeLocal &&
      hudConfig &&
      hudConfig.latest_block_end_at &&
      Number(hudConfig.latest_block_active_seconds || 0) >= 10
    ) {
      const srvEndMs = Date.parse(hudConfig.latest_block_end_at);
      const suppressedByDomClear = clearedCutoff > 0 && srvEndMs <= clearedCutoff + 60_000;
      if (Number.isFinite(srvEndMs) && !suppressedByDomClear && nowMs - srvEndMs >= 0 && nowMs - srvEndMs <= graceForGap(graceMinutes, srvEndMs, nowMs) * 60000) {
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

  // Digit lookarounds instead of \b so adjacent React blocks ("Free Coding1:01:05(10:10 AM - 11:11 AM)") still parse!
  const ENTRY_RANGE_RE =
    /(?<!\d)(\d{1,2}):([0-5]\d):([0-5]\d)\s*\(\s*(\d{1,2}):([0-5]\d)(?:\s*(AM|PM))?\s*[-–—]\s*(\d{1,2}):([0-5]\d)(?:\s*(AM|PM))?\s*\)/i;
  const TIME_RANGE_ONLY_RE =
    /(?<!\d)(\d{1,2}):([0-5]\d)(?:\s*(AM|PM))?\s*[-–—]\s*(\d{1,2}):([0-5]\d)(?:\s*(AM|PM))?(?!\d)/i;

  function toDayTimeMs(hourRaw, minRaw, ampmRaw, refDateMs) {
    let hour = Number(hourRaw);
    const min = Number(minRaw);
    if (!Number.isFinite(hour) || !Number.isFinite(min) || min < 0 || min > 59) return null;
    const ampm = ampmRaw ? String(ampmRaw).toUpperCase() : '';
    if (ampm === 'AM') {
      if (hour < 1 || hour > 12) return null;
      hour = hour === 12 ? 0 : hour;
    } else if (ampm === 'PM') {
      if (hour < 1 || hour > 12) return null;
      hour = hour === 12 ? 12 : hour + 12;
    } else if (hour < 0 || hour > 23) {
      return null;
    }
    const d = new Date(refDateMs);
    d.setHours(hour, min, 0, 0);
    return d.getTime();
  }

  function parseTogglTimeRangeText(text, refDateMs, fallbackDurationSeconds) {
    const raw = String(text || '');
    const m = ENTRY_RANGE_RE.exec(raw);
    if (m) {
      const durationSeconds = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
      let startMs = toDayTimeMs(m[4], m[5], m[6], refDateMs);
      let endMs = toDayTimeMs(m[7], m[8], m[9], refDateMs);
      if (startMs === null || endMs === null) return null;
      if (endMs < startMs) {
        // Crossed midnight (e.g. 11:30 PM - 12:15 AM)
        if (startMs > refDateMs + 120_000) startMs -= 86_400_000;
        else endMs += 86_400_000;
      }
      return { durationSeconds, startMs, endMs };
    }
    const r = TIME_RANGE_ONLY_RE.exec(raw);
    if (r && typeof fallbackDurationSeconds === 'number' && Number.isFinite(fallbackDurationSeconds)) {
      let startMs = toDayTimeMs(r[1], r[2], r[3], refDateMs);
      let endMs = toDayTimeMs(r[4], r[5], r[6], refDateMs);
      if (startMs === null || endMs === null) return null;
      if (endMs < startMs) {
        if (startMs > refDateMs + 120_000) startMs -= 86_400_000;
        else endMs += 86_400_000;
      }
      return { durationSeconds: Math.max(0, Math.floor(fallbackDurationSeconds)), startMs, endMs };
    }
    return null;
  }

  function buildLatestStitchedBlockFromEntries(entries, graceMinutes, contextRule, excludeRunning) {
    if (!Array.isArray(entries) || entries.length === 0) return null;

    const dedup = new Map();
    for (const entry of entries) {
      if (!entry || !Number.isFinite(entry.startMs) || !Number.isFinite(entry.endMs)) continue;
      const dur = Math.max(0, Math.floor(Number(entry.durationSeconds || 0)));
      if (dur < 10) continue;

      // Exclude currently-running entry block so it never stitches onto itself
      if (excludeRunning && typeof excludeRunning.runningStartMs === 'number') {
        const startNear = Math.abs(entry.startMs - excludeRunning.runningStartMs) <= 95_000;
        const durNear =
          typeof excludeRunning.rawElapsedSeconds === 'number' &&
          Math.abs(dur - excludeRunning.rawElapsedSeconds) <= 20;
        const endNearNow =
          typeof excludeRunning.nowMs === 'number' &&
          Math.abs(entry.endMs - excludeRunning.nowMs) <= 95_000;
        if ((startNear && durNear) || (endNearNow && durNear) || Boolean(entry.isRunningVisual)) {
          continue;
        }
      }

      const key = `${entry.startMs}:${entry.endMs}:${dur}`;
      const existing = dedup.get(key);
      if (!existing || (!existing.projectName && entry.projectName)) {
        dedup.set(key, {
          startMs: entry.startMs,
          endMs: entry.endMs,
          durationSeconds: dur,
          projectName: String(entry.projectName || '').trim(),
        });
      }
    }

    const sorted = Array.from(dedup.values()).sort((a, b) => a.endMs - b.endMs || a.startMs - b.startMs);
    if (sorted.length === 0) return null;

    // Walk backward from the latest completed entry, stitching contiguous micro-break entries
    const latest = sorted[sorted.length - 1];
    let chainStartMs = latest.startMs;
    const chainEndMs = latest.endMs;
    let totalSeconds = latest.durationSeconds;
    let chainProject = latest.projectName;
    let entryCount = 1;

    for (let i = sorted.length - 2; i >= 0; i -= 1) {
      const prev = sorted[i];
      const gapMs = Math.max(0, chainStartMs - prev.endMs);
      if (gapMs > graceForGap(graceMinutes, prev.endMs, chainStartMs) * 60000) break;
      if (contextRule === 'same_project') {
        const curNorm = normalizeProjectName(chainProject);
        const prevNorm = normalizeProjectName(prev.projectName);
        if (curNorm && prevNorm && curNorm !== prevNorm) break;
        if (!chainProject && prev.projectName) chainProject = prev.projectName;
      }
      chainStartMs = Math.min(chainStartMs, prev.startMs);
      totalSeconds += prev.durationSeconds;
      entryCount += 1;
    }

    return {
      startMs: chainStartMs,
      endMs: chainEndMs,
      totalSeconds,
      projectName: chainProject,
      entryCount,
    };
  }

  function reconcileStoppedWithDomBlock(params) {
    const p = params || {};
    const local = p.localLastStopped || null;
    const domScanned = Boolean(p.domScanned);
    const domBlock = p.domLatestBlock || null;
    const nowMs = typeof p.nowMs === 'number' && Number.isFinite(p.nowMs) ? p.nowMs : Date.now();
    const parsedGrace = graceForGap(p.graceMinutes, domBlock?.endMs, nowMs);
    const maxGapMs = Math.max(0, Number.isFinite(parsedGrace) ? parsedGrace : 7) * 60000;
    const settleMs = typeof p.settleBufferMs === 'number' && Number.isFinite(p.settleBufferMs) ? p.settleBufferMs : 3500;

    if (!domScanned) {
      return { action: 'keep', lastStopped: local };
    }

    const localIsSettling =
      Boolean(local && typeof local.stoppedAtMs === 'number') &&
      nowMs - local.stoppedAtMs >= 0 &&
      nowMs - local.stoppedAtMs < settleMs;

    if (!domBlock || Number(domBlock.totalSeconds || 0) < 10) {
      if (localIsSettling) {
        return { action: 'keep', lastStopped: local };
      }
      return { action: local ? 'clear' : 'keep', lastStopped: null };
    }

    // While a brand-new stop (< 3.5s) hasn't painted onto the calendar yet, don't overwrite it with an older entry
    if (localIsSettling && local.stoppedAtMs - domBlock.endMs > 95_000) {
      return { action: 'keep', lastStopped: local };
    }

    // Same stop minute (within Toggl's 1-minute display rounding) -> preserve exact second-level stoppedAtMs, adapt duration/project
    if (local && typeof local.stoppedAtMs === 'number') {
      const localMinFloor = Math.floor(local.stoppedAtMs / 60_000) * 60_000;
      const localSecInMin = Math.floor((local.stoppedAtMs - localMinFloor) / 1000);
      const sameStopMinute =
        domBlock.endMs === localMinFloor ||
        (domBlock.endMs === localMinFloor + 60_000 && localSecInMin >= 25);
      if (sameStopMinute) {
        const nextStopped = {
          ...local,
          totalSeconds: domBlock.totalSeconds,
          projectName: domBlock.projectName || local.projectName || '',
        };
        const changed =
          nextStopped.totalSeconds !== local.totalSeconds ||
          nextStopped.projectName !== (local.projectName || '');
        return { action: changed ? 'update' : 'keep', lastStopped: nextStopped };
      }
    }

    // End time shifted (user edited entry time, deleted newest entry, or manually added a recent entry)
    const gapFromNowMs = Math.max(0, nowMs - domBlock.endMs);
    if (gapFromNowMs <= maxGapMs) {
      const nextStopped = {
        stoppedAtMs: domBlock.endMs,
        totalSeconds: domBlock.totalSeconds,
        carryoverSeconds: 0,
        rawStartMs: domBlock.startMs,
        projectName: domBlock.projectName || '',
        sessionKey: `dom-${domBlock.startMs}`,
      };
      const sameAsLocal =
        Boolean(local) &&
        local.stoppedAtMs === nextStopped.stoppedAtMs &&
        local.totalSeconds === nextStopped.totalSeconds &&
        (local.projectName || '') === nextStopped.projectName;
      return { action: sameAsLocal ? 'keep' : 'update', lastStopped: nextStopped };
    }

    // Latest DOM entry is outside the grace window -> clear stale countdown!
    return { action: local ? 'clear' : 'keep', lastStopped: null };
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
    computeHudProgress, graceForGap, localDate,
    shouldPinOfferForSession,
    resolveSessionBuffOffers,
    summarizeHudBuffs,
    computeStitchedCarryover,
    computeGraceWindowState,
    resolveEffectiveLastStopped,
    classifyTimerControlLabel,
    classifyTimerButtonColor,
    resolveTopTimerRunningState,
    parseTogglTimeRangeText,
    buildLatestStitchedBlockFromEntries,
    reconcileStoppedWithDomBlock,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SeclusionHudMath = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
