/* Native Inline Shadow-DOM Arabic RTL Seclusion HUD docked cleanly inside track.toggl.com (0 Toggl API calls). */
(function () {
  const MATH = globalThis.SeclusionHudMath;
  if (!MATH || document.getElementById('cultivation-seclusion-hud-host')) return;

  // Use digit lookarounds instead of \b so adjacent React blocks ("FRIDAY2:02:22") match cleanly
  const HMS_RE = /(?<!\d)(\d{1,2}):([0-5]\d):([0-5]\d)(?!\d)/;
  const WEEK_TOTAL_RE = /^week\s*total\b/i;
  const VIEW_BTN_RE = /^(Calendar|List view|Timesheet|Day view|Week view)$/i;
  const WEEKDAY_NAMES = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  const WEEKDAY_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const WEEKDAY_RE = /\b(SUNDAY|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUN|MON|TUE|WED|THU|FRI|SAT)\b/i;

  let hudConfig = null;
  let activeTimer = null;
  let lastStopped = null;
  let domClearedAtMs = 0;
  let lastDomSync = { scanned: false, latestBlock: null, reason: 'init' };
  let heartbeatSeq = 0;
  let lastKnownSession = null;
  let pendingStopClickAtMs = null;
  let contextInvalidated = false;
  let firstMissAtMs = null;
  let liveDomState = { running: false, hasTimerBar: false, hasStartBtn: false, rawElapsedSeconds: 0, projectName: '', description: '', editing: false };
  let lastValidDomSeconds = 0;
  let lastDomCandidateSec = null;
  let lastDomCandidateChangedMs = 0;
  let lastTitleSec = null;
  let lastTitleChangedMs = 0;
  let collapsed = false;
  let mountMode = 'inline-bar'; // 'inline-bar' | 'inline-pill' | 'corner-pill'
  let isMounting = false;
  let lastHeartbeatSentMs = 0;
  let lastSentRawElapsed = -1;
  let lastSentProject = '';
  let lastDomRunning = null;
  let missStreak = 0;
  let currentTheme = 'light';
  let mountDebounceId = null;
  let lastHref = location.href;
  let lastAnchorRetryMs = 0;

  function parseHmsToSeconds(text) {
    const m = HMS_RE.exec(String(text || ''));
    if (!m) return null;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }

  function isVisibleRect(rect) {
    return Boolean(rect && rect.width > 0 && rect.height > 0);
  }

  function isElementTrulyVisible(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 12 || rect.height < 10) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (parseFloat(cs.opacity || '1') <= 0.08) return false;
    return true;
  }

  function readControlLabel(el) {
    if (!el) return '';
    return [
      el.getAttribute('aria-label'),
      el.getAttribute('title'),
      el.getAttribute('data-testid'),
    ]
      .filter(Boolean)
      .join(' ');
  }

  function readElementFillColorKind(el) {
    if (!el) return 'none';
    const nodes = [
      el,
      ...Array.from(el.querySelectorAll('div, span, svg, circle, rect, path, polygon')).slice(0, 12),
    ];
    for (const node of nodes) {
      const cs = getComputedStyle(node);
      const bgKind = MATH.classifyTimerButtonColor(cs.backgroundColor);
      if (bgKind !== 'none') return bgKind;
      const fillKind = MATH.classifyTimerButtonColor(cs.fill);
      if (fillKind !== 'none') return fillKind;
      const colorKind = MATH.classifyTimerButtonColor(cs.color);
      if (colorKind !== 'none') return colorKind;
    }
    return 'none';
  }

  function findTopBarPlaceholderState(topBar) {
    const root = topBar || document.body;
    let hasIdle = false;
    let hasRunning = false;
    const nodes = root.querySelectorAll('input, textarea, [data-placeholder], span, div, p');
    for (const el of nodes) {
      const rect = el.getBoundingClientRect();
      if (!isVisibleRect(rect) || rect.top < -5 || rect.top > 110) continue;
      const ph = String(el.getAttribute('placeholder') || el.getAttribute('data-placeholder') || '').trim();
      const txt = el.children.length === 0 ? String(el.textContent || '').trim() : '';
      const combined = ph || txt;
      if (!combined || combined.length > 50) continue;
      if (/^what are you working on\??$/i.test(combined)) hasIdle = true;
      if (/^add a description$/i.test(combined)) hasRunning = true;
    }
    return { hasIdle, hasRunning };
  }

  function scanTopBarTimerControls(topBar) {
    let stopBtn = null;
    let startBtn = null;
    let colorStopBtn = null;
    let colorStartBtn = null;
    const root = topBar || document;
    const btns = root.querySelectorAll(
      'button, [role="button"], [data-testid*="timer" i], [data-testid*="stop" i], [data-testid*="start" i]'
    );
    for (const btn of btns) {
      if (!isElementTrulyVisible(btn)) continue;
      const rect = btn.getBoundingClientRect();
      // Strictly inside Toggl's top timer bar (never match sub-toolbar or calendar entries)
      if (rect.top < -5 || rect.top > 105) continue;
      if (rect.width < 24 || rect.height < 24) continue;

      const labelKind = MATH.classifyTimerControlLabel(readControlLabel(btn));
      if (labelKind === 'stop') {
        if (!stopBtn) stopBtn = btn;
        continue;
      }
      if (labelKind === 'start') {
        if (!startBtn) startBtn = btn;
        continue;
      }

      // Circular main action button color fallback (right side of top timer bar only — never left sidebar logo!)
      if (
        rect.left >= Math.max(240, window.innerWidth * 0.4) &&
        rect.width >= 26 &&
        rect.width <= 64 &&
        rect.height >= 26 &&
        rect.height <= 64 &&
        Math.abs(rect.width - rect.height) <= 10
      ) {
        const colorKind = readElementFillColorKind(btn);
        if (colorKind === 'stop' && !colorStopBtn) colorStopBtn = btn;
        else if (colorKind === 'start' && !colorStartBtn) colorStartBtn = btn;
      }
    }

    const resolvedStop = stopBtn || (!startBtn ? colorStopBtn : null);
    const resolvedStart = startBtn || (!stopBtn ? colorStartBtn : null);
    return { stopBtn: resolvedStop, startBtn: resolvedStart };
  }

  function findTopBarAnchorElement() {
    const inputs = document.querySelectorAll(
      'input[placeholder*="working on" i], input[placeholder*="description" i], textarea[placeholder*="working on" i], textarea[placeholder*="description" i], [data-placeholder*="working on" i], [data-placeholder*="description" i]'
    );
    for (const input of inputs) {
      const rect = input.getBoundingClientRect();
      if (isVisibleRect(rect) && rect.top >= -5 && rect.top <= 110) return input;
    }

    const nodes = document.querySelectorAll('span, div, time, button, input');
    for (const el of nodes) {
      if (el.tagName !== 'INPUT' && el.children.length > 1) continue;
      const rect = el.getBoundingClientRect();
      if (!isVisibleRect(rect) || rect.top < -5 || rect.top > 100) continue;
      const val = String(el.tagName === 'INPUT' ? el.value : el.textContent || '').trim();
      if (!val || val.length > 40) continue;
      if (
        /^what are you working on\??$/i.test(val) ||
        /^add a description$/i.test(val) ||
        (rect.left > 240 && HMS_RE.test(val))
      ) {
        return el;
      }
    }
    return null;
  }

  function findFullTopTimerBar(seedEl) {
    const startEl = seedEl || findTopBarAnchorElement();
    if (!startEl) return null;

    let best = null;
    let node = startEl.parentElement;
    for (let depth = 0; node && depth < 10 && node !== document.body; depth += 1) {
      const rect = node.getBoundingClientRect();
      if (rect.height > 125) break;
      if (rect.width >= 480 && rect.height >= 40 && rect.top >= -5 && rect.top <= 120) {
        best = node;
      }
      node = node.parentElement;
    }
    return best;
  }

  function findLiveTimerSecondsNear(stopBtn, timerBar) {
    const now = Date.now();
    const titleSec = parseHmsToSeconds(document.title);
    if (titleSec !== null && titleSec !== lastTitleSec) {
      lastTitleSec = titleSec;
      lastTitleChangedMs = now;
    }
    const titleIsActivelyTicking = titleSec !== null && now - lastTitleChangedMs < 2500;

    // 1. If user is actively typing inside a duration <input>, honor their live typing without flashing 00:00:00
    const activeEl = document.activeElement;
    if (activeEl && activeEl.tagName === 'INPUT' && timerBar && timerBar.contains(activeEl)) {
      const ph = String(activeEl.getAttribute('placeholder') || '');
      const aria = String(activeEl.getAttribute('aria-label') || '');
      if (!/description|working/i.test(ph + ' ' + aria)) {
        const activeSec = parseHmsToSeconds(activeEl.value);
        if (activeSec !== null) return { seconds: activeSec, editing: true };
        if (/\d/.test(String(activeEl.value || ''))) {
          return { seconds: lastValidDomSeconds, editing: true };
        }
      }
    }

    // 2. Collect ALL visibly rendered HMS nodes inside the top timer bar, scored by proximity to Stop button / right edge
    const stopRect = stopBtn ? stopBtn.getBoundingClientRect() : null;
    const barRect = timerBar ? timerBar.getBoundingClientRect() : null;
    const targetX = stopRect ? stopRect.left : barRect ? barRect.right - 95 : window.innerWidth - 110;
    const targetY = stopRect
      ? stopRect.top + stopRect.height / 2
      : barRect
        ? barRect.top + barRect.height / 2
        : 34;
    const root = timerBar || (stopBtn ? stopBtn.parentElement : null);
    const candidates = [];

    if (root) {
      const nodes = root.querySelectorAll('span, time, div, button, input');
      for (const el of nodes) {
        if (el.tagName !== 'INPUT' && el.children.length > 3) continue;
        if (!isElementTrulyVisible(el)) continue;
        const val = String(el.tagName === 'INPUT' ? el.value : el.textContent || '').trim();
        if (!val || val.length > 20) continue;
        const sec = parseHmsToSeconds(val);
        if (sec === null) continue;

        const rect = el.getBoundingClientRect();
        if (rect.top > 110) continue;
        const dx = Math.abs(targetX - rect.right);
        const dy = Math.abs(targetY - (rect.top + rect.height / 2));
        const fontSize = parseFloat(getComputedStyle(el).fontSize || '12');
        const isUnfocusedInput = el.tagName === 'INPUT' && document.activeElement !== el;
        // Prefer visible non-input text closest to right-side timer control with larger font size (and matching ticking title)
        const matchesTitleBonus = titleSec !== null && Math.abs(sec - titleSec) <= 2 ? -200 : 0;
        const score = dx + dy * 4 - fontSize * 3 + (isUnfocusedInput ? 120 : 0) + matchesTitleBonus;
        candidates.push({ sec, score, isUnfocusedInput });
      }
    }

    candidates.sort((a, b) => a.score - b.score);
    let pickedSec = candidates.length > 0 ? candidates[0].sec : null;

    if (pickedSec !== null) {
      if (pickedSec !== lastDomCandidateSec) {
        lastDomCandidateSec = pickedSec;
        lastDomCandidateChangedMs = now;
      }
      // Guard against stale/static DOM input (e.g. 0:25:00) while document.title is actively ticking every second
      const domLooksFrozen = now - lastDomCandidateChangedMs >= 2500;
      if (domLooksFrozen && titleIsActivelyTicking && titleSec !== null) {
        pickedSec = titleSec;
      }
      return { seconds: pickedSec, editing: false };
    }

    if (titleSec !== null) {
      return { seconds: titleSec, editing: false };
    }
    return { seconds: 0, editing: false };
  }

  function detectProjectInTimerBar(timerBar) {
    if (!timerBar) return '';

    // 1. Exact normalized match against known Toggl projects from /api/hud/config (strips "• " cleanly)
    const known = hudConfig && Array.isArray(hudConfig.toggl_projects) ? hudConfig.toggl_projects : [];
    if (known.length > 0) {
      const knownByNorm = new Map();
      for (const p of known) {
        const norm = MATH.normalizeProjectName(p && p.name);
        if (norm) knownByNorm.set(norm, String(p.name).trim());
      }
      const pills = timerBar.querySelectorAll('button, [role="button"], span, a, div');
      for (const el of pills) {
        if (el.children.length > 4) continue;
        const txt = String(el.textContent || '').trim();
        if (!txt || txt.length > 90) continue;
        const norm = MATH.normalizeProjectName(txt);
        if (knownByNorm.has(norm)) {
          return knownByNorm.get(norm);
        }
      }
    }

    // 2. Semantic project button selector inside top timer bar
    const projEl = timerBar.querySelector(
      '[data-testid*="project" i], button[aria-label*="project" i]'
    );
    if (projEl) {
      const cleaned = String(projEl.textContent || '')
        .replace(/^[\s\u2022\u00B7\u25CF\u25AA\u25B8\-–—]+/, '')
        .trim();
      if (cleaned && !/^(?:\+?\s*project|create a project|add a description)$/i.test(cleaned)) {
        return cleaned;
      }
    }

    // 3. Fallback: Toggl's "• Project Name" pill button inside the top timer bar
    const buttons = timerBar.querySelectorAll('button, [role="button"]');
    for (const btn of buttons) {
      const txt = String(btn.textContent || '').trim();
      if (!txt || txt.length < 2 || txt.length > 70) continue;
      if (HMS_RE.test(txt)) continue;
      if (/^(?:\+?\s*project|create a project|add a description|stop|start|\$)$/i.test(txt)) continue;
      const hasBulletPrefix = /^[\u2022\u00B7\u25CF\u25AA]/.test(txt);
      const hasColorDot = Boolean(btn.querySelector('span[style*="background"], div[style*="background"], svg circle'));
      if (hasBulletPrefix || hasColorDot) {
        return txt.replace(/^[\s\u2022\u00B7\u25CF\u25AA\u25B8\-–—]+/, '').trim();
      }
    }

    return '';
  }

  function matchKnownProjectInText(rawText) {
    const known = hudConfig && Array.isArray(hudConfig.toggl_projects) ? hudConfig.toggl_projects : [];
    if (known.length === 0 || !rawText) return '';
    const normFull = MATH.normalizeProjectName(rawText);
    if (!normFull) return '';
    // Sort longest project name first to avoid partial substring collisions
    let best = '';
    for (const p of known) {
      const pName = String((p && p.name) || '').trim();
      const pNorm = MATH.normalizeProjectName(pName);
      if (pNorm && normFull.includes(pNorm) && pName.length > best.length) {
        best = pName;
      }
    }
    return best;
  }

  function findDayNumberLeafIn(container) {
    if (!container) return null;
    const leaves = container.querySelectorAll('span, div, p, button, time');
    for (const leaf of leaves) {
      if (leaf.children.length > 0) continue;
      const t = String(leaf.textContent || '').trim();
      if (/^\d{1,2}$/.test(t)) {
        const n = Number(t);
        if (n >= 1 && n <= 31) return n;
      }
    }
    for (const node of container.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        const t = String(node.textContent || '').trim();
        if (/^\d{1,2}$/.test(t)) {
          const n = Number(t);
          if (n >= 1 && n <= 31) return n;
        }
      }
    }
    return null;
  }

  function findTodayCalendarHeaderBounds(nowMs) {
    const today = new Date(nowMs);
    const todayDay = today.getDate();
    const todayDow = today.getDay();
    const headers = [];
    const seenContainers = new Set();
    const weekdayGlobalRe = /\b(SUNDAY|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUN|MON|TUE|WED|THU|FRI|SAT)\b/gi;

    const nodes = document.querySelectorAll('span, div, p, button');
    for (const el of nodes) {
      if (el.children.length > 2) continue;
      const txt = String(el.textContent || '').trim();
      if (!txt || txt.length > 25) continue;
      // Skip the "Today · Fri" toolbar date-picker button (we handle that as a Day-view fallback below)
      if (/^today\b/i.test(txt)) continue;
      const m = WEEKDAY_RE.exec(txt);
      if (!m) continue;
      const rect = el.getBoundingClientRect();
      // Scroll & zoom tolerant vertical band (never drops at 125-150% zoom or scrolled calendar)
      if (!isVisibleRect(rect) || rect.top < -80 || rect.top > 560) continue;

      const token = m[1].toUpperCase();
      let dowIdx = WEEKDAY_NAMES.indexOf(token);
      if (dowIdx < 0) dowIdx = WEEKDAY_SHORT.indexOf(token);
      if (dowIdx < 0) continue;

      // Walk up 1-5 levels looking for a LEAF day-number node (^\d{1,2}$) — immune to "FRIDAY2:02:22"!
      let container = el.parentElement;
      let dayNum = null;
      for (let d = 0; container && d < 5 && container !== document.body; d += 1) {
        const cRect = container.getBoundingClientRect();
        if (cRect.height > 120) break;
        const rawCTxt = String(container.innerText || container.textContent || '');
        const wdMatches = rawCTxt.match(weekdayGlobalRe);
        if (wdMatches && wdMatches.length > 1) break;
        const leafDay = findDayNumberLeafIn(container);
        if (leafDay !== null) {
          dayNum = leafDay;
          break;
        }
        container = container.parentElement;
      }
      if (!container || dayNum === null || seenContainers.has(container)) continue;
      seenContainers.add(container);
      headers.push({
        dayNum,
        dowIdx,
        rect: container.getBoundingClientRect(),
      });
    }

    if (headers.length > 0) {
      const todayHdr = headers.find((h) => h.dayNum === todayDay && h.dowIdx === todayDow);
      if (todayHdr) {
        const rowHeaders = headers
          .filter((h) => Math.abs(h.rect.top - todayHdr.rect.top) < 40)
          .sort((a, b) => a.rect.left - b.rect.left);

        if (rowHeaders.length <= 1) {
          return {
            minX: 0,
            maxX: Infinity,
            minY: todayHdr.rect.bottom - 12,
          };
        }

        const idx = rowHeaders.findIndex((h) => h.dayNum === todayDay && h.dowIdx === todayDow);
        const prev = idx > 0 ? rowHeaders[idx - 1] : null;
        const next = idx >= 0 && idx < rowHeaders.length - 1 ? rowHeaders[idx + 1] : null;
        const minX = prev ? (prev.rect.right + todayHdr.rect.left) / 2 : todayHdr.rect.left - 30;
        const maxX = next ? (todayHdr.rect.right + next.rect.left) / 2 : todayHdr.rect.right + 30;
        return {
          minX,
          maxX,
          minY: todayHdr.rect.bottom - 12,
        };
      }
      return null;
    }

    // Secondary Day-view check: toolbar explicitly shows "Today · <day>" alongside "Day view"
    let hasTodayBtn = false;
    let hasDayViewBtn = false;
    const ctrlNodes = document.querySelectorAll('button, [role="button"], span');
    for (const el of ctrlNodes) {
      const rect = el.getBoundingClientRect();
      if (!isVisibleRect(rect) || rect.top < -80 || rect.top > 320) continue;
      const t = String(el.textContent || '').trim();
      if (/^today\s*[·•-]/i.test(t) || /^today$/i.test(t)) hasTodayBtn = true;
      if (/^day\s+view$/i.test(t)) hasDayViewBtn = true;
    }
    if (hasTodayBtn && hasDayViewBtn) {
      return { minX: 0, maxX: Infinity, minY: 100 };
    }
    return null;
  }

  function hasRunningDiagonalStripe(cardEl) {
    if (!cardEl) return false;
    const nodes = [cardEl, ...Array.from(cardEl.querySelectorAll('div, span')).slice(0, 6)];
    for (const node of nodes) {
      const bg = getComputedStyle(node).backgroundImage || '';
      if (bg.includes('repeating-linear-gradient')) return true;
    }
    return false;
  }

  function scanTodayCompletedEntriesFromDom(nowMs, domState) {
    const cfg = hudConfig || {};
    const graceMin = cfg;
    const contextRule = cfg.context_rule || 'same_project';
    const excludeRunning =
      domState && domState.running
        ? {
            runningStartMs: nowMs - Math.max(0, Math.floor(domState.rawElapsedSeconds || 0)) * 1000,
            rawElapsedSeconds: Math.max(0, Math.floor(domState.rawElapsedSeconds || 0)),
            nowMs,
          }
        : null;

    // 1. Calendar View (Day view or Week view showing Today's column)
    const calBounds = findTodayCalendarHeaderBounds(nowMs);
    if (calBounds) {
      const topTimerBar = findFullTopTimerBar(null);
      const entries = [];
      const nodes = document.querySelectorAll('div, span, p');
      for (const el of nodes) {
        if (el.children.length > 5) continue;
        if (topTimerBar && topTimerBar.contains(el)) continue;
        const txt = String(el.textContent || '').trim();
        if (!txt || txt.length < 12 || txt.length > 160) continue;
        if (!txt.includes('(') || !txt.includes(':')) continue;
        const parsed = MATH.parseTogglTimeRangeText(txt, nowMs);
        if (!parsed) continue;

        const rect = el.getBoundingClientRect();
        if (!isVisibleRect(rect)) continue;
        // Filter by Today's column X bounds ONLY (never viewport Y — entries scrolled above fold still count!)
        const cx = (rect.left + rect.right) / 2;
        if (cx < calBounds.minX || cx > calBounds.maxX) continue;

        // Walk up 1-3 levels to find the entry block card for project name & running-stripe detection
        let card = el;
        for (let up = 0; up < 3 && card.parentElement && card.parentElement !== document.body; up += 1) {
          const p = card.parentElement;
          const pRect = p.getBoundingClientRect();
          if (pRect.height > 1200) break;
          const pTxt = String(p.textContent || '');
          const matches = pTxt.match(/\(\s*\d{1,2}:[0-5]\d(?:\s*(?:AM|PM))?\s*[-–—]\s*\d{1,2}:[0-5]\d(?:\s*(?:AM|PM))?\s*\)/gi);
          if (matches && matches.length > 1) break;
          card = p;
        }

        const projectName = matchKnownProjectInText(card.innerText || card.textContent || '');
        const isRunningVisual = hasRunningDiagonalStripe(card);
        entries.push({
          ...parsed,
          projectName,
          isRunningVisual,
        });
      }

      const latestBlock = MATH.buildLatestStitchedBlockFromEntries(
        entries,
        graceMin,
        contextRule,
        excludeRunning
      );
      return {
        scanned: true,
        latestBlock,
        reason: latestBlock ? 'ok' : 'no-entries',
      };
    }

    // 2. List View fallback ("Today" day section)
    let todaySection = null;
    const headings = document.querySelectorAll('h2, h3, h4, span, div, p');
    for (const el of headings) {
      if (el.children.length > 1) continue;
      const txt = String(el.textContent || '').trim();
      if (!/^today$/i.test(txt)) continue;
      const rect = el.getBoundingClientRect();
      if (!isVisibleRect(rect) || rect.top < 120 || rect.top > 500) continue;
      // Walk up to the day-group container (holds "Today" header + its entry rows, but NOT "Yesterday")
      let node = el.parentElement;
      for (let d = 0; node && d < 5 && node !== document.body; d += 1) {
        const nTxt = String(node.textContent || '');
        if (/\byesterday\b/i.test(nTxt)) break;
        if (node.getBoundingClientRect().height >= 70) {
          todaySection = node;
        }
        node = node.parentElement;
      }
      if (todaySection) break;
    }

    if (todaySection) {
      const entries = [];
      const rowNodes = todaySection.querySelectorAll('div, li, tr');
      for (const row of rowNodes) {
        const rRect = row.getBoundingClientRect();
        if (!isVisibleRect(rRect) || rRect.height < 28 || rRect.height > 120) continue;
        const rTxt = String(row.textContent || '');
        if (rTxt.length > 260) continue;
        const rangeMatches = rTxt.match(/\d{1,2}:[0-5]\d(?:\s*(?:AM|PM))?\s*[-–—]\s*\d{1,2}:[0-5]\d(?:\s*(?:AM|PM))?/gi);
        if (!rangeMatches || rangeMatches.length !== 1) continue;
        const durMatch = HMS_RE.exec(rTxt);
        const durSec = durMatch ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]) : null;
        const parsed = MATH.parseTogglTimeRangeText(rTxt, nowMs, durSec);
        if (!parsed) continue;
        entries.push({
          ...parsed,
          projectName: matchKnownProjectInText(rTxt),
          isRunningVisual: false,
        });
      }
      const latestBlock = MATH.buildLatestStitchedBlockFromEntries(
        entries,
        graceMin,
        contextRule,
        excludeRunning
      );
      return { scanned: true, latestBlock, reason: latestBlock ? 'list-ok' : 'list-empty' };
    }

    return { scanned: false, latestBlock: null, reason: 'no-today-hdr' };
  }

  function isOnTimerPage() {
    return (
      /^\/(?:\d+\/)?timer(?:\/|$|\?)/i.test(location.pathname) ||
      Boolean(findFullTopTimerBar(null)) ||
      Boolean(findWeekTotalAnchor())
    );
  }

  function detectTogglDomTimer() {
    const timerBar = findFullTopTimerBar(null);
    const titleSeconds = parseHmsToSeconds(document.title);
    if (!timerBar) {
      // Top bar may simply be scrolled above the viewport! Never falsely report a Stop from a missing bar.
      if (titleSeconds !== null) {
        return {
          running: true,
          hasTimerBar: true,
          hasStartBtn: false,
          rawElapsedSeconds: Math.max(0, Math.floor(titleSeconds)),
          projectName: (activeTimer && activeTimer.projectName) || liveDomState.projectName || '',
          description: liveDomState.description || '',
          editing: false,
        };
      }
      return {
        running: false,
        hasTimerBar: isOnTimerPage(),
        hasStartBtn: false,
        barScrolledOut: true,
        rawElapsedSeconds: 0,
        projectName: '',
        description: '',
        editing: false,
      };
    }

    const { stopBtn, startBtn } = scanTopBarTimerControls(timerBar);
    const { hasIdle: hasIdlePlaceholder, hasRunning: hasRunningPlaceholder } = findTopBarPlaceholderState(timerBar);
    const { seconds, editing } = findLiveTimerSecondsNear(stopBtn, timerBar);

    const isRunning = MATH.resolveTopTimerRunningState({
      hasIdlePlaceholder,
      hasRunningPlaceholder,
      topBarSeconds: seconds,
      titleSeconds,
      hasStopBtn: Boolean(stopBtn),
      hasStartBtn: Boolean(startBtn),
      editing,
    });

    if (!isRunning) {
      return {
        running: false,
        hasTimerBar: true,
        hasStartBtn: Boolean(startBtn || hasIdlePlaceholder),
        barScrolledOut: false,
        rawElapsedSeconds: 0,
        projectName: '',
        description: '',
        editing: false,
      };
    }

    if (!editing && typeof seconds === 'number' && Number.isFinite(seconds)) {
      lastValidDomSeconds = seconds;
    }

    const descInput = timerBar.querySelector(
      'input[placeholder*="working on" i], input[placeholder*="description" i], input[aria-label*="description" i], [data-testid*="description" i]'
    );
    const description = descInput ? String(descInput.value || descInput.textContent || '').trim() : '';
    const projectName = detectProjectInTimerBar(timerBar);

    return {
      running: true,
      hasTimerBar: true,
      hasStartBtn: false,
      barScrolledOut: false,
      rawElapsedSeconds: Math.max(0, Math.floor(seconds || 0)),
      projectName,
      description,
      editing,
    };
  }

  function detectTogglTheme() {
    try {
      const sampleEl = findFullTopTimerBar(null) || document.querySelector('main, [role="main"]') || document.body;
      let el = sampleEl;
      for (let i = 0; i < 5 && el; i += 1) {
        const bg = getComputedStyle(el).backgroundColor;
        const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        if (m) {
          const alpha = m[4] === undefined ? 1 : Number(m[4]);
          if (alpha > 0.15) {
            const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
            return lum < 140 ? 'dark' : 'light';
          }
        }
        el = el.parentElement;
      }
    } catch {
      // Fallback light
    }
    return 'light';
  }

  function isVerticalStackParent(el) {
    if (!el || el === document.documentElement) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'flex' || cs.display === 'inline-flex') {
      return cs.flexDirection === 'column' || cs.flexDirection === 'column-reverse';
    }
    return cs.display === 'block' || cs.display === 'grid';
  }

  function findDirectChildContaining(parent, descendant) {
    let cur = descendant;
    while (cur && cur.parentElement && cur.parentElement !== parent) {
      cur = cur.parentElement;
    }
    return cur && cur.parentElement === parent ? cur : null;
  }

  function findWeekTotalAnchor() {
    // 1. Find visible "Week total" text (case-insensitive)
    let weekSeed = null;
    const nodes = document.querySelectorAll('span, div, p');
    for (const el of nodes) {
      if (el.children.length > 2) continue;
      const txt = String(el.textContent || '').trim();
      if (WEEK_TOTAL_RE.test(txt)) {
        const rect = el.getBoundingClientRect();
        if (isVisibleRect(rect) && rect.top >= 40 && rect.top <= 240) {
          weekSeed = el;
          break;
        }
      }
    }

    // 2. Find visible Calendar / List view / Day view button in the same sub-header zone
    let viewSeed = null;
    const btns = document.querySelectorAll('button, a, [role="tab"]');
    for (const btn of btns) {
      const txt = String(btn.textContent || '').trim();
      if (VIEW_BTN_RE.test(txt)) {
        const rect = btn.getBoundingClientRect();
        if (isVisibleRect(rect) && rect.top >= 40 && rect.top <= 260) {
          viewSeed = btn;
          break;
        }
      }
    }

    const primarySeed = weekSeed || viewSeed;
    if (!primarySeed) return null;

    // 3. Find the FULL sub-header toolbar row (lowest common ancestor of weekSeed & viewSeed when both exist!)
    let toolbarRow = null;
    if (weekSeed && viewSeed) {
      let node = weekSeed.parentElement;
      for (let depth = 0; node && depth < 10 && node !== document.body; depth += 1) {
        if (node.contains(viewSeed)) {
          const rect = node.getBoundingClientRect();
          if (rect.width >= 500 && rect.height <= 240) {
            toolbarRow = node;
          }
          break;
        }
        node = node.parentElement;
      }
    }

    if (!toolbarRow) {
      let node = primarySeed.parentElement;
      for (let depth = 0; node && depth < 10 && node !== document.body; depth += 1) {
        const rect = node.getBoundingClientRect();
        if (rect.height > 140) break;
        if (rect.width >= 600 && rect.height >= 34 && rect.top >= 40 && rect.top <= 240) {
          toolbarRow = node;
        }
        node = node.parentElement;
      }
    }
    if (!toolbarRow) return null;

    // 4. Walk up from toolbarRow until its parent is STRICTLY a vertical stack (never insert full-width bar into a flex-row!)
    let stackRow = toolbarRow;
    for (let up = 0; up < 5 && stackRow.parentElement && stackRow.parentElement !== document.body; up += 1) {
      if (isVerticalStackParent(stackRow.parentElement)) break;
      const pRect = stackRow.parentElement.getBoundingClientRect();
      if (pRect.height <= 260) {
        stackRow = stackRow.parentElement;
      } else {
        break;
      }
    }
    if (!stackRow.parentElement || !isVerticalStackParent(stackRow.parentElement)) {
      stackRow = null;
    }

    // 5. Measure actual empty gap between leftSlot (WEEK TOTAL) and rightSlot (Day view / Calendar) for collapsed pill
    let leftSlot = null;
    let freeGapPx = 0;
    if (weekSeed && viewSeed && toolbarRow) {
      const cs = getComputedStyle(toolbarRow);
      const isHorizFlex = (cs.display === 'flex' || cs.display === 'inline-flex') && cs.flexDirection === 'row';
      if (isHorizFlex) {
        const lSlot = findDirectChildContaining(toolbarRow, weekSeed);
        const rSlot = findDirectChildContaining(toolbarRow, viewSeed);
        if (lSlot && rSlot && lSlot !== rSlot) {
          const lRect = lSlot.getBoundingClientRect();
          const rRect = rSlot.getBoundingClientRect();
          // Only valid if leftSlot and rightSlot currently sit cleanly on the same horizontal row
          if (Math.abs(lRect.top - rRect.top) < 28 && rRect.left > lRect.right) {
            leftSlot = lSlot;
            freeGapPx = rRect.left - lRect.right;
          }
        }
      }
    }

    return { toolbarRow, stackRow, leftSlot, freeGapPx };
  }

  // Create Shadow-DOM host ONCE
  const host = document.createElement('div');
  host.id = 'cultivation-seclusion-hud-host';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    :host {
      display: block;
      direction: rtl;
      font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif;
      box-sizing: border-box;
    }
    .bar {
      --bg: #FFFFFF;
      --bg-soft: #F7F6FA;
      --border: #E8E6EE;
      --ink: #2C1338;
      --muted: #6E6778;
      --jade: #126A54;
      --jade-bg: #ECFDF5;
      --jade-border: #A7F3D0;
      --gold: #A15C07;
      --gold-bg: #FFFBEB;
      --gold-border: #FCD34D;
      --buff: #0F5E72;
      --buff-bg: #ECFEFF;
      --buff-border: #67E8F9;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px 12px;
      padding: 6px 18px;
      min-height: 36px;
      background: var(--bg);
      color: var(--ink);
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      line-height: 1.3;
      box-sizing: border-box;
    }
    .bar.dark {
      --bg: #1B1920;
      --bg-soft: #25222C;
      --border: #34303D;
      --ink: #F3F1F6;
      --muted: #A39CAD;
      --jade: #3DD5A8;
      --jade-bg: #122E27;
      --jade-border: #1F5B4B;
      --gold: #F2CC67;
      --gold-bg: #2C2412;
      --gold-border: #8C6D23;
      --buff: #67E8F9;
      --buff-bg: #102A33;
      --buff-border: #1C5B6E;
    }
    .bar.slim-collapsed {
      padding: 4px 18px;
      min-height: 30px;
      background: var(--bg-soft);
    }
    .bar.compact-pill {
      display: inline-flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      min-height: 28px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--bg-soft);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
      max-width: 100%;
    }
    .bar.corner-pill {
      display: inline-flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      min-height: 32px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--bg);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
    }
    .hidden { display: none !important; }
    .group {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }
    .bar.compact-pill .group,
    .bar.corner-pill .group {
      flex-wrap: nowrap;
      gap: 5px;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: var(--muted);
      flex-shrink: 0;
    }
    .dot.live { background: var(--jade); }
    .dot.urgent { background: var(--gold); }
    .timer {
      font-variant-numeric: tabular-nums;
      font-weight: 800;
      font-size: 13px;
      direction: ltr;
      unicode-bidi: isolate;
      color: var(--ink);
      white-space: nowrap;
    }
    .bar.compact-pill .timer { font-size: 12px; }
    .ltr {
      direction: ltr;
      unicode-bidi: isolate;
      font-variant-numeric: tabular-nums;
      display: inline-block;
    }
    .sep {
      color: var(--muted);
      opacity: 0.65;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 9px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--bg-soft);
      color: var(--ink);
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
    }
    .bar.compact-pill .pill,
    .bar.slim-collapsed .pill {
      padding: 1px 7px;
      font-size: 10.5px;
      background: var(--bg);
    }
    .pill.jade {
      background: var(--jade-bg);
      border-color: var(--jade-border);
      color: var(--jade);
    }
    .pill.gold {
      background: var(--gold-bg);
      border-color: var(--gold-border);
      color: var(--gold);
    }
    .pill.buff {
      background: var(--buff-bg);
      border-color: var(--buff-border);
      color: var(--buff);
    }
    .cp-strip {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      flex-wrap: nowrap;
    }
    .cp {
      padding: 2px 6px;
      border-radius: 6px;
      font-size: 10px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      background: var(--bg-soft);
      color: var(--muted);
      border: 1px solid var(--border);
      white-space: nowrap;
    }
    .cp.done {
      background: var(--jade);
      color: #FFFFFF;
      border-color: var(--jade);
    }
    .bar.dark .cp.done {
      color: #091713;
    }
    .cp.next {
      border-color: var(--gold);
      color: var(--gold);
      background: var(--gold-bg);
    }
    .prompt-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
      background: transparent;
      border: 1px solid transparent;
      white-space: nowrap;
    }
    .prompt-pill.urgent {
      color: var(--gold);
      background: var(--gold-bg);
      border-color: var(--gold-border);
    }
    .btn {
      background: var(--bg-soft);
      color: var(--ink);
      border: 1px solid var(--border);
      border-radius: 7px;
      padding: 2px 9px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      line-height: 1.4;
    }
    .bar.compact-pill .btn,
    .bar.slim-collapsed .btn {
      background: var(--bg);
      border-radius: 999px;
      padding: 1px 8px;
      font-size: 10.5px;
    }
    .btn:hover { border-color: var(--jade); color: var(--jade); }
  `;

  const bar = document.createElement('div');
  bar.className = 'bar';

  // Start group (RTL right): dot + live timer + stitch badge + project + multiplier + separate Qi & Stones pills
  const startGroup = document.createElement('div');
  startGroup.className = 'group';
  const dotEl = document.createElement('span');
  dotEl.className = 'dot';
  const timerEl = document.createElement('span');
  timerEl.className = 'timer';
  const stitchPill = document.createElement('span');
  stitchPill.className = 'pill gold hidden';
  const projPill = document.createElement('span');
  projPill.className = 'pill';
  const multPill = document.createElement('span');
  multPill.className = 'pill jade';
  const qiPill = document.createElement('span');
  qiPill.className = 'pill jade';
  const stonesPill = document.createElement('span');
  stonesPill.className = 'pill gold';
  const buffPill = document.createElement('span');
  buffPill.className = 'pill buff hidden';
  startGroup.append(dotEl, timerEl, stitchPill, projPill, multPill, qiPill, stonesPill, buffPill);

  // Middle group: 8 half-hour checkpoints + clean Arabic countdown pill
  const midGroup = document.createElement('div');
  midGroup.className = 'group';
  const cpStrip = document.createElement('div');
  cpStrip.className = 'cp-strip';
  const cpCells = MATH.CHECKPOINT_LABELS.map((label) => {
    const cell = document.createElement('span');
    cell.className = 'cp';
    cell.textContent = label;
    cpStrip.appendChild(cell);
    return cell;
  });
  const promptEl = document.createElement('span');
  promptEl.className = 'prompt-pill';
  midGroup.append(cpStrip, promptEl);

  // End group (RTL left): Tribulation daily progress + stitch reset + collapse/expand button
  const endGroup = document.createElement('div');
  endGroup.className = 'group';
  const tribPill = document.createElement('span');
  tribPill.className = 'pill';
  const stitchBtn = document.createElement('button');
  stitchBtn.type = 'button';
  stitchBtn.className = 'btn hidden';
  stitchBtn.title = 'إلغاء دمج الجلسة السابقة والبدء بوقت المؤقت الحالي فقط';
  stitchBtn.addEventListener('click', () => {
    if (contextInvalidated) {
      location.reload();
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: 'RESET_STITCH' }, () => {
        if (chrome.runtime.lastError) return;
        lastStopped = null;
        lastKnownSession = null;
        if (activeTimer) {
          const resetStartMs = Date.now() - (liveDomState.rawElapsedSeconds || 0) * 1000;
          activeTimer.carryoverSeconds = 0;
          activeTimer.effectiveStartMs = resetStartMs;
          activeTimer.blockStartMs = resetStartMs;
          activeTimer.pinnedSessionOffer = MATH.shouldPinOfferForSession(hudConfig?.session_offer, resetStartMs, 'session')
            ? hudConfig.session_offer
            : null;
          activeTimer.pinnedTimedOffer = MATH.shouldPinOfferForSession(hudConfig?.timed_offer, resetStartMs, 'timed')
            ? hudConfig.timed_offer
            : null;
        }
        render();
      });
    } catch {
      contextInvalidated = true;
      render();
    }
  });
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'btn';
  toggleBtn.textContent = 'طي';
  toggleBtn.addEventListener('click', () => {
    collapsed = !collapsed;
    try {
      chrome.storage.local.set({ hudCollapsed: collapsed });
    } catch {
      // ignore
    }
    mountHostInPlace(true);
    render();
  });
  endGroup.append(tribPill, stitchBtn, toggleBtn);

  bar.append(startGroup, midGroup, endGroup);
  shadow.append(style, bar);

  function mountHostInPlace(force) {
    if (isMounting) return;
    isMounting = true;
    try {
      const weekAnchor = findWeekTotalAnchor();

      // 1. Collapsed + genuinely ample empty gap (>= 320px) between WEEK TOTAL and Day view: tuck micro-pill inside (0px height, zero wrapping!)
      if (
        collapsed &&
        weekAnchor &&
        weekAnchor.toolbarRow &&
        weekAnchor.leftSlot &&
        weekAnchor.freeGapPx >= 320
      ) {
        const alreadyInPlace =
          mountMode === 'inline-pill' &&
          host.parentElement === weekAnchor.toolbarRow &&
          host.previousElementSibling === weekAnchor.leftSlot;
        if (!alreadyInPlace || force) {
          mountMode = 'inline-pill';
          const maxW = Math.max(240, Math.floor(weekAnchor.freeGapPx - 24));
          host.style.cssText =
            `position:relative;z-index:10;display:inline-flex;align-items:center;flex:0 1 auto;margin-inline:10px auto;max-width:${maxW}px;overflow:hidden;`;
          weekAnchor.leftSlot.insertAdjacentElement('afterend', host);
        }
        return;
      }

      // 2. Full-width Inline Bar strictly OUTSIDE & BELOW the entire "Today · WEEK TOTAL · Calendar" toolbar row (in vertical stack!)
      if (weekAnchor && weekAnchor.stackRow && weekAnchor.stackRow.parentElement) {
        const alreadyInPlace =
          mountMode === 'inline-bar' &&
          host.parentElement === weekAnchor.stackRow.parentElement &&
          host.previousElementSibling === weekAnchor.stackRow;
        if (!alreadyInPlace || force) {
          mountMode = 'inline-bar';
          host.style.cssText =
            'position:relative;z-index:10;display:block;width:100%;flex:0 0 auto;';
          weekAnchor.stackRow.insertAdjacentElement('afterend', host);
        }
        return;
      }

      // 3. Secondary Inline Bar directly below the Top Timer Bar (guaranteed vertical stack parent)
      const topBar = findFullTopTimerBar(null);
      if (topBar && topBar.parentElement && isVerticalStackParent(topBar.parentElement)) {
        const alreadyInPlace =
          mountMode === 'inline-bar' &&
          host.parentElement === topBar.parentElement &&
          host.previousElementSibling === topBar;
        if (!alreadyInPlace || force) {
          mountMode = 'inline-bar';
          host.style.cssText =
            'position:relative;z-index:10;display:block;width:100%;flex:0 0 auto;';
          topBar.insertAdjacentElement('afterend', host);
        }
        return;
      }

      // 4. Non-Timer pages fallback (/reports, /projects, /settings): clean unobtrusive corner pill
      if (mountMode !== 'corner-pill' || host.parentElement !== document.body || force) {
        mountMode = 'corner-pill';
        host.style.cssText =
          'position:fixed;bottom:14px;right:16px;z-index:2147483640;display:inline-flex;width:auto;max-width:calc(100vw - 32px);';
        document.body.appendChild(host);
      }
    } finally {
      isMounting = false;
    }
  }

  function scheduleMount() {
    if (mountDebounceId !== null) return;
    mountDebounceId = window.setTimeout(() => {
      mountDebounceId = null;
      mountHostInPlace(false);
      currentTheme = detectTogglTheme();
      render();
    }, 220);
  }

  const observer = new MutationObserver(() => {
    if (isMounting) return;
    const hrefChanged = location.href !== lastHref;
    if (hrefChanged) {
      lastHref = location.href;
      scheduleMount();
      return;
    }
    if (!document.contains(host)) {
      scheduleMount();
    } else if (mountMode === 'corner-pill' && Date.now() - lastAnchorRetryMs >= 2000) {
      lastAnchorRetryMs = Date.now();
      scheduleMount();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  mountHostInPlace(true);

  function render() {
    currentTheme = detectTogglTheme();
    const isMicroPill = mountMode === 'inline-pill' || mountMode === 'corner-pill';
    const isSlimCollapsed = collapsed && mountMode === 'inline-bar';
    const isCompact = collapsed || isMicroPill;

    const domRunning = Boolean(liveDomState && liveDomState.running);
    const bgRunning = Boolean(activeTimer && activeTimer.running && activeTimer.effectiveStartMs);
    const running = domRunning || (mountMode === 'corner-pill' && bgRunning);

    const rawSeconds = domRunning
      ? liveDomState.rawElapsedSeconds
      : running && activeTimer
        ? Math.max(0, Math.floor((Date.now() - (activeTimer.rawStartMs || activeTimer.effectiveStartMs)) / 1000))
        : 0;

    const cfg = hudConfig || {};
    const nowMs = Date.now();
    const graceMin = cfg;
    const contextRule = cfg.context_rule || 'same_project';
    const liveProjName = (domRunning ? liveDomState.projectName : '') || (activeTimer && activeTimer.projectName) || '';

    // On a Toggl timer page, trust local/DOM-reconciled state (never let 30m cached server block resurrect deleted entries!)
    const effectiveStopped =
      lastDomSync.scanned || mountMode !== 'corner-pill'
        ? lastStopped
        : MATH.resolveEffectiveLastStopped(lastStopped, cfg, nowMs, graceMin, domClearedAtMs);

    let carryoverSeconds = running && activeTimer ? Math.max(0, Math.floor(activeTimer.carryoverSeconds || 0)) : 0;
    // Instant zero-lag carryover when user restarts within grace window before async heartbeat replies
    if (running && carryoverSeconds === 0 && effectiveStopped) {
      const incomingRawStartMs = nowMs - rawSeconds * 1000;
      const instantCarry = MATH.computeStitchedCarryover(
        effectiveStopped,
        liveProjName,
        nowMs,
        graceMin,
        contextRule,
        incomingRawStartMs
      );
      if (instantCarry > 0) {
        carryoverSeconds = instantCarry;
      }
    }
    if (
      carryoverSeconds > 0 &&
      domRunning &&
      contextRule === 'same_project' &&
      liveDomState.projectName &&
      activeTimer &&
      activeTimer.projectName &&
      MATH.normalizeProjectName(liveDomState.projectName) !== MATH.normalizeProjectName(activeTimer.projectName)
    ) {
      carryoverSeconds = 0;
    }

    const graceState = !running
      ? MATH.computeGraceWindowState(effectiveStopped, nowMs, graceMin, cfg.qi_brackets)
      : { active: false, remainingSeconds: 0, totalGraceSeconds: MATH.graceForGap(cfg, nowMs, nowMs) * 60, carryoverSeconds: 0, projectName: '', preservedQiMult: 1.0 };

    const effectiveSeconds = running ? rawSeconds + carryoverSeconds : 0;
    const projMeta = MATH.resolveProjectMetaByName(liveProjName, cfg);
    const resolvedOffers = MATH.resolveSessionBuffOffers(cfg, activeTimer, running);
    const sessionStartMs = running
      ? (carryoverSeconds
          ? (effectiveStopped?.blockStartMs ?? effectiveStopped?.rawStartMs ?? activeTimer?.blockStartMs ?? nowMs - effectiveSeconds * 1000)
          : (activeTimer?.running && typeof activeTimer.blockStartMs === 'number'
              ? activeTimer.blockStartMs
              : nowMs - rawSeconds * 1000))
      : undefined;
    const prog = MATH.computeHudProgress({
      elapsedSeconds: effectiveSeconds,
      qiBrackets: cfg.qi_brackets,
      stoneBrackets: cfg.stone_brackets,
      projectWeight: projMeta.weight,
      stoneWeightCap: cfg.stone_project_weight_cap,
      daoHeartBonusPct: cfg.dao_heart_bonus_pct,
      innerWorldQiBonusPct: cfg.inner_world_qi_bonus_pct,
      innerWorldStoneBonusPct: cfg.inner_world_stones_bonus_pct ?? cfg.inner_world_stone_bonus_pct,
      sessionOffer: resolvedOffers.sessionOffer,
      timedOffer: resolvedOffers.timedOffer,
      startAtMs: sessionStartMs,
      endAtMs: nowMs,
      qiMultiplier: (cfg.meridian_elixir_charges || 0) > 0 && effectiveSeconds >= 900 ? 1.25 : 1.0,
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

    const modeClass =
      mountMode === 'inline-pill'
        ? ' compact-pill'
        : mountMode === 'corner-pill'
          ? ' corner-pill'
          : isSlimCollapsed
            ? ' slim-collapsed'
            : '';
    bar.className = `bar${modeClass}${currentTheme === 'dark' ? ' dark' : ''}`;

    // If extension was reloaded in chrome://extensions while this tab stayed open, show 1-click refresh prompt
    if (contextInvalidated) {
      dotEl.className = 'dot urgent';
      timerEl.textContent = 'تحديث الإضافة';
      timerEl.style.color = 'var(--gold)';
      stitchPill.className = 'pill gold';
      stitchPill.textContent = 'تم تحديث الإضافة — حدّث صفحة Toggl لتفعيل التايمر الجديد';
      projPill.className = 'pill hidden';
      multPill.className = 'pill hidden';
      qiPill.className = 'pill hidden';
      stonesPill.className = 'pill hidden';
      buffPill.className = 'pill hidden';
      midGroup.className = 'group hidden';
      tribPill.className = 'pill hidden';
      stitchBtn.className = 'btn';
      stitchBtn.textContent = 'تحديث الصفحة الآن';
      toggleBtn.className = 'btn hidden';
      return;
    }

    dotEl.className = `dot${running ? (prog.isUrgentPush ? ' urgent' : ' live') : graceState.active ? ' urgent' : ''}`;
    toggleBtn.textContent = collapsed ? 'توسيع' : 'طي';
    toggleBtn.className = mountMode === 'corner-pill' ? 'btn hidden' : 'btn';

    // 1. Live Toggl timer OR live Grace-Window countdown (MM:SS) right after stopping!
    if (running) {
      timerEl.textContent = MATH.formatHms(rawSeconds);
      timerEl.style.color = '';
    } else if (graceState.active) {
      timerEl.textContent = `⏳ ${MATH.formatMmSs(graceState.remainingSeconds)}`;
      timerEl.style.color = 'var(--gold)';
    } else {
      timerEl.textContent = '00:00:00';
      timerEl.style.color = '';
    }

    // 2. Stitch badge (always visible when stitched so user sees exponential growth continuing!)
    if (running && carryoverSeconds > 0) {
      stitchPill.className = 'pill gold';
      stitchPill.innerHTML = isCompact
        ? `<span>مدمج</span><span class="ltr">${MATH.formatHms(effectiveSeconds)}</span>`
        : `<span>مدمج</span><span class="ltr">+${MATH.formatHms(carryoverSeconds)}</span><span class="sep">·</span><span class="ltr">${MATH.formatHms(effectiveSeconds)}</span>`;
    } else if (!running && graceState.active && !isCompact) {
      stitchPill.className = 'pill gold';
      stitchPill.innerHTML = `<span>استراحة مسموحة · الدمج محفوظ</span><span class="ltr">${MATH.formatHms(graceState.carryoverSeconds)}</span>`;
    } else {
      stitchPill.className = 'pill gold hidden';
    }

    // 3. Project + Weight pill (clean isolated LTR name + weight, never flipped)
    if (running) {
      if (isCompact) {
        projPill.className = 'pill hidden';
      } else {
        projPill.className = 'pill';
        projPill.textContent = '';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'ltr';
        nameSpan.textContent = projMeta.name || 'خلوة نشطة';
        projPill.appendChild(nameSpan);
        if (projMeta.matched) {
          const sepSpan = document.createElement('span');
          sepSpan.className = 'sep';
          sepSpan.textContent = '·';
          const wSpan = document.createElement('span');
          wSpan.className = 'ltr';
          wSpan.textContent = `×${projMeta.weight.toFixed(1)}`;
          projPill.append(sepSpan, wSpan);
        }
      }
    } else if (graceState.active) {
      projPill.className = 'pill gold';
      projPill.textContent = isMicroPill
        ? `يُكمل ×${graceState.preservedQiMult.toFixed(2)}`
        : graceState.projectName
          ? `السابق: ${graceState.projectName}`
          : 'نافذة دمج نشطة';
    } else {
      projPill.textContent = isMicroPill ? 'متوقف' : 'محراب الصقل — في انتظار التايمر';
      projPill.className = 'pill';
    }

    // 4. Multiplier, Qi, and Stones as clean separate pills (zero RTL/LTR collision!)
    if (running) {
      multPill.className = isMicroPill && carryoverSeconds === 0 ? 'pill jade hidden' : 'pill jade';
      multPill.innerHTML = isMicroPill
        ? `<span class="ltr">×${prog.currentQiMult.toFixed(2)}</span>`
        : `<span>مضاعف</span><span class="ltr">×${prog.currentQiMult.toFixed(2)}</span>`;

      qiPill.className = 'pill jade';
      qiPill.innerHTML = `<span class="ltr">+${prog.estimatedQi} Qi</span>`;
      qiPill.title = buffSummary.qiTooltip;

      stonesPill.className = isMicroPill ? 'pill gold hidden' : 'pill gold';
      stonesPill.innerHTML = `<span class="ltr">+${prog.estimatedStones}</span><span>حجر</span>`;
    } else if (graceState.active) {
      multPill.className = isMicroPill ? 'pill jade hidden' : 'pill jade';
      multPill.innerHTML = `<span>يُكمل على</span><span class="ltr">×${graceState.preservedQiMult.toFixed(2)}</span>`;
      qiPill.className = 'pill jade hidden';
      qiPill.title = '';
      stonesPill.className = 'pill gold hidden';
    } else {
      multPill.className = 'pill jade hidden';
      qiPill.className = 'pill jade hidden';
      qiPill.title = '';
      if (isCompact) {
        stonesPill.className = 'pill hidden';
      } else {
        stonesPill.className = 'pill';
        stonesPill.textContent = `سماح الراحة: ${graceState.totalGraceSeconds / 60}د`;
      }
    }

    // 4b. Active / Armed Shop Buff Pill (safe DOM nodes — zero innerHTML with user titles!)
    if (buffSummary.hasPill) {
      const toneCls = buffSummary.tone === 'active' ? 'jade' : buffSummary.tone === 'waiting' ? 'gold' : 'buff';
      buffPill.className = `pill ${toneCls}`;
      buffPill.title = buffSummary.tooltip;
      buffPill.textContent = '';
      const segs = isCompact ? buffSummary.compactSegments : buffSummary.pillSegments;
      segs.forEach((seg, idx) => {
        if (idx > 0) {
          const sep = document.createElement('span');
          sep.className = 'sep';
          sep.textContent = '·';
          buffPill.appendChild(sep);
        }
        if (seg.text) buffPill.appendChild(document.createTextNode(seg.text));
        if (seg.ltr) {
          const s = document.createElement('span');
          s.className = 'ltr';
          s.textContent = seg.ltr;
          buffPill.appendChild(s);
        }
        if (seg.tail) buffPill.appendChild(document.createTextNode(seg.tail));
        if (seg.tailLtr) {
          const s2 = document.createElement('span');
          s2.className = 'ltr';
          s2.textContent = seg.tailLtr;
          buffPill.appendChild(s2);
        }
        if (seg.end) buffPill.appendChild(document.createTextNode(seg.end));
      });
    } else {
      buffPill.className = 'pill buff hidden';
      buffPill.title = '';
      buffPill.textContent = '';
    }

    // 5. Middle group: 8 checkpoints + natural Arabic countdown pill (no awkward arrows or flipped parens)
    const urgent = (running && prog.isUrgentPush) || (!running && graceState.active && graceState.remainingSeconds <= 120);
    if (isMicroPill) {
      midGroup.className = 'group hidden';
    } else if (isSlimCollapsed) {
      cpStrip.className = 'cp-strip hidden';
      if (running && !prog.isPastFourHours && prog.secondsToNextMilestone !== null) {
        midGroup.className = 'group';
        promptEl.className = `prompt-pill${urgent ? ' urgent' : ''}`;
        promptEl.innerHTML = `<span>${urgent ? 'شدّ شوية · باقي' : 'باقي'}</span><span class="ltr">${MATH.formatHms(prog.secondsToNextMilestone)}</span><span>على ${prog.nextMilestoneLabel}</span>`;
      } else if (!running && graceState.active) {
        midGroup.className = 'group';
        promptEl.className = 'prompt-pill urgent';
        promptEl.innerHTML = `<span>ابدأ قبل الصفر لإكمال</span><span class="ltr">${MATH.formatHms(graceState.carryoverSeconds)}</span>`;
      } else {
        midGroup.className = 'group hidden';
      }
    } else {
      midGroup.className = 'group';
      cpStrip.className = 'cp-strip';
      const displaySecForCp = running ? effectiveSeconds : graceState.active ? graceState.carryoverSeconds : 0;
      MATH.CHECKPOINTS_MIN.forEach((cpMin, idx) => {
        const done = displaySecForCp >= cpMin * 60;
        const isNext = running && prog.nextMilestoneMin === cpMin;
        cpCells[idx].className = `cp${done ? ' done' : isNext ? ' next' : ''}`;
      });

      promptEl.className = `prompt-pill${urgent || (!running && graceState.active) ? ' urgent' : ''}`;
      if (!running && graceState.active) {
        promptEl.innerHTML = `<span>ابدأ جلسة قبل</span><span class="ltr">00:00</span><span>ليُكمل النمو من</span><span class="ltr">${MATH.formatHms(graceState.carryoverSeconds)}</span>`;
      } else if (!running) {
        promptEl.textContent = 'ابدأ مؤقت Toggl لمتابعة المحطات تلقائياً';
      } else if (prog.isPastFourHours) {
        promptEl.textContent = 'تجاوزت 4 ساعات — يُنصح باستراحة قريباً';
      } else if (prog.secondsToNextMilestone !== null) {
        const lead = urgent ? 'شدّ شوية · باقي' : 'باقي';
        promptEl.innerHTML = `<span>${lead}</span><span class="ltr">${MATH.formatHms(prog.secondsToNextMilestone)}</span><span>على ${prog.nextMilestoneLabel}</span><span class="ltr">(×${(prog.nextQiMult || 1).toFixed(2)})</span>`;
      }
    }

    // 6. Daily Focus Tribulation progress
    const reqMin = Number(cfg.tribulation_daily_min_minutes || 0);
    if (cfg.tribulation_enabled !== false && reqMin > 0 && !isMicroPill) {
      if (cfg.tribulation_is_rest_day || cfg.tribulation_leave_active) {
        tribPill.className = 'pill jade';
        tribPill.textContent = cfg.tribulation_leave_active
          ? isSlimCollapsed
            ? 'إجازة ✓'
            : 'المحنة: إجازة ✓'
          : isSlimCollapsed
            ? 'راحة ✓'
            : 'المحنة: يوم راحة ✓';
      } else {
        const baseTodaySec =
          cfg.today_active_seconds !== undefined
            ? Number(cfg.today_active_seconds || 0)
            : Number(cfg.today_focus_minutes || 0) * 60;
        const liveTotalMin = Math.floor((baseTodaySec + rawSeconds) / 60);
        const met = liveTotalMin >= reqMin;
        tribPill.className = `pill ${met ? 'jade' : 'gold'}`;
        tribPill.innerHTML = met
          ? `<span>المحنة</span><span class="ltr">${liveTotalMin}/${reqMin}د</span><span>✓</span>`
          : `<span>المحنة</span><span class="ltr">${liveTotalMin}/${reqMin}د</span>`;
      }
    } else {
      tribPill.className = 'pill hidden';
    }

    if ((running && carryoverSeconds > 0 || !running && graceState.active) && !isCompact) {
      stitchBtn.className = 'btn';
      stitchBtn.textContent = 'تصفير الدمج';
    } else {
      stitchBtn.className = 'btn hidden';
    }
  }

  function buildSessionSnapshot(domState, nowMs) {
    const cfg = hudConfig || {};
    const graceMin = cfg;
    const contextRule = cfg.context_rule || 'same_project';
    const rawSec = Math.max(0, Math.floor(domState.rawElapsedSeconds || 0));
    let carrySec = activeTimer && activeTimer.running ? Math.max(0, Math.floor(activeTimer.carryoverSeconds || 0)) : 0;
    if (carrySec === 0 && lastKnownSession && lastKnownSession.carryoverSeconds > 0 && lastDomRunning === true) {
      carrySec = lastKnownSession.carryoverSeconds;
    }
    if (carrySec === 0) {
      const effectiveStopped = MATH.resolveEffectiveLastStopped(lastStopped, cfg, nowMs, graceMin);
      if (effectiveStopped) {
        const instantCarry = MATH.computeStitchedCarryover(
          effectiveStopped,
          domState.projectName || '',
          nowMs,
          graceMin,
          contextRule,
          nowMs - rawSec * 1000
        );
        if (instantCarry > 0) carrySec = instantCarry;
      }
    }
    const totalSec = rawSec + carrySec;
    const rawStartMs = nowMs - rawSec * 1000;
    const blockStartMs =
      (activeTimer && typeof activeTimer.blockStartMs === 'number' ? activeTimer.blockStartMs : null) ??
      (lastKnownSession && typeof lastKnownSession.blockStartMs === 'number' ? lastKnownSession.blockStartMs : null) ??
      (carrySec > 0 ? nowMs - totalSec * 1000 : rawStartMs);
    return {
      rawElapsedSeconds: rawSec,
      carryoverSeconds: carrySec,
      totalSeconds: totalSec,
      rawStartMs,
      effectiveStartMs: nowMs - totalSec * 1000,
      blockStartMs,
      pinnedSessionOffer: (activeTimer && activeTimer.pinnedSessionOffer) || (lastKnownSession && lastKnownSession.pinnedSessionOffer) || null,
      pinnedTimedOffer: (activeTimer && activeTimer.pinnedTimedOffer) || (lastKnownSession && lastKnownSession.pinnedTimedOffer) || null,
      projectName: domState.projectName || (activeTimer && activeTimer.projectName) || '',
      sessionKey: (activeTimer && activeTimer.sessionKey) || (lastKnownSession && lastKnownSession.sessionKey) || String(nowMs),
      updatedAtMs: nowMs,
    };
  }

  function tick() {
    if (!chrome.runtime || !chrome.runtime.id) {
      contextInvalidated = true;
      render();
      return;
    }

    if (!document.contains(host)) {
      mountHostInPlace(true);
    }

    const domState = detectTogglDomTimer();
    const now = Date.now();

    // On non-Timer pages (/reports, /projects) without a timer bar, never falsely report the timer as stopped
    if (!domState.running && !domState.hasTimerBar) {
      render();
      return;
    }

    // Instant stop when Start/Play button visibly replaces Stop button (or Stop button was clicked); 1s debounce otherwise
    let effectiveDomRunning = domState.running;
    let stoppedAtMs = null;
    let stoppedSessionPayload = null;
    if (domState.running) {
      missStreak = 0;
      firstMissAtMs = null;
      pendingStopClickAtMs = null;
      liveDomState = domState;
      lastKnownSession = buildSessionSnapshot(domState, now);
    } else if (lastDomRunning === true || pendingStopClickAtMs !== null) {
      // Never falsely confirm a Stop just because the top timer bar scrolled above the viewport!
      if (domState.barScrolledOut && pendingStopClickAtMs === null) {
        render();
        return;
      }
      if (firstMissAtMs === null) firstMissAtMs = pendingStopClickAtMs || now;
      missStreak += 1;
      const confirmedStop = domState.hasStartBtn || pendingStopClickAtMs !== null || missStreak >= 2;
      if (!confirmedStop) {
        render();
        return;
      }
      effectiveDomRunning = false;
      stoppedAtMs = firstMissAtMs;

      // Advance snapshot to exact stop moment and populate local lastStopped immediately (zero lag!)
      let finalSnap = lastKnownSession;
      if (!finalSnap && activeTimer && activeTimer.running && activeTimer.effectiveStartMs) {
        const computedTotal = Math.max(0, Math.floor((stoppedAtMs - activeTimer.effectiveStartMs) / 1000));
        finalSnap = {
          rawElapsedSeconds: Math.max(0, computedTotal - (activeTimer.carryoverSeconds || 0)),
          carryoverSeconds: activeTimer.carryoverSeconds || 0,
          totalSeconds: computedTotal,
          rawStartMs: activeTimer.rawStartMs || null,
          effectiveStartMs: activeTimer.effectiveStartMs,
          blockStartMs: typeof activeTimer.blockStartMs === 'number' ? activeTimer.blockStartMs : activeTimer.effectiveStartMs,
          pinnedSessionOffer: activeTimer.pinnedSessionOffer || null,
          pinnedTimedOffer: activeTimer.pinnedTimedOffer || null,
          projectName: activeTimer.projectName || liveDomState.projectName || '',
          sessionKey: activeTimer.sessionKey || String(stoppedAtMs),
          updatedAtMs: stoppedAtMs,
        };
      }
      if (finalSnap) {
        const extraSec = Math.max(0, Math.floor((stoppedAtMs - (finalSnap.updatedAtMs || stoppedAtMs)) / 1000));
        const totalSec = Math.max(
          finalSnap.totalSeconds + extraSec,
          activeTimer && activeTimer.running && activeTimer.effectiveStartMs
            ? Math.max(0, Math.floor((stoppedAtMs - activeTimer.effectiveStartMs) / 1000))
            : 0
        );
        stoppedSessionPayload = {
          ...finalSnap,
          totalSeconds: totalSec,
        };
        if (totalSec >= 10) {
          lastStopped = {
            stoppedAtMs,
            blockStartMs: typeof finalSnap.blockStartMs === 'number' ? finalSnap.blockStartMs : (finalSnap.rawStartMs || null),
            pinnedSessionOffer: finalSnap.pinnedSessionOffer || null,
            pinnedTimedOffer: finalSnap.pinnedTimedOffer || null,
            totalSeconds: totalSec,
            carryoverSeconds: finalSnap.carryoverSeconds || 0,
            rawStartMs: finalSnap.rawStartMs || null,
            projectName: finalSnap.projectName || '',
            sessionKey: finalSnap.sessionKey || String(stoppedAtMs),
          };
        }
      }

      // Reset stale DOM timer caches so the NEXT session never inherits the previous session's duration!
      lastValidDomSeconds = 0;
      lastDomCandidateSec = null;
      lastDomCandidateChangedMs = 0;
      lastTitleSec = null;
      lastTitleChangedMs = 0;
      firstMissAtMs = null;
      pendingStopClickAtMs = null;
      missStreak = 0;
      lastKnownSession = null;
      activeTimer = null;
      liveDomState = domState;
    } else {
      liveDomState = domState;
    }

    const prevDomRunning = lastDomRunning;
    const runningChanged = lastDomRunning !== null && lastDomRunning !== effectiveDomRunning;
    lastDomRunning = effectiveDomRunning;
    if (runningChanged && effectiveDomRunning && prevDomRunning === false) {
      requestFreshHudConfig(true);
    }

    // Live adaptive reconciliation against Today's visible Calendar / List entries (catches deletes & time/duration edits within 1s!)
    let domSyncChanged = false;
    const cfg = hudConfig || {};
    const graceMin = cfg;
    const contextRule = cfg.context_rule || 'same_project';
    const domScan = scanTodayCompletedEntriesFromDom(now, {
      running: effectiveDomRunning,
      rawElapsedSeconds: domState.rawElapsedSeconds,
    });
    lastDomSync = domScan;
    host.dataset.scan = domScan.reason || (domScan.scanned ? 'ok' : 'no-today-hdr');

    if (domScan.scanned) {
      if (!effectiveDomRunning) {
        const rec = MATH.reconcileStoppedWithDomBlock({
          localLastStopped: lastStopped,
          domScanned: true,
          domLatestBlock: domScan.latestBlock,
          nowMs: now,
          graceMinutes: graceMin,
        });
        if (rec.action === 'clear' || rec.action === 'update') {
          lastStopped = rec.lastStopped;
          if (rec.action === 'clear') domClearedAtMs = now;
          domSyncChanged = true;
        }
      } else {
        // While running, adapt carryover live if user edits or deletes the prior entry on the calendar!
        const incomingRawStartMs = now - Math.max(0, Math.floor(domState.rawElapsedSeconds || 0)) * 1000;
        const recForRun = MATH.reconcileStoppedWithDomBlock({
          localLastStopped: lastStopped,
          domScanned: true,
          domLatestBlock: domScan.latestBlock,
          nowMs: incomingRawStartMs,
          graceMinutes: graceMin,
          settleBufferMs: 0,
        });
        if (recForRun.action === 'clear' || recForRun.action === 'update') {
          lastStopped = recForRun.lastStopped;
          if (recForRun.action === 'clear') domClearedAtMs = now;
          domSyncChanged = true;
        }
        const nextCarry = lastStopped
          ? MATH.computeStitchedCarryover(
              lastStopped,
              domState.projectName || '',
              now,
              graceMin,
              contextRule,
              incomingRawStartMs
            )
          : 0;
        if (activeTimer && activeTimer.running && Math.abs((activeTimer.carryoverSeconds || 0) - nextCarry) > 2) {
          activeTimer.carryoverSeconds = nextCarry;
          activeTimer.effectiveStartMs = incomingRawStartMs - nextCarry * 1000;
          domSyncChanged = true;
        }
      }
    }

    // Detect live manual timer edit (jump > 3s from expected 1s progression) or project change -> sync immediately
    const expectedSec =
      lastSentRawElapsed >= 0
        ? lastSentRawElapsed + Math.round((now - lastHeartbeatSentMs) / 1000)
        : domState.rawElapsedSeconds;
    const manualEditDetected =
      effectiveDomRunning &&
      !domState.editing &&
      lastSentRawElapsed >= 0 &&
      Math.abs(domState.rawElapsedSeconds - expectedSec) > 3;
    const projectChanged = effectiveDomRunning && domState.projectName !== lastSentProject;

    if (runningChanged || domSyncChanged || manualEditDetected || projectChanged || now - lastHeartbeatSentMs >= 5000) {
      lastHeartbeatSentMs = now;
      lastSentRawElapsed = effectiveDomRunning ? domState.rawElapsedSeconds : -1;
      lastSentProject = effectiveDomRunning ? domState.projectName : '';
      const reqSeq = ++heartbeatSeq;
      try {
        chrome.runtime.sendMessage(
          {
            type: 'TIMER_HEARTBEAT',
            ...domState,
            running: effectiveDomRunning,
            stoppedAtMs,
            stoppedSession: stoppedSessionPayload,
            domSync: domScan,
          },
          (res) => {
            if (chrome.runtime.lastError) {
              if (/invalidated/i.test(String(chrome.runtime.lastError.message || ''))) {
                contextInvalidated = true;
                render();
              }
              return;
            }
            // Drop out-of-order stale async responses so they never overwrite newer DOM reconciliations
            if (!res || reqSeq < heartbeatSeq) return;
            if (res.hudConfig) hudConfig = res.hudConfig;
            if (typeof res.domClearedAtMs === 'number') domClearedAtMs = res.domClearedAtMs;
            activeTimer = res.activeTimer || null;
            if (res.lastStopped) {
              lastStopped = res.lastStopped;
            } else if (!stoppedSessionPayload && 'lastStopped' in res) {
              lastStopped = null;
            }
            render();
          }
        );
      } catch {
        contextInvalidated = true;
        render();
      }
    } else {
      render();
    }
  }

  // Trigger rapid re-check when user clicks inside Toggl's top timer bar (instant stop/start feedback)
  document.addEventListener(
    'click',
    (ev) => {
      if (contextInvalidated) return;
      const timerBar = findFullTopTimerBar(null);
      if (!timerBar || !ev.target || !timerBar.contains(ev.target)) return;
      const snapNow = Date.now();
      const curDom = detectTogglDomTimer();
      if (curDom.running) {
        lastKnownSession = buildSessionSnapshot(curDom, snapNow);
        lastDomRunning = true;
      }
      window.setTimeout(tick, 180);
      window.setTimeout(tick, 500);
    },
    true
  );

  function requestFreshHudConfig(forceFast) {
    if (contextInvalidated || !chrome.runtime || !chrome.runtime.id) return;
    try {
      chrome.runtime.sendMessage({ type: 'REFRESH_CONFIG_IF_STALE', forceFast: Boolean(forceFast) }, (res) => {
        if (chrome.runtime.lastError || !res || !res.ok) return;
        if (res.config) hudConfig = res.config;
        if (res.activeTimer) activeTimer = res.activeTimer;
        render();
      });
    } catch {
      // ignore
    }
  }

  // Immediately re-sync timer state AND active shop buffs when returning from cult.medolingo.me
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !contextInvalidated) {
      requestFreshHudConfig(false);
      tick();
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'HUD_CONFIG_UPDATED' && msg.config) {
      hudConfig = msg.config;
      if (msg.activeTimer !== undefined) activeTimer = msg.activeTimer;
      render();
    }
  });

  chrome.storage.local.get(['hudCollapsed'], (stored) => {
    if (!chrome.runtime.lastError && stored && typeof stored.hudCollapsed === 'boolean') {
      collapsed = stored.hudCollapsed;
    }
    chrome.runtime.sendMessage({ type: 'GET_HUD_STATE' }, (res) => {
      if (!chrome.runtime.lastError && res && res.ok) {
        hudConfig = res.hudConfig;
        activeTimer = res.activeTimer;
        lastStopped = res.lastStopped || null;
        domClearedAtMs = typeof res.domClearedAtMs === 'number' ? res.domClearedAtMs : 0;
      }
      mountHostInPlace(true);
      render();
      tick();
    });
  });

  window.setInterval(tick, 1000);
})();
