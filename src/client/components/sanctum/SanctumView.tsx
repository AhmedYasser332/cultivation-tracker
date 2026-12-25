'use client';

import { useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import {
  IconAlert,
  IconBook,
  IconClock,
  IconExternalLink,
  IconLock,
  IconShield,
  IconUnlock,
  IconWifiOff,
} from '@/client/components/icons';
import { InnerWorldView } from '@/client/components/inner-world/InnerWorldView';
import { BehavioralBoostersPanel } from '@/client/components/sanctum/BehavioralBoostersPanel';
import { LiveSeclusionCard } from '@/client/components/sanctum/LiveSeclusionCard';
import { TribulationBanner } from '@/client/components/sanctum/TribulationBanner';
import { useCultivation } from '@/client/store/cultivation-provider';
import {
  formatDurationAr,
  formatGregorianDateAr,
  formatHijriDateAr,
  formatNumber,
} from '@/domain/i18n/ar';

export function SanctumView() {
  const {
    data,
    isOffline,
    setActiveTab,
    setOverlay,
    refreshBootstrap,
    pushToast,
    playFeedbackSound,
  } = useCultivation();

  const [unlocking, setUnlocking] = useState(false);

  if (!data) return null;

  const {
    accountState,
    effectiveDaoHeart,
    activeEffects,
    todayPavilionFlags,
    tribulationStatus,
    settings,
    todayBlocks,
    last7dBlocks,
    personalBests,
    activeSeclusion,
    pendingQuarantineCount,
    novelGateQuickState,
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

  const todayTotalSec = todayBlocks.reduce((s, b) => s + b.active_seconds, 0);
  const weekTotalSec = last7dBlocks.reduce((s, b) => s + b.active_seconds, 0);
  const effDhScore = effectiveDaoHeart?.effectiveScorePct ?? accountState.dao_heart_score;
  const effDhBonus = effectiveDaoHeart?.effectiveBonusPct ?? accountState.dao_heart_bonus_pct;

  const nowDate = new Date();
  const tz = settings.account.iana_timezone || 'Africa/Cairo';
  const gregorianDate = formatGregorianDateAr(nowDate, tz);
  const hijriDate = settings.account.show_hijri_date ? formatHijriDateAr(nowDate, tz) : '';

  const hasDebt = accountState.stone_balance < 0;
  const debtStatus = novelGateQuickState.debtStatus;
  const willBorrowQuickUnlock =
    accountState.credit_balance < 1 &&
    accountState.stone_balance < novelGateQuickState.singleChapterCost &&
    Boolean(debtStatus?.canBorrowNextChapter);
  const canQuickUnlock =
    !isOffline &&
    (accountState.credit_balance >= 1 ||
      accountState.stone_balance >= novelGateQuickState.singleChapterCost ||
      willBorrowQuickUnlock);

  async function handleQuickUnlock() {
    if (unlocking || !canQuickUnlock) return;
    setUnlocking(true);
    try {
      const chId = novelGateQuickState.nextLockedChapter;
      const slug = novelGateQuickState.novelSlug;
      const res = await apiFetchJson<{ paymentMethod?: string; charged?: number }>(
        `/api/shop/chapters/${encodeURIComponent(slug)}/${chId}/unlock`,
        {
          method: 'POST',
          idempotencyIntent: `unlock:${slug}:${chId}`,
        }
      );
      playFeedbackSound();
      pushToast(
        res.paymentMethod === 'debt'
          ? `تم فتح الفصل ${chId} بالاستدانة الطارئة (-${res.charged ?? debtStatus?.debtCost ?? 22} حجر)`
          : `تم فتح الفصل ${chId} بنجاح`,
        res.paymentMethod === 'debt' ? 'warning' : 'success'
      );
      await refreshBootstrap(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.payload.error === 'DEBT_LIMIT_REACHED') {
          pushToast('بلغت سقف الاستدانة الكلي — ذاكر 30د لتسديد جزء واستلام تذكرة إحماء', 'danger');
        } else if (err.payload.error === 'DEBT_DAILY_LIMIT_REACHED') {
          pushToast('بلغت الحد اليومي للاستدانة — ارجع بعد جلسة مذاكرة أو غداً', 'warning');
        } else if (err.payload.error === 'RECONCILIATION_DEBT') {
          pushToast('يوجد دين تسوية سالب في الأحجار — سدد الرصيد أولاً', 'danger');
        } else if (err.payload.error === 'INSUFFICIENT_FUNDS') {
          pushToast('الأحجار الروحية غير كافية لفتح هذا الفصل', 'warning');
        } else {
          pushToast(err.message, 'danger');
        }
      }
    } finally {
      setUnlocking(false);
    }
  }

  return (
    <div className="space-y-6">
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
            <span>وضع عدم الاتصال: تعرض آخر نسخة محفوظة للقراءة فقط — التعديلات والمزامنة متوقفة مؤقتاً.</span>
          </div>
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
              onClick={() => setActiveTab('settings')}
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

      {/* Live Seclusion Card (1s HH:MM:SS + 8 Half-Hour Checkpoints) */}
      {activeSeclusion ? (
        <LiveSeclusionCard
          activeSeclusion={activeSeclusion}
          settings={settings}
          togglProjects={togglProjects}
          daoHeartBonusPct={effDhBonus}
          meridianElixirCharges={activeEffects?.meridian_elixir_charges ?? 0}
          extendedSandglassToday={Boolean(todayPavilionFlags?.hasExtendedSandglassToday)}
          innerWorldQiBonusPct={data.innerWorld?.passives.totalQiBonusPct ?? 0}
          innerWorldStoneBonusPct={data.innerWorld?.passives.totalStonesBonusPct ?? 0}
        />
      ) : null}

      {/* Daily Focus Tribulation Guard & Yesterday Alert */}
      {tribulationStatus ? (
        <TribulationBanner
          tribulation={tribulationStatus}
          activeDebuff={effectiveDaoHeart?.activeDebuff ?? 0}
          onGoToShop={() => setActiveTab('shop')}
        />
      ) : null}

      {/* Behavioral Boosters & Anti-Relapse Explainer Strip */}
      <BehavioralBoostersPanel />

      {/* 4-Cell Hairline KPI Strip — flat editorial grid, zero nested boxes */}
      <section
        aria-label="ملخص الأرصدة"
        className="grid grid-cols-2 divide-y overflow-hidden rounded-2xl border sm:grid-cols-4 sm:divide-x sm:divide-y-0 sm:divide-x-reverse"
        style={{
          background: 'var(--surface-lift)',
          borderColor: 'var(--hairline)',
          // Hairline divider color
          ['--tw-divide-color' as string]: 'var(--hairline)',
        }}
      >
        <div className="p-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            الأحجار الروحية
          </div>
          <div
            className="tabular mt-1 text-2xl font-bold"
            style={{ color: hasDebt ? 'var(--crimson-text)' : 'var(--gold)' }}
          >
            <bdi dir="ltr">{formatNumber(accountState.stone_balance)}</bdi>
          </div>
          <div className="mt-0.5 text-[11px]" style={{ color: hasDebt ? 'var(--crimson-text)' : 'var(--ink-muted)' }}>
            {hasDebt
              ? debtStatus?.debtEnabled
                ? `رصيد استدانة (سقف -${debtStatus.debtMaxTotal}) — التشي بلا عقوبة`
                : 'دين تسوية — الإنفاق موقوف مؤقتاً'
              : 'متاحة للبوابة والمتجر'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            أرصدة الفصول
          </div>
          <div className="tabular mt-1 text-2xl font-bold" style={{ color: 'var(--jade)' }}>
            <bdi dir="ltr">{formatNumber(accountState.credit_balance)}</bdi>
          </div>
          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            فصل جاهز للفتح الفوري
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            قلب الداو
          </div>
          <div className="tabular mt-1 text-2xl font-bold" style={{ color: 'var(--ink)' }}>
            <bdi dir="ltr" className="inline-flex items-baseline gap-0.5">
              <span>{effDhScore}</span>
              <span className="text-xs font-normal" style={{ color: 'var(--ink-muted)' }}>
                /100
              </span>
            </bdi>
          </div>
          <div className="tabular mt-0.5 text-[11px]" style={{ color: 'var(--jade)' }}>
            مكافأة إيجابية <bdi dir="ltr">+{effDhBonus}% Qi</bdi>
            {(effectiveDaoHeart?.activeDebuff ?? 0) > 0 ? (
              <span className="ms-1" style={{ color: 'var(--crimson-text)' }}>
                (-{effectiveDaoHeart?.activeDebuff} محنة)
              </span>
            ) : (effectiveDaoHeart?.activeIncense ?? 0) > 0 ? (
              <span className="ms-1" style={{ color: 'var(--gold)' }}>
                (+{effectiveDaoHeart?.activeIncense} بخور)
              </span>
            ) : null}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            أطول خلوة موثّقة
          </div>
          <div className="tabular mt-1 text-2xl font-bold" style={{ color: 'var(--ink)' }}>
            {personalBests.verifiedTogglSeconds > 0
              ? formatDurationAr(personalBests.verifiedTogglSeconds)
              : '—'}
          </div>
          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            {personalBests.overallSeconds > personalBests.verifiedTogglSeconds
              ? `الإجمالي مع اليدوي: ${formatDurationAr(personalBests.overallSeconds)}`
              : 'رقم قياسي من Toggl'}
          </div>
        </div>
      </section>

      {/* Main 2-Column Content: Today Seclusion Blocks + Novel Gate Quick Panel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.45fr_1fr]">
        {/* Seclusion Blocks */}
        <section
          className="rounded-2xl border p-5"
          style={{
            background: 'var(--surface-lift)',
            borderColor: 'var(--hairline)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
            <div>
              <h2 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
                خلوات اليوم
              </h2>
              <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
                اليوم: <strong className="tabular">{formatDurationAr(todayTotalSec)}</strong> • آخر 7 أيام:{' '}
                <strong className="tabular">{formatDurationAr(weekTotalSec)}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className="ct-surface-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-medium"
            >
              عرض السجل الكامل
            </button>
          </div>

          {todayBlocks.length === 0 ? (
            <div className="py-8 text-center">
              <IconClock size={26} className="mx-auto mb-2 opacity-50" />
              <p className="m-0 text-sm" style={{ color: 'var(--ink-muted)' }}>
                لا توجد خلوات مكتملة اليوم بعد.
              </p>
            </div>
          ) : (
            <ul className="m-0 mt-3 list-none divide-y p-0" style={{ ['--tw-divide-color' as string]: 'var(--hairline)' }}>
              {todayBlocks.map((b) => (
                <li key={b.block_key} className="ct-row-hover -mx-2 flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                      <span>{formatDurationAr(b.active_seconds)}</span>
                      {b.excluded_gap_seconds > 0 ? (
                        <span className="text-[11px] font-normal" style={{ color: 'var(--ink-muted)' }}>
                          (استراحات مستبعدة {formatDurationAr(b.excluded_gap_seconds)})
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                      {b.constituent_entry_ids.length > 1
                        ? `مجمّعة من ${b.constituent_entry_ids.length} جلسات متتالية`
                        : b.source === 'quarantine_late'
                          ? 'معتمدة من الحجر الصحي'
                          : 'جلسة Toggl موثّقة'}
                    </div>
                  </div>
                  <div className="tabular flex items-center gap-2 text-xs font-semibold">
                    {(b.qi_multiplier ?? 1) > 1 ? (
                      <span
                        className="rounded-full px-1.5 py-0.5 text-[10px]"
                        style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
                      >
                        <bdi dir="ltr">×{Number(b.qi_multiplier).toFixed(2)}</bdi>
                      </span>
                    ) : null}
                    <span style={{ color: 'var(--jade)' }}>
                      <bdi dir="ltr">+{formatNumber(b.net_qi)} Qi</bdi>
                    </span>
                    <span style={{ color: 'var(--gold)' }}>
                      <bdi dir="ltr">+{formatNumber(b.net_stones)} حجر</bdi>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Novel Gate Quick Panel */}
        <section
          className="flex flex-col justify-between rounded-2xl border p-5"
          style={{
            background: 'var(--surface-lift)',
            borderColor: 'var(--hairline)',
          }}
        >
          <div>
            <div className="flex items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
              <div className="flex items-center gap-2">
                <IconBook size={18} style={{ color: 'var(--jade)' }} />
                <h2 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
                  بوابة الرواية
                </h2>
              </div>
              <a
                href={`https://novel.medolingo.me/read?ch=${novelGateQuickState.nextLockedChapter}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
                style={{ color: 'var(--jade)' }}
              >
                <span>فتح القارئ</span>
                <IconExternalLink size={13} />
              </a>
            </div>

            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--ink-muted)' }}>مفتوح تلقائياً حتى</span>
                <span className="tabular font-semibold">
                  الفصل <bdi dir="ltr">{novelGateQuickState.grandfatheredUntil}</bdi>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--ink-muted)' }}>فصول مفتوحة بالأحجار</span>
                <span className="tabular font-semibold" style={{ color: 'var(--jade)' }}>
                  <bdi dir="ltr">{novelGateQuickState.unlockedCount}</bdi>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--ink-muted)' }}>الفصل المغلق التالي</span>
                <span className="tabular inline-flex items-center gap-1 font-bold" style={{ color: 'var(--gold)' }}>
                  <IconLock size={14} />
                  <span>
                    الفصل <bdi dir="ltr">#{novelGateQuickState.nextLockedChapter}</bdi>
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-2">
            <button
              type="button"
              onClick={handleQuickUnlock}
              disabled={!canQuickUnlock || unlocking}
              className="tap-target flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
              style={{
                background: willBorrowQuickUnlock ? 'var(--gold)' : 'var(--jade)',
                color: willBorrowQuickUnlock ? '#111827' : 'var(--jade-contrast)',
              }}
            >
              <IconUnlock size={16} />
              <span>
                {unlocking
                  ? 'جارٍ فتح الفصل...'
                  : accountState.credit_balance >= 1
                    ? `فتح الفصل ${novelGateQuickState.nextLockedChapter} (1 رصيد فصل)`
                    : willBorrowQuickUnlock
                      ? `استدانة طارئة للفصل ${novelGateQuickState.nextLockedChapter} (${debtStatus?.debtCost ?? 22} حجر، +${debtStatus?.debtSurchargePct ?? 20}%)`
                      : `فتح الفصل ${novelGateQuickState.nextLockedChapter} (${novelGateQuickState.singleChapterCost} حجر)`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('shop')}
              className="ct-surface-btn tap-target flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold"
            >
              <IconShield size={15} />
              <span>شراء باقة فصول أو مكافأة مخصصة</span>
            </button>
          </div>
        </section>
      </div>

      {/* Unified Inner World & 50 Trillion Cells Section */}
      <div
        id="inner-world-section"
        className="scroll-mt-6 border-t pt-6"
        style={{ borderColor: 'var(--hairline)' }}
      >
        <InnerWorldView />
      </div>
    </div>
  );
}
