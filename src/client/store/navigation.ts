import type { AppTab } from '../types/bootstrap';
import type { ShopCategoryId } from '@/domain/shop/model';
import type { SettingsSectionKey } from '../components/settings/settings-nav-config';
import type { DatePresetKey } from '../components/ledger/LedgerFilterBar';

export interface Destination {
  tab: AppTab;
  shopSubTab?: 'catalog' | 'inventory';
  shopCategory?: ShopCategoryId | 'chapter_packs';
  ledgerDatePreset?: DatePresetKey;
  settingsSection?: SettingsSectionKey;
  ritual?: boolean;
}

export function isJump(target: Destination) {
  return Object.keys(target).some(key => key !== 'tab');
}

export function visit(tabs: Set<AppTab>, tab: AppTab) {
  return tabs.has(tab) ? tabs : new Set(tabs).add(tab);
}

export function shopCategoryId(category: Destination['shopCategory']) {
  return category === 'chapter_packs' ? 1 : category;
}

export function requiresDiscard(dirty: boolean, target: Destination) {
  return dirty && target.tab !== 'settings';
}
