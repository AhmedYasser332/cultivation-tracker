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
  activeSection: SettingsSectionKey;
  searchQuery: string;
  onSearchChange: (next: string) => void;
  onSelectSection: (key: SettingsSectionKey) => void;
  renderSectionBadge: (sec: SettingsSectionDef) => ReactNode;
  customizedCount: number;
}

export function SettingsDesktopRail({
  sections,
  activeSection,
  searchQuery,
  onSearchChange,
  onSelectSection,
  renderSectionBadge,
  customizedCount,
}: Props) {
  return (
    <aside
      aria-label="أقسام الإعدادات"
      className="hidden lg:sticky lg:top-[72px] lg:flex lg:max-h-[calc(100dvh-88px)] lg:flex-col lg:gap-4 lg:self-start lg:overflow-y-auto"
    >
      {/* Search + Customized Header */}
      <div
        className="space-y-3 rounded-2xl border p-3.5"
        style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
            الإعدادات
          </h2>
          {customizedCount > 0 ? (
            <span
              className="tabular rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
            >
              مُخصّص (<bdi dir="ltr">{customizedCount}</bdi>)
            </span>
          ) : null}
        </div>

        <div className="relative">
          <IconSearch
            size={15}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--ink-muted)' }}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="بحث سريع في الإعدادات..."
            aria-label="بحث في الإعدادات"
            className="tap-target w-full rounded-xl border pe-3 ps-9 text-xs"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          />
        </div>
      </div>

      {/* Grouped Navigation Cards (Mohasba Master-Detail Pattern) */}
      <nav aria-label="قائمة أقسام الإعدادات" className="space-y-3.5">
        {SETTINGS_NAV_GROUPS.map((group) => {
          const items = sections.filter((s) => s.groupId === group.id);
          if (items.length === 0) return null;
          return (
            <div key={group.id} role="group" aria-labelledby={`settings-group-${group.id}`} className="space-y-1.5">
              <div
                id={`settings-group-${group.id}`}
                className="px-2 text-[11px] font-bold"
                style={{ color: 'var(--ink-muted)' }}
              >
                {group.labelAr}
              </div>
              <div
                className="overflow-hidden rounded-2xl border"
                style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
              >
                {items.map((sec, idx) => {
                  const isActive = activeSection === sec.key;
                  const badge = renderSectionBadge(sec);
                  return (
                    <button
                      key={sec.key}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => onSelectSection(sec.key)}
                      className="tap-target flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-start text-xs transition-colors"
                      style={{
                        background: isActive ? 'var(--jade-wash)' : 'transparent',
                        color: isActive ? 'var(--jade)' : 'var(--ink)',
                        fontWeight: isActive ? 700 : 500,
                        borderTop: idx > 0 ? '1px solid var(--hairline)' : undefined,
                      }}
                    >
                      <span className="min-w-0">{sec.navLabelAr}
                        {searchQuery.trim() && <span className="mt-1 block text-(--ink-muted)">{sec.subtitleAr}</span>}
                      </span>
                      {badge ? <span className="shrink-0">{badge}</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {sections.length === 0 ? (
          <div
            className="rounded-2xl border p-4 text-center text-xs"
            style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}
          >
            لا توجد أقسام مطابقة لبحثك.
          </div>
        ) : null}
      </nav>
    </aside>
  );
}
