'use client';

import type { ReactNode } from 'react';
import {
  IconBook,
  IconCompass,
  IconScroll,
  IconShield,
  IconSliders,
} from '@/client/components/icons';
import { useCultivation } from '@/client/store/cultivation-provider';
import type { AppTab } from '@/client/types/bootstrap';

const NAV_ITEMS: Array<{ id: AppTab; label: string; shortcut: string; icon: ReactNode }> = [
  { id: 'sanctum', label: 'المحراب', shortcut: '1', icon: <IconCompass size={17} /> },
  { id: 'sect', label: 'الطائفة', shortcut: '2', icon: <IconShield size={17} /> },
  { id: 'shop', label: 'المتجر', shortcut: '3', icon: <IconBook size={17} /> },
  { id: 'ledger', label: 'السجل', shortcut: '4', icon: <IconScroll size={17} /> },
  { id: 'settings', label: 'الإعدادات', shortcut: '5', icon: <IconSliders size={17} /> },
];

export function PrimaryNav({ position }: { position: 'bottom' | 'top' }) {
  const { activeTab, setActiveTab, data } = useCultivation();
  const pendingCount = data?.pendingCoolingOff.length ?? 0;
  const claimableSectCount = data?.sectSnapshot?.claimableCount ?? 0;

  if (position === 'top') {
    return (
      <nav
        aria-label="التنقل الرئيسي"
        className="relative z-20 border-b"
        style={{
          background: 'var(--surface-lift)',
          borderColor: 'var(--hairline)',
        }}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-around gap-1 px-2 py-2 sm:justify-start sm:gap-2 sm:px-6">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                title={`${item.label} (اختصار لوحة المفاتيح: ${item.shortcut})`}
                className="ct-nav-btn tap-target relative inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold sm:flex-none sm:px-3.5 sm:text-sm"
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
                <kbd
                  dir="ltr"
                  aria-hidden="true"
                  className="tabular hidden rounded border px-1 py-0 text-[10px] font-semibold lg:inline-flex"
                  style={{
                    borderColor: active ? 'var(--jade-border)' : 'var(--hairline)',
                    background: active ? 'var(--surface-lift)' : 'var(--surface)',
                    color: active ? 'var(--jade)' : 'var(--ink-muted)',
                  }}
                >
                  {item.shortcut}
                </kbd>
                {item.id === 'sect' && claimableSectCount > 0 ? (
                  <span
                    className="tabular rounded-full px-1.5 text-[10px] font-bold"
                    style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
                  >
                    {claimableSectCount}
                  </span>
                ) : null}
                {item.id === 'settings' && pendingCount > 0 ? (
                  <span
                    className="tabular rounded-full px-1.5 text-[10px] font-bold"
                    style={{ background: 'var(--gold-wash)', color: 'var(--gold)' }}
                  >
                    {pendingCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>
    );
  }

  // Floating Bottom Dock anchored inside the main flex-1 column (never overlaps spine or cards)
  return (
    <div
      className="pointer-events-none sticky bottom-0 z-40 mt-auto flex justify-center px-3 pt-2"
      style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
    >
      <nav
        aria-label="شريط التنقل السفلي"
        className="pointer-events-auto flex w-full max-w-xl items-center justify-around gap-0.5 rounded-2xl border p-1 sm:gap-1 sm:p-1.5"
        style={{
          background: 'var(--surface-lift)',
          borderColor: 'var(--hairline-strong)',
          boxShadow: 'var(--shadow)',
        }}
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={active ? 'page' : undefined}
              title={`${item.label} (اختصار لوحة المفاتيح: ${item.shortcut})`}
              className="ct-dock-btn tap-target relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold sm:flex-row sm:gap-1.5 sm:px-2 sm:text-xs"
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
              <kbd
                dir="ltr"
                aria-hidden="true"
                className="tabular hidden rounded border px-1 py-0 text-[10px] font-semibold lg:inline-flex"
                style={{
                  borderColor: active ? 'rgba(255,255,255,0.32)' : 'var(--hairline)',
                  background: active ? 'rgba(255,255,255,0.14)' : 'var(--surface)',
                  color: active ? 'var(--jade-contrast)' : 'var(--ink-muted)',
                }}
              >
                {item.shortcut}
              </kbd>
              {item.id === 'sect' && claimableSectCount > 0 ? (
                <span
                  className="tabular absolute end-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold"
                  style={{
                    background: active ? 'var(--jade-contrast)' : 'var(--jade)',
                    color: active ? 'var(--jade)' : 'var(--jade-contrast)',
                  }}
                >
                  {claimableSectCount}
                </span>
              ) : null}
              {item.id === 'settings' && pendingCount > 0 ? (
                <span
                  className="tabular absolute end-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold"
                  style={{
                    background: active ? 'var(--jade-contrast)' : 'var(--gold)',
                    color: active ? 'var(--jade)' : '#FFFFFF',
                  }}
                >
                  {pendingCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
