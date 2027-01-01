'use client';

import { useState } from 'react';
import type { LedgerProjectRef } from '@/client/types/bootstrap';
import { IconChevronDown } from '@/client/components/icons';

export type DatePresetKey = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';
export type DirectionKey = 'all' | 'earn' | 'spend';
export type ResourceKey = 'all' | 'qi' | 'stones' | 'essence' | 'contribution';

export interface LedgerFilterState {
  sources: string[];
  direction: DirectionKey;
  resource: ResourceKey;
  projectId: number | null;
  datePreset: DatePresetKey;
  dateFrom: string;
  dateTo: string;
  search: string;
  breakthroughOnly: boolean;
}

export const INITIAL_LEDGER_FILTERS: LedgerFilterState = {
  sources: [],
  direction: 'all',
  resource: 'all',
  projectId: null,
  datePreset: 'all',
  dateFrom: '',
  dateTo: '',
  search: '',
  breakthroughOnly: false,
};

const SOURCE_CHIPS: Array<{ id: string; label: string }> = [
  { id: 'toggl', label: 'خلوات Toggl' },
  { id: 'timestripe', label: 'Timestripe' },
  { id: 'mohasba', label: 'محاسبة' },
  { id: 'sect', label: 'الطائفة' },
  { id: 'shop', label: 'المتجر' },
  { id: 'novel_gate', label: 'بوابة الرواية' },
  { id: 'spend', label: 'الإنفاق والفتح' },
  { id: 'tribulation', label: 'محنة التقصير' },
  { id: 'inner_balance', label: 'توازن داخلي' },
  { id: 'manual', label: 'يدوي' },
  { id: 'audit', label: 'سجل التدقيق' },
];

const DATE_PRESETS: Array<{ id: DatePresetKey; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'today', label: 'اليوم' },
  { id: '7d', label: '7 أيام' },
  { id: '30d', label: '30 يوم' },
  { id: 'month', label: 'هذا الشهر' },
  { id: 'custom', label: 'نطاق مخصص' },
];

export function ledgerChips(f: LedgerFilterState, projects: LedgerProjectRef[] = []) {
  const chips: { label: string; next: LedgerFilterState }[] = [];
  const add = (label: string, reset: Partial<LedgerFilterState>) => chips.push({ label, next: { ...f, ...reset } });
  for (const source of f.sources) {
    add(SOURCE_CHIPS.find(c => c.id === source)?.label ?? source, { sources: f.sources.filter(s => s !== source) });
  }
  if (f.direction !== 'all') add(f.direction === 'earn' ? 'مكاسب' : 'إنفاق', { direction: 'all' });
  if (f.resource !== 'all') add({ qi: 'تشي', stones: 'أحجار', essence: 'جوهر', contribution: 'مساهمة' }[f.resource], { resource: 'all' });
  if (f.projectId !== null) add(projects.find(p => p.project_id === f.projectId)?.name ?? 'المشروع', { projectId: null });
  if (f.datePreset !== 'all') add(DATE_PRESETS.find(d => d.id === f.datePreset)!.label,
    { datePreset: 'all', dateFrom: '', dateTo: '' });
  if (f.search.trim()) add(f.search.trim(), { search: '' });
  if (f.breakthroughOnly) add('أيام الاختراق', { breakthroughOnly: false });
  return chips;
}

export function countActiveLedgerFilters(f: LedgerFilterState) {
  return ledgerChips(f).length;
}

export function LedgerFilterBar({
  filters,
  onChange,
  availableProjects,
  allExpanded,
  allCollapsed,
  onExpandAll,
  onCollapseAll,
  showExpandToggle,
}: {
  filters: LedgerFilterState;
  onChange: (next: LedgerFilterState) => void;
  availableProjects: LedgerProjectRef[];
  allExpanded: boolean;
  allCollapsed: boolean;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  showExpandToggle: boolean;
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const chips = ledgerChips(filters, availableProjects);
  const activeCount = chips.length;
  const isAuditMode = filters.sources.length === 1 && filters.sources[0] === 'audit';

  const toggleSource = (id: string) => {
    if (id === 'audit') {
      onChange({
        ...filters,
        sources: isAuditMode ? [] : ['audit'],
        direction: 'all',
        resource: 'all',
        projectId: null,
        breakthroughOnly: false,
      });
      return;
    }
    const base = filters.sources.filter((s) => s !== 'audit');
    const next = base.includes(id) ? base.filter((s) => s !== id) : [...base, id];
    onChange({ ...filters, sources: next });
  };

  return (
    <section
      className="space-y-3 rounded-2xl border p-3.5 sm:p-4"
      style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
    >
      {/* Search + Quick Actions */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <input
          type="search"
          autoComplete="off"
          value={filters.search}
          onChange={(e) => onChange({ ...filters, search: e.target.value })}
          placeholder="ابحث في السجل بالعنوان أو المشروع أو التاريخ..."
          aria-label="بحث في السجل"
          className="tap-target min-w-0 flex-1 rounded-xl border px-3.5 py-2 text-sm"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--hairline-strong)',
            color: 'var(--ink)',
          }}
        />

        <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              aria-expanded={advancedOpen}
              className="ct-surface-btn tap-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold"
            >
              <span>تصفية</span>
              {activeCount > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                  style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
                >
                  <bdi dir="ltr">{activeCount}</bdi>
                </span>
              )}
              <IconChevronDown
                size={14}
                style={{
                  transform: advancedOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 150ms ease',
                }}
              />
            </button>

          {showExpandToggle && (
            <>
              <button
                type="button"
                onClick={onExpandAll}
                disabled={allExpanded}
                className="ct-surface-btn tap-target rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-50"
              >
                توسيع الكل
              </button>
              <button
                type="button"
                onClick={onCollapseAll}
                disabled={allCollapsed}
                className="ct-surface-btn tap-target rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-50"
              >
                طيّ الكل
              </button>
            </>
          )}

        </div>
      </div>

      {/* Quick Date Presets */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="تصفية حسب الفترة">
        <span className="text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
          الفترة:
        </span>
        {DATE_PRESETS.map((p) => {
          const active = filters.datePreset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              data-active={active ? 'true' : undefined}
              onClick={() => onChange({ ...filters, datePreset: p.id })}
              className="ct-chip-btn tap-target rounded-xl border px-2.5 py-1.5 text-xs font-semibold"
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {filters.datePreset === 'custom' && (
        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: 'var(--ink-soft)' }}>
            <span>من تاريخ</span>
            <input
              type="date"
              dir="ltr"
              value={filters.dateFrom}
              onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
              className="tap-target rounded-xl border px-3 py-2 text-xs"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: 'var(--ink-soft)' }}>
            <span>إلى تاريخ</span>
            <input
              type="date"
              dir="ltr"
              value={filters.dateTo}
              onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
              className="tap-target rounded-xl border px-3 py-2 text-xs"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </label>
        </div>
      )}

      {!!chips.length && <div className="flex flex-wrap gap-1 text-xs">
        {chips.map((chip, i) => (
          <button key={i} className="tap-target max-w-full rounded-full bg-(--jade-wash) px-3 text-(--jade)"
            aria-label={'إزالة ' + chip.label} onClick={() => onChange(chip.next)}>
            <bdi>{chip.label}</bdi> ×
          </button>
        ))}
        <button className="tap-target px-3 text-(--crimson-text)" onClick={() => onChange(INITIAL_LEDGER_FILTERS)}>مسح الكل</button>
      </div>}

      {advancedOpen && <>
      {/* Multi-select Source Chips */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="تصفية حسب المصدر">
        <button
          type="button"
          data-active={filters.sources.length === 0 ? 'true' : undefined}
          onClick={() => onChange({ ...filters, sources: [] })}
          className="ct-chip-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold"
        >
          الكل
        </button>
        {SOURCE_CHIPS.map((chip) => {
          const active = filters.sources.includes(chip.id);
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              data-active={active ? 'true' : undefined}
              onClick={() => toggleSource(chip.id)}
              className="ct-chip-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold"
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      </>}

      {advancedOpen && !isAuditMode && (
        <div
          className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2 lg:grid-cols-4"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
        >
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: 'var(--ink-soft)' }}>
            <span>الاتجاه</span>
            <select
              value={filters.direction}
              onChange={(e) => onChange({ ...filters, direction: e.target.value as DirectionKey })}
              className="tap-target min-w-0 rounded-lg border px-2.5 py-2 text-xs"
              style={{
                background: 'var(--surface-lift)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            >
              <option value="all">الكل (مكاسب وإنفاق)</option>
              <option value="earn">مكاسب وإضافات فقط (+)</option>
              <option value="spend">إنفاق وخصومات فقط (-)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: 'var(--ink-soft)' }}>
            <span>المورد المتأثر</span>
            <select
              value={filters.resource}
              onChange={(e) => onChange({ ...filters, resource: e.target.value as ResourceKey })}
              className="tap-target min-w-0 rounded-lg border px-2.5 py-2 text-xs"
              style={{
                background: 'var(--surface-lift)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            >
              <option value="all">كل الموارد</option>
              <option value="qi">التشي (Qi)</option>
              <option value="stones">الأحجار الروحية</option>
              <option value="essence">جوهر العالم</option>
              <option value="contribution">مساهمة الطائفة</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: 'var(--ink-soft)' }}>
            <span>مشروع Toggl</span>
            <select
              value={filters.projectId ?? ''}
              onChange={(e) =>
                onChange({ ...filters, projectId: e.target.value ? Number(e.target.value) : null })
              }
              className="tap-target min-w-0 rounded-lg border px-2.5 py-2 text-xs"
              style={{
                background: 'var(--surface-lift)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            >
              <option value="">كل المشاريع</option>
              {availableProjects.map((p) => (
                <option key={p.project_id} value={p.project_id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end">
            <button
              type="button"
              aria-pressed={filters.breakthroughOnly}
              data-active={filters.breakthroughOnly ? 'true' : undefined}
              onClick={() => onChange({ ...filters, breakthroughOnly: !filters.breakthroughOnly })}
              className="ct-chip-btn tap-target w-full rounded-lg border px-3 py-2 text-xs font-semibold"
            >
              ⚡ أيام الاختراق فقط
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
