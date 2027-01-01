'use client';

import { getProjectWeight } from '@/domain/seclusion';
import { useEffect, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconCheck, IconClock, IconShield } from '@/client/components/icons';
import { useCultivationData } from '@/client/store/cultivation-provider';
import { formatNumber } from '@/domain/i18n/ar';

export function BehavioralBoostersPanel() {
  const { data, isOffline, refreshBootstrap, pushToast, playFeedbackSound } = useCultivationData();
  const [activatingGrace, setActivatingGrace] = useState(false);

  const timer = data?.activeSeclusion ?? null;
  const heavy = Boolean(
    data?.behavioralStatus &&
      timer &&
      getProjectWeight(timer.project_id, data.settings.toggl.project_weights) >=
        data.behavioralStatus.heavyProjectMinWeight
  );
  const [tickNowMs, setTickNowMs] = useState<number>(0);

  useEffect(() => {
    if (!heavy) return;
    const id = window.setInterval(() => {
      setTickNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(id);
  }, [heavy]);

  if (!data?.behavioralStatus) return null;

  const { behavioralStatus, accountState, novelGateQuickState } = data;
  const { debtStatus } = behavioralStatus;

  const canActivateGrace =
    !isOffline &&
    !behavioralStatus.hasGraceDayToday &&
    !behavioralStatus.isRestDayToday &&
    behavioralStatus.gracePassesAvailable >= 1;

  const effectiveNowMs = Math.max(Date.parse(data.serverNow), tickNowMs);
  const liveMinutes = heavy && timer ? Math.max(0, Math.floor((effectiveNowMs - Date.parse(timer.start_at)) / 60000)) : 0;
  const todayMin = Math.floor(behavioralStatus.todayActiveSeconds / 60);
  const warmupProgressPct = Math.min(
    100,
    Math.round((todayMin / Math.max(1, debtStatus.debtWarmupMinutes)) * 100)
  );
  const debtUsedAbs = Math.max(0, -accountState.stone_balance);
  const debtUsedPct =
    debtStatus.debtMaxTotal > 0
      ? Math.min(100, Math.round((debtUsedAbs / debtStatus.debtMaxTotal) * 100))
      : 0;

  async function handleActivateGraceDay() {
    if (activatingGrace || !canActivateGrace) return;
    setActivatingGrace(true);
    try {
      await apiFetchJson('/api/tribulation/grace-day', {
        method: 'POST',
        idempotencyIntent: `grace-day:${data?.todayIso ?? 'today'}`,
      });
      playFeedbackSound();
      pushToast('تم تفعيل يوم التنفّس الطارئ — محنة اليوم مجمّدة بأمان', 'success');
      await refreshBootstrap(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.payload.error === 'ALREADY_REST_DAY') {
          pushToast('اليوم بالفعل يوم راحة أسبوعي معفي من المحنة — تم حفظ بطاقتك', 'info');
        } else if (err.payload.error === 'ALREADY_ACTIVE_TODAY') {
          pushToast('يوم التنفّس مفعّل بالفعل اليوم', 'info');
        } else if (err.payload.error === 'LIMIT_REACHED') {
          pushToast('لا توجد بطاقات تنفّس متاحة هذا الأسبوع', 'warning');
        } else {
          pushToast(err.message, 'danger');
        }
      }
    } finally {
      setActivatingGrace(false);
    }
  }

  return (
    <section aria-label="دليل محفزات الالتزام والحماية">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {/* Card 1: Ice-Breaker Bonus */}
        <article
          className="flex flex-col justify-between rounded-xl border p-3.5"
          style={{
            background: behavioralStatus.iceBreakerEarnedToday ? 'var(--jade-wash)' : 'var(--surface)',
            borderColor: behavioralStatus.iceBreakerEarnedToday ? 'var(--jade-border)' : 'var(--hairline)',
          }}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--ink)' }}>
                <IconClock size={15} style={{ color: 'var(--gold)' }} />
                <span>بونص كسر الجليد</span>
              </span>
              {behavioralStatus.iceBreakerEarnedToday ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                  style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
                >
                  <IconCheck size={12} />
                  <span>مكتمل اليوم</span>
                </span>
              ) : (
                <span
                  className="tabular rounded-full px-2 py-0.5 text-[11px] font-bold"
                  style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                >
                  <bdi dir="ltr">+{behavioralStatus.iceBreakerStones} حجر</bdi>
                </span>
              )}
            </div>
            <p className="m-0 mt-2 text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
              للقعدة الأولى المتعبة: أكمل{' '}
              <strong className="tabular">
                <bdi dir="ltr">{behavioralStatus.iceBreakerMinMinutes}</bdi> دقيقة
              </strong>{' '}
              متصلة على مشروع ثقيل (وزن{' '}
              <bdi dir="ltr" className="tabular font-semibold">
                ≥ {behavioralStatus.heavyProjectMinWeight.toFixed(1)}×
              </bdi>{' '}
              مثل الكلية أو القرآن أو طلب العلم) لتحصل تلقائياً على{' '}
              <strong className="tabular" style={{ color: 'var(--gold)' }}>
                <bdi dir="ltr">+{behavioralStatus.iceBreakerStones}</bdi> حجر
              </strong>{' '}
              إضافي مرة يومياً.
            </p>
          </div>
          {behavioralStatus.iceBreakerEnabled && !behavioralStatus.iceBreakerEarnedToday && (
            <div className="mt-2 text-xs">الجلسة المؤهلة عند آخر تحديث <bdi dir="ltr">{liveMinutes}/{behavioralStatus.iceBreakerMinMinutes}</bdi> د</div>
          )}
          <div className="mt-3 text-[11px] font-semibold" style={{ color: behavioralStatus.iceBreakerEarnedToday ? 'var(--jade)' : 'var(--ink-muted)' }}>
            {!behavioralStatus.iceBreakerEnabled ? 'المكافأة متوقفة في الإعدادات' : behavioralStatus.iceBreakerEarnedToday
              ? 'أحسنت! كسرت حاجز البداية ونلت المكافأة اليوم.'
              : 'ملاحظة: يضاف البونص تلقائياً فور مزامنة أول جلسة مؤهلة.'}
          </div>
        </article>

        {/* Card 2: Weekly Grace Day Pass */}
        <article
          className="flex flex-col justify-between rounded-xl border p-3.5"
          style={{
            background: behavioralStatus.hasGraceDayToday ? 'var(--jade-wash)' : 'var(--surface)',
            borderColor: behavioralStatus.hasGraceDayToday ? 'var(--jade-border)' : 'var(--hairline)',
          }}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--ink)' }}>
                <IconShield size={15} style={{ color: 'var(--jade)' }} />
                <span>بطاقة يوم التنفّس</span>
              </span>
              <span
                className="tabular rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
              >
                <bdi dir="ltr">
                  {behavioralStatus.gracePassesAvailable}/{behavioralStatus.gracePassMaxBank}
                </bdi>{' '}
                متاح
              </span>
            </div>
            <p className="m-0 mt-2 text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
              لو يومك مضغوط أو مريض، فعّلها لتجميد محنة اليوم بالكامل دون خصم تشي أو أحجار. تتجدد{' '}
              <strong>1 بطاقة أسبوعياً</strong> وتكسب <strong><bdi dir="ltr">+1</bdi> إضافية</strong> عند إتمام مهمة أسبوعية
              في الطائفة (بحد أقصى <bdi dir="ltr">{behavioralStatus.gracePassMaxBank}</bdi>).
            </p>
          </div>

          <div className="mt-3">
            {behavioralStatus.hasGraceDayToday ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--jade)' }}>
                <IconCheck size={14} />
                <span>يوم التنفّس مفعّل اليوم — محنة اليوم مجمّدة</span>
              </div>
            ) : behavioralStatus.isRestDayToday ? (
              <div className="text-[11px] font-semibold" style={{ color: 'var(--jade)' }}>
                اليوم يوم راحة أسبوعي معفي تلقائياً — بطاقاتك محفوظة.
              </div>
            ) : (
              <button
                type="button"
                disabled={!canActivateGrace || activatingGrace}
                onClick={handleActivateGraceDay}
                className="ct-surface-btn tap-target w-full rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-45"
              >
                {activatingGrace
                  ? 'جارٍ التفعيل...'
                  : behavioralStatus.gracePassesAvailable >= 1
                    ? 'تفعيل يوم تنفّس اليوم (يجمّد المحنة)'
                    : 'لا توجد بطاقات متاحة هذا الأسبوع'}
              </button>
            )}
          </div>
        </article>

        {/* Card 3: Emergency Borrowing & Anti-Paralysis Warmup */}
        <article
          className="flex flex-col justify-between rounded-xl border p-3.5"
          style={{
            background: debtStatus.isInDebt ? 'var(--gold-wash)' : 'var(--surface)',
            borderColor: debtStatus.isInDebt ? 'var(--gold-border)' : 'var(--hairline)',
          }}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                الاستدانة الطارئة وفك الشلل
              </span>
              <span
                className="tabular rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{
                  background: debtStatus.isInDebt ? 'var(--crimson-wash)' : 'var(--surface-lift)',
                  color: debtStatus.isInDebt ? 'var(--crimson-text)' : 'var(--ink-muted)',
                }}
              >
                {debtStatus.isInDebt ? (
                  <bdi dir="ltr">
                    -{formatNumber(debtUsedAbs)} / -{formatNumber(debtStatus.debtMaxTotal)}
                  </bdi>
                ) : (
                  <span>سقف <bdi dir="ltr">-{debtStatus.debtMaxTotal}</bdi></span>
                )}
              </span>
            </div>

            <p className="m-0 mt-2 text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
              عند الخنقة يمكنك فتح فصول فردية بالدين حتى{' '}
              <strong className="tabular">
                <bdi dir="ltr">-{debtStatus.debtMaxTotal}</bdi> حجر
              </strong>{' '}
              (بحد{' '}
              <strong className="tabular">
                <bdi dir="ltr">-{debtStatus.debtDailyLimit}</bdi>/يوم
              </strong>
              ) بسعر طوارئ{' '}
              <strong className="tabular">
                <bdi dir="ltr">{debtStatus.debtCost}</bdi> حجر (<bdi dir="ltr">+{debtStatus.debtSurchargePct}%</bdi>)
              </strong>{' '}
              بدل <bdi dir="ltr">{novelGateQuickState.singleChapterCost}</bdi>. لا عقوبة على التشي،
              وأول{' '}
              <strong className="tabular">
                <bdi dir="ltr">{debtStatus.debtWarmupMinutes}د</bdi>
              </strong>{' '}
              مذاكرة أثناء الدين تمنحك <strong>تذكرة فصل فورية</strong>.
            </p>
          </div>

          <div className="mt-3 space-y-1.5 text-[11px]">
            {debtStatus.isInDebt || debtStatus.dailyBorrowed > 0 ? (
              <>
                <div className="flex items-center justify-between" style={{ color: 'var(--ink-soft)' }}>
                  <span>استدانة اليوم</span>
                  <span className="tabular font-bold">
                    <bdi dir="ltr">
                      {debtStatus.dailyBorrowed}/{debtStatus.debtDailyLimit} حجر
                    </bdi>
                  </span>
                </div>
                {debtStatus.isInDebt ? (
                  <>
                    <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--hairline)' }}>
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${debtUsedPct}%`, background: 'var(--crimson)' }}
                      />
                    </div>
                    <div className="font-semibold" style={{ color: behavioralStatus.debtWarmupClaimedToday ? 'var(--jade)' : 'var(--gold)' }}>
                      {behavioralStatus.debtWarmupClaimedToday
                        ? <>استلمت تذكرة الإحماء اليوم <bdi dir="ltr">+1 رصيد فصل</bdi></>
                        : <>تذكرة الإحماء اليوم <bdi dir="ltr">{Math.min(todayMin, debtStatus.debtWarmupMinutes)}/{debtStatus.debtWarmupMinutes}</bdi> د ({warmupProgressPct}%)</>}
                    </div>
                  </>
                ) : null}
              </>
            ) : (
              <div style={{ color: 'var(--ink-muted)' }}>
                رصيدك إيجابي — الباقات المخفّضة في المتجر أرخص حتى 19% من الفتح الفردي.
              </div>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
