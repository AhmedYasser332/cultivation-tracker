import type { SettingsConfig } from '@/domain/types';

export interface SettingsDraft {
  baseSettingsVersion: number;
  base: SettingsConfig;
  value: SettingsConfig;
  draftRevision: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Replay only edited fields. Lists are edited as units, including bracket order.
function merge(base: unknown, local: unknown, latest: unknown): unknown {
  if (JSON.stringify(base) === JSON.stringify(local)) return latest;
  if (!record(base) || !record(local) || !record(latest)) return local;
  const result = { ...latest };
  for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
    if (!Object.hasOwn(local, key)) delete result[key];
    else result[key] = merge(base[key], local[key], latest[key]);
  }
  return result;
}

export function rebaseDraft(current: SettingsDraft, settings: SettingsConfig, version: number, submitted?: SettingsDraft) {
  if (submitted && submitted.draftRevision === current.draftRevision) return null;
  const value = merge(submitted?.value ?? current.base, current.value, settings) as SettingsConfig;
  return { ...current, baseSettingsVersion: version, base: settings, value };
}
