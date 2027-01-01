'use client';

import type { ReactNode } from 'react';
import { IconSearch } from '@/client/components/icons';
import {
  SETTINGS_NAV_GROUPS,
  type SettingsSectionDef,
  type SettingsSectionKey,
} from '@/client/components/settings/settings-nav-config';

interface Props {
  sections: readonly SettingsSectionDef[];
  searchQuery: string;
  onSearchChange: (next: string) => void;
  onOpenSection: (key: SettingsSectionKey) => void;
  renderSummary: (sec: SettingsSectionDef) => string;
  renderSectionBadge: (sec: SettingsSectionDef) => ReactNode;
  customizedCount: number;
}

export function SettingsMobileHome({
  sections,
  searchQuery,
  onSearchChange,
  onOpenSection,
  renderSummary,
  renderSectionBadge,
  customizedCount,
}: Props) {
  return (
    <div className="space-y-4 lg:hidden" aria-label="قائمة أقسام الإعدادات">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-xl font-bold" style={{ color: 'var(--ink)' }}>
          مركز الإعدادات
        </h2>
        {customizedCount > 0 ? (
          <span
            className="tabular rounded-full px-2.5 py-0.5 text-xs font-semibold"
            style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
          >
            مُخصّص (<bdi dir="ltr">{customizedCount}</bdi>)
          </span>
        ) : null}
      </div>

      <div className="relative">
        <IconSearch
          size={16}
          className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2"
          style={{ color: 'var(--ink-muted)' }}
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="ابحث في الإعدادات (مثلاً: باقات، تأسيس، محاسبة)..."
          aria-label="بحث في الإعدادات"
          className="tap-target w-full rounded-xl border pe-3 ps-9 text-xs"
          style={{
            background: 'var(--surface-lift)',
            borderColor: 'var(--hairline-strong)',
            color: 'var(--ink)',
          }}
        />
      </div>

      <nav aria-label="أقسام الإعدادات" className="space-y-4">
        {SETTINGS_NAV_GROUPS.map((group) => {
          const items = sections.filter((s) => s.groupId === group.id);
          if (items.length === 0) return null;
          return (
            <div key={group.id} className="space-y-1.5">
              <div className="px-1.5 text-xs font-bold" style={{ color: 'var(--ink-muted)' }}>
                {group.labelAr}
              </div>
              <div
                className="overflow-hidden rounded-2xl border"
                style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
              >
                {items.map((sec, idx) => {
                  const badge = renderSectionBadge(sec);
                  return (
                    <button
                      key={sec.key}
                      type="button"
                      onClick={() => onOpenSection(sec.key)}
                      className="tap-target flex w-full items-center justify-between gap-3 px-4 py-3 text-start"
                      style={{
                        borderTop: idx > 0 ? '1px solid var(--hairline)' : undefined,
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                          {sec.navLabelAr}
                        </div>
                        <div className="mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                          {searchQuery.trim() ? sec.subtitleAr : renderSummary(sec)}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {badge}
                        <svg
                          width={16}
                          height={16}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          style={{ color: 'var(--ink-muted)' }}
                        >
                          <path d="m15 18-6-6 6-6" />
                        </svg>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {sections.length === 0 ? (
          <div
            className="rounded-2xl border p-6 text-center text-xs"
            style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}
          >
            لا توجد إعدادات مطابقة لبحثك.
          </div>
        ) : null}
      </nav>
    </div>
  );
}
