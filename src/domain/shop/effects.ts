import {isHalalLoreText} from '../realms'
import { z } from 'zod'
const int = (lo: number, hi: number) => z.number().int().min(lo).max(hi)
export const Currency = z.enum(['stones','sect_contribution','world_essence'])
export const Aura = z.enum(['jade','ember','rain','filament','lotus'])
const cap = { cap_bp: int(1,2500).default(500), floor: int(0,100).default(20) }
export const Effect = z.discriminatedUnion('kind', [
  z.strictObject({kind:z.literal('grant_qi_fixed'), amount:int(1,1000)}),
  z.strictObject({kind:z.literal('grant_qi_realm_gap_pct'), bp:int(1,2500), floor:int(0,100).default(20)}),
  z.strictObject({kind:z.literal('grant_world_essence_fixed'), amount:int(1,1000)}),
  z.strictObject({kind:z.literal('grant_world_essence_scaled'), base:int(1,500)}),
  z.strictObject({kind:z.literal('grant_sect_contribution'), amount:int(1,500)}),
  z.strictObject({kind:z.literal('boost_dao_heart_today'), points:int(1,20), clear:z.boolean().default(true)}),
  z.strictObject({kind:z.literal('arm_session_qi_multiplier'), mult_milli:int(1100,2000),
    charges:int(1,3).default(1), window:z.enum(['any','dawn']).default('any'), ...cap}),
  z.strictObject({kind:z.literal('arm_timed_qi_boost'), bp:int(100,5000), hours:int(1,24), ...cap}),
  z.strictObject({kind:z.literal('grant_tribulation_leave')}),
  z.strictObject({kind:z.literal('arm_tribulation_ward'), bp:int(1,5000).default(5000)}),
  z.strictObject({kind:z.literal('grant_grace_day_pass')}),
  z.strictObject({kind:z.literal('extend_micro_break_today'), minutes:int(1,30)}),
  z.strictObject({kind:z.literal('heal_heart_strain'), points:int(1,25).default(25)}),
  z.strictObject({kind:z.literal('arm_bottleneck_discount'), bp:int(1,1500),
    floor:int(0,100).default(30), heart:int(0,10).default(10)}),
  z.strictObject({kind:z.literal('arm_debt_surcharge_waiver')}),
  z.strictObject({kind:z.literal('arm_foundation_discount'), bp:int(1,5000)}),
  z.strictObject({kind:z.literal('arm_sect_double_contribution')}),
  z.strictObject({kind:z.literal('grant_extra_daily_mission')}),
  z.strictObject({kind:z.literal('unlock_3d_aura'), code:Aura}),
  z.strictObject({kind:z.literal('unlock_dao_title')}),
  z.strictObject({kind:z.literal('grant_chapter_credits'), count:z.union([z.literal(1),z.literal(5),z.literal(10)])}),
  z.strictObject({kind:z.literal('arm_emergency_relief'), amount:int(1,20).default(20)}),
  z.strictObject({kind:z.literal('arm_qadaa'), bp:int(1,1500).default(1500), ...cap}),
  z.strictObject({kind:z.literal('boost_density_today'), bp:int(1,1500).default(1500)}),
  z.strictObject({kind:z.literal('arm_landmark_discount'), bp:int(1,3500)}),
  z.strictObject({kind:z.literal('accelerate_weekly'), minutes:int(1,60).default(60)})
])

export const isSafeShopText = (text:string) => {
 const normalized = text.normalize("NFKC").replace(/[\p{M}ـ]/gu,'')
 return !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(text) && isHalalLoreText(normalized) && !/خلق|مخلوق|خالق/u.test(normalized)
}
const label=z.string().refine(isSafeShopText)
export const EffectSpec = z.strictObject({
  v:z.literal(1).default(1),
  real_world_treat:label.trim().min(1).max(240).nullable().default(null),
  effects:z.array(Effect).max(8).default([])
}).refine(s => s.real_world_treat !== null || s.effects.length > 0)
export const ItemVersion = z.strictObject({
  title:label.trim().min(1).max(120), description:label.trim().max(400).default(''),
  currency:Currency.default('stones'), price:int(1,100000).nullable(),
  daily_limit:int(1,100).nullable().default(null), weekly_limit:int(1,700).nullable().default(null),
  cooldown_minutes:int(0,43200).default(0), min_contribution:int(0,100000).default(0),
  enabled:z.boolean().default(true), effect_spec:EffectSpec
})
export const ItemId=z.string().regex(/^[a-z0-9_-]{1,80}$/)
export const packSize=(id:string)=>/^pack_(1|5|10)$/.test(id)?Number(id.slice(5)):0
export function family(kind:string) {
 if(kind.startsWith("grant_world_essence_"))return "essence"
 if(kind.startsWith("grant_qi_"))return "qi"
 return kind
}
const restricted = new Set(['unlock_dao_title','unlock_3d_aura','boost_density_today','arm_landmark_discount','arm_foundation_discount'])
export function validVersion(id:string,v:z.infer<typeof ItemVersion>) {
 const n=packSize(id)
 if(!ItemId.safeParse(id).success || (v.price===null)!==!!n || (n && v.currency!=='stones'))return false
 if(v.daily_limit && v.weekly_limit && v.daily_limit>v.weekly_limit)return false
 const families=new Set<string>()
 for(const e of v.effect_spec.effects){
  const f=family(e.kind)
  if(families.has(f) || (v.currency!=='stones'&&!restricted.has(e.kind)))return false
  families.add(f)
  if(e.kind==='grant_chapter_credits' && e.count!==n)return false
  if(e.kind==='arm_emergency_relief' && id!=='debt_relief')return false
 }
 return !n || families.has('grant_chapter_credits')
}
export const versionFor=(id:string)=>ItemVersion.refine(v=>validVersion(id,v))
const expectedRev=int(1,2147483647)
const cancelRev=int(0,2147483647)
const target={itemId:ItemId,expectedRev}
export const Edit=z.discriminatedUnion('op',[
 z.strictObject({op:z.literal('create'),value:versionFor('custom')}),
 z.strictObject({op:z.literal('edit'),...target,value:ItemVersion,gateChange:z.strictObject({expectedSettingsVersion:expectedRev,cost:int(1,10000)}).optional()}),
 z.strictObject({op:z.enum(['reset','archive','restore']),...target}),
 z.strictObject({op:z.literal('cancel'),itemId:ItemId,expectedRev:cancelRev}),
 z.strictObject({op:z.literal('lock'),enabled:z.boolean(),expectedRev})
]).refine(c=>c.op!=='edit'||(validVersion(c.itemId,c.value)&&(!c.gateChange||c.gateChange.cost<=packSize(c.itemId)*1000)))

const positions=new Set(['itemId','item_id','target','setting_key','settingKey','key','path','external_id','externalId','guardedKeys','cancelledPendingKeys','appliedImmediately','queuedKeys','pendingKeys','id'])
export function normalizeWard<T>(value:T,direction:'in'|'out'):T {
 const pairs=[['inner_demon_ward','steadfast_ward'],['innerDemonWardActive','steadfastWardActive'],['inner_demon_ward_active','steadfast_ward_active']]
 function rename(s:string){
  for(const pair of pairs){
   const [from,to]=direction==='in'?[pair[1],pair[0]]:pair
   if(s===from)return to
   if(s==='pavilion:'+from)return 'pavilion:'+to
   if(s.startsWith('pavilion.items.'))return s.split('.').map(x=>x===from?to:x).join('.')
  }
  return s
 }
 function visit(x:unknown,key=''):unknown{
  if(typeof x==='string'&&positions.has(key))return rename(x)
  if(Array.isArray(x))return x.map(y=>visit(y,key))
  if(!x||typeof x!=='object')return x
  const entries=Object.entries(x).map(([k,v])=>[rename(k),visit(v,k)] as const)
  if(new Set(entries.map(([k])=>k)).size!==entries.length)throw new Error('WARD_ALIAS_COLLISION')
  return Object.fromEntries(entries)
 }
 return visit(value) as T
}
