import type { EffectSpecV1, InventoryItem } from './model';

const NON_STORABLE_PACKS = new Set(['pack_1', 'pack_5', 'pack_10']);
const NON_STORABLE_EFFECT_KINDS = new Set([
  'grant_chapter_credits',
  'unlock_3d_aura',
  'unlock_dao_title',
  'grant_grace_day_pass',
]);

/**
 * Pure mirror of SQL `internal.shop_is_storable(p_item_id, p_effect_spec)`.
 */
export function isItemStorable(itemId: string, effectSpec: Pick<EffectSpecV1, 'effects'>): boolean {
  if (NON_STORABLE_PACKS.has(itemId)) return false;
  return !effectSpec.effects.some((e) => NON_STORABLE_EFFECT_KINDS.has(e.kind));
}

export interface InventoryStack {
  key: string;
  itemId: string;
  rev: number;
  title: string;
  description: string;
  category: InventoryItem['category'];
  currency: InventoryItem['currency'];
  effectSpec: EffectSpecV1;
  count: number;
  /** Oldest unconsumed item in stack (FIFO consumption). */
  nextItem: InventoryItem;
  acquiredAtFirst: string;
  acquiredAtLast: string;
}

/**
 * Groups individual unconsumed inventory rows by (itemId, rev) in FIFO order
 * so identical pills stack cleanly in the UI while preserving exact version snapshots.
 */
export function groupInventoryStacks(items: readonly InventoryItem[]): InventoryStack[] {
  const map = new Map<string, InventoryStack>();
  for (const item of items) {
    const key = `${item.itemId}:${item.rev}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        itemId: item.itemId,
        rev: item.rev,
        title: item.title,
        description: item.description,
        category: item.category,
        currency: item.currency,
        effectSpec: item.effectSpec,
        count: 1,
        nextItem: item,
        acquiredAtFirst: item.acquiredAt,
        acquiredAtLast: item.acquiredAt,
      });
    } else {
      existing.count += 1;
      if (item.acquiredAt > existing.acquiredAtLast) {
        existing.acquiredAtLast = item.acquiredAt;
      }
    }
  }
  return Array.from(map.values());
}

export const TOGGL_HUD_EFFECT_KINDS = new Set([
  'arm_session_qi_multiplier',
  'arm_timed_qi_boost',
  'extend_micro_break_today',
]);
