'use client';

import { useMemo, useState } from 'react';
import { IconChevronDown, IconSearch } from '@/client/components/icons';
import type {
  MohasbaCatalogAction,
  MohasbaCatalogPeriod,
  MohasbaCatalogRow,
} from '@/client/types/bootstrap';
import { resolveMohasbaActionTitle } from '@/domain/dao-heart';
import { DEFAULT_MOHASBA_ACTION_RULE } from '@/domain/defaults';
import type { MohasbaActionMode, MohasbaActionRule } from '@/domain/types';

interface Props {
  catalog: MohasbaCatalogRow | null;
  actionRules: Record<string, MohasbaActionRule>;
  onUpdateRule: (actionId: string, nextRule: MohasbaActionRule) => void;
}

type FilterMode = 'all' | 'rewarded' | 'dao_only' | 'off';

const MOHASBA_MODES: Array<{ id: MohasbaActionMode; label: string }> = [
  { id: 'OFF', label: 'معطّل' },
  { id: 'DAO_HEART_ONLY', label: 'قلب الداو فقط' },
  { id: 'QI_ONLY', label: 'تشي فقط' },
  { id: 'QI_AND_STONES', label: 'تشي + أحجار' },
];

const FALLBACK_GROUP_ID = '__ungrouped__';

interface GroupedPeriod {
  id: string;
  title: string;
  side: 'TIME_BOUND' | 'DAILY_GROUP' | 'OTHER';
  actions: Array<{
    id: string;
    title: string;
    supportsPercentage: boolean;
    isArchived: boolean;
    rule: MohasbaActionRule;
  }>;
}

function getEffectiveRule(
  actionId: string,
  actionRules: Record<string, MohasbaActionRule>
): MohasbaActionRule {
  return actionRules[actionId] ?? DEFAULT_MOHASBA_ACTION_RULE;
}

function resolvePeriodTitle(p: MohasbaCatalogPeriod): string {
  if (typeof p.title === 'string' && p.title.trim()) return p.title.trim();
  if (typeof p.name === 'string' && p.name.trim()) return p.name.trim();
  return 'فترة بدون اسم';
}

export function MohasbaDeedsAccordion({ catalog, actionRules, onUpdateRule }: Props) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');

  const { groups, counts } = useMemo(() => {
    const rawPeriods = catalog?.periods_json ?? [];
    const rawActions = catalog?.actions_json ?? [];

    const activePeriods = rawPeriods
      .filter((p) => !p.archived_at)
      .slice()
      .sort((a, b) => {
        const sideA = a.side === 'TIME_BOUND' ? 0 : 1;
        const sideB = b.side === 'TIME_BOUND' ? 0 : 1;
        if (sideA !== sideB) return sideA - sideB;
        const ordA = typeof a.sort_order === 'number' ? a.sort_order : 999;
        const ordB = typeof b.sort_order === 'number' ? b.sort_order : 999;
        if (ordA !== ordB) return ordA - ordB;
        return resolvePeriodTitle(a).localeCompare(resolvePeriodTitle(b), 'ar');
      });

    const periodMap = new Map<string, GroupedPeriod>();
    for (const p of activePeriods) {
      periodMap.set(p.id, {
        id: p.id,
        title: resolvePeriodTitle(p),
        side: p.side === 'TIME_BOUND' ? 'TIME_BOUND' : 'DAILY_GROUP',
        actions: [],
      });
    }

    const ungrouped: GroupedPeriod = {
      id: FALLBACK_GROUP_ID,
      title: 'أعمال أخرى / غير مصنّفة',
      side: 'OTHER',
      actions: [],
    };

    const seenIds = new Set<string>();
    const sortByOrder = (a: MohasbaCatalogAction, b: MohasbaCatalogAction) => {
      const ordA = typeof a.sort_order === 'number' ? a.sort_order : 999;
      const ordB = typeof b.sort_order === 'number' ? b.sort_order : 999;
      if (ordA !== ordB) return ordA - ordB;
      return resolveMohasbaActionTitle(a).localeCompare(resolveMohasbaActionTitle(b), 'ar');
    };

    const sortedActions = rawActions.slice().sort(sortByOrder);
    let total = 0;
    let rewarded = 0;
    let daoOnly = 0;
    let off = 0;

    const pushItem = (
      targetGroup: GroupedPeriod,
      actionId: string,
      title: string,
      supportsPercentage: boolean,
      isArchived: boolean
    ) => {
      const rule = getEffectiveRule(actionId, actionRules);
      total += 1;
      if (rule.mode === 'QI_ONLY' || rule.mode === 'QI_AND_STONES') rewarded += 1;
      else if (rule.mode === 'DAO_HEART_ONLY') daoOnly += 1;
      else off += 1;

      targetGroup.actions.push({
        id: actionId,
        title,
        supportsPercentage,
        isArchived,
        rule,
      });
    };

    for (const a of sortedActions) {
      seenIds.add(a.id);
      const isArchived = Boolean(a.archived_at);
      const existingRule = actionRules[a.id];
      if (isArchived && (!existingRule || existingRule.mode === 'OFF')) {
        continue;
      }
      const target = (a.period_id && periodMap.get(a.period_id)) || ungrouped;
      pushItem(
        target,
        a.id,
        resolveMohasbaActionTitle(a),
        Boolean(a.supports_percentage),
        isArchived
      );
    }

    // Preserve any configured orphan rule keys not currently in catalog
    for (const aid of Object.keys(actionRules)) {
      if (seenIds.has(aid)) continue;
      pushItem(ungrouped, aid, aid, false, true);
    }

    const allGroups: GroupedPeriod[] = [];
    for (const g of periodMap.values()) {
      if (g.actions.length > 0) allGroups.push(g);
    }
    if (ungrouped.actions.length > 0) allGroups.push(ungrouped);

    return {
      groups: allGroups,
      counts: { total, rewarded, daoOnly, off },
    };
  }, [catalog, actionRules]);

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const g of groups) {
      if (g.actions.some((a) => a.rule.mode === 'QI_ONLY' || a.rule.mode === 'QI_AND_STONES')) {
        initial[g.id] = true;
      }
    }
    return initial;
  });

  const normalizedSearch = search.trim().toLowerCase();
  const isFiltering = normalizedSearch.length > 0 || filterMode !== 'all';

  const visibleGroups = useMemo(() => {
    return groups
      .map((g) => {
        const periodMatches =
          normalizedSearch.length > 0 && g.title.toLowerCase().includes(normalizedSearch);
        const filteredActions = g.actions.filter((a) => {
          if (filterMode === 'rewarded' && a.rule.mode !== 'QI_ONLY' && a.rule.mode !== 'QI_AND_STONES') {
            return false;
          }
          if (filterMode === 'dao_only' && a.rule.mode !== 'DAO_HEART_ONLY') {
            return false;
          }
          if (filterMode === 'off' && a.rule.mode !== 'OFF') {
            return false;
          }
          if (normalizedSearch.length > 0 && !periodMatches) {
            return a.title.toLowerCase().includes(normalizedSearch);
          }
          return true;
        });
        return { ...g, actions: filteredActions };
      })
      .filter((g) => g.actions.length > 0);
  }, [groups, filterMode, normalizedSearch]);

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

  function expandAll() {
    const next: Record<string, boolean> = {};
    for (const g of groups) next[g.id] = true;
    setExpandedIds(next);
  }

  function collapseAll() {
    setExpandedIds({});
  }

  function toggleGroup(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function handleModeChange(actionId: string, current: MohasbaActionRule, nextMode: MohasbaActionMode) {
    if (nextMode === 'OFF') {
      onUpdateRule(actionId, {
        mode: 'OFF',
        base_qi: 0,
        base_stones: 0,
        dao_heart_enabled: false,
      });
      return;
    }
    if (nextMode === 'DAO_HEART_ONLY') {
      onUpdateRule(actionId, {
        mode: 'DAO_HEART_ONLY',
        base_qi: 0,
        base_stones: 0,
        dao_heart_enabled: true,
      });
      return;
    }
    if (nextMode === 'QI_ONLY') {
      onUpdateRule(actionId, {
        mode: 'QI_ONLY',
        base_qi: current.base_qi > 0 ? current.base_qi : 30,
        base_stones: 0,
        dao_heart_enabled: current.mode === 'OFF' ? true : current.dao_heart_enabled,
      });
      return;
    }
    onUpdateRule(actionId, {
      mode: 'QI_AND_STONES',
      base_qi: current.base_qi > 0 ? current.base_qi : 40,
      base_stones: current.base_stones > 0 ? current.base_stones : 12,
      dao_heart_enabled: current.mode === 'OFF' ? true : current.dao_heart_enabled,
    });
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
        const isOpen = isFiltering ? true : Boolean(expandedIds[group.id]);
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
              onClick={() => toggleGroup(group.id)}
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
                {/* Desktop Column Header */}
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

                {group.actions.map((item) => {
                  const { rule } = item;
                  const daoChecked =
                    rule.mode === 'DAO_HEART_ONLY'
                      ? true
                      : rule.mode === 'OFF'
                        ? false
                        : rule.dao_heart_enabled;
                  const daoLocked = rule.mode === 'DAO_HEART_ONLY' || rule.mode === 'OFF';
                  const qiDisabled = rule.mode === 'OFF' || rule.mode === 'DAO_HEART_ONLY';
                  const stonesDisabled = rule.mode !== 'QI_AND_STONES';

                  return (
                    <div
                      key={item.id}
                      className="grid grid-cols-1 gap-2.5 px-3.5 py-3 sm:grid-cols-[minmax(0,1fr)_140px_76px_76px_72px] sm:items-center sm:gap-2 sm:py-2"
                    >
                      {/* Deed Title & Badges */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold" style={{ color: 'var(--ink)' }}>
                          {item.title}
                        </span>
                        {item.supportsPercentage && (
                          <span
                            className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                            style={{ background: 'var(--surface-lift)', color: 'var(--ink-muted)' }}
                          >
                            يدعم النسبة %
                          </span>
                        )}
                        {item.isArchived && (
                          <span
                            className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                            style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
                          >
                            مؤرشف
                          </span>
                        )}
                      </div>

                      {/* Mobile stacked wrapper / Desktop inline cells */}
                      <div className="grid grid-cols-2 gap-2 sm:contents">
                        <div className="col-span-2 sm:col-span-1">
                          <span
                            className="mb-1 block text-[11px] sm:hidden"
                            style={{ color: 'var(--ink-muted)' }}
                          >
                            الوضع
                          </span>
                          <select
                            aria-label={`وضع ${item.title}`}
                            value={rule.mode}
                            onChange={(e) =>
                              handleModeChange(item.id, rule, e.target.value as MohasbaActionMode)
                            }
                            className="tap-target w-full rounded-lg border px-2 text-xs"
                            style={{
                              background: 'var(--surface-lift)',
                              borderColor: 'var(--hairline-strong)',
                              color: 'var(--ink)',
                            }}
                          >
                            {MOHASBA_MODES.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <span
                            className="mb-1 block text-[11px] sm:hidden"
                            style={{ color: 'var(--ink-muted)' }}
                          >
                            تشي (Qi)
                          </span>
                          <input
                            type="number"
                            aria-label={`تشي ${item.title}`}
                            min={0}
                            max={200}
                            disabled={qiDisabled}
                            value={qiDisabled ? 0 : rule.base_qi}
                            onChange={(e) =>
                              onUpdateRule(item.id, {
                                ...rule,
                                base_qi: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                              })
                            }
                            className="tap-target tabular w-full rounded-lg border px-2 text-xs disabled:opacity-40"
                            style={{
                              background: 'var(--surface-lift)',
                              borderColor: 'var(--hairline-strong)',
                              color: 'var(--ink)',
                            }}
                          />
                        </div>

                        <div>
                          <span
                            className="mb-1 block text-[11px] sm:hidden"
                            style={{ color: 'var(--ink-muted)' }}
                          >
                            أحجار
                          </span>
                          <input
                            type="number"
                            aria-label={`أحجار ${item.title}`}
                            min={0}
                            max={50}
                            disabled={stonesDisabled}
                            value={stonesDisabled ? 0 : rule.base_stones}
                            onChange={(e) =>
                              onUpdateRule(item.id, {
                                ...rule,
                                base_stones: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                              })
                            }
                            className="tap-target tabular w-full rounded-lg border px-2 text-xs disabled:opacity-40"
                            style={{
                              background: 'var(--surface-lift)',
                              borderColor: 'var(--hairline-strong)',
                              color: 'var(--ink)',
                            }}
                          />
                        </div>

                        <label
                          className="col-span-2 flex min-h-[44px] items-center justify-between gap-2 sm:col-span-1 sm:justify-center"
                          title={
                            rule.mode === 'DAO_HEART_ONLY'
                              ? 'محسوب تلقائياً في قلب الداو ضمن هذا الوضع'
                              : rule.mode === 'OFF'
                                ? 'العمل معطّل بالكامل'
                                : 'إشراك هذا العمل في حساب قلب الداو'
                          }
                        >
                          <span className="text-xs sm:hidden" style={{ color: 'var(--ink-muted)' }}>
                            محسوب في قلب الداو
                          </span>
                          <input
                            type="checkbox"
                            checked={daoChecked}
                            disabled={daoLocked}
                            onChange={(e) =>
                              onUpdateRule(item.id, {
                                ...rule,
                                dao_heart_enabled: e.target.checked,
                              })
                            }
                            className="h-5 w-5 accent-[var(--jade)] disabled:opacity-60"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-3 pt-2">
      {/* Header & Expand/Collapse Toolbar */}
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
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          >
            توسيع الفترات
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="ct-surface-btn tap-target rounded-xl border px-3 py-1.5 text-xs font-semibold"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
          >
            طي الفترات
          </button>
        </div>
      </div>

      {/* Single-Source-of-Truth Guidance */}
      <div
        className="rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--hairline)',
          color: 'var(--ink-muted)',
        }}
      >
        <strong style={{ color: 'var(--ink)' }}>قاعدة المصدر الواحد:</strong> أي عمل تسجّله بالتايمر
        على <bdi dir="ltr">Toggl</bdi> اتركه هنا على <strong>«قلب الداو فقط»</strong> حتى لا تتكرر
        الأحجار (فيكسبك التزامه بونص تشي حتى <bdi dir="ltr">+20%</bdi>). أما الأعمال ذات المجهود الفعلي
        خارج <bdi dir="ltr">Toggl</bdi> (مثل الجيم) فامنحها <strong>«تشي + أحجار»</strong>.
      </div>

      {/* Search & Mode Filter Chips */}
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
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink)',
            }}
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

      {/* Grouped Period Accordions */}
      {visibleGroups.length === 0 ? (
        <div
          className="rounded-xl border p-4 text-center text-xs"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--hairline)',
            color: 'var(--ink-muted)',
          }}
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
