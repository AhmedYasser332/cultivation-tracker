import { z } from 'zod';
import { formatIsoDateInTimezone } from '@/domain/dao-heart';
import {
  CustomRewardCreateSchema,
  CustomRewardPatchSchema,
  PurchaseBundleRequestSchema,
} from '@/domain/validation';

const UuidSchema = z.string().uuid();
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { sha256Hex } from '@/server/security/crypto';
import { getLatestSettingsVersion } from '@/server/services/settings-service';

async function getTodayIsoInOwnerTimezone(): Promise<string> {
  const latest = await getLatestSettingsVersion();
  const tz = latest.config_json.account.iana_timezone || 'Africa/Cairo';
  return formatIsoDateInTimezone(Date.now(), tz);
}

export async function purchaseBundle(params: {
  rawBody: unknown;
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = PurchaseBundleRequestSchema.safeParse(params.rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  const effectiveDate = await getTodayIsoInOwnerTimezone();
  const paramsHash = sha256Hex(JSON.stringify({ bundleId: parsed.data.bundleId }));

  return dbRpc.buyBundle({
    bundleId: parsed.data.bundleId,
    effectiveDate,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}

export async function unlockNovelChapter(params: {
  novelSlug: string;
  chapterId: number;
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!params.novelSlug || !Number.isInteger(params.chapterId) || params.chapterId < 1) {
    return { status: 400, body: { error: 'VALIDATION_ERROR' } };
  }

  const effectiveDate = await getTodayIsoInOwnerTimezone();
  const paramsHash = sha256Hex(JSON.stringify({ novelSlug: params.novelSlug, chapterId: params.chapterId }));

  return dbRpc.unlockChapter({
    novelSlug: params.novelSlug,
    chapterId: params.chapterId,
    effectiveDate,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}

export async function listCustomRewards() {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('custom_rewards')
    .select('*')
    .eq('is_archived', false)
    .order('created_at', { ascending: true });

  if (error) throw new Error(`Failed to list custom rewards: ${error.message}`);
  return data ?? [];
}

export async function createCustomReward(rawBody: unknown) {
  const parsed = CustomRewardCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('custom_rewards')
    .insert({
      title: parsed.data.title,
      description: parsed.data.description,
      cost_stones: parsed.data.cost_stones,
      cooldown_minutes: parsed.data.cooldown_minutes,
    })
    .select('*')
    .single();

  if (error) return { status: 500, body: { error: 'INTERNAL_ERROR' } };
  return { status: 201, body: { item: data } };
}

export async function updateCustomReward(itemId: string, rawBody: unknown) {
  if (!UuidSchema.safeParse(itemId).success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', detail: 'Invalid itemId UUID' } };
  }
  const parsed = CustomRewardPatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('custom_rewards')
    .update(parsed.data)
    .eq('id', itemId)
    .select('*')
    .maybeSingle();

  if (error) return { status: 400, body: { error: 'VALIDATION_ERROR' } };
  if (!data) return { status: 404, body: { error: 'NOT_FOUND' } };
  return { status: 200, body: { item: data } };
}

export async function archiveCustomReward(itemId: string) {
  if (!UuidSchema.safeParse(itemId).success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', detail: 'Invalid itemId UUID' } };
  }
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('custom_rewards')
    .update({ is_archived: true })
    .eq('id', itemId)
    .select('id')
    .maybeSingle();

  if (error) return { status: 400, body: { error: 'VALIDATION_ERROR' } };
  if (!data) return { status: 404, body: { error: 'NOT_FOUND' } };
  return { status: 200, body: { archived: true, id: itemId } };
}

export async function redeemCustomReward(params: {
  itemId: string;
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!UuidSchema.safeParse(params.itemId).success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', detail: 'Invalid itemId UUID' } };
  }
  const effectiveDate = await getTodayIsoInOwnerTimezone();
  const paramsHash = sha256Hex(JSON.stringify({ itemId: params.itemId }));

  return dbRpc.redeemCustomReward({
    itemId: params.itemId,
    effectiveDate,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}
