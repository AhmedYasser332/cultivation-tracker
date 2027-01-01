'use client';

import { useState } from 'react';
import { useCultivationData, useCultivationUi } from '@/client/store/cultivation-provider';
import { IconSearch, IconPalette, IconPanelRight, IconPlus, IconRefresh } from '../icons';
import { AppDialog } from '../overlays/AppDialog';
import { HeroBalances } from './HeroBalances';
import { PrimaryNav } from './PrimaryNav';
import { RankBadge } from './RankBadge';

const tool = 'tap-target inline-flex shrink-0 items-center justify-center rounded-xl hover:bg-(--sky-surface) disabled:opacity-50';
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export function CompactHeader({ inline }: { inline: boolean }) {
  const { data, syncing, triggerSync, isOffline } = useCultivationData();
  const { atlasOpen, toggleAtlas, activeTab, setOverlay } = useCultivationUi();
  const [balancesOpen, showBalances] = useState(false);
  if (!data) return null;
  const { accountState, syncStatus } = data;
  return (
    <header className="sticky top-0 z-40 border-b border-(--sky-border) bg-(--sky-bg) text-(--sky-ink)">
      <div className="mx-auto flex min-h-[56px] max-w-[1680px] items-center justify-between gap-1 px-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-1 lg:shrink-0">
          <button type="button" className={tool + ' gap-1 font-display text-sm font-bold sm:text-base max-sm:shrink'}
            aria-expanded={atlasOpen} aria-haspopup="dialog" onClick={toggleAtlas} title="أطلس المراتب [">
            <IconPanelRight size={16} className="shrink-0 text-(--sky-accent)" />
            محراب الصقل
          </button>
          <RankBadge />
        </div>

        {inline && <PrimaryNav variant="inline" />}
        {inline && activeTab !== 'sanctum' && <>
          <div className="hidden 2xl:block"><HeroBalances account={accountState} compact /></div>
          <button type="button" aria-label="عرض الأرصدة الأربعة" aria-haspopup="dialog"
            onClick={() => showBalances(true)}
            className="tap-target shrink-0 rounded-xl border border-(--sky-border) px-2 text-xs text-(--sky-gold) 2xl:hidden">
            أحجار <bdi dir="ltr">{compact.format(accountState.stone_balance)}</bdi>
          </button>
        </>}
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" className={tool} aria-label="لوحة الأوامر" title="لوحة الأوامر (Ctrl+K)"
            onClick={() => setOverlay('palette')}><IconSearch size={18} /></button>
          <button type="button" className={tool} aria-label="مزامنة الآن" title="مزامنة الآن (S)"
            disabled={syncing} onClick={() => void triggerSync()}>
            <IconRefresh size={18} className={syncing ? 'animate-spin' : ''} />
          </button>
          <button type="button" className={tool + ' border border-(--sky-border) px-1.5 text-[11px] font-semibold text-(--sky-accent)'}
            onClick={() => setOverlay('diagnostics')} aria-label="تشخيص المزامنة وحصة Toggl" title="مركز تشخيص المزامنة وحصة Toggl">
            <bdi dir="ltr">{syncStatus.togglBudgetUsed}/{syncStatus.togglBudgetLimit}</bdi>
          </button>
          <button type="button" className={tool} aria-label="تسجيل يدوي" title="تسجيل يدوي (M)"
            onClick={() => setOverlay('manual')} disabled={isOffline}><IconPlus size={20} /></button>
          <button type="button" className={tool + ' max-sm:hidden'} aria-label="اختيار الثيم" title="اختيار الثيم (T)"
            onClick={() => setOverlay('themes')}><IconPalette size={18} /></button>
        </div>
      </div>
      <AppDialog open={balancesOpen} onClose={() => showBalances(false)} title="الأرصدة">
        <div className="rounded-2xl bg-(--sky-bg)"><HeroBalances account={accountState} /></div>
      </AppDialog>
    </header>
  );
}
