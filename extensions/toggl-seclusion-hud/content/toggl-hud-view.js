/* Shadow-DOM HUD view creation, layout mounting, and modular state renderer. */
(function (root) {
  function createHudView(MATH, cssText, callbacks) {
    const host = document.createElement('div');
    host.id = 'cultivation-seclusion-hud-host';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = cssText;

    const bar = document.createElement('div');
    bar.className = 'bar';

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

    const endGroup = document.createElement('div');
    endGroup.className = 'group';
    const tribPill = document.createElement('span');
    tribPill.className = 'pill';
    const stitchBtn = document.createElement('button');
    stitchBtn.type = 'button';
    stitchBtn.className = 'btn hidden';
    stitchBtn.title = 'إلغاء دمج الجلسة السابقة والبدء بوقت المؤقت الحالي فقط';
    stitchBtn.addEventListener('click', callbacks.onResetStitch);

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn';
    toggleBtn.textContent = 'طي';
    toggleBtn.addEventListener('click', callbacks.onToggleCollapse);
    endGroup.append(tribPill, stitchBtn, toggleBtn);

    bar.append(startGroup, midGroup, endGroup);
    shadow.append(style, bar);

    let mountMode = 'inline-bar';
    let isMounting = false;

    function mountInPlace(scanner, collapsed, force) {
      if (isMounting) return mountMode;
      isMounting = true;
      try {
        const weekAnchor = scanner.findWeekTotalAnchor();
        if (collapsed && weekAnchor && weekAnchor.toolbarRow && weekAnchor.leftSlot && weekAnchor.freeGapPx >= 320) {
          const already = mountMode === 'inline-pill' && host.parentElement === weekAnchor.toolbarRow && host.previousElementSibling === weekAnchor.leftSlot;
          if (!already || force) {
            mountMode = 'inline-pill';
            const maxW = Math.max(240, Math.floor(weekAnchor.freeGapPx - 24));
            host.style.cssText = `position:relative;z-index:10;display:inline-flex;align-items:center;flex:0 1 auto;margin-inline:10px auto;max-width:${maxW}px;overflow:hidden;`;
            weekAnchor.leftSlot.insertAdjacentElement('afterend', host);
          }
          return mountMode;
        }
        if (weekAnchor && weekAnchor.stackRow && weekAnchor.stackRow.parentElement) {
          const already = mountMode === 'inline-bar' && host.parentElement === weekAnchor.stackRow.parentElement && host.previousElementSibling === weekAnchor.stackRow;
          if (!already || force) {
            mountMode = 'inline-bar';
            host.style.cssText = 'position:relative;z-index:10;display:block;width:100%;flex:0 0 auto;';
            weekAnchor.stackRow.insertAdjacentElement('afterend', host);
          }
          return mountMode;
        }
        const topBar = scanner.findFullTopTimerBar(null);
        if (topBar && topBar.parentElement && scanner.isVerticalStackParent(topBar.parentElement)) {
          const already = mountMode === 'inline-bar' && host.parentElement === topBar.parentElement && host.previousElementSibling === topBar;
          if (!already || force) {
            mountMode = 'inline-bar';
            host.style.cssText = 'position:relative;z-index:10;display:block;width:100%;flex:0 0 auto;';
            topBar.insertAdjacentElement('afterend', host);
          }
          return mountMode;
        }
        if (mountMode !== 'corner-pill' || host.parentElement !== document.body || force) {
          mountMode = 'corner-pill';
          host.style.cssText = 'position:fixed;bottom:14px;right:16px;z-index:2147483640;display:inline-flex;width:auto;max-width:calc(100vw - 32px);';
          document.body.appendChild(host);
        }
        return mountMode;
      } finally {
        isMounting = false;
      }
    }

    function renderInvalidated() {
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
    }

    function renderBuffPill(buffSummary, isCompact) {
      if (!buffSummary.hasPill) {
        buffPill.className = 'pill buff hidden';
        buffPill.title = '';
        buffPill.textContent = '';
        return;
      }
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
    }

    function renderCheckpointsAndPrompt(vm) {
      const { running, prog, graceState, effectiveSeconds, isMicroPill, isSlimCollapsed } = vm;
      const urgent = (running && prog.isUrgentPush) || (!running && graceState.active && graceState.remainingSeconds <= 120);
      if (isMicroPill) {
        midGroup.className = 'group hidden';
        return;
      }
      if (isSlimCollapsed) {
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
        return;
      }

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

    function render(vm) {
      const {
        theme, collapsed, contextInvalidated, running, rawSeconds, carryoverSeconds,
        effectiveSeconds, graceState, projMeta, prog, buffSummary, cfg,
      } = vm;
      const isMicroPill = mountMode === 'inline-pill' || mountMode === 'corner-pill';
      const isSlimCollapsed = collapsed && mountMode === 'inline-bar';
      const isCompact = collapsed || isMicroPill;
      const modeClass =
        mountMode === 'inline-pill' ? ' compact-pill' : mountMode === 'corner-pill' ? ' corner-pill' : isSlimCollapsed ? ' slim-collapsed' : '';
      bar.className = `bar${modeClass}${theme === 'dark' ? ' dark' : ''}`;

      if (contextInvalidated) { renderInvalidated(); return; }

      dotEl.className = `dot${running ? (prog.isUrgentPush ? ' urgent' : ' live') : graceState.active ? ' urgent' : ''}`;
      toggleBtn.textContent = collapsed ? 'توسيع' : 'طي';
      toggleBtn.className = mountMode === 'corner-pill' ? 'btn hidden' : 'btn';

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
        projPill.className = 'pill gold';
        projPill.textContent = isMicroPill
          ? `يُكمل ×${graceState.preservedQiMult.toFixed(2)}`
          : graceState.projectName ? `السابق: ${graceState.projectName}` : 'نافذة دمج نشطة';
        multPill.className = isMicroPill ? 'pill jade hidden' : 'pill jade';
        multPill.innerHTML = `<span>يُكمل على</span><span class="ltr">×${graceState.preservedQiMult.toFixed(2)}</span>`;
        qiPill.className = 'pill jade hidden';
        qiPill.title = '';
        stonesPill.className = 'pill gold hidden';
      } else {
        projPill.textContent = isMicroPill ? 'متوقف' : 'محراب الصقل — في انتظار التايمر';
        projPill.className = 'pill';
        multPill.className = 'pill jade hidden';
        qiPill.className = 'pill jade hidden';
        qiPill.title = '';
        stonesPill.className = isCompact ? 'pill hidden' : 'pill';
        if (!isCompact) stonesPill.textContent = `سماح الراحة: ${graceState.totalGraceSeconds / 60}د`;
      }

      renderBuffPill(buffSummary, isCompact);
      renderCheckpointsAndPrompt({ ...vm, isMicroPill, isSlimCollapsed });

      const reqMin = Number(cfg.tribulation_daily_min_minutes || 0);
      if (cfg.tribulation_enabled !== false && reqMin > 0 && !isMicroPill) {
        if (cfg.tribulation_is_rest_day || cfg.tribulation_leave_active) {
          tribPill.className = 'pill jade';
          tribPill.textContent = cfg.tribulation_leave_active
            ? (isSlimCollapsed ? 'إجازة ✓' : 'المحنة: إجازة ✓')
            : (isSlimCollapsed ? 'راحة ✓' : 'المحنة: يوم راحة ✓');
        } else {
          const baseTodaySec = cfg.today_active_seconds !== undefined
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

      if (((running && carryoverSeconds > 0) || (!running && graceState.active)) && !isCompact) {
        stitchBtn.className = 'btn';
        stitchBtn.textContent = 'تصفير الدمج';
      } else {
        stitchBtn.className = 'btn hidden';
      }
    }

    return {
      host,
      mountInPlace,
      render,
      getMountMode: () => mountMode,
      isMountingNow: () => isMounting,
    };
  }

  root.TogglHudView = { createHudView };
})(typeof globalThis !== 'undefined' ? globalThis : self);
