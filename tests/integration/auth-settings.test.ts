import dotenv from 'dotenv';
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneDefaultSettings } from '@/domain/defaults';
import { resetEnvCacheForTests } from '@/server/config/env';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin, resetSupabaseClientForTests } from '@/server/db/supabase';
import { hashPasswordScrypt } from '@/server/security/crypto';
import { verifyOwnerPasswordForIp } from '@/server/services/auth-service';
import { saveSettingsWithCoolingOff } from '@/server/services/settings-service';
import { resetCultivationTestDb } from './helpers/db-reset';

dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env.test.local' });

const isLive = process.env.LIVE_DB_TEST === '1';

describe.skipIf(!isLive)('Live Supabase Integration — Slice 2 Auth, Per-IP Lockout & 24h Cooling-Off', () => {
  const testPassword = 'TestOwnerPassword!2026';
  const testHash = hashPasswordScrypt(testPassword);

  beforeAll(async () => {
    resetEnvCacheForTests();
    resetSupabaseClientForTests();
    await resetCultivationTestDb({ emptyOwnerAuth: true });
  });

  it('inserts owner_auth on first boot, rotates password revoking sessions, and isolates per-IP lockout', async () => {
    // First boot inserts owner_auth cleanly
    const firstBoot = await dbRpc.syncOwnerPassword(testHash);
    expect(firstBoot.inserted).toBe(true);
    expect(firstBoot.session_epoch).toBe(1);

    // 5 failed attempts from IP A lock out ONLY IP A; IP B still logs in!
    for (let i = 0; i < 4; i += 1) {
      const fail = await verifyOwnerPasswordForIp('wrong', '203.0.113.10');
      expect(fail.ok).toBe(false);
      if (!fail.ok) expect(fail.status).toBe(401);
    }
    const fifth = await verifyOwnerPasswordForIp('wrong', '203.0.113.10');
    expect(fifth.ok).toBe(false);
    if (!fifth.ok) {
      expect(fifth.status).toBe(429);
      expect(fifth.retryAfterSeconds).toBeGreaterThan(0);
    }

    const otherIp = await verifyOwnerPasswordForIp(testPassword, '203.0.113.99');
    expect(otherIp).toEqual({ ok: true, sessionEpoch: 1 });

    // Revoke all sessions increments session_epoch
    const revoked = await dbRpc.revokeAllSessions();
    expect(revoked.session_epoch).toBe(2);
  });

  it('enforces optimistic settings_version 409, Full-Economy 24h Cooling-Off, and JSONB promotion without clobbering siblings', async () => {
    await resetCultivationTestDb({ ownerPasswordHash: testHash });

    // Finalize initial gate setup (applies immediately)
    const initCfg = cloneDefaultSettings();
    initCfg.novel_gate.grandfathered_until_chapter = 400;
    const initRes = await saveSettingsWithCoolingOff({
      expectedSettingsVersion: 1,
      finalizeGate: true,
      config: initCfg,
    });
    expect(initRes.status).toBe(200);
    expect(initRes.body.newSettingsVersion).toBe(2);
    expect(initRes.body.gateInitialized).toBe(true);

    // Stale expectedSettingsVersion returns 409
    const staleRes = await saveSettingsWithCoolingOff({
      expectedSettingsVersion: 1,
      config: initCfg,
    });
    expect(staleRes.status).toBe(409);

    // Post-init loosening: raise grandfathered + add brand-new mohasba action_rule with QI_AND_STONES + raise weight
    const looseCfg = structuredClone(initCfg);
    looseCfg.novel_gate.grandfathered_until_chapter = 450;
    looseCfg.toggl.project_weights['12345'] = 1.6;
    looseCfg.mohasba.action_rules['habit.quran'] = {
      mode: 'QI_AND_STONES',
      base_qi: 40,
      base_stones: 8,
      dao_heart_enabled: true,
    };

    const looseRes = await saveSettingsWithCoolingOff({
      expectedSettingsVersion: 2,
      config: looseCfg,
    });
    expect(looseRes.status).toBe(200);
    const queued = looseRes.body.queuedCoolingOff as Array<{ key: string }>;
    expect(queued.map((q) => q.key)).toEqual(
      expect.arrayContaining([
        'novel_gate.grandfathered_until_chapter',
        'toggl.project_weights.12345',
        'mohasba.action_rules.habit.quran.mode_and_stones',
      ])
    );

    // Force pending rows to mature (via service_role UPDATE on pending_settings_changes) and promote!
    const db = getSupabaseAdmin();
    await db
      .from('pending_settings_changes')
      .update({
        queued_at: new Date(Date.now() - 25 * 3_600_000).toISOString(),
        effective_at: new Date(Date.now() - 60_000).toISOString(),
      })
      .neq('setting_key', '');

    const promoted = await dbRpc.promoteDueSettings();
    expect(promoted).toBeGreaterThanOrEqual(1);

    const { data: latest } = await db
      .from('settings_versions')
      .select('config_json')
      .order('version_num', { ascending: false })
      .limit(1)
      .single();

    const promotedRule = latest?.config_json?.mohasba?.action_rules?.['habit.quran'];
    // Dotted action_id promoted cleanly with ALL 4 keys intact (sibling base_qi=40 & dao_heart_enabled=true preserved!)
    expect(promotedRule).toEqual({
      mode: 'QI_AND_STONES',
      base_stones: 8,
      base_qi: 40,
      dao_heart_enabled: true,
    });
    expect(latest?.config_json?.toggl?.project_weights?.['12345']).toBe(1.6);
    expect(latest?.config_json?.novel_gate?.grandfathered_until_chapter).toBe(450);
  });
});
