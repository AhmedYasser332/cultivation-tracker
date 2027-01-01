import { classifySettingsDiff } from '@/domain/cooling-off';
import { DEFAULT_SETTINGS_CONFIG } from '@/domain/defaults';
import type { SettingsConfig } from '@/domain/types';
import { mapZodPathToSection, type SettingsSectionKey } from './settings-nav-config';

export function resetSection(value: SettingsConfig, key: SettingsSectionKey) {
  const next = structuredClone(value);
  const defaults = structuredClone(DEFAULT_SETTINGS_CONFIG);
  for (const [root, fields] of Object.entries(defaults)) {
    for (const [field, initial] of Object.entries(fields)) {
      // Shop catalog prices have a separate write authority.
      if (root === 'pavilion' && field === 'items') continue;
      if (mapZodPathToSection([root, field]) !== key) continue;
      Object.assign(next[root as keyof SettingsConfig], { [field]: initial });
    }
  }
  return next;
}

function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

export function reviewChanges(base: SettingsConfig, value: SettingsConfig, initialized: boolean) {
  const queued = new Set(classifySettingsDiff(base, value, initialized).queuedCoolingOff.map(q => q.setting_key));
  const changes: Array<{ path: string; section: SettingsSectionKey; before: unknown; after: unknown; delayed: boolean }> = [];
  function walk(before: unknown, after: unknown, keys: string[]) {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    if (record(before) || record(after)) {
      const a = record(before) ? before : {};
      const b = record(after) ? after : {};
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[key], b[key], [...keys, key]);
      return;
    }
    const path = keys.join('.');
    const group = path.replace(/^(mohasba\.action_rules\..+)\.(mode|base_stones)$/, '$1.mode_and_stones');
    changes.push({ path, section: mapZodPathToSection(keys), before, after, delayed: queued.has(group) });
  }
  walk(base, value, []);
  return changes;
}
