/* Session stitching, grace window, overlap resolution, and Toggl DOM classifiers (MV3 + Node). */
(function (root) {
  const CORE =
    (typeof module !== 'undefined' && module.exports && typeof require === 'function'
      ? require('./seclusion-math-core.js')
      : null) || (root && root.SeclusionHudCore);

  function computeStitchedCarryover(lastStopped, newProjectName, nowMs, graceMinutes, contextRule, incomingRawStartMs) {
    if (!lastStopped || !lastStopped.stoppedAtMs || !lastStopped.totalSeconds) return 0;
    if (lastStopped.totalSeconds < 10) return 0;
    if (typeof incomingRawStartMs === 'number' && Number.isFinite(incomingRawStartMs)) {
      const incomingElapsedMs = Math.max(0, nowMs - incomingRawStartMs);
      if (
        incomingElapsedMs >= 10_000 &&
        lastStopped.rawStartMs &&
        Math.abs(incomingRawStartMs - lastStopped.rawStartMs) < 5000
      ) {
        return 0;
      }
      if (incomingRawStartMs < lastStopped.stoppedAtMs - 4000) return 0;
    }
    const gapAnchorMs =
      typeof incomingRawStartMs === 'number' && Number.isFinite(incomingRawStartMs) ? incomingRawStartMs : nowMs;
    const gapMs = Math.max(0, gapAnchorMs - lastStopped.stoppedAtMs);
    const parsedGrace = CORE.graceForGap(graceMinutes, lastStopped.stoppedAtMs, gapAnchorMs);
    const maxGapMs = Math.max(0, Number.isFinite(parsedGrace) ? parsedGrace : 7) * 60000;
    if (gapMs > maxGapMs) return 0;
    if (!lastStopped.projectUnknown && !CORE.areProjectsCompatible(lastStopped.projectName, newProjectName, contextRule)) {
      return 0;
    }
    return Math.max(0, Math.floor(lastStopped.totalSeconds));
  }

  function computeGraceWindowState(lastStopped, nowMs, graceMinutes, qiBrackets) {
    const parsedGrace = CORE.graceForGap(graceMinutes, lastStopped?.stoppedAtMs, nowMs);
    const totalGraceSeconds = Math.max(0, Math.floor((Number.isFinite(parsedGrace) ? parsedGrace : 7) * 60));
    const empty = {
      active: false,
      remainingSeconds: 0,
      totalGraceSeconds,
      carryoverSeconds: 0,
      projectName: '',
      preservedQiMult: 1.0,
    };
    if (!lastStopped || !lastStopped.stoppedAtMs || !lastStopped.totalSeconds || lastStopped.totalSeconds < 10 || totalGraceSeconds <= 0) {
      return empty;
    }
    const elapsedGapSec = Math.max(0, Math.floor((nowMs - lastStopped.stoppedAtMs) / 1000));
    const remainingSeconds = Math.max(0, totalGraceSeconds - elapsedGapSec);
    if (remainingSeconds <= 0) return empty;

    const carryoverSeconds = Math.max(0, Math.floor(lastStopped.totalSeconds));
    const brackets = Array.isArray(qiBrackets) && qiBrackets.length > 0 ? qiBrackets : CORE.DEFAULT_QI_BRACKETS;
    const curBracket = CORE.findBracketAtMinute(carryoverSeconds / 60, brackets);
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
    const parsedGrace = CORE.graceForGap(graceMinutes, localLastStopped?.stoppedAtMs, nowMs);
    const maxGapMs = Math.max(0, Number.isFinite(parsedGrace) ? parsedGrace : 7) * 60000;
    const localValid =
      localLastStopped &&
      typeof localLastStopped.stoppedAtMs === 'number' &&
      Number.isFinite(localLastStopped.stoppedAtMs) &&
      Number(localLastStopped.totalSeconds || 0) >= 10 &&
      nowMs - localLastStopped.stoppedAtMs <= maxGapMs;

    const isDomAuthoritativeLocal = Boolean(localValid && String(localLastStopped.sessionKey || '').startsWith('dom-'));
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
      if (
        Number.isFinite(srvEndMs) &&
        !suppressedByDomClear &&
        nowMs - srvEndMs >= 0 &&
        nowMs - srvEndMs <= CORE.graceForGap(graceMinutes, srvEndMs, nowMs) * 60000
      ) {
        srvStopped = {
          stoppedAtMs: srvEndMs,
          totalSeconds: Math.floor(Number(hudConfig.latest_block_active_seconds)),
          carryoverSeconds: 0,
          rawStartMs: null,
          projectName: '',
          projectUnknown: true,
          sessionKey: `srv-${srvEndMs}`,
        };
      }
    }

    if (localValid && srvStopped) {
      return localLastStopped.stoppedAtMs >= srvStopped.stoppedAtMs ? localLastStopped : srvStopped;
    }
    return localValid ? localLastStopped : srvStopped;
  }

  function classifyTimerControlLabel(rawLabel) {
    const text = String(rawLabel || '').trim();
    if (!text) return 'none';
    const norm = text.replace(/[_/:-]+/g, ' ').replace(/\s+/g, ' ').trim();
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
    if (r >= 165 && r - g >= 35 && r - b >= 50) return 'stop';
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

    if (titleSec !== null && !hasIdle) return true;
    if (topSec > 0 && !hasIdle) return true;
    if (!hasIdle && (hasRunningPh || (hasStop && !hasStart) || editing)) return true;
    if (hasIdle || (hasStart && !hasStop)) return false;
    return false;
  }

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

  function normalizeOverlappingEntries(entries, config) {
    if (!Array.isArray(entries) || entries.length === 0) return [];
    const sorted = entries
      .map((entry, idx) => ({
        ...entry,
        _idx: idx,
        weight: CORE.resolveProjectWeightByName(entry.projectName, config),
      }))
      .filter((entry) => entry.weight > 0 && entry.endMs > entry.startMs)
      .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

    if (sorted.length === 0) return [];

    let hasOverlap = false;
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i].startMs < sorted[i - 1].endMs) {
        hasOverlap = true;
        break;
      }
    }
    if (!hasOverlap) {
      return sorted.map(({ startMs, endMs, durationSeconds, projectName }) => ({
        startMs, endMs, durationSeconds, projectName,
      }));
    }

    const pointSet = new Set();
    for (let i = 0; i < sorted.length; i += 1) {
      pointSet.add(sorted[i].startMs);
      pointSet.add(sorted[i].endMs);
    }
    const points = Array.from(pointSet).sort((a, b) => a - b);
    const resolved = [];

    for (let i = 0; i < points.length - 1; i += 1) {
      const segStart = points[i];
      const segEnd = points[i + 1];
      if (segEnd - segStart < 500) continue;

      let winner = null;
      for (let j = 0; j < sorted.length; j += 1) {
        const candidate = sorted[j];
        if (candidate.startMs <= segStart && candidate.endMs >= segEnd) {
          if (
            winner === null ||
            candidate.weight > winner.weight ||
            (candidate.weight === winner.weight && candidate.startMs < winner.startMs) ||
            (candidate.weight === winner.weight && candidate.startMs === winner.startMs && candidate._idx < winner._idx)
          ) {
            winner = candidate;
          }
        }
      }
      if (!winner) continue;

      const isFullUntrimmed = segStart === winner.startMs && segEnd === winner.endMs;
      const sliceDurationSec = isFullUntrimmed ? winner.durationSeconds : Math.max(1, Math.round((segEnd - segStart) / 1000));
      const prev = resolved[resolved.length - 1];
      if (prev && prev._idx === winner._idx && prev.endMs === segStart) {
        prev.endMs = segEnd;
        prev.durationSeconds += sliceDurationSec;
      } else {
        resolved.push({
          _idx: winner._idx,
          startMs: segStart,
          endMs: segEnd,
          durationSeconds: sliceDurationSec,
          projectName: winner.projectName,
        });
      }
    }

    return resolved
      .filter((seg) => seg.durationSeconds >= 10)
      .map(({ startMs, endMs, durationSeconds, projectName }) => ({
        startMs, endMs, durationSeconds, projectName,
      }));
  }

  function buildLatestStitchedBlockFromEntries(entries, graceMinutes, contextRule, excludeRunning, config) {
    if (!Array.isArray(entries) || entries.length === 0) return null;

    const dedup = new Map();
    for (const entry of entries) {
      if (!entry || !Number.isFinite(entry.startMs) || !Number.isFinite(entry.endMs)) continue;
      const dur = Math.max(0, Math.floor(Number(entry.durationSeconds || 0)));
      if (dur < 10) continue;

      if (excludeRunning && typeof excludeRunning.runningStartMs === 'number') {
        const startNear = Math.abs(entry.startMs - excludeRunning.runningStartMs) <= 95_000;
        const durNear = typeof excludeRunning.rawElapsedSeconds === 'number' && Math.abs(dur - excludeRunning.rawElapsedSeconds) <= 20;
        const endNearNow = typeof excludeRunning.nowMs === 'number' && Math.abs(entry.endMs - excludeRunning.nowMs) <= 95_000;
        if ((startNear && durNear) || (endNearNow && durNear) || Boolean(entry.isRunningVisual)) continue;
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

    const normalized = normalizeOverlappingEntries(Array.from(dedup.values()), config);
    const sorted = normalized.sort((a, b) => a.endMs - b.endMs || a.startMs - b.startMs);
    if (sorted.length === 0) return null;

    const latest = sorted[sorted.length - 1];
    let chainStartMs = latest.startMs;
    const chainEndMs = latest.endMs;
    let totalSeconds = latest.durationSeconds;
    const chainProject = latest.projectName;
    const segmentsReversed = [{ durationSeconds: latest.durationSeconds, projectName: latest.projectName }];
    let entryCount = 1;

    for (let i = sorted.length - 2; i >= 0; i -= 1) {
      const prev = sorted[i];
      const gapMs = Math.max(0, chainStartMs - prev.endMs);
      if (gapMs > CORE.graceForGap(graceMinutes, prev.endMs, chainStartMs) * 60000) break;
      if (!CORE.areProjectsCompatible(prev.projectName, chainProject, contextRule)) break;
      chainStartMs = Math.min(chainStartMs, prev.startMs);
      totalSeconds += prev.durationSeconds;
      segmentsReversed.push({ durationSeconds: prev.durationSeconds, projectName: prev.projectName });
      entryCount += 1;
    }

    return {
      startMs: chainStartMs,
      endMs: chainEndMs,
      totalSeconds,
      projectName: chainProject,
      segments: segmentsReversed.reverse(),
      entryCount,
    };
  }

  function reconcileStoppedWithDomBlock(params) {
    const p = params || {};
    const local = p.localLastStopped || null;
    const domScanned = Boolean(p.domScanned);
    const domBlock = p.domLatestBlock || null;
    const nowMs = typeof p.nowMs === 'number' && Number.isFinite(p.nowMs) ? p.nowMs : Date.now();
    const parsedGrace = CORE.graceForGap(p.graceMinutes, domBlock?.endMs, nowMs);
    const maxGapMs = Math.max(0, Number.isFinite(parsedGrace) ? parsedGrace : 7) * 60000;
    const settleMs = typeof p.settleBufferMs === 'number' && Number.isFinite(p.settleBufferMs) ? p.settleBufferMs : 3500;

    if (!domScanned) return { action: 'keep', lastStopped: local };

    const localIsSettling =
      Boolean(local && typeof local.stoppedAtMs === 'number') &&
      nowMs - local.stoppedAtMs >= 0 &&
      nowMs - local.stoppedAtMs < settleMs;

    if (!domBlock || Number(domBlock.totalSeconds || 0) < 10) {
      if (localIsSettling) return { action: 'keep', lastStopped: local };
      return { action: local ? 'clear' : 'keep', lastStopped: null };
    }

    if (localIsSettling && local.stoppedAtMs - domBlock.endMs > 95_000) {
      return { action: 'keep', lastStopped: local };
    }

    if (local && typeof local.stoppedAtMs === 'number') {
      const localMinFloor = Math.floor(local.stoppedAtMs / 60_000) * 60_000;
      const localSecInMin = Math.floor((local.stoppedAtMs - localMinFloor) / 1000);
      const sameStopMinute =
        domBlock.endMs === localMinFloor ||
        (domBlock.endMs === localMinFloor + 60_000 && localSecInMin >= 25);
      if (sameStopMinute) {
        const nextSegments = Array.isArray(domBlock.segments) && domBlock.segments.length > 0 ? domBlock.segments : local.segments;
        const nextStopped = {
          ...local,
          totalSeconds: domBlock.totalSeconds,
          projectName: domBlock.projectName || local.projectName || '',
          ...(Array.isArray(nextSegments) ? { segments: nextSegments } : {}),
        };
        const changed =
          nextStopped.totalSeconds !== local.totalSeconds ||
          nextStopped.projectName !== (local.projectName || '') ||
          JSON.stringify(nextStopped.segments || []) !== JSON.stringify(local.segments || []);
        return { action: changed ? 'update' : 'keep', lastStopped: nextStopped };
      }
    }

    const gapFromNowMs = Math.max(0, nowMs - domBlock.endMs);
    if (gapFromNowMs <= maxGapMs) {
      const nextStopped = {
        stoppedAtMs: domBlock.endMs,
        totalSeconds: domBlock.totalSeconds,
        carryoverSeconds: 0,
        rawStartMs: domBlock.startMs,
        projectName: domBlock.projectName || '',
        segments: Array.isArray(domBlock.segments) && domBlock.segments.length > 0
          ? domBlock.segments
          : [{ durationSeconds: domBlock.totalSeconds, projectName: domBlock.projectName || '' }],
        sessionKey: `dom-${domBlock.startMs}`,
      };
      const sameAsLocal =
        Boolean(local) &&
        local.stoppedAtMs === nextStopped.stoppedAtMs &&
        local.totalSeconds === nextStopped.totalSeconds &&
        (local.projectName || '') === nextStopped.projectName &&
        JSON.stringify(local.segments || []) === JSON.stringify(nextStopped.segments || []);
      return { action: sameAsLocal ? 'keep' : 'update', lastStopped: nextStopped };
    }

    return { action: local ? 'clear' : 'keep', lastStopped: null };
  }

  const api = {
    computeStitchedCarryover,
    computeGraceWindowState,
    resolveEffectiveLastStopped,
    classifyTimerControlLabel,
    classifyTimerButtonColor,
    resolveTopTimerRunningState,
    parseTogglTimeRangeText,
    normalizeOverlappingEntries,
    buildLatestStitchedBlockFromEntries,
    reconcileStoppedWithDomBlock,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SeclusionHudStitch = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
