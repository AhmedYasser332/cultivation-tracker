'use client';

import { IconAlert, IconWifiOff } from '../icons';
import { ActiveBuffsBar } from './ActiveBuffsBar';
import { TodayDisciplineStrip } from './TodayDisciplineStrip';
import { TodaySessions } from './TodaySessions';
import { NextAction } from './NextAction';
import { LiveSeclusionCard } from '@/client/components/sanctum/LiveSeclusionCard';
import { useCultivationData, useCultivationNavigation } from '@/client/store/cultivation-provider';
import {
  formatDurationAr,
  formatGregorianDateAr,
  formatHijriDateAr,
} from '@/domain/i18n/ar';

export function SanctumView() {
  const { data, isOffline, refreshBootstrap } = useCultivationData();
  const { navigateTo, setOverlay } = useCultivationNavigation();

  if (!data) return null;

  const {
    accountState,
    effectiveDaoHeart,
    activeEffects,
    todayPavilionFlags,
    settings,
    todayBlocks,
    personalBests,
    activeSeclusion,
    pendingQuarantineCount,
    connectorsSummary,
    togglProjects,
    manualStonesUsedToday,
  } = data;

  const hasAnyConnected = connectorsSummary.some((c) => c.status === 'connected');
  const isColdStartDay1 =
    !hasAnyConnected &&
    accountState.cumulative_qi === 0 &&
    accountState.stone_balance === 0 &&
    todayBlocks.length === 0;

  const effDhScore = effectiveDaoHeart?.effectiveScorePct ?? accountState.dao_heart_score;
  const effDhBonus = effectiveDaoHeart?.effectiveBonusPct ?? accountState.dao_heart_bonus_pct;

  const nowDate = new Date();
  const tz = settings.account.iana_timezone || 'Africa/Cairo';
  const gregorianDate = formatGregorianDateAr(nowDate, tz);
  const hijriDate = settings.account.show_hijri_date ? formatHijriDateAr(nowDate, tz) : '';

  return (
    <div className="space-y-3">
      {/* Date Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
        <div className="flex flex-wrap items-center gap-2">
          <span>{gregorianDate}</span>
          {hijriDate ? (
            <>
              <span aria-hidden="true">•</span>
              <span style={{ color: 'var(--jade)' }}>{hijriDate}</span>
            </>
          ) : null}
        </div>
        <div className="tabular">
          الحد اليومي للتسجيل اليدوي:{' '}
          <bdi dir="ltr" className="font-semibold" style={{ color: 'var(--ink)' }}>
            {manualStonesUsedToday}/{settings.manual.daily_stone_cap}
          </bdi>{' '}
          حجر
        </div>
      </div>

      {!isOffline && (data.wave3?.sealWhisperDue ?? data.sealWhisperDue) && (
        <p className="text-xs text-(--ink-muted)">همسة هادئة: ثمة ما يستحق مراجعتك اليوم.</p>
      )}

      {/* Offline Read-Only Snapshot Banner */}
      {isOffline ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          style={{
            background: 'var(--gold-wash)',
            borderColor: 'var(--gold-border)',
            color: 'var(--ink)',
          }}
        >
          <div className="flex items-center gap-2">
            <IconWifiOff size={18} />
            <span>وضع عدم الاتصال: تعرض آخر نسخة محفوظة للقراءة فقط — التعديلات متوقفة مؤقتاً.</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshBootstrap(false)}
            className="ct-surface-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold"
          >
            إعادة الاتصال الآن
          </button>
        </div>
      ) : null}

      {/* Day-1 Cold-Start Onboarding Guide */}
      {isColdStartDay1 ? (
        <section
          className="rounded-2xl border p-5"
          style={{
            background: 'var(--jade-wash)',
            borderColor: 'var(--jade-border)',
          }}
        >
          <h2 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
            ابدأ رحلة الصقل — الخطوة الأولى
          </h2>
          <p className="m-0 mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
            لم يتم ربط أي مصدر عمل بعد. يمكنك ربط Toggl Track أو Timestripe أو محاسبة من الإعدادات، أو
            البدء فوراً بتسجيل أول جلسة تركيز يدوياً.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigateTo({ tab: 'settings', settingsSection: 'connectors' })}
              className="tap-target rounded-xl px-4 py-2 text-sm font-semibold"
              style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
            >
              ربط المصادر الآن
            </button>
            <button
              type="button"
              onClick={() => setOverlay('manual')}
              className="ct-lift-btn tap-target rounded-xl border px-4 py-2 text-sm font-semibold"
            >
              تسجيل جلسة يدوية
            </button>
          </div>
        </section>
      ) : null}

      {/* Pending Quarantine Alert Strip */}
      {pendingQuarantineCount > 0 ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
          style={{
            background: 'var(--crimson-wash)',
            borderColor: 'var(--crimson-border)',
          }}
        >
          <div className="flex items-center gap-2.5 text-sm font-medium" style={{ color: 'var(--ink)' }}>
            <IconAlert size={18} style={{ color: 'var(--crimson-text)' }} />
            <span>
              يوجد <strong className="tabular">{pendingQuarantineCount}</strong> جلسات طويلة بانتظار المراجعة في الحجر الصحي
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOverlay('quarantine')}
            className="tap-target rounded-xl px-3.5 py-2 text-xs font-semibold"
            style={{ background: 'var(--crimson)', color: '#FFFFFF' }}
          >
            مراجعة الحجر الصحي
          </button>
        </div>
      ) : null}

      <h2 className="text-base font-bold">افعل الآن</h2>
      <div className="grid min-w-0 gap-3 lg:grid-cols-12">
        <div className={isColdStartDay1 && !activeSeclusion ? 'hidden' : 'min-w-0 lg:col-span-7'}>
          {activeSeclusion ? (
            <LiveSeclusionCard
              activeSeclusion={activeSeclusion}
              settings={settings}
              togglProjects={togglProjects}
              daoHeartBonusPct={effDhBonus}
              meridianElixirCharges={activeEffects?.meridian_elixir_charges ?? 0}
              sessionOffer={data.sessionOffer}
              timedOffer={data.timedOffer}
              graceMinutes={data.graceMinutes}
              extendedSandglassToday={Boolean(todayPavilionFlags?.hasExtendedSandglassToday)}
              innerWorldQiBonusPct={data.innerWorld?.passives.totalQiBonusPct ?? 0}
              innerWorldStoneBonusPct={data.innerWorld?.passives.totalStonesBonusPct ?? 0}
            />
          ) : !isColdStartDay1 ? (
            <div className="flex h-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--jade-border) bg-(--jade-wash) p-5">
              <div>
                <strong className="text-lg text-(--jade)">لا توجد خلوة جارية</strong>
                <p className="mt-1 text-sm">ابدأ مؤقّت <bdi dir="ltr">Toggl</bdi> لتتبّع خلوة جديدة، أو سجّل جلسة سابقة.</p>
              </div>
              <button className="tap-target rounded-xl bg-(--jade) px-4 text-sm text-(--jade-contrast)"
                disabled={isOffline} onClick={() => setOverlay('manual')}>تسجيل جلسة يدوية</button>
            </div>
          ) : null}
        </div>
        <div className={isColdStartDay1 && !activeSeclusion ? 'lg:col-span-12' : 'min-w-0 lg:col-span-5'}><NextAction /></div>
      </div>

      <h2 className="pt-2 text-base font-bold">اليوم والمرجعية</h2>
      <section aria-label="ملخص اليوم" className="divide-y divide-(--hairline) rounded-2xl border border-(--hairline) bg-(--surface-lift)">
        <TodayDisciplineStrip />
        <div className="grid grid-cols-2 items-center lg:grid-cols-[1fr_1fr_2fr]">
          {[
            { label: 'قلب الداو', value: effDhScore + '/100', ltr: true, bonus: effDhBonus },
            { label: 'أطول خلوة موثّقة', value: formatDurationAr(personalBests.verifiedTogglSeconds), ltr: false },
          ].map(({ label, value, ltr, bonus }) => (
            <div key={label} className="min-w-0 px-3 py-2.5 sm:border-s sm:border-(--hairline) sm:first:border-s-0">
              <div className="text-xs text-(--ink-muted)">{label}</div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                {ltr ? (
                  <bdi dir="ltr" className="tabular text-lg font-bold text-(--ink)">{value}</bdi>
                ) : (
                  <span className="tabular text-lg font-bold text-(--ink)">{value}</span>
                )}
                {bonus !== undefined && <bdi dir="ltr" className="tabular text-xs font-semibold text-(--jade)">+{bonus}% Qi</bdi>}
              </div>
            </div>
          ))}
          <div className="col-span-2 min-w-0 lg:col-span-1"><ActiveBuffsBar /></div>
        </div>
      </section>
      <TodaySessions />
    </div>
  );
}
