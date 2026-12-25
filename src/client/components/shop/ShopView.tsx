'use client';

import { useState, type FormEvent } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import {
  IconAlert,
  IconBook,
  IconEdit,
  IconPlus,
  IconTrash,
  IconUnlock,
} from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { PavilionShopSection } from '@/client/components/shop/PavilionShopSection';
import { useCultivation } from '@/client/store/cultivation-provider';
import type { CustomRewardRow } from '@/client/types/bootstrap';
import { formatNumber } from '@/domain/i18n/ar';
import type { BundleId } from '@/domain/types';

export function ShopView() {
  const {
    data,
    isOffline,
    refreshBootstrap,
    pushToast,
    playFeedbackSound,
  } = useCultivation();

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [chapterInput, setChapterInput] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingReward, setEditingReward] = useState<CustomRewardRow | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCost, setFormCost] = useState('10');
  const [formCooldown, setFormCooldown] = useState('0');

  if (!data) return null;

  const { accountState, novelGateQuickState, customRewards } = data;
  const hasDebt = accountState.stone_balance < 0;
  const debtStatus = novelGateQuickState.debtStatus;
  const canDirectUnlock =
    !isOffline &&
    (accountState.credit_balance >= 1 ||
      accountState.stone_balance >= novelGateQuickState.singleChapterCost ||
      Boolean(debtStatus?.canBorrowNextChapter));

  async function handleBuyBundle(bundleId: BundleId) {
    if (busyKey || isOffline || hasDebt) return;
    setBusyKey(`bundle:${bundleId}`);
    try {
      await apiFetchJson('/api/shop/purchase', {
        method: 'POST',
        body: { bundleId },
        idempotencyIntent: `bundle:${bundleId}`,
      });
      playFeedbackSound();
      pushToast('تمت إضافة أرصدة الفصول إلى رصيدك بنجاح', 'success');
      await refreshBootstrap(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.payload.error === 'RECONCILIATION_DEBT') {
          pushToast('يوجد دين تسوية سالب — سدد الرصيد قبل الشراء', 'danger');
        } else if (err.payload.error === 'INSUFFICIENT_FUNDS') {
          pushToast('الأحجار الروحية غير كافية لهذه الباقة', 'warning');
        } else {
          pushToast(err.message, 'danger');
        }
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUnlockChapter(chapterNum: number) {
    if (busyKey || !canDirectUnlock || !Number.isInteger(chapterNum) || chapterNum < 1) return;
    setBusyKey(`unlock:${chapterNum}`);
    try {
      const slug = novelGateQuickState.novelSlug;
      const res = await apiFetchJson<{ paymentMethod?: string; charged?: number }>(
        `/api/shop/chapters/${encodeURIComponent(slug)}/${chapterNum}/unlock`,
        {
          method: 'POST',
          idempotencyIntent: `unlock:${slug}:${chapterNum}`,
        }
      );
      playFeedbackSound();
      pushToast(
        res.paymentMethod === 'debt'
          ? `تم فتح الفصل ${chapterNum} بالاستدانة الطارئة (-${res.charged ?? debtStatus?.debtCost ?? 22} حجر)`
          : `تم فتح الفصل ${chapterNum} بنجاح`,
        res.paymentMethod === 'debt' ? 'warning' : 'success'
      );
      setChapterInput('');
      await refreshBootstrap(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        const code = err.payload.error;
        pushToast(
          code === 'DEBT_LIMIT_REACHED'
            ? 'بلغت سقف الاستدانة الكلي — سدد جزءاً من الدين أولاً'
            : code === 'DEBT_DAILY_LIMIT_REACHED'
              ? 'بلغت الحد اليومي للاستدانة'
              : code === 'INSUFFICIENT_FUNDS'
                ? 'الرصيد غير كافٍ لفتح هذا الفصل'
                : err.message,
          'danger'
        );
      }
    } finally {
      setBusyKey(null);
    }
  }

  function openCreateReward() {
    setEditingReward(null);
    setFormTitle('');
    setFormDesc('');
    setFormCost('10');
    setFormCooldown('0');
    setEditorOpen(true);
  }

  function openEditReward(item: CustomRewardRow) {
    setEditingReward(item);
    setFormTitle(item.title);
    setFormDesc(item.description);
    setFormCost(String(item.cost_stones));
    setFormCooldown(String(item.cooldown_minutes));
    setEditorOpen(true);
  }

  async function handleSaveReward(ev: FormEvent) {
    ev.preventDefault();
    if (busyKey || isOffline) return;
    const cost = Math.max(1, Math.round(Number(formCost) || 1));
    const cooldown = Math.max(0, Math.round(Number(formCooldown) || 0));

    setBusyKey('save_reward');
    try {
      if (editingReward) {
        await apiFetchJson(`/api/shop/custom/${editingReward.id}`, {
          method: 'PATCH',
          body: {
            title: formTitle.trim(),
            description: formDesc.trim(),
            cost_stones: cost,
            cooldown_minutes: cooldown,
          },
        });
        pushToast('تم تحديث المكافأة المخصصة', 'success');
      } else {
        await apiFetchJson('/api/shop/custom', {
          method: 'POST',
          body: {
            title: formTitle.trim(),
            description: formDesc.trim(),
            cost_stones: cost,
            cooldown_minutes: cooldown,
          },
        });
        pushToast('تمت إضافة المكافأة المخصصة', 'success');
      }
      setEditorOpen(false);
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر حفظ المكافأة', 'danger');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleArchiveReward(item: CustomRewardRow) {
    if (busyKey || isOffline) return;
    setBusyKey(`archive:${item.id}`);
    try {
      await apiFetchJson(`/api/shop/custom/${item.id}`, { method: 'DELETE' });
      pushToast('تمت أرشفة المكافأة', 'info');
      await refreshBootstrap(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذرت الأرشفة', 'danger');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRedeemReward(item: CustomRewardRow) {
    if (busyKey || isOffline || hasDebt) return;
    setBusyKey(`redeem:${item.id}`);
    try {
      await apiFetchJson(`/api/shop/custom/${item.id}/redeem`, {
        method: 'POST',
        idempotencyIntent: `redeem:${item.id}`,
      });
      playFeedbackSound();
      pushToast(`تم صرف المكافأة: ${item.title}`, 'success');
      await refreshBootstrap(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.payload.error === 'COOLDOWN_ACTIVE') {
          pushToast('المكافأة ما زالت في فترة التهدئة', 'warning');
        } else if (err.payload.error === 'INSUFFICIENT_FUNDS') {
          pushToast('الأحجار الروحية غير كافية', 'warning');
        } else {
          pushToast(err.message, 'danger');
        }
      }
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Debt Guard Banner */}
      {hasDebt ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border p-4 text-sm"
          style={{
            background: 'var(--crimson-wash)',
            borderColor: 'var(--crimson-border)',
            color: 'var(--ink)',
          }}
        >
          <IconAlert size={20} className="mt-0.5 shrink-0" style={{ color: 'var(--crimson-text)' }} />
          <div>
            <div className="font-bold">
              {debtStatus?.debtEnabled
                ? 'وضع الاستدانة الطارئة نشط — الباقات ومتجر الطائفة موقوفة مؤقتاً'
                : 'الإنفاق موقوف مؤقتاً بسبب دين تسوية'}
            </div>
            <p className="m-0 mt-1 text-xs" style={{ color: 'var(--ink-soft)' }}>
              رصيدك الحالي{' '}
              <bdi dir="ltr" className="tabular font-bold">
                {formatNumber(accountState.stone_balance)}
              </bdi>{' '}
              حجر روحي.{' '}
              {debtStatus?.debtEnabled
                ? `يظل فتح الفصول الفردية بالاستدانة (+${debtStatus.debtSurchargePct}%) أو بتذاكر الإحماء متاحاً أدناه، وأول ${debtStatus.debtWarmupMinutes}د مذاكرة اليوم تمنحك تذكرة فصل فورية.`
                : 'اكتسب أحجاراً إضافية لتغطية الرصيد السالب واستعادة الشراء والفتح.'}
            </p>
          </div>
        </div>
      ) : null}

      {/* Cultivation Pavilion RPG Shop (10 Items) */}
      <PavilionShopSection />

      {/* Novel Chapter Packs */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="m-0 text-xl font-bold" style={{ color: 'var(--ink)' }}>
              باقات فصول الرواية
            </h2>
            <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
              رصيدك الحالي:{' '}
              <strong className="tabular" style={{ color: 'var(--gold)' }}>
                {formatNumber(accountState.stone_balance)} حجر
              </strong>{' '}
              •{' '}
              <strong className="tabular" style={{ color: 'var(--jade)' }}>
                {formatNumber(accountState.credit_balance)} رصيد فصل
              </strong>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {novelGateQuickState.bundles.map((b) => {
            const affordable = !hasDebt && !isOffline && accountState.stone_balance >= b.cost_stones;
            const isBest = b.id === 'pack_10';
            return (
              <div
                key={b.id}
                className="ct-card-hover flex flex-col justify-between rounded-2xl border p-4"
                style={{
                  background: 'var(--surface-lift)',
                  borderColor: isBest ? 'var(--jade-border)' : 'var(--hairline)',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-lg font-bold" style={{ color: 'var(--ink)' }}>
                      {b.credits === 1 ? 'فصل واحد' : `باقة ${b.credits} فصول`}
                    </span>
                    {b.savings_pct > 0 ? (
                      <span
                        className="tabular rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
                      >
                        وفّر <bdi dir="ltr">{b.savings_pct}%</bdi>
                      </span>
                    ) : null}
                  </div>
                  <div className="tabular mt-2 text-2xl font-bold" style={{ color: 'var(--gold)' }}>
                    <bdi dir="ltr">{formatNumber(b.cost_stones)}</bdi>{' '}
                    <span className="text-sm font-normal" style={{ color: 'var(--ink-muted)' }}>
                      حجر روحي
                    </span>
                  </div>
                  <div className="tabular mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                    <bdi dir="ltr">{b.per_chapter_cost}</bdi> حجر / فصل
                    {b.credits > 1 && b.savings_pct > 0 ? (
                      <span className="ms-1.5 font-semibold" style={{ color: 'var(--jade)' }}>
                        • توفير{' '}
                        <bdi dir="ltr">
                          {novelGateQuickState.singleChapterCost * b.credits - b.cost_stones}
                        </bdi>{' '}
                        حجر{b.id === 'pack_10' ? ' (≈ فصلين مجاناً!)' : ''}
                      </span>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!affordable || busyKey !== null}
                  onClick={() => handleBuyBundle(b.id)}
                  className={`${isBest ? '' : 'ct-surface-btn border '}tap-target mt-4 w-full rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-45`}
                  style={
                    isBest
                      ? { background: 'var(--jade)', color: 'var(--jade-contrast)' }
                      : undefined
                  }
                >
                  {busyKey === `bundle:${b.id}` ? 'جارٍ الشراء...' : 'شراء الباقة'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Direct Chapter Unlock */}
      <section
        className="rounded-2xl border p-5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex items-center gap-2">
          <IconBook size={18} style={{ color: 'var(--jade)' }} />
          <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--ink)' }}>
            فتح فصل محدد مباشرة
          </h3>
        </div>
        <p className="m-0 mt-1 text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
          الفصل المغلق التالي هو{' '}
          <strong className="tabular">#{novelGateQuickState.nextLockedChapter}</strong>. يُخصم أولاً من
          أرصدة الفصول، ثم{' '}
          <strong className="tabular">{novelGateQuickState.singleChapterCost}</strong> حجر روحي
          {debtStatus?.debtEnabled
            ? `، وعند عدم كفاية الرصيد يتاح الفتح بالاستدانة الطارئة بـ ${debtStatus.debtCost} حجر (+${debtStatus.debtSurchargePct}%) ضمن سقف -${debtStatus.debtMaxTotal} كلي و -${debtStatus.debtDailyLimit}/يوم.`
            : '.'}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canDirectUnlock || busyKey !== null}
            onClick={() => handleUnlockChapter(novelGateQuickState.nextLockedChapter)}
            className="tap-target inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-45"
            style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          >
            <IconUnlock size={16} />
            <span>فتح الفصل التالي #{novelGateQuickState.nextLockedChapter}</span>
          </button>

          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              const parsed = Number(chapterInput);
              if (Number.isInteger(parsed) && parsed > 0) {
                void handleUnlockChapter(parsed);
              }
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="number"
              min={1}
              inputMode="numeric"
              value={chapterInput}
              onChange={(e) => setChapterInput(e.target.value)}
              placeholder="رقم فصل آخر..."
              aria-label="رقم الفصل المراد فتحه"
              className="tap-target w-36 rounded-xl border px-3 text-sm tabular"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
            <button
              type="submit"
              disabled={!canDirectUnlock || busyKey !== null || !chapterInput.trim()}
              className="ct-surface-btn tap-target rounded-xl border px-3.5 py-2 text-sm font-semibold disabled:opacity-45"
            >
              فتح
            </button>
          </form>
        </div>
      </section>

      {/* Custom Personal Rewards CRUD */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="m-0 text-xl font-bold" style={{ color: 'var(--ink)' }}>
              مكافآت شخصية مخصصة
            </h2>
            <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
              أنشئ مكافآتك الخاصة التي يمكنك شراؤها بالأحجار الروحية مع مدة تهدئة اختيارية
            </p>
          </div>
          <button
            type="button"
            disabled={isOffline}
            onClick={openCreateReward}
            className="ct-lift-btn tap-target inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <IconPlus size={15} />
            <span>إضافة مكافأة</span>
          </button>
        </div>

        {customRewards.length === 0 ? (
          <div
            className="rounded-2xl border p-6 text-center text-sm"
            style={{
              background: 'var(--surface-lift)',
              borderColor: 'var(--hairline)',
              color: 'var(--ink-muted)',
            }}
          >
            لا توجد مكافآت مخصصة بعد — أضف أول مكافأة شخصية لتكافئ نفسك بعد الإنجاز.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {customRewards.map((item) => {
              const affordable =
                !hasDebt && !isOffline && accountState.stone_balance >= item.cost_stones;
              return (
                <div
                  key={item.id}
                  className="ct-card-hover flex flex-col justify-between rounded-2xl border p-4"
                  style={{
                    background: 'var(--surface-lift)',
                    borderColor: 'var(--hairline)',
                  }}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
                        {item.title}
                      </h3>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditReward(item)}
                          disabled={isOffline}
                          aria-label={`تعديل ${item.title}`}
                          className="ct-surface-btn tap-target inline-flex items-center justify-center rounded-lg border"
                        >
                          <IconEdit size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleArchiveReward(item)}
                          disabled={isOffline || busyKey !== null}
                          aria-label={`حذف ${item.title}`}
                          className="ct-surface-btn tap-target inline-flex items-center justify-center rounded-lg border"
                          style={{ color: 'var(--crimson-text)' }}
                        >
                          <IconTrash size={15} />
                        </button>
                      </div>
                    </div>
                    {item.description ? (
                      <p className="m-0 mt-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
                        {item.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3" style={{ borderTop: '1px solid var(--hairline)' }}>
                    <div className="text-xs">
                      <span className="tabular font-bold" style={{ color: 'var(--gold)' }}>
                        <bdi dir="ltr">{formatNumber(item.cost_stones)}</bdi> حجر
                      </span>
                      {item.cooldown_minutes > 0 ? (
                        <span className="ms-2" style={{ color: 'var(--ink-muted)' }}>
                          • تهدئة <bdi dir="ltr">{item.cooldown_minutes}د</bdi>
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      disabled={!affordable || busyKey !== null}
                      onClick={() => handleRedeemReward(item)}
                      className="tap-target rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-45"
                      style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
                    >
                      {busyKey === `redeem:${item.id}` ? 'جارٍ الصرف...' : 'صرف المكافأة'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Reward Editor Dialog */}
      <AppDialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingReward ? 'تعديل مكافأة مخصصة' : 'إضافة مكافأة مخصصة'}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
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
              form="custom-reward-form"
              disabled={busyKey === 'save_reward' || !formTitle.trim()}
              className="tap-target rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-50"
              style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
            >
              {busyKey === 'save_reward' ? 'جارٍ الحفظ...' : 'حفظ'}
            </button>
          </>
        }
      >
        <form id="custom-reward-form" onSubmit={handleSaveReward} className="space-y-4">
          <div>
            <label htmlFor="reward-title" className="mb-1 block text-xs font-semibold">
              اسم المكافأة
            </label>
            <input
              id="reward-title"
              required
              maxLength={120}
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="مثال: حلقة أنمي أو قهوة مميزة"
              className="tap-target w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>
          <div>
            <label htmlFor="reward-desc" className="mb-1 block text-xs font-semibold">
              وصف اختياري
            </label>
            <input
              id="reward-desc"
              maxLength={300}
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              className="tap-target w-full rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="reward-cost" className="mb-1 block text-xs font-semibold">
                التكلفة (أحجار)
              </label>
              <input
                id="reward-cost"
                type="number"
                min={1}
                max={10000}
                required
                value={formCost}
                onChange={(e) => setFormCost(e.target.value)}
                className="tap-target tabular w-full rounded-xl border px-3 text-sm"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              />
            </div>
            <div>
              <label htmlFor="reward-cd" className="mb-1 block text-xs font-semibold">
                التهدئة (دقائق)
              </label>
              <input
                id="reward-cd"
                type="number"
                min={0}
                max={10080}
                value={formCooldown}
                onChange={(e) => setFormCooldown(e.target.value)}
                className="tap-target tabular w-full rounded-xl border px-3 text-sm"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              />
            </div>
          </div>
        </form>
      </AppDialog>
    </div>
  );
}
