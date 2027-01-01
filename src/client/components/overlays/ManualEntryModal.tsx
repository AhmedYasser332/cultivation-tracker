'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { apiFetchJson, ApiRequestError, manualEntryIntent } from '@/client/api/client';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { useCultivationData, useCultivationUi } from '@/client/store/cultivation-provider';
import { formatNumber } from '@/domain/i18n/ar';
import { scoreManualFocusSession } from '@/domain/seclusion';
import { evaluateManualDatePolicy, MANUAL_ENTRY_BOUNDS } from '@/domain/validation';

const { duration_minutes, project_weight, qi, stones } = MANUAL_ENTRY_BOUNDS;

export function ManualEntryModal() {
  const { data, refreshBootstrap, pushToast, emitStageEvent, playFeedbackSound } = useCultivationData();
  const { overlay, setOverlay } = useCultivationUi();

  const [mode, setMode] = useState<'focus' | 'milestone'>('focus');
  const [title, setTitle] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [durationMin, setDurationMin] = useState('60');
  const [projectWeight, setProjectWeight] = useState('1');
  const [milestoneQi, setMilestoneQi] = useState('40');
  const [milestoneStones, setMilestoneStones] = useState('4');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const todayIso = data?.todayIso ?? '';
  const chosenDate = effectiveDate || todayIso;

  const maxMinutes = Math.min(duration_minutes.max, data?.settings.toggl.quarantine_threshold_minutes ?? duration_minutes.max);
  const validDuration = mode !== 'focus' || (Number.isInteger(Number(durationMin)) &&
    Number(durationMin) >= duration_minutes.min && Number(durationMin) <= maxMinutes);

  const preview = useMemo(() => {
    if (!data) return null;
    const tz = data.settings.account.iana_timezone || 'Africa/Cairo';
    const refNowMs = Date.parse(data.serverNow) || 0;
    const datePolicy = evaluateManualDatePolicy(chosenDate, refNowMs, tz);
    if (mode === 'focus') {
      const mins = Math.max(duration_minutes.min, Math.min(maxMinutes, Number(durationMin) || 0));
      const wt = Math.max(project_weight.min, Math.min(project_weight.max, Number(projectWeight) || 1));
      const scored = scoreManualFocusSession(
        mins,
        wt,
        data.settings,
        data.accountState.dao_heart_bonus_pct
      );
      return {
        qi: scored.finalQi,
        stones: datePolicy.stoneEligible ? scored.rawStones : 0,
        stoneEligible: datePolicy.stoneEligible,
        validDate: datePolicy.valid,
      };
    }
    return {
      qi: Math.max(0, Math.round(Number(milestoneQi) || 0)),
      stones: datePolicy.stoneEligible ? Math.max(0, Math.round(Number(milestoneStones) || 0)) : 0,
      stoneEligible: datePolicy.stoneEligible,
      validDate: datePolicy.valid,
    };
  }, [data, chosenDate, mode, maxMinutes, durationMin, projectWeight, milestoneQi, milestoneStones]);

  if (overlay !== 'manual' || !data) return null;

  const remainingCap = Math.max(
    0,
    data.settings.manual.daily_stone_cap - data.manualStonesUsedToday
  );

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (submitting || !validDuration || !title.trim() || !preview?.validDate) return;
    setSubmitting(true);

    const payload =
      mode === 'focus'
        ? {
            mode: 'focus',
            title: title.trim(),
            effective_date: chosenDate,
            duration_minutes: Number(durationMin),
            project_weight: Math.max(project_weight.min, Math.min(project_weight.max, Number(projectWeight) || 1)),
            note: note.trim(),
          }
        : {
            mode: 'milestone',
            title: title.trim(),
            effective_date: chosenDate,
            qi: Math.max(0, Math.round(Number(milestoneQi) || 0)),
            stones: Math.max(0, Math.round(Number(milestoneStones) || 0)),
            note: note.trim(),
          };

    try {
      const res = await apiFetchJson<{
        qiDelta?: number;
        stoneDelta?: number;
        clampedByCap?: boolean;
      }>('/api/manual', {
        method: 'POST',
        body: payload,
        idempotencyIntent: await manualEntryIntent(payload),
      });
      playFeedbackSound();
      emitStageEvent('deed', {
        titleAr: 'تم تسجيل العمل',
        subtitleAr: res.clampedByCap ? 'بلغت الحد اليومي للأحجار اليدوية' : undefined,
        deltas: { qi: res.qiDelta, stones: res.stoneDelta },
      });
      setTitle('');
      setNote('');
      setOverlay(null);
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(
        err instanceof ApiRequestError ? err.message : 'تعذر حفظ التسجيل اليدوي',
        'danger'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppDialog
      open
      onClose={() => setOverlay(null)}
      title="تسجيل يدوي احتياطي"
      subtitle={`المتبقي من حد الأحجار اليدوية اليوم: ${remainingCap} من ${data.settings.manual.daily_stone_cap} حجر`}
      footer={
        <>
          <button
            type="button"
            onClick={() => setOverlay(null)}
            className="tap-target rounded-xl border px-4 py-2 text-sm"
            style={{
              borderColor: 'var(--hairline-strong)',
              background: 'var(--surface-lift)',
              color: 'var(--ink)',
            }}
          >
            إلغاء
          </button>
          <button
            type="submit"
            form="manual-entry-form"
            disabled={submitting || !validDuration || !title.trim() || !preview?.validDate}
            className="tap-target rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-50"
            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          >
            {submitting ? 'جارٍ التسجيل...' : 'تسجيل في السجل'}
          </button>
        </>
      }
    >
      <form id="manual-entry-form" onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMode('focus')}
            className="tap-target rounded-xl border px-3 py-2 text-xs font-semibold"
            style={{
              background: mode === 'focus' ? 'var(--jade-wash)' : 'var(--surface)',
              borderColor: mode === 'focus' ? 'var(--jade-border)' : 'var(--hairline)',
              color: mode === 'focus' ? 'var(--jade)' : 'var(--ink-soft)',
            }}
          >
            جلسة تركيز (بمنحنى الخلوة)
          </button>
          <button
            type="button"
            onClick={() => setMode('milestone')}
            className="tap-target rounded-xl border px-3 py-2 text-xs font-semibold"
            style={{
              background: mode === 'milestone' ? 'var(--jade-wash)' : 'var(--surface)',
              borderColor: mode === 'milestone' ? 'var(--jade-border)' : 'var(--hairline)',
              color: mode === 'milestone' ? 'var(--jade)' : 'var(--ink-soft)',
            }}
          >
            إنجاز محدد (تشي وأحجار)
          </button>
        </div>

        <div>
          <label htmlFor="manual-title" className="mb-1 block text-xs font-semibold">
            عنوان العمل أو الإنجاز
          </label>
          <input
            id="manual-title"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثال: مراجعة خوارزميات أو إنهاء وحدة برمجية"
            className="tap-target w-full rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="manual-date" className="mb-1 block text-xs font-semibold">
              التاريخ (اليوم أو أمس للأحجار)
            </label>
            <input
              id="manual-date"
              type="date"
              max={todayIso}
              value={chosenDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>

          {mode === 'focus' ? (
            <div>
              <label htmlFor="manual-duration" className="mb-1 block text-xs font-semibold">
                المدة بالدقائق (<bdi dir="ltr">{duration_minutes.min}–{maxMinutes}</bdi>)
              </label>
              <input
                id="manual-duration"
                type="number"
                required
                min={duration_minutes.min}
                max={maxMinutes}
                value={durationMin}
                onChange={(e) => setDurationMin(e.target.value)}
                className="tap-target tabular w-full rounded-xl border px-3 text-sm"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              />
            </div>
          ) : (
            <div>
              <label htmlFor="manual-qi" className="mb-1 block text-xs font-semibold">
                قيمة التشي (Qi)
              </label>
              <input
                id="manual-qi"
                type="number"
                {...qi}
                value={milestoneQi}
                onChange={(e) => setMilestoneQi(e.target.value)}
                className="tap-target tabular w-full rounded-xl border px-3 text-sm"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              />
            </div>
          )}
        </div>

        {mode === 'focus' ? (
          <div>
            <label htmlFor="manual-weight" className="mb-1 block text-xs font-semibold">
              معامل وزن المشروع (<bdi dir="ltr">{project_weight.min} – {project_weight.max}</bdi>)
            </label>
            <input
              id="manual-weight"
              type="number"
              step="0.1"
              {...project_weight}
              value={projectWeight}
              onChange={(e) => setProjectWeight(e.target.value)}
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>
        ) : (
          <div>
            <label htmlFor="manual-stones" className="mb-1 block text-xs font-semibold">
              الأحجار الروحية المطلوبة
            </label>
            <input
              id="manual-stones"
              type="number"
              {...stones}
              value={milestoneStones}
              onChange={(e) => setMilestoneStones(e.target.value)}
              className="tap-target tabular w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>
        )}

        <div>
          <label htmlFor="manual-note" className="mb-1 block text-xs font-semibold">
            ملاحظة اختيارية
          </label>
          <input
            id="manual-note"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="tap-target w-full rounded-xl border px-3 text-sm"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>

        {preview ? (
          <div
            className="rounded-xl border p-3.5 text-xs"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span style={{ color: 'var(--ink-muted)' }}>التقدير قبل الحد اليومي:</span>
              <div className="tabular flex items-center gap-3 font-bold">
                <span style={{ color: 'var(--jade)' }}>
                  <bdi dir="ltr">+{formatNumber(preview.qi)} Qi</bdi>
                </span>
                <span style={{ color: 'var(--gold)' }}>
                  <bdi dir="ltr">+{formatNumber(preview.stones)} حجر</bdi>
                </span>
              </div>
            </div>
            {!preview.stoneEligible ? (
              <div className="mt-1.5" style={{ color: 'var(--gold)' }}>
                تنبيه: التواريخ الأقدم من أمس تحتسب التشي فقط دون أحجار روحية.
              </div>
            ) : null}
          </div>
        ) : null}
      </form>
    </AppDialog>
  );
}
