import { readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS_CONFIG } from '@/domain/defaults';
import { SETTINGS_BOUNDS, MANUAL_ENTRY_BOUNDS, SaveSettingsRequestSchema, SettingsConfigSchema, ManualFocusEntrySchema } from '@/domain/validation';
import { nextTogglDue } from '@/server/services/scheduler';
import { callRpc } from '@/server/db/caller';
import { unlockNovelChapter } from '@/server/services/shop-service';
import { upgradeInnerWorldLandmark } from '@/server/services/inner-world-service';
import { claimSectMission } from '@/server/services/sect-service';

vi.mock('@/server/db/caller', () => ({ callRpc: vi.fn() }));
vi.mock('@/server/services/settings-service', () => ({
  getLatestSettingsVersion: async () => ({ config_json: DEFAULT_SETTINGS_CONFIG }),
  promoteDuePendingIfNeeded: async () => {},
}));
beforeEach(() => vi.resetAllMocks());

const sql = readFileSync('supabase/migrations/0019_wave2_transaction_integrity.sql', 'utf8');
const request = { route: '/test', idemKey: 'test-key' };

it('replaces exact signatures and checks under lock before consumption', () => {
  expect(sql.match(/DROP FUNCTION IF EXISTS/g)).toHaveLength(2);
  expect(sql.match(/SECURITY DEFINER\s+SET search_path = pg_catalog, pg_temp/g)).toHaveLength(3);
  expect(sql.match(/FROM PUBLIC, anon, authenticated;/g)).toHaveLength(3);
  expect(sql.match(/TO service_role;/g)).toHaveLength(3);
  expect(sql).toContain('HAVING count(*) > 1');
  const [, chapter, landmark, sect] = sql.split('CREATE OR REPLACE FUNCTION public.');
  for (const [fn, guard, consume] of [
    [chapter!, 'p_allow_debt IS NOT TRUE', "IF waiver THEN PERFORM"],
    [landmark!, 'p_expected_cost IS DISTINCT FROM v_cost', 'IF discount IS NOT NULL THEN PERFORM'],
    [sect!, 'CLAIM_EXPIRED', "internal.shop_charge('arm_sect_double_contribution'"],
  ]) {
    const lock = fn!.indexOf("pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))");
    expect(lock).toBeGreaterThan(0);
    expect(fn!.indexOf(guard!)).toBeGreaterThan(lock);
    expect(fn!.indexOf(guard!)).toBeLessThan(fn!.indexOf(consume!));
    expect(fn!.indexOf(guard!)).toBeLessThan(fn!.indexOf('INSERT INTO public.ledger_entries'));
  }
  expect(chapter).toContain('v_stone_charge > p_max_stone_charge');
  expect(chapter).toContain('p_expected_payment_method <> v_payment');
  expect(landmark).toContain('p_expected_level <> v_cur_lv');
});

it('requires owner consent and forwards method, cap and debt flag to the locked RPC', async () => {
  const params = { ...request, novelSlug: 'test', chapterId: 401 };
  expect((await unlockNovelChapter({ ...params, rawBody: {} })).status).toBe(400);
  const changed = { status: 409, body: { error: 'QUOTE_CHANGED', actualPaymentMethod: 'debt', actualStoneCharge: 22 } };
  vi.mocked(callRpc).mockResolvedValue(changed);
  const rawBody = { expectedPaymentMethod: 'stones', maxStoneCharge: 18, allowDebt: false };
  expect(await unlockNovelChapter({ ...params, rawBody })).toEqual(changed);
  expect(callRpc).toHaveBeenCalledExactlyOnceWith('rpc_unlock_chapter', expect.objectContaining({
    p_expected_payment_method: 'stones', p_max_stone_charge: 18, p_allow_debt: false,
  }));
});

it('accepts bodyless or empty-object legacy Novel gateway unlocks without authorizing debt', async () => {
  const gateParams = {
    route: '/api/v1/gate/novels/martial-world/chapters/644/unlock',
    idemKey: 'gate-key',
    novelSlug: 'martial-world',
    chapterId: 644,
  };
  vi.mocked(callRpc).mockResolvedValue({ status: 200, body: { unlocked: true, paymentMethod: 'credit', charged: 1 } });

  for (const rawBody of [undefined, {}]) {
    vi.mocked(callRpc).mockClear();
    const res = await unlockNovelChapter({ ...gateParams, rawBody });
    expect(res.status).toBe(200);
    expect(callRpc).toHaveBeenCalledExactlyOnceWith('rpc_unlock_chapter', expect.objectContaining({
      p_expected_payment_method: null,
      p_max_stone_charge: null,
      p_allow_debt: false,
    }));
  }

  expect((await unlockNovelChapter({ ...gateParams, rawBody: { badField: true } })).status).toBe(400);
});

it('requires a level and discounted cost and returns the server conflict unchanged', async () => {
  const landmarkId = 'spirit_vein_nexus';
  expect((await upgradeInnerWorldLandmark({ ...request, rawBody: { landmarkId } })).status).toBe(400);
  const changed = { status: 409, body: { error: 'LANDMARK_QUOTE_CHANGED', currentLevel: 1, currentCost: 90 } };
  vi.mocked(callRpc).mockResolvedValue(changed);
  const rawBody = { landmarkId, expectedLevel: 0, expectedCost: 36 };
  expect(await upgradeInnerWorldLandmark({ ...request, rawBody })).toEqual(changed);
  expect(callRpc).toHaveBeenCalledExactlyOnceWith('rpc_upgrade_inner_world_landmark', expect.objectContaining({
    p_landmark_id: landmarkId, p_expected_level: 0, p_expected_cost: 36,
  }));
});

it.each([['daily', '2001-01-01'], ['weekly', '2001-W01']])('rejects an expired %s claim before settlement', async (periodType, period) => {
  const missionId = 'daily_deep_block';
  expect((await claimSectMission({ missionId, periodType })).status).toBe(400);
  const expectedClaimKey = [periodType, period, missionId].join(':');
  expect(await claimSectMission({ missionId, periodType, expectedClaimKey })).toMatchObject({
    status: 409, body: { outcome: 'expired', claimKey: expectedClaimKey },
  });
  expect(callRpc).not.toHaveBeenCalled();
});

it('passes one explicit settings version through both modern and legacy requests', () => {
  const config = DEFAULT_SETTINGS_CONFIG;
  expect(SaveSettingsRequestSchema.parse({ config, expectedVersion: 3 }).expectedVersion).toBe(3);
  expect(SaveSettingsRequestSchema.parse({ config, expectedSettingsVersion: 2 }).expectedVersion).toBe(2);
  expect(SaveSettingsRequestSchema.safeParse({ config }).success).toBe(false);
  expect(SaveSettingsRequestSchema.safeParse({ config, expectedVersion: 3, expectedSettingsVersion: 2 }).success).toBe(false);
});

it('shares exact settings and manual focus bounds with validation', () => {
  for (const [key, { min, max }] of Object.entries(SETTINGS_BOUNDS)) {
    const valid = (value: number) => SettingsConfigSchema.safeParse({
      ...DEFAULT_SETTINGS_CONFIG, toggl: { ...DEFAULT_SETTINGS_CONFIG.toggl, [key]: key === 'project_weights' ? { '1': value } : value },
    }).success;
    expect([min - 1, min, max, max + 1].map(valid)).toEqual([false, true, true, false]);
  }
  expect(MANUAL_ENTRY_BOUNDS.duration_minutes.min).toBe(5);
  const accepts = (duration_minutes: number) => ManualFocusEntrySchema.safeParse({
    mode: 'focus', effective_date: '2026-01-01', title: 'focus', duration_minutes,
  }).success;
  expect([4, 5, 1440, 1441].map(accepts)).toEqual([false, true, true, false]);
});

it('honors exact polling minutes and longer quota backoff', () => {
  const last = 10000;
  for (const minutes of [10, 15, 17, 60]) {
    expect(nextTogglDue(last, minutes)).toBe(last + minutes * 60000);
  }
  expect(nextTogglDue(last, 10, 900000)).toBe(900000);
});
