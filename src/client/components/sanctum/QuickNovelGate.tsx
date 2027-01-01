'use client';

import { useState } from 'react';
import { ApiRequestError } from '@/client/api/client';
import { unlockChapter } from '@/client/api/unlock-chapter';
import { IconBook, IconExternalLink, IconLock, IconShield, IconUnlock } from '../icons';
import { useCultivation } from '@/client/store/cultivation-provider';

export function QuickNovelGate() {
  const { data, isOffline, setActiveTab, refreshBootstrap, playFeedbackSound, pushToast } = useCultivation();
  const [unlocking, setUnlocking] = useState(false);
  if (!data) return null;

  const { accountState, novelGateQuickState } = data;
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
    if (willBorrowQuickUnlock && !window.confirm('تأكيد الاستدانة الطارئة بتكلفة ' + debtStatus?.debtCost + ' حجر؟')) return;
    setUnlocking(true);
    try {
      const chId = novelGateQuickState.nextLockedChapter;
      const slug = novelGateQuickState.novelSlug;
      const res = await unlockChapter(slug, chId);
      if (res.alreadyUnlocked) pushToast('هذا الفصل مفتوح بالفعل', 'info');
      else playFeedbackSound();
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
            className="tap-target inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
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
            color: willBorrowQuickUnlock ? 'var(--gold-contrast)' : 'var(--jade-contrast)',
          }}
        >
          <IconUnlock size={16} />
          <span>
            {unlocking
              ? 'جارٍ فتح الفصل...'
              : accountState.credit_balance >= 1
                ? `فتح الفصل ${novelGateQuickState.nextLockedChapter} (1 رصيد فصل)`
                : willBorrowQuickUnlock
                  ? <>استدانة طارئة للفصل {novelGateQuickState.nextLockedChapter} ({debtStatus?.debtCost} حجر، <bdi dir="ltr">+{debtStatus?.debtSurchargePct}%</bdi>)</>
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
  );
}
