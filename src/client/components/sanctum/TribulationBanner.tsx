'use client';

import { IconAlert, IconCheck, IconShield } from '@/client/components/icons';
import type { TribulationBootstrapStatus } from '@/client/types/bootstrap';
import { formatDurationAr, formatNumber } from '@/domain/i18n/ar';

interface Props {
  tribulation: TribulationBootstrapStatus;
  activeDebuff: number;
  onGoToShop: () => void;
}

export function TribulationBanner({ tribulation, activeDebuff, onGoToShop }: Props) {
  if (!tribulation.enabled) return null;

  const requiredSec = tribulation.dailyMinMinutes * 60;
  const pct = Math.min(100, Math.round((tribulation.todayActiveSeconds / Math.max(1, requiredSec)) * 100));
  const metToday = tribulation.todayActiveSeconds >= requiredSec;
  const exemptToday =
    tribulation.isRestDayToday ||
    tribulation.hasLeaveTalismanToday ||
    Boolean(tribulation.hasGraceDayToday);
  const yEval = tribulation.yesterdayEvaluation;

  return (
    <div className="space-y-3">
      {/* Yesterday Penalty Alert */}
      {yEval && yEval.status === 'penalized' && (yEval.qi_penalty > 0 || yEval.stone_penalty > 0 || activeDebuff > 0) ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs"
          style={{
            background: 'var(--crimson-wash)',
            borderColor: 'var(--crimson-border)',
            color: 'var(--ink)',
          }}
        >
          <div className="flex items-start gap-2.5">
            <IconAlert size={18} className="mt-0.5 shrink-0" style={{ color: 'var(--crimson-text)' }} />
            <div className="space-y-0.5">
              <div className="text-sm font-bold">
                محنة التقصير عن يوم <bdi dir="ltr">{yEval.eval_date}</bdi>
                {yEval.ward_applied ? ' (خُفّفت 50% بدرع الشيطان الداخلي)' : ''}
              </div>
              <div style={{ color: 'var(--ink-soft)' }}>
                سجّلت <bdi dir="ltr" className="tabular font-semibold">{yEval.actual_minutes}/{yEval.required_minutes}د</bdi>
                {yEval.qi_penalty > 0 ? (
                  <>
                    {' • '}
                    <bdi dir="ltr" className="tabular font-bold" style={{ color: 'var(--crimson-text)' }}>
                      -{formatNumber(yEval.qi_penalty)} Qi
                    </bdi>
                  </>
                ) : null}
                {yEval.stone_penalty > 0 ? (
                  <>
                    {' • '}
                    <bdi dir="ltr" className="tabular font-bold" style={{ color: 'var(--crimson-text)' }}>
                      -{formatNumber(yEval.stone_penalty)} حجر
                    </bdi>
                  </>
                ) : null}
                {activeDebuff > 0 ? (
                  <>
                    {' • '}شائبة قلب الداو اليوم:{' '}
                    <bdi dir="ltr" className="tabular font-bold" style={{ color: 'var(--crimson-text)' }}>
                      -{activeDebuff}
                    </bdi>
                  </>
                ) : null}
              </div>
            </div>
          </div>
          {activeDebuff > 0 ? (
            <button
              type="button"
              onClick={onGoToShop}
              className="ct-surface-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold"
            >
              إزالة الشائبة بالبخور
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Paused Yesterday Pending Quarantine */}
      {tribulation.pausedYesterdayByQuarantine ? (
        <div
          className="rounded-xl border px-4 py-2.5 text-xs"
          style={{
            background: 'var(--gold-wash)',
            borderColor: 'var(--gold-border)',
            color: 'var(--ink)',
          }}
        >
          تقييم محنة الأمس مؤجّل مؤقتاً لحين مراجعة الجلسة المعلّقة في الحجر الصحي.
        </div>
      ) : null}

      {/* Today's Tribulation Guard Strip */}
      <section
        aria-label="الحد اليومي لمحنة التقصير"
        className="rounded-2xl border px-4 py-3"
        style={{
          background: 'var(--surface-lift)',
          borderColor: metToday || exemptToday ? 'var(--jade-border)' : 'var(--hairline)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {metToday || exemptToday ? (
              <IconCheck size={15} style={{ color: 'var(--jade)' }} />
            ) : (
              <IconShield size={15} style={{ color: 'var(--gold)' }} />
            )}
            <span className="font-bold" style={{ color: 'var(--ink)' }}>
              الحد اليومي للخلوة
            </span>
            {tribulation.hasGraceDayToday ? (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
              >
                يوم تنفّس طارئ مفعّل اليوم (معفى)
              </span>
            ) : tribulation.hasLeaveTalismanToday ? (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
              >
                محمي بتعويذة الإجازة اليوم
              </span>
            ) : tribulation.isRestDayToday ? (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
              >
                يوم راحة أسبوعي معفى
              </span>
            ) : metToday ? (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
              >
                تم تجاوز الحد بأمان
              </span>
            ) : null}
            {tribulation.steadfastWardActive ?? tribulation.innerDemonWardActive ? (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
              >
                درع 50% جاهز
              </span>
            ) : null}
          </div>

          <div className="tabular font-semibold" style={{ color: metToday ? 'var(--jade)' : 'var(--ink-soft)' }}>
            <bdi dir="ltr">{formatDurationAr(tribulation.todayActiveSeconds)} / {formatDurationAr(requiredSec)}</bdi> ({pct}%)
          </div>
        </div>

        <div
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full"
          style={{ background: 'var(--hairline)' }}
        >
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${exemptToday ? 100 : pct}%`,
              background: metToday || exemptToday ? 'var(--jade)' : 'var(--gold)',
            }}
          />
        </div>
      </section>
    </div>
  );
}
