import type {
  MohasbaCatalogAction,
  MohasbaCatalogPeriod,
  MohasbaCatalogRow,
} from '@/client/types/bootstrap';
import { resolveMohasbaActionTitle } from '@/domain/dao-heart';
import { DEFAULT_MOHASBA_ACTION_RULE } from '@/domain/defaults';
import type { MohasbaActionMode, MohasbaActionRule } from '@/domain/types';

export type FilterMode = 'all' | 'rewarded' | 'dao_only' | 'off';

export const MOHASBA_MODES: Array<{ id: MohasbaActionMode; label: string }> = [
  { id: 'OFF', label: 'معطّل' },
  { id: 'DAO_HEART_ONLY', label: 'قلب الداو فقط' },
  { id: 'QI_ONLY', label: 'تشي فقط' },
  { id: 'QI_AND_STONES', label: 'تشي + أحجار' },
];

export interface GroupedMohasbaAction {
  id: string;
  title: string;
  supportsPercentage: boolean;
  isArchived: boolean;
  rule: MohasbaActionRule;
}

export interface GroupedPeriod {
  id: string;
  title: string;
  side: 'TIME_BOUND' | 'DAILY_GROUP' | 'OTHER';
  actions: GroupedMohasbaAction[];
}

export interface MohasbaCounts {
  total: number;
  rewarded: number;
  daoOnly: number;
  off: number;
}

const FALLBACK_GROUP_ID = '__ungrouped__';

function resolvePeriodTitle(p: MohasbaCatalogPeriod): string {
  if (typeof p.title === 'string' && p.title.trim()) return p.title.trim();
  if (typeof p.name === 'string' && p.name.trim()) return p.name.trim();
  return 'فترة بدون اسم';
}

export function groupMohasbaCatalog(
  catalog: MohasbaCatalogRow | null,
  actionRules: Record<string, MohasbaActionRule>
): { groups: GroupedPeriod[]; counts: MohasbaCounts } {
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

  const sortByOrder = (a: MohasbaCatalogAction, b: MohasbaCatalogAction) => {
    const ordA = typeof a.sort_order === 'number' ? a.sort_order : 999;
    const ordB = typeof b.sort_order === 'number' ? b.sort_order : 999;
    if (ordA !== ordB) return ordA - ordB;
    return resolveMohasbaActionTitle(a).localeCompare(resolveMohasbaActionTitle(b), 'ar');
  };

  const seenIds = new Set<string>();
  const counts: MohasbaCounts = { total: 0, rewarded: 0, daoOnly: 0, off: 0 };

  const pushItem = (
    targetGroup: GroupedPeriod,
    actionId: string,
    title: string,
    supportsPercentage: boolean,
    isArchived: boolean
  ) => {
    const rule = actionRules[actionId] ?? DEFAULT_MOHASBA_ACTION_RULE;
    counts.total += 1;
    if (rule.mode === 'QI_ONLY' || rule.mode === 'QI_AND_STONES') counts.rewarded += 1;
    else if (rule.mode === 'DAO_HEART_ONLY') counts.daoOnly += 1;
    else counts.off += 1;
    targetGroup.actions.push({ id: actionId, title, supportsPercentage, isArchived, rule });
  };

  for (const a of rawActions.slice().sort(sortByOrder)) {
    seenIds.add(a.id);
    const isArchived = Boolean(a.archived_at);
    const existingRule = actionRules[a.id];
    if (isArchived && (!existingRule || existingRule.mode === 'OFF')) continue;
    const target = (a.period_id && periodMap.get(a.period_id)) || ungrouped;
    pushItem(target, a.id, resolveMohasbaActionTitle(a), Boolean(a.supports_percentage), isArchived);
  }

  for (const aid of Object.keys(actionRules)) {
    if (seenIds.has(aid)) continue;
    pushItem(ungrouped, aid, aid, false, true);
  }

  const groups: GroupedPeriod[] = [];
  for (const g of periodMap.values()) {
    if (g.actions.length > 0) groups.push(g);
  }
  if (ungrouped.actions.length > 0) groups.push(ungrouped);

  return { groups, counts };
}

export function filterGroupedPeriods(
  groups: readonly GroupedPeriod[],
  filterMode: FilterMode,
  normalizedSearch: string
): GroupedPeriod[] {
  return groups
    .map((g) => {
      const periodMatches = normalizedSearch.length > 0 && g.title.toLowerCase().includes(normalizedSearch);
      const filteredActions = g.actions.filter((a) => {
        if (filterMode === 'rewarded' && a.rule.mode !== 'QI_ONLY' && a.rule.mode !== 'QI_AND_STONES') return false;
        if (filterMode === 'dao_only' && a.rule.mode !== 'DAO_HEART_ONLY') return false;
        if (filterMode === 'off' && a.rule.mode !== 'OFF') return false;
        if (normalizedSearch.length > 0 && !periodMatches) {
          return a.title.toLowerCase().includes(normalizedSearch);
        }
        return true;
      });
      return { ...g, actions: filteredActions };
    })
    .filter((g) => g.actions.length > 0);
}

export function buildNextActionRule(current: MohasbaActionRule, nextMode: MohasbaActionMode): MohasbaActionRule {
  if (nextMode === 'OFF') {
    return { mode: 'OFF', base_qi: 0, base_stones: 0, dao_heart_enabled: false };
  }
  if (nextMode === 'DAO_HEART_ONLY') {
    return { mode: 'DAO_HEART_ONLY', base_qi: 0, base_stones: 0, dao_heart_enabled: true };
  }
  if (nextMode === 'QI_ONLY') {
    return {
      mode: 'QI_ONLY',
      base_qi: current.base_qi > 0 ? current.base_qi : 30,
      base_stones: 0,
      dao_heart_enabled: current.mode === 'OFF' ? true : current.dao_heart_enabled,
    };
  }
  return {
    mode: 'QI_AND_STONES',
    base_qi: current.base_qi > 0 ? current.base_qi : 40,
    base_stones: current.base_stones > 0 ? current.base_stones : 12,
    dao_heart_enabled: current.mode === 'OFF' ? true : current.dao_heart_enabled,
  };
}
