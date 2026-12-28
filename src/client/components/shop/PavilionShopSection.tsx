'use client';

import { useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconAlert, IconCheck, IconLock, IconShield, IconSparkles } from '@/client/components/icons';
import { useCultivation } from '@/client/store/cultivation-provider';
import { formatNumber } from '@/domain/i18n/ar';
import { PRESET_DAO_TITLES, type PavilionItemStatus } from '@/domain/pavilion';
import type { PavilionCategory } from '@/domain/types';

const CATEGORY_TABS: Array<{ id: 'all' | PavilionCategory; label: string }> = [
  { id: 'all', label: 'الكل (10)' },
  { id: 'pills', label: 'الحبوب الروحية' },
  { id: 'dao_protection', label: 'قلب الداو والحماية' },
  { id: 'relics', label: 'أدوات الخلوة والطائفة' },
  { id: 'inner_world', label: 'الجوهر والألقاب' },
];

export function PavilionShopSection() {
  const { data, emitStageEvent, isOffline, refreshBootstrap, pushToast, playFeedbackSound } = useCultivation();
  const [cat, setCat] = useState<'all' | PavilionCategory>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [customTitle, setCustomTitle] = useState(
    data?.activeEffects?.equipped_dao_title ?? ''
  );
  const [savingTitle, setSavingTitle] = useState(false);

  if (!data || !data.pavilionCatalog) return null;

  const { pavilionCatalog, activeEffects, todayPavilionFlags } = data;
  const filtered =
    cat === 'all' ? pavilionCatalog : pavilionCatalog.filter((entry) => entry.item.category === cat);

  async function handleBuy(entry: PavilionItemStatus) {
    if (busyId || isOffline || !entry.canBuy) return;
    setBusyId(entry.item.id);
    try {
      const receipt = await apiFetchJson<{ costStones?: number; qiGain?: number; essenceGain?: number }>('/api/shop/pavilion/buy', {
        method: 'POST',
        body: { itemId: entry.item.id },
        idempotencyIntent: `pavilion:${data?.todayIso ?? 'today'}:${entry.item.id}:${entry.purchasedToday}`,
      });
      playFeedbackSound();
      emitStageEvent(entry.item.id === 'dao_title_seal' ? 'equip' : 'pill', {
        titleAr: entry.item.nameAr, subtitleAr: 'تم الشراء وتفعيل الأثر',
        deltas: {
          stones: -(receipt.costStones ?? entry.costStones),
          // Legacy pavilion receipts return balances only for these two fixed grants.
          qi: receipt.qiGain ?? (entry.item.id === 'qi_gathering_pill' ? 120 : 0),
          essence: receipt.essenceGain ?? (entry.item.id === 'world_essence_crystal' ? 60 : 0),
        },
      });
      await refreshBootstrap(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        const code = err.payload.error;
        if (code === 'RANK_LOCKED') pushToast('رتبتك الحالية في الطائفة لم تفتح هذا الكنز بعد', 'warning');
        else if (code === 'ALREADY_ACTIVE_TODAY') pushToast('هذا الكنز مفعّل لليوم بالفعل', 'info');
        else if (code === 'LIMIT_REACHED') pushToast('وصلت للحد المسموح به لهذا الكنز', 'warning');
        else if (code === 'INSUFFICIENT_FUNDS') pushToast('أحجارك الروحية غير كافية', 'warning');
        else pushToast(err.message, 'danger');
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveTitle(nextTitle: string | null) {
    if (savingTitle || isOffline) return;
    setSavingTitle(true);
    try {
      await apiFetchJson('/api/account/title', {
        method: 'PATCH',
        body: { title: nextTitle },
      });
      setCustomTitle(nextTitle ?? '');
      emitStageEvent('equip', { titleAr: nextTitle ? 'تم اعتماد اللقب' : 'تمت إزالة اللقب' });
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر تحديث اللقب', 'danger');
    } finally {
      setSavingTitle(false);
    }
  }

  const activeBuffLabels: string[] = [];
  if (activeEffects?.meridian_elixir_charges) {
    activeBuffLabels.push(`إكسير الميريديان ×1.25 (${activeEffects.meridian_elixir_charges})`);
  }
  if (activeEffects?.bottleneck_pill_active) activeBuffLabels.push('حبة كسر العنق الزجاجي جاهزة');
  if (activeEffects?.inner_demon_ward_active) activeBuffLabels.push('درع الشيطان الداخلي 50% جاهز');
  if (todayPavilionFlags?.hasLeaveTalismanToday) activeBuffLabels.push('إجازة مشروعة مفعّلة اليوم');
  if (todayPavilionFlags?.hasExtendedSandglassToday) activeBuffLabels.push('ساعة الرمل (15د) مفعّلة اليوم');
  if (todayPavilionFlags?.hasBountyScrollToday) activeBuffLabels.push('لفيفة مهمة الطائفة مفعّلة اليوم');

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--jade)' }}>
            <IconSparkles size={15} />
            <span>خزانة الطائفة</span>
          </div>
          <h2 className="m-0 text-xl font-bold" style={{ color: 'var(--ink)' }}>
            الحبوب والكنوز الروحية
          </h2>
          <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
            اشترِ بالأحجار الروحية لدعم صقلك أو الحماية من المحنة — الكنوز الأندر تُفتح بترقية رتبتك في الطائفة
          </p>
        </div>
      </div>

      {/* Active Buffs Strip */}
      {activeBuffLabels.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-2xl border px-4 py-3 text-xs"
          style={{ background: 'var(--jade-wash)', borderColor: 'var(--jade-border)' }}
        >
          <span className="inline-flex items-center gap-1 font-bold" style={{ color: 'var(--jade)' }}>
            <IconShield size={14} />
            <span>التأثيرات المفعّلة:</span>
          </span>
          {activeBuffLabels.map((lbl) => (
            <span
              key={lbl}
              className="rounded-full px-2.5 py-0.5 font-semibold"
              style={{ background: 'var(--surface-lift)', color: 'var(--ink)' }}
            >
              {lbl}
            </span>
          ))}
        </div>
      ) : null}

      {/* Category Filter Chips */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="تصنيفات خزانة الطائفة">
        {CATEGORY_TABS.map((t) => {
          const active = cat === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-active={active ? 'true' : undefined}
              onClick={() => setCat(t.id)}
              className="ct-chip-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold"
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* 10-Item Pavilion Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {filtered.map((entry) => {
          const { item } = entry;
          return (
            <div
              key={item.id}
              className="ct-card-hover flex flex-col justify-between gap-3 rounded-2xl border p-4"
              style={{
                background: 'var(--surface-lift)',
                borderColor: entry.isActiveOrHeld ? 'var(--jade-border)' : 'var(--hairline)',
                opacity: entry.enabled ? 1 : 0.6,
              }}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
                    {item.nameAr}
                  </h3>
                  <div className="flex items-center gap-1.5">
                    {entry.rankLocked ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                      >
                        <IconLock size={11} />
                        <span>{entry.requiredRankNameAr}</span>
                      </span>
                    ) : entry.isActiveOrHeld ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
                      >
                        <IconCheck size={11} />
                        <span>مفعّل</span>
                      </span>
                    ) : null}
                  </div>
                </div>
                <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                  {item.effectSummaryAr}
                </p>
                {entry.warningAr ? (
                  <div
                    className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px]"
                    style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                  >
                    <IconAlert size={12} className="shrink-0" />
                    <span>{entry.warningAr}</span>
                  </div>
                ) : null}
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-3"
                style={{ borderTop: '1px solid var(--hairline)' }}
              >
                <div className="tabular text-xs">
                  <span className="font-bold" style={{ color: 'var(--gold)' }}>
                    <bdi dir="ltr">{formatNumber(entry.costStones)}</bdi> حجر
                  </span>
                  {item.dailyLimit ? (
                    <span className="ms-2" style={{ color: 'var(--ink-muted)' }}>
                      • اليوم <bdi dir="ltr">{entry.purchasedToday}/{item.dailyLimit}</bdi>
                    </span>
                  ) : item.weeklyLimit ? (
                    <span className="ms-2" style={{ color: 'var(--ink-muted)' }}>
                      • الأسبوع <bdi dir="ltr">{entry.purchasedThisWeek}/{item.weeklyLimit}</bdi>
                    </span>
                  ) : null}
                </div>

                <button
                  type="button"
                  disabled={!entry.canBuy || isOffline || busyId !== null}
                  onClick={() => handleBuy(entry)}
                  title={entry.disabledReasonAr ?? undefined}
                  className="tap-target rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-45"
                  style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
                >
                  {busyId === item.id
                    ? 'جارٍ الشراء...'
                    : entry.disabledReasonAr ?? 'شراء وتفعيل'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Custom Dao Title Picker (visible once Dao Title Seal is unlocked) */}
      {activeEffects?.dao_title_unlocked ? (
        <div
          className="space-y-3 rounded-2xl border p-4"
          style={{ background: 'var(--surface-lift)', borderColor: 'var(--jade-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="m-0 text-sm font-bold" style={{ color: 'var(--ink)' }}>
                تخصيص لقب الصاقل (مفتوح بختم اللقب)
              </h3>
              <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
                يظهر اللقب بجانب اسمك في المحراب ومراسم الاختراق
              </p>
            </div>
            {activeEffects.equipped_dao_title ? (
              <span
                className="rounded-full px-3 py-1 text-xs font-bold"
                style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
              >
                {activeEffects.equipped_dao_title}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PRESET_DAO_TITLES.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={savingTitle || isOffline}
                onClick={() => handleSaveTitle(preset)}
                className="ct-surface-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              maxLength={40}
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="أو اكتب لقباً خاصاً بك (حتى 40 حرفاً)..."
              aria-label="لقب الصاقل المخصص"
              className="tap-target min-w-[200px] flex-1 rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
            <button
              type="button"
              disabled={savingTitle || isOffline}
              onClick={() => handleSaveTitle(customTitle.trim() || null)}
              className="tap-target rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-45"
              style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
            >
              {savingTitle ? 'جارٍ الحفظ...' : 'اعتماد اللقب'}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
