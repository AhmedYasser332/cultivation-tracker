/* Pure Toggl Track DOM scanner: timer bar detection, calendar/list scraping, theme & toolbar anchors. */
(function (root) {
  const HMS_RE = /(?<!\d)(\d{1,2}):([0-5]\d):([0-5]\d)(?!\d)/;
  const WEEK_TOTAL_RE = /^week\s*total\b/i;
  const VIEW_BTN_RE = /^(Calendar|List view|Timesheet|Day view|Week view)$/i;
  const WEEKDAY_NAMES = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  const WEEKDAY_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const WEEKDAY_RE = /\b(SUNDAY|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUN|MON|TUE|WED|THU|FRI|SAT)\b/i;

  function parseHmsToSeconds(text) {
    const m = HMS_RE.exec(String(text || ''));
    return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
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
    return parseFloat(cs.opacity || '1') > 0.08;
  }

  function readControlLabel(el) {
    if (!el) return '';
    return [el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('data-testid')]
      .filter(Boolean)
      .join(' ');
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
    while (cur && cur.parentElement && cur.parentElement !== parent) cur = cur.parentElement;
    return cur && cur.parentElement === parent ? cur : null;
  }

  function createDomScanner(MATH, getCtx) {
    let lastValidDomSeconds = 0;
    let lastDomCandidateSec = null;
    let lastDomCandidateChangedMs = 0;
    let lastTitleSec = null;
    let lastTitleChangedMs = 0;

    function resetCaches() {
      lastValidDomSeconds = 0;
      lastDomCandidateSec = null;
      lastDomCandidateChangedMs = 0;
      lastTitleSec = null;
      lastTitleChangedMs = 0;
    }

    function readElementFillColorKind(el) {
      if (!el) return 'none';
      const nodes = [el, ...Array.from(el.querySelectorAll('div, span, svg, circle, rect, path, polygon')).slice(0, 12)];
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
      const rootEl = topBar || document.body;
      let hasIdle = false;
      let hasRunning = false;
      for (const el of rootEl.querySelectorAll('input, textarea, [data-placeholder], span, div, p')) {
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
      const rootEl = topBar || document;
      const btns = rootEl.querySelectorAll(
        'button, [role="button"], [data-testid*="timer" i], [data-testid*="stop" i], [data-testid*="start" i]'
      );
      for (const btn of btns) {
        if (!isElementTrulyVisible(btn)) continue;
        const rect = btn.getBoundingClientRect();
        if (rect.top < -5 || rect.top > 105 || rect.width < 24 || rect.height < 24) continue;
        const labelKind = MATH.classifyTimerControlLabel(readControlLabel(btn));
        if (labelKind === 'stop') { if (!stopBtn) stopBtn = btn; continue; }
        if (labelKind === 'start') { if (!startBtn) startBtn = btn; continue; }
        if (
          rect.left >= Math.max(240, window.innerWidth * 0.4) &&
          rect.width >= 26 && rect.width <= 64 &&
          rect.height >= 26 && rect.height <= 64 &&
          Math.abs(rect.width - rect.height) <= 10
        ) {
          const colorKind = readElementFillColorKind(btn);
          if (colorKind === 'stop' && !colorStopBtn) colorStopBtn = btn;
          else if (colorKind === 'start' && !colorStartBtn) colorStartBtn = btn;
        }
      }
      return { stopBtn: stopBtn || (!startBtn ? colorStopBtn : null), startBtn: startBtn || (!stopBtn ? colorStartBtn : null) };
    }

    function findTopBarAnchorElement() {
      const inputs = document.querySelectorAll(
        'input[placeholder*="working on" i], input[placeholder*="description" i], textarea[placeholder*="working on" i], textarea[placeholder*="description" i], [data-placeholder*="working on" i], [data-placeholder*="description" i]'
      );
      for (const input of inputs) {
        const rect = input.getBoundingClientRect();
        if (isVisibleRect(rect) && rect.top >= -5 && rect.top <= 110) return input;
      }
      for (const el of document.querySelectorAll('span, div, time, button, input')) {
        if (el.tagName !== 'INPUT' && el.children.length > 1) continue;
        const rect = el.getBoundingClientRect();
        if (!isVisibleRect(rect) || rect.top < -5 || rect.top > 100) continue;
        const val = String(el.tagName === 'INPUT' ? el.value : el.textContent || '').trim();
        if (!val || val.length > 40) continue;
        if (/^what are you working on\??$/i.test(val) || /^add a description$/i.test(val) || (rect.left > 240 && HMS_RE.test(val))) {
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
        if (rect.width >= 480 && rect.height >= 40 && rect.top >= -5 && rect.top <= 120) best = node;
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

      const activeEl = document.activeElement;
      if (activeEl && activeEl.tagName === 'INPUT' && timerBar && timerBar.contains(activeEl)) {
        const ph = String(activeEl.getAttribute('placeholder') || '');
        const aria = String(activeEl.getAttribute('aria-label') || '');
        if (!/description|working/i.test(ph + ' ' + aria)) {
          const activeSec = parseHmsToSeconds(activeEl.value);
          if (activeSec !== null) return { seconds: activeSec, editing: true };
          if (/\d/.test(String(activeEl.value || ''))) return { seconds: lastValidDomSeconds, editing: true };
        }
      }

      const stopRect = stopBtn ? stopBtn.getBoundingClientRect() : null;
      const barRect = timerBar ? timerBar.getBoundingClientRect() : null;
      const targetX = stopRect ? stopRect.left : barRect ? barRect.right - 95 : window.innerWidth - 110;
      const targetY = stopRect ? stopRect.top + stopRect.height / 2 : barRect ? barRect.top + barRect.height / 2 : 34;
      const rootEl = timerBar || (stopBtn ? stopBtn.parentElement : null);
      const candidates = [];

      if (rootEl) {
        for (const el of rootEl.querySelectorAll('span, time, div, button, input')) {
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
          const matchesTitleBonus = titleSec !== null && Math.abs(sec - titleSec) <= 2 ? -200 : 0;
          candidates.push({ sec, score: dx + dy * 4 - fontSize * 3 + (isUnfocusedInput ? 120 : 0) + matchesTitleBonus });
        }
      }

      candidates.sort((a, b) => a.score - b.score);
      let pickedSec = candidates.length > 0 ? candidates[0].sec : null;
      if (pickedSec !== null) {
        if (pickedSec !== lastDomCandidateSec) {
          lastDomCandidateSec = pickedSec;
          lastDomCandidateChangedMs = now;
        }
        if (now - lastDomCandidateChangedMs >= 2500 && titleIsActivelyTicking && titleSec !== null) {
          pickedSec = titleSec;
        }
        return { seconds: pickedSec, editing: false };
      }
      return titleSec !== null ? { seconds: titleSec, editing: false } : { seconds: 0, editing: false };
    }

    function detectProjectInTimerBar(timerBar) {
      if (!timerBar) return '';
      const { hudConfig } = getCtx();
      const known = hudConfig && Array.isArray(hudConfig.toggl_projects) ? hudConfig.toggl_projects : [];
      if (known.length > 0) {
        const knownByNorm = new Map();
        for (const p of known) {
          const norm = MATH.normalizeProjectName(p && p.name);
          if (norm) knownByNorm.set(norm, String(p.name).trim());
        }
        for (const el of timerBar.querySelectorAll('button, [role="button"], span, a, div')) {
          if (el.children.length > 4) continue;
          const txt = String(el.textContent || '').trim();
          if (!txt || txt.length > 90) continue;
          const norm = MATH.normalizeProjectName(txt);
          if (knownByNorm.has(norm)) return knownByNorm.get(norm);
        }
      }

      const projEl = timerBar.querySelector('[data-testid*="project" i], button[aria-label*="project" i]');
      if (projEl) {
        const cleaned = String(projEl.textContent || '').replace(/^[\s\u2022\u00B7\u25CF\u25AA\u25B8\-–—]+/, '').trim();
        if (cleaned && !/^(?:\+?\s*project|create a project|add a description)$/i.test(cleaned)) return cleaned;
      }

      for (const btn of timerBar.querySelectorAll('button, [role="button"]')) {
        const txt = String(btn.textContent || '').trim();
        if (!txt || txt.length < 2 || txt.length > 70 || HMS_RE.test(txt)) continue;
        if (/^(?:\+?\s*project|create a project|add a description|stop|start|\$)$/i.test(txt)) continue;
        const hasBulletPrefix = /^[\u2022\u00B7\u25CF\u25AA]/.test(txt);
        const hasColorDot = Boolean(btn.querySelector('span[style*="background"], div[style*="background"], svg circle'));
        if (hasBulletPrefix || hasColorDot) return txt.replace(/^[\s\u2022\u00B7\u25CF\u25AA\u25B8\-–—]+/, '').trim();
      }
      return '';
    }

    function matchKnownProjectInText(rawText) {
      const { hudConfig } = getCtx();
      const known = hudConfig && Array.isArray(hudConfig.toggl_projects) ? hudConfig.toggl_projects : [];
      if (known.length === 0 || !rawText) return '';
      const normFull = MATH.normalizeProjectName(rawText);
      if (!normFull) return '';
      let best = '';
      for (const p of known) {
        const pName = String((p && p.name) || '').trim();
        const pNorm = MATH.normalizeProjectName(pName);
        if (pNorm && normFull.includes(pNorm) && pName.length > best.length) best = pName;
      }
      return best;
    }

    function findDayNumberLeafIn(container) {
      if (!container) return null;
      for (const leaf of container.querySelectorAll('span, div, p, button, time')) {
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

      for (const el of document.querySelectorAll('span, div, p, button')) {
        if (el.children.length > 2) continue;
        const txt = String(el.textContent || '').trim();
        if (!txt || txt.length > 25 || /^today\b/i.test(txt)) continue;
        const m = WEEKDAY_RE.exec(txt);
        if (!m) continue;
        const rect = el.getBoundingClientRect();
        if (!isVisibleRect(rect) || rect.top < -80 || rect.top > 560) continue;
        const token = m[1].toUpperCase();
        let dowIdx = WEEKDAY_NAMES.indexOf(token);
        if (dowIdx < 0) dowIdx = WEEKDAY_SHORT.indexOf(token);
        if (dowIdx < 0) continue;

        let container = el.parentElement;
        let dayNum = null;
        for (let d = 0; container && d < 5 && container !== document.body; d += 1) {
          if (container.getBoundingClientRect().height > 120) break;
          const wdMatches = String(container.innerText || container.textContent || '').match(weekdayGlobalRe);
          if (wdMatches && wdMatches.length > 1) break;
          const leafDay = findDayNumberLeafIn(container);
          if (leafDay !== null) { dayNum = leafDay; break; }
          container = container.parentElement;
        }
        if (!container || dayNum === null || seenContainers.has(container)) continue;
        seenContainers.add(container);
        headers.push({ dayNum, dowIdx, rect: container.getBoundingClientRect() });
      }

      if (headers.length > 0) {
        const todayHdr = headers.find((h) => h.dayNum === todayDay && h.dowIdx === todayDow);
        if (!todayHdr) return null;
        const rowHeaders = headers
          .filter((h) => Math.abs(h.rect.top - todayHdr.rect.top) < 40)
          .sort((a, b) => a.rect.left - b.rect.left);
        if (rowHeaders.length <= 1) return { minX: 0, maxX: Infinity, minY: todayHdr.rect.bottom - 12 };
        const idx = rowHeaders.findIndex((h) => h.dayNum === todayDay && h.dowIdx === todayDow);
        const prev = idx > 0 ? rowHeaders[idx - 1] : null;
        const next = idx >= 0 && idx < rowHeaders.length - 1 ? rowHeaders[idx + 1] : null;
        return {
          minX: prev ? (prev.rect.right + todayHdr.rect.left) / 2 : todayHdr.rect.left - 30,
          maxX: next ? (todayHdr.rect.right + next.rect.left) / 2 : todayHdr.rect.right + 30,
          minY: todayHdr.rect.bottom - 12,
        };
      }

      let hasTodayBtn = false;
      let hasDayViewBtn = false;
      for (const el of document.querySelectorAll('button, [role="button"], span')) {
        const rect = el.getBoundingClientRect();
        if (!isVisibleRect(rect) || rect.top < -80 || rect.top > 320) continue;
        const t = String(el.textContent || '').trim();
        if (/^today\s*[·•-]/i.test(t) || /^today$/i.test(t)) hasTodayBtn = true;
        if (/^day\s+view$/i.test(t)) hasDayViewBtn = true;
      }
      return hasTodayBtn && hasDayViewBtn ? { minX: 0, maxX: Infinity, minY: 100 } : null;
    }

    function hasRunningDiagonalStripe(cardEl) {
      if (!cardEl) return false;
      const nodes = [cardEl, ...Array.from(cardEl.querySelectorAll('div, span')).slice(0, 6)];
      return nodes.some((node) => (getComputedStyle(node).backgroundImage || '').includes('repeating-linear-gradient'));
    }

    function scanTodayCompletedEntriesFromDom(nowMs, domState) {
      const cfg = getCtx().hudConfig || {};
      const contextRule = cfg.context_rule || 'same_project';
      const excludeRunning =
        domState && domState.running
          ? {
              runningStartMs: nowMs - Math.max(0, Math.floor(domState.rawElapsedSeconds || 0)) * 1000,
              rawElapsedSeconds: Math.max(0, Math.floor(domState.rawElapsedSeconds || 0)),
              nowMs,
            }
          : null;

      const calBounds = findTodayCalendarHeaderBounds(nowMs);
      if (calBounds) {
        const topTimerBar = findFullTopTimerBar(null);
        const entries = [];
        for (const el of document.querySelectorAll('div, span, p')) {
          if (el.children.length > 5 || (topTimerBar && topTimerBar.contains(el))) continue;
          const txt = String(el.textContent || '').trim();
          if (!txt || txt.length < 12 || txt.length > 160 || !txt.includes('(') || !txt.includes(':')) continue;
          const parsed = MATH.parseTogglTimeRangeText(txt, nowMs);
          if (!parsed) continue;
          const rect = el.getBoundingClientRect();
          if (!isVisibleRect(rect)) continue;
          const cx = (rect.left + rect.right) / 2;
          if (cx < calBounds.minX || cx > calBounds.maxX) continue;

          let card = el;
          for (let up = 0; up < 3 && card.parentElement && card.parentElement !== document.body; up += 1) {
            const p = card.parentElement;
            if (p.getBoundingClientRect().height > 1200) break;
            const matches = String(p.textContent || '').match(/\(\s*\d{1,2}:[0-5]\d(?:\s*(?:AM|PM))?\s*[-–—]\s*\d{1,2}:[0-5]\d(?:\s*(?:AM|PM))?\s*\)/gi);
            if (matches && matches.length > 1) break;
            card = p;
          }
          entries.push({ ...parsed, projectName: matchKnownProjectInText(card.innerText || card.textContent || ''), isRunningVisual: hasRunningDiagonalStripe(card) });
        }
        const latestBlock = MATH.buildLatestStitchedBlockFromEntries(entries, cfg, contextRule, excludeRunning, cfg);
        return { scanned: true, latestBlock, reason: latestBlock ? 'ok' : 'no-entries' };
      }

      let todaySection = null;
      for (const el of document.querySelectorAll('h2, h3, h4, span, div, p')) {
        if (el.children.length > 1) continue;
        if (!/^today$/i.test(String(el.textContent || '').trim())) continue;
        const rect = el.getBoundingClientRect();
        if (!isVisibleRect(rect) || rect.top < 120 || rect.top > 500) continue;
        let node = el.parentElement;
        for (let d = 0; node && d < 5 && node !== document.body; d += 1) {
          if (/\byesterday\b/i.test(String(node.textContent || ''))) break;
          if (node.getBoundingClientRect().height >= 70) todaySection = node;
          node = node.parentElement;
        }
        if (todaySection) break;
      }

      if (todaySection) {
        const entries = [];
        for (const row of todaySection.querySelectorAll('div, li, tr')) {
          const rRect = row.getBoundingClientRect();
          if (!isVisibleRect(rRect) || rRect.height < 28 || rRect.height > 120) continue;
          const rTxt = String(row.textContent || '');
          if (rTxt.length > 260) continue;
          const rangeMatches = rTxt.match(/\d{1,2}:[0-5]\d(?:\s*(?:AM|PM))?\s*[-–—]\s*\d{1,2}:[0-5]\d(?:\s*(?:AM|PM))?/gi);
          if (!rangeMatches || rangeMatches.length !== 1) continue;
          const durSec = parseHmsToSeconds(rTxt);
          const parsed = MATH.parseTogglTimeRangeText(rTxt, nowMs, durSec);
          if (!parsed) continue;
          entries.push({ ...parsed, projectName: matchKnownProjectInText(rTxt), isRunningVisual: false });
        }
        const latestBlock = MATH.buildLatestStitchedBlockFromEntries(entries, cfg, contextRule, excludeRunning, cfg);
        return { scanned: true, latestBlock, reason: latestBlock ? 'list-ok' : 'list-empty' };
      }

      return { scanned: false, latestBlock: null, reason: 'no-today-hdr' };
    }

    function findWeekTotalAnchor() {
      let weekSeed = null;
      for (const el of document.querySelectorAll('span, div, p')) {
        if (el.children.length > 2) continue;
        if (WEEK_TOTAL_RE.test(String(el.textContent || '').trim())) {
          const rect = el.getBoundingClientRect();
          if (isVisibleRect(rect) && rect.top >= 40 && rect.top <= 240) { weekSeed = el; break; }
        }
      }
      let viewSeed = null;
      for (const btn of document.querySelectorAll('button, a, [role="tab"]')) {
        if (VIEW_BTN_RE.test(String(btn.textContent || '').trim())) {
          const rect = btn.getBoundingClientRect();
          if (isVisibleRect(rect) && rect.top >= 40 && rect.top <= 260) { viewSeed = btn; break; }
        }
      }
      const primarySeed = weekSeed || viewSeed;
      if (!primarySeed) return null;

      let toolbarRow = null;
      if (weekSeed && viewSeed) {
        let node = weekSeed.parentElement;
        for (let depth = 0; node && depth < 10 && node !== document.body; depth += 1) {
          if (node.contains(viewSeed)) {
            const rect = node.getBoundingClientRect();
            if (rect.width >= 500 && rect.height <= 240) toolbarRow = node;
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
          if (rect.width >= 600 && rect.height >= 34 && rect.top >= 40 && rect.top <= 240) toolbarRow = node;
          node = node.parentElement;
        }
      }
      if (!toolbarRow) return null;

      let stackRow = toolbarRow;
      for (let up = 0; up < 5 && stackRow.parentElement && stackRow.parentElement !== document.body; up += 1) {
        if (isVerticalStackParent(stackRow.parentElement)) break;
        if (stackRow.parentElement.getBoundingClientRect().height <= 260) stackRow = stackRow.parentElement;
        else break;
      }
      if (!stackRow.parentElement || !isVerticalStackParent(stackRow.parentElement)) stackRow = null;

      let leftSlot = null;
      let freeGapPx = 0;
      if (weekSeed && viewSeed && toolbarRow) {
        const cs = getComputedStyle(toolbarRow);
        if ((cs.display === 'flex' || cs.display === 'inline-flex') && cs.flexDirection === 'row') {
          const lSlot = findDirectChildContaining(toolbarRow, weekSeed);
          const rSlot = findDirectChildContaining(toolbarRow, viewSeed);
          if (lSlot && rSlot && lSlot !== rSlot) {
            const lRect = lSlot.getBoundingClientRect();
            const rRect = rSlot.getBoundingClientRect();
            if (Math.abs(lRect.top - rRect.top) < 28 && rRect.left > lRect.right) {
              leftSlot = lSlot;
              freeGapPx = rRect.left - lRect.right;
            }
          }
        }
      }
      return { toolbarRow, stackRow, leftSlot, freeGapPx };
    }

    function isOnTimerPage() {
      return (
        /^\/(?:\d+\/)?timer(?:\/|$|\?)/i.test(location.pathname) ||
        Boolean(findFullTopTimerBar(null)) ||
        Boolean(findWeekTotalAnchor())
      );
    }

    function detectTogglDomTimer() {
      const { activeTimer, liveDomState } = getCtx();
      const timerBar = findFullTopTimerBar(null);
      const titleSeconds = parseHmsToSeconds(document.title);
      if (!timerBar) {
        if (titleSeconds !== null) {
          return {
            running: true, hasTimerBar: true, hasStartBtn: false,
            rawElapsedSeconds: Math.max(0, Math.floor(titleSeconds)),
            projectName: (activeTimer && activeTimer.projectName) || liveDomState.projectName || '',
            description: liveDomState.description || '', editing: false,
          };
        }
        return { running: false, hasTimerBar: isOnTimerPage(), hasStartBtn: false, barScrolledOut: true, rawElapsedSeconds: 0, projectName: '', description: '', editing: false };
      }

      const { stopBtn, startBtn } = scanTopBarTimerControls(timerBar);
      const { hasIdle: hasIdlePlaceholder, hasRunning: hasRunningPlaceholder } = findTopBarPlaceholderState(timerBar);
      const { seconds, editing } = findLiveTimerSecondsNear(stopBtn, timerBar);
      const isRunning = MATH.resolveTopTimerRunningState({
        hasIdlePlaceholder, hasRunningPlaceholder, topBarSeconds: seconds, titleSeconds,
        hasStopBtn: Boolean(stopBtn), hasStartBtn: Boolean(startBtn), editing,
      });

      if (!isRunning) {
        return { running: false, hasTimerBar: true, hasStartBtn: Boolean(startBtn || hasIdlePlaceholder), barScrolledOut: false, rawElapsedSeconds: 0, projectName: '', description: '', editing: false };
      }
      if (!editing && typeof seconds === 'number' && Number.isFinite(seconds)) lastValidDomSeconds = seconds;
      const descInput = timerBar.querySelector('input[placeholder*="working on" i], input[placeholder*="description" i], input[aria-label*="description" i], [data-testid*="description" i]');
      const description = descInput ? String(descInput.value || descInput.textContent || '').trim() : '';
      return {
        running: true, hasTimerBar: true, hasStartBtn: false, barScrolledOut: false,
        rawElapsedSeconds: Math.max(0, Math.floor(seconds || 0)),
        projectName: detectProjectInTimerBar(timerBar), description, editing,
      };
    }

    function detectTogglTheme() {
      try {
        let el = findFullTopTimerBar(null) || document.querySelector('main, [role="main"]') || document.body;
        for (let i = 0; i < 5 && el; i += 1) {
          const m = (getComputedStyle(el).backgroundColor || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
          if (m && (m[4] === undefined || Number(m[4]) > 0.15)) {
            return 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]) < 140 ? 'dark' : 'light';
          }
          el = el.parentElement;
        }
      } catch {
        // Fallback to light theme
      }
      return 'light';
    }

    return {
      findFullTopTimerBar,
      findWeekTotalAnchor,
      isVerticalStackParent,
      scanTodayCompletedEntriesFromDom,
      detectTogglDomTimer,
      detectTogglTheme,
      resetCaches,
    };
  }

  root.TogglHudDomScanner = { createDomScanner };
})(typeof globalThis !== 'undefined' ? globalThis : self);
