'use client';

import { useState } from 'react';
import { z } from 'zod';
import { ApiRequestError } from '@/client/api/client';
import { unlockChapter } from '@/client/api/unlock-chapter';
import { useCultivationData } from '@/client/store/cultivation-provider';
import { AppDialog } from '../overlays/AppDialog';

const quoteSchema = z.object({
  actualPaymentMethod: z.enum(['credit', 'stones', 'debt']),
  actualStoneCharge: z.number().int().nonnegative(),
  baseStoneCost: z.number().int().nonnegative(),
  surcharge: z.number().int().nonnegative(),
  currentStones: z.number().int(),
  currentCredits: z.number().int(),
  debtAfter: z.number().int().nonnegative(),
});
type Offer = z.infer<typeof quoteSchema> & { slug: string; chapter: number; changed: boolean };

const labels = { credit: 'رصيد فصل واحد', stones: 'الأحجار الروحية', debt: 'استدانة طارئة' };
const errors: Record<string, string> = {
  DEBT_LIMIT_REACHED: 'بلغت سقف الاستدانة الكلي',
  DEBT_DAILY_LIMIT_REACHED: 'بلغت حد الاستدانة اليومي',
  RECONCILIATION_DEBT: 'سدّد دين التسوية أولاً',
  INSUFFICIENT_FUNDS: 'الأحجار الروحية غير كافية لفتح هذا الفصل',
};

export function useChapterUnlock(onComplete?: () => Promise<void>) {
  const { data, isOffline, playFeedbackSound, refreshBootstrap, pushToast } = useCultivationData();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  async function submit(target: Offer) {
    if (unlocking || isOffline) return;
    setUnlocking(true);
    try {
      const res = await unlockChapter(target.slug, target.chapter, {
        expectedPaymentMethod: target.actualPaymentMethod,
        maxStoneCharge: target.actualStoneCharge,
        allowDebt: target.actualPaymentMethod === 'debt',
      });
      setOffer(null);
      if (res.alreadyUnlocked) pushToast('هذا الفصل مفتوح بالفعل', 'info');
      else playFeedbackSound();
      if (onComplete) await onComplete();
      else await refreshBootstrap(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        const fresh = quoteSchema.safeParse(err.payload);
        if (err.status === 409 && fresh.success) {
          setOffer({ ...target, ...fresh.data, changed: true });
          return;
        }
        setOffer(null);
        pushToast(errors[err.payload.error ?? ''] ?? err.message, 'warning');
        if (err.payload.ambiguous || err.status === 409) await refreshBootstrap(true);
      } else pushToast('تعذر فتح الفصل', 'danger');
    } finally {
      setUnlocking(false);
    }
  }

  function requestUnlock(chapter: number) {
    if (!data || isOffline || unlocking || offer || !Number.isSafeInteger(chapter) || chapter < 1) return;
    const { novelSlug: slug, singleChapterCost: baseStoneCost, debtStatus } = data.novelGateQuickState;
    const { stone_balance: currentStones, credit_balance: currentCredits } = data.accountState;
    const actualPaymentMethod = currentCredits > 0 ? 'credit' : currentStones >= baseStoneCost ? 'stones' : 'debt';
    if (actualPaymentMethod === 'debt' && !debtStatus?.canBorrowNextChapter) return;
    const actualStoneCharge = actualPaymentMethod === 'credit' ? 0
      : actualPaymentMethod === 'stones' ? baseStoneCost : debtStatus!.debtCost;
    const target: Offer = {
      slug, chapter, currentCredits, currentStones, baseStoneCost, actualPaymentMethod, actualStoneCharge,
      changed: false, surcharge: Math.max(0, actualStoneCharge - baseStoneCost),
      debtAfter: Math.max(0, actualStoneCharge - currentStones),
    };
    if (actualPaymentMethod === 'debt') setOffer(target);
    else void submit(target);
  }

  const close = () => { if (!unlocking) setOffer(null); };
  const dialog = offer && (
    <AppDialog open onClose={close} title={offer.changed ? 'تغيّر عرض فتح الفصل' : 'تأكيد الاستدانة الطارئة'}
      subtitle={offer.changed ? 'لم يُخصم شيء. راجع طريقة الدفع والتكلفة الجديدة قبل التأكيد.' : undefined}
      footer={<>
        <button className="ct-surface-btn tap-target rounded-xl border px-4" disabled={unlocking} onClick={close}>إلغاء</button>
        <button className="tap-target rounded-xl px-4" style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
          disabled={unlocking || isOffline} onClick={() => void submit(offer)}>
          {offer.actualPaymentMethod === 'debt' ? 'أوافق على الاستدانة' : 'تأكيد الفتح'}
        </button>
      </>}>
      <div className="tabular space-y-2 text-sm" dir="rtl">
        <strong>الفصل <bdi dir="ltr">{offer.chapter}</bdi> · {labels[offer.actualPaymentMethod]}</strong>
        <p>السعر الأساسي <bdi dir="ltr">{offer.baseStoneCost}</bdi> حجر · رسوم إضافية <bdi dir="ltr">{offer.surcharge}</bdi></p>
        <p>إجمالي خصم الأحجار <bdi dir="ltr">{offer.actualStoneCharge}</bdi></p>
        <p>الرصيد الحالي <bdi dir="ltr">{offer.currentStones}</bdi> حجر · رصيد الفصول <bdi dir="ltr">{offer.currentCredits}</bdi></p>
        <p>الدين بعد الفتح <bdi dir="ltr">{offer.debtAfter}</bdi> حجر</p>
      </div>
    </AppDialog>
  );
  return { unlocking, requestUnlock, dialog };
}
