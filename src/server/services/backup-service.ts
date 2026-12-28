import { z } from 'zod';
import { normalizeWard } from '@/domain/shop/effects';
import { assertPublicZeroLeak } from '@/domain/public-privacy';
import { validateRealmsList } from '@/domain/realms';
import { BackupDocumentSchema, SettingsConfigSchema } from '@/domain/validation';
import { dbRpc } from '@/server/db/rpc';
import { getLatestSettingsVersion, saveSettingsWithCoolingOff } from '@/server/services/settings-service';
export { assertPublicZeroLeak } from '@/domain/public-privacy';

export async function exportWorkspaceBackup(): Promise<Record<string, unknown>> {
  const raw = await dbRpc.exportBackup();
  assertPublicZeroLeak(raw, { rawBackup: true });
  if (!BackupDocumentSchema.safeParse(raw).success) throw new Error('INVALID_BACKUP');
  return raw;
}

export async function restoreEmptyWorkspaceBackup(
  rawBody: unknown, idemKey?:string
): Promise<{ status: number; body: Record<string, unknown> }> {
  let normalized: unknown;
  try {
    normalized = normalizeWard(rawBody, 'in');
    const version = (normalized as {format_version?:unknown})?.format_version;
    // Legacy v1 active_effects_json also used a snake-case ward flag.
    if (version === 2) assertPublicZeroLeak(normalized, {rawBackup:true});
    else assertPublicZeroLeak(normalizeWard(normalized, 'out'));
  } catch {
    return { status: 400, body: { error: 'VALIDATION_ERROR' } };
  }
  const parsed = BackupDocumentSchema.safeParse(normalized);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR' } };
  }

  const realmCheck = validateRealmsList(parsed.data.realm_definitions);
  if (!realmCheck.ok) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', detail: realmCheck.error } };
  }

  for (const sv of parsed.data.settings_versions) {
    const cfgCheck = SettingsConfigSchema.safeParse(sv.config_json);
    if (!cfgCheck.success) {
      return {
        status: 400,
        body: { error: 'VALIDATION_ERROR', detail: 'Invalid config_json inside backup settings_versions' },
      };
    }
  }

  try {
    return await dbRpc.restoreBackup(parsed.data as unknown as Record<string, unknown>,idemKey);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Backup restore failed';
    if (
      msg.includes('parity mismatch') ||
      msg.includes('invalid input syntax') ||
      msg.includes('violates') ||
      msg.includes('null value')
    ) {
      return { status: 400, body: { error: 'VALIDATION_ERROR' } };
    }
    throw err;
  }
}

const ImportSettingsOnlySchema = z.object({
  expectedSettingsVersion: z.number().int().min(1),
  config: SettingsConfigSchema,
});

export async function importSettingsOnly(
  rawBody: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = ImportSettingsOnlySchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  // Preserve current pavilion.items overrides since Grand Pavilion owns item pricing/effects now
  const latest = await getLatestSettingsVersion();
  const mergedConfig = {
    ...parsed.data.config,
    pavilion: {
      ...parsed.data.config.pavilion,
      items: latest.config_json.pavilion.items,
    },
  };

  // Preserves gate_initialized = true, routes diff through 24h cooling-off,
  // and atomically blocks with 409 inside rpc_save_settings if stone_balance < 0 or pending queue non-empty
  return saveSettingsWithCoolingOff(
    {
      expectedSettingsVersion: parsed.data.expectedSettingsVersion,
      config: mergedConfig,
    },
    { isSettingsImport: true }
  );
}
