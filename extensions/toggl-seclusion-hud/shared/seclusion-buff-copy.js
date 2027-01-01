/* Arabic RTL buff summary cards and HUD pill formatting (MV3 + Node). */
(function (root) {
  const CORE =
    (typeof module !== 'undefined' && module.exports && typeof require === 'function'
      ? require('./seclusion-math-core.js')
      : null) || (root && root.SeclusionHudCore);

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
        cards.push({ title: `${title}${chargesStr}`, badge: `${multStr} · مفعّل`, detail: `يضيف الآن ${extraStr} (سقف ${capStr})`, tone: 'active' });
        tone = 'active';
      } else if (sStatus === 'waiting_15m') {
        const rem15 = CORE.formatMmSs(prog.secondsUntilMin15 || 0);
        pillSegments.push({ text: `${title} `, ltr: multStr, tail: ' · يتفعّل عند 15د (باقي ', tailLtr: rem15, end: ')' });
        compactSegments.push({ text: 'إكسير ', ltr: `${multStr} (${rem15})` });
        tooltipLines.push(`${title}${chargesStr}: مضاعف ${multStr} (سقف ${capStr}) — يتفعّل تلقائياً عند بلوغ 15 دقيقة (متبقي ${rem15})`);
        cards.push({ title: `${title}${chargesStr}`, badge: `${multStr} · عند 15د`, detail: `متبقي ${rem15} للتفعيل (سقف ${capStr})`, tone: 'waiting' });
        if (tone !== 'active') tone = 'waiting';
      } else if (sStatus === 'armed_for_next') {
        pillSegments.push({ text: `${title} `, ltr: multStr, tail: ' · محفوظ للجلسة القادمة' });
        compactSegments.push({ text: 'للجلسة القادمة ', ltr: multStr });
        tooltipLines.push(`${title}${chargesStr}: فُعّل بعد بداية الجلسة الحالية، محفوظ للجلسة القادمة (سقف ${capStr})`);
        cards.push({ title: `${title}${chargesStr}`, badge: `${multStr} · للقادمة`, detail: `فُعّل بعد بدء الجلسة الحالية — محفوظ للجلسة القادمة (سقف ${capStr})`, tone: 'ready' });
        if (tone === 'muted') tone = 'ready';
      } else if (sStatus === 'scheduled' && session.window === 'dawn') {
        pillSegments.push({ text: `${title} `, ltr: multStr, tail: ' · مجدول للفجر ', tailLtr: '04:00–08:00' });
        compactSegments.push({ text: 'فجر ', ltr: multStr });
        tooltipLines.push(`${title}${chargesStr}: مجدول لخلوة الفجر 04:00–08:00 (سقف ${capStr})`);
        cards.push({ title: `${title}${chargesStr}`, badge: `${multStr} · مجدول`, detail: `يبدأ تفعيله في نافذة الفجر 04:00–08:00 (سقف ${capStr})`, tone: 'waiting' });
        if (tone === 'muted') tone = 'waiting';
      } else if (sStatus === 'ready' || sStatus === 'scheduled') {
        pillSegments.push({ text: `${title} `, ltr: multStr, tail: ' · جاهز للجلسة القادمة (سقف ', tailLtr: capStr, end: ')' });
        compactSegments.push({ text: 'جاهز ', ltr: multStr });
        tooltipLines.push(`${title}${chargesStr}: مضاعف ${multStr} جاهز لأول جلسة تبدأها (15د فأكثر، سقف ${capStr})`);
        cards.push({ title: `${title}${chargesStr}`, badge: `${multStr} · جاهز`, detail: `جاهز للجلسة القادمة (15د فأكثر · سقف ${capStr})`, tone: 'ready' });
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
        cards.push({ title, badge: `${pctStr} · مفعّل`, detail: `يضيف الآن ${extraStr} · متبقي ${remQiStr}${remTime ? ` (${remTime})` : ''}`, tone: 'active' });
        tone = 'active';
      } else if (tStatus === 'waiting_15m') {
        const rem15 = CORE.formatMmSs(prog.secondsUntilMin15 || 0);
        pillSegments.push({ text: `${title} `, ltr: pctStr, tail: ' · عند 15د (باقي ', tailLtr: rem15, end: ')' });
        compactSegments.push({ text: 'تركيز ', ltr: `${pctStr} (${rem15})` });
        tooltipLines.push(`${title}: ${pctStr} — يتفعّل عند 15د (متبقي ${remQiStr}${remTime ? ` · ${remTime}` : ''})`);
        cards.push({ title, badge: `${pctStr} · عند 15د`, detail: `متبقي ${rem15} للتفعيل · متبقي ${remQiStr}${remTime ? ` (${remTime})` : ''}`, tone: 'waiting' });
        if (tone !== 'active') tone = 'waiting';
      } else if (tStatus === 'armed_for_next') {
        pillSegments.push({ text: `${title} `, ltr: pctStr, tail: ' · للجلسة القادمة' });
        compactSegments.push({ text: 'تركيز ', ltr: pctStr });
        tooltipLines.push(`${title}: فُعّل بعد بدء الجلسة الحالية — يعمل على الجلسات القادمة (${remTime || ''})`);
        cards.push({ title, badge: `${pctStr} · للقادمة`, detail: `يعمل على الجلسات القادمة · متبقي ${remQiStr}${remTime ? ` (${remTime})` : ''}`, tone: 'ready' });
        if (tone === 'muted') tone = 'ready';
      } else if (tStatus === 'ready' || tStatus === 'scheduled') {
        pillSegments.push({ text: `${title} `, ltr: pctStr, tail: ` · باقي ${remTime || ''} (سقف `, tailLtr: remQiStr, end: ')' });
        compactSegments.push({ text: 'تركيز ', ltr: `${pctStr}` });
        tooltipLines.push(`${title}: ${pctStr} جاهز لخلواتك القادمة — متبقي ${remQiStr}${remTime ? ` خلال ${remTime}` : ''}`);
        cards.push({ title, badge: `${pctStr} · مفعّل`, detail: `متبقي ${remQiStr}${remTime ? ` خلال ${remTime}` : ''}`, tone: 'ready' });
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

  const api = { summarizeHudBuffs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SeclusionHudBuffCopy = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
