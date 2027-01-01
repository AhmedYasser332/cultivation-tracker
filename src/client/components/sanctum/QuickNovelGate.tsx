'use client';

import { useChapterUnlock } from '../shop/ChapterUnlockDialog';
import { IconBook, IconExternalLink, IconLock, IconShield, IconUnlock } from '../icons';
import { useCultivationData, useCultivationNavigation } from '@/client/store/cultivation-provider';

export function QuickNovelGate() {
  const { data, isOffline } = useCultivationData();
  const { navigateTo } = useCultivationNavigation();
  const { unlocking, requestUnlock, dialog } = useChapterUnlock();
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

  return (
    <section
      className="flex flex-col justify-between rounded-2xl border p-5"
      style={{
        background: 'var(--surface-lift)',
        borderColor: 'var(--hairline)',
      }}
    >
      {dialog}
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
          onClick={() => requestUnlock(novelGateQuickState.nextLockedChapter)}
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
              : <>
                  {willBorrowQuickUnlock ? 'استدانة طارئة للفصل' : 'فتح الفصل'}{' '}
                  <bdi dir="ltr">{novelGateQuickState.nextLockedChapter}</bdi>{' '}
                  {accountState.credit_balance >= 1 ? '(رصيد فصل واحد)' : willBorrowQuickUnlock
                    ? <>(<bdi dir="ltr">{debtStatus?.debtCost}</bdi> حجر، <bdi dir="ltr">+{debtStatus?.debtSurchargePct}%</bdi>)</>
                    : <>(<bdi dir="ltr">{novelGateQuickState.singleChapterCost}</bdi> حجر)</>}
                </>}
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo({ tab: 'shop', shopSubTab: 'catalog', shopCategory: 'chapter_packs' })}
          className="ct-surface-btn tap-target flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold"
        >
          <IconShield size={15} />
          <span>شراء باقة فصول أو مكافأة مخصصة</span>
        </button>
      </div>
    </section>
  );
}
