import {editCatalog,invalid,shopCatalog} from './shop-catalog-service'
import {purchasePack,redeemTreat} from './shop-settlement-service'
import type {ShopVersion} from '@/domain/shop/model'
import { z } from 'zod';
import { formatIsoDateInTimezone } from '@/domain/dao-heart';
import {
  ChapterAgreementSchema,
  CustomRewardCreateSchema,
  CustomRewardPatchSchema,
  PurchaseBundleRequestSchema,
} from '@/domain/validation';

const UuidSchema = z.string().uuid();
import { dbRpc } from '@/server/db/rpc';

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

  return purchasePack({
    bundleId: parsed.data.bundleId,
    effectiveDate,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}

export async function unlockNovelChapter(params: {
  rawBody: unknown;
  novelSlug: string;
  chapterId: number;
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  // A legacy Novel gateway request may omit the agreement (empty body or `{}`), but can never authorize debt.
  const isEmptyObject =
    params.rawBody !== null &&
    typeof params.rawBody === 'object' &&
    !Array.isArray(params.rawBody) &&
    Object.keys(params.rawBody as Record<string, unknown>).length === 0;
  const legacy = (params.rawBody === undefined || isEmptyObject) && params.route.startsWith('/api/v1/gate/');
  const parsed = ChapterAgreementSchema.safeParse(params.rawBody);
  if (!parsed.success && !legacy) return { status: 400, body: { error: 'VALIDATION_ERROR' } };
  const agreement = parsed.data ?? null;
  if (!params.novelSlug || !Number.isInteger(params.chapterId) || params.chapterId < 1) {
    return { status: 400, body: { error: 'VALIDATION_ERROR' } };
  }

  const effectiveDate = await getTodayIsoInOwnerTimezone();
  const paramsHash = sha256Hex(JSON.stringify({ novelSlug: params.novelSlug, chapterId: params.chapterId, ...agreement }));

  return dbRpc.unlockChapter({
    agreement,
    novelSlug: params.novelSlug,
    chapterId: params.chapterId,
    effectiveDate,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}

function customRow(id:string,v:ShopVersion,nextAt:string|null=null){
 return {id,title:v.title,description:v.description,cost_stones:v.price,cooldown_minutes:v.cooldown_minutes,is_archived:!v.enabled,
 last_redeemed_at:nextAt?new Date(Date.parse(nextAt)-v.cooldown_minutes*60000).toISOString():null}
}
export async function listCustomRewards(){
 const {items}=await shopCatalog()
 return items.filter(i=>i.category===6&&i.version.currency==='stones'&&!i.version.effect_spec.effects.length)
  .map(i=>customRow(i.itemId,i.version,i.nextAt))
}
export async function createCustomReward(raw:unknown,key:string){
 const parsed=CustomRewardCreateSchema.strict().safeParse(raw)
 if(!parsed.success)return invalid
 const {title,description,cost_stones:price,cooldown_minutes}=parsed.data
 const res=await editCatalog({op:'create',value:{title,description,price,cooldown_minutes,effect_spec:{real_world_treat:title}}},key,{create:parsed.data})
 if('error' in res.body)return res
 return {status:res.body.state==='pending'?202:201,body:{...res.body,item:{id:res.body.target,...parsed.data,is_archived:false,last_redeemed_at:null}}}
}
export async function updateCustomReward(itemId:string,raw:unknown,key:string){
 const parsed=CustomRewardPatchSchema.strict().safeParse(raw)
 if(!parsed.success||!UuidSchema.safeParse(itemId).success)return invalid
 const i=(await shopCatalog()).items.find(row=>row.itemId===itemId)
 if(!i||i.category!==6||i.version.currency!=='stones'||i.version.effect_spec.effects.length)return {status:409,body:{error:'REFRESH_REQUIRED'}}
 const {cost_stones,is_archived,...patch}=parsed.data
 const value={...i.version,...patch,price:cost_stones??i.version.price,effect_spec:{...i.version.effect_spec,real_world_treat:patch.title??i.version.effect_spec.real_world_treat}}
 const res=await editCatalog({op:is_archived?'archive':'edit',itemId,expectedRev:i.rev,...(is_archived?{}:{value})},key,{itemId,patch:parsed.data})
 if('error' in res.body)return res
 return {status:res.body.state==='applied'?200:202,body:{...res.body,...(is_archived?{archived:true,id:itemId}:{item:customRow(itemId,value,i.nextAt)})}}
}
export const archiveCustomReward=(id:string,key:string)=>updateCustomReward(id,{is_archived:true},key)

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

  return redeemTreat({
    itemId: params.itemId,
    effectiveDate,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}
