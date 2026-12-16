'use client';

import type { ReactNode } from 'react';
import {
  IconBook,
  IconCompass,
  IconScroll,
  IconSliders,
} from '@/client/components/icons';
import { useCultivation } from '@/client/store/cultivation-provider';
import type { AppTab } from '@/client/types/bootstrap';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: ReactNode }> = [
  { id: 'sanctum', label: 'المحراب', icon: <IconCompass size={18} /> },
  { id: 'shop', label: 'متجر البوابة', icon: <IconBook size={18} /> },
  { id: 'ledger', label: 'السجل', icon: <IconScroll size={18} /> },
  { id: 'settings', label: 'الإعدادات', icon: <IconSliders size={18} /> },
];

export function PrimaryNav({ position }: { position: 'bottom' | 'top' }) {
  const { activeTab, setActiveTab, data } = useCultivation();
  const pendingCount = data?.pendingCoolingOff.length ?? 0;

  if (position === 'top') {
    return (
      <nav
        aria-label="التنقل الرئيسي"
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{
          background: 'color-mix(in srgb, var(--surface-lift) 92%, transparent)',
          borderColor: 'var(--hairline)',
        }}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-around gap-1 px-2 py-1.5 sm:justify-start sm:gap-2 sm:px-6">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className="tap-target relative inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors sm:flex-none sm:text-sm"
                style={{
                  background: active ? 'var(--jade-wash)' : 'transparent',
                  color: active ? 'var(--jade)' : 'var(--ink-soft)',
                  border: active ? '1px solid var(--jade-border)' : '1px solid transparent',
                }}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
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
        className="pointer-events-auto flex w-full max-w-md items-center justify-around gap-1 rounded-2xl border p-1.5"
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
              className="tap-target relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-semibold sm:flex-row sm:gap-1.5 sm:text-xs"
              style={{
                background: active ? 'var(--jade)' : 'transparent',
                color: active ? 'var(--jade-contrast)' : 'var(--ink-soft)',
              }}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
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
