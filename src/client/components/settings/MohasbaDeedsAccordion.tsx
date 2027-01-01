'use client';

import { useMemo, useState } from 'react';
import { IconChevronDown, IconSearch } from '@/client/components/icons';
import type { MohasbaCatalogRow } from '@/client/types/bootstrap';
import type { MohasbaActionRule } from '@/domain/types';
import { MohasbaDeedRow } from './MohasbaDeedRow';
import {
  filterGroupedPeriods,
  groupMohasbaCatalog,
  type FilterMode,
  type GroupedPeriod,
} from './mohasba-deeds-model';

interface Props {
  catalog: MohasbaCatalogRow | null;
  actionRules: Record<string, MohasbaActionRule>;
  onUpdateRule: (actionId: string, nextRule: MohasbaActionRule) => void;
}

export function MohasbaDeedsAccordion({ catalog, actionRules, onUpdateRule }: Props) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});

  const { groups, counts } = useMemo(
    () => groupMohasbaCatalog(catalog, actionRules),
    [catalog, actionRules]
  );

  const normalizedSearch = search.trim().toLowerCase();
  const isFiltering = normalizedSearch.length > 0 || filterMode !== 'all';

  const visibleGroups = useMemo(
    () => filterGroupedPeriods(groups, filterMode, normalizedSearch),
    [groups, filterMode, normalizedSearch]
  );

  if (counts.total === 0) {
    return (
      <div className="space-y-2 pt-2">
        <div className="text-xs font-bold">تخصيص أعمال محاسبة حسب الفترات</div>
        <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
          اربط موقع محاسبة أولاً لتظهر كل أعمالك مقسّمة حسب الفترات وتحدد قاعدة كل عمل بمرونة كاملة.
        </div>
      </div>
    );
  }

  function isGroupOpen(group: GroupedPeriod): boolean {
    if (isFiltering) return true;
    const override = expandedOverrides[group.id];
    if (override !== undefined) return override;
    return group.actions.some((a) => a.rule.mode === 'QI_ONLY' || a.rule.mode === 'QI_AND_STONES');
  }

  function expandAll() {
    const next: Record<string, boolean> = {};
    for (const g of groups) next[g.id] = true;
    setExpandedOverrides(next);
  }

  function collapseAll() {
    const next: Record<string, boolean> = {};
    for (const g of groups) next[g.id] = false;
    setExpandedOverrides(next);
  }

  function toggleGroup(group: GroupedPeriod) {
    const currentlyOpen = isGroupOpen(group);
    setExpandedOverrides((prev) => ({ ...prev, [group.id]: !currentlyOpen }));
  }

  function handleGroupRuleUpdate(groupId: string, actionId: string, nextRule: MohasbaActionRule) {
    setExpandedOverrides((prev) => (prev[groupId] === undefined ? { ...prev, [groupId]: true } : prev));
    onUpdateRule(actionId, nextRule);
  }

  const filterChips: Array<{ id: FilterMode; label: string; count: number }> = [
    { id: 'all', label: 'الكل', count: counts.total },
    { id: 'rewarded', label: 'تشي / أحجار', count: counts.rewarded },
    { id: 'dao_only', label: 'قلب الداو فقط', count: counts.daoOnly },
    { id: 'off', label: 'معطّل', count: counts.off },
  ];

  const timeBoundGroups = visibleGroups.filter((g) => g.side === 'TIME_BOUND');
  const dailyGroups = visibleGroups.filter((g) => g.side !== 'TIME_BOUND');

  const renderGroupList = (list: GroupedPeriod[]) => (
    <div className="space-y-2">
      {list.map((group) => {
        const isOpen = isGroupOpen(group);
        const rewardedInGroup = group.actions.filter(
          (a) => a.rule.mode === 'QI_ONLY' || a.rule.mode === 'QI_AND_STONES'
        ).length;

        return (
          <div
            key={group.id}
            className="overflow-hidden rounded-xl border"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline)' }}
          >
            <button
              type="button"
              onClick={() => toggleGroup(group)}
              aria-expanded={isOpen}
              className="ct-row-hover tap-target flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-start"
              style={{ color: 'var(--ink)' }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <IconChevronDown
                  size={16}
                  className="shrink-0 transition-transform"
                  style={{
                    color: 'var(--ink-muted)',
                    transform: isOpen ? 'rotate(0deg)' : 'rotate(90deg)',
                  }}
                />
                <span className="truncate text-sm font-bold">{group.title}</span>
                {rewardedInGroup > 0 && (
                  <span
                    className="tabular shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    style={{ background: 'var(--jade-soft)', color: 'var(--jade)' }}
                  >
                    {rewardedInGroup} تشي/أحجار
                  </span>
                )}
              </div>
              <span
                className="tabular shrink-0 rounded-lg border px-2 py-0.5 text-xs font-semibold"
                style={{
                  background: 'var(--surface-lift)',
                  borderColor: 'var(--hairline)',
                  color: 'var(--ink-muted)',
                }}
              >
                {group.actions.length}
              </span>
            </button>

            {isOpen && (
              <div
                className="divide-y"
                style={{ borderTop: '1px solid var(--hairline)', borderColor: 'var(--hairline)' }}
              >
                <div
                  className="hidden grid-cols-[minmax(0,1fr)_140px_76px_76px_72px] items-center gap-2 px-3.5 py-2 text-[11px] font-semibold sm:grid"
                  style={{ background: 'var(--surface-lift)', color: 'var(--ink-muted)' }}
                >
                  <span>العمل</span>
                  <span>الوضع</span>
                  <span>تشي</span>
                  <span>أحجار</span>
                  <span className="text-center">قلب الداو</span>
                </div>

                {group.actions.map((item) => (
                  <MohasbaDeedRow
                    key={item.id}
                    action={item}
                    onUpdateRule={(aid, rule) => handleGroupRuleUpdate(group.id, aid, rule)}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
            الفترات والأعمال (تخصيص المكافآت)
          </div>
          <span
            className="tabular rounded-full px-2.5 py-0.5 text-xs font-semibold"
            style={{ background: 'var(--surface)', color: 'var(--ink-muted)' }}
          >
            {counts.total} عمل
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={expandAll}
            className="ct-surface-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline-strong)', color: 'var(--ink)' }}
          >
            توسيع الفترات
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="ct-surface-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline-strong)', color: 'var(--ink)' }}
          >
            طي الفترات
          </button>
        </div>
      </div>

      <div
        className="rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed"
        style={{ background: 'var(--surface)', borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}
      >
        <strong style={{ color: 'var(--ink)' }}>قاعدة المصدر الواحد:</strong> أي عمل تسجّله بالتايمر
        على <bdi dir="ltr">Toggl</bdi> اتركه هنا على <strong>«قلب الداو فقط»</strong> حتى لا تتكرر
        الأحجار (فيكسبك التزامه بونص تشي حتى <bdi dir="ltr">+20%</bdi>). أما الأعمال ذات المجهود الفعلي
        خارج <bdi dir="ltr">Toggl</bdi> (مثل الجيم) فامنحها <strong>«تشي + أحجار»</strong>.
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <IconSearch
            size={15}
            className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2"
            style={{ color: 'var(--ink-muted)' }}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم العمل أو الفترة..."
            className="tap-target w-full rounded-xl border ps-9 pe-3 text-xs"
            style={{ background: 'var(--surface)', borderColor: 'var(--hairline-strong)', color: 'var(--ink)' }}
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filterChips.map((chip) => {
            const active = filterMode === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilterMode(chip.id)}
                className="ct-chip-btn tap-target tabular rounded-xl border px-2.5 py-1 text-xs font-semibold"
                style={{
                  background: active ? 'var(--jade-soft)' : 'var(--surface)',
                  borderColor: active ? 'var(--jade)' : 'var(--hairline)',
                  color: active ? 'var(--jade)' : 'var(--ink-muted)',
                }}
              >
                {chip.label} ({chip.count})
              </button>
            );
          })}
        </div>
      </div>

      {visibleGroups.length === 0 ? (
        <div
          className="rounded-xl border p-4 text-center text-xs"
          style={{ background: 'var(--surface)', borderColor: 'var(--hairline)', color: 'var(--ink-muted)' }}
        >
          لا توجد أعمال مطابقة للبحث أو التصفية الحالية.
        </div>
      ) : (
        <div className="space-y-4">
          {timeBoundGroups.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                الفترات الزمنية اليومية
              </div>
              {renderGroupList(timeBoundGroups)}
            </div>
          )}
          {dailyGroups.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                المجموعات اليومية والأسبوعية
              </div>
              {renderGroupList(dailyGroups)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
