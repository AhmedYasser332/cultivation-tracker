import {z} from 'zod'
import {Aura,normalizeWard} from '@/domain/shop/effects'
import {dbRpc} from '../db/rpc'
import {ActiveShopEffectSchema} from './shop-catalog-service'
const n=z.int().nonnegative()
const instant=z.iso.datetime({offset:true})
const offer={starts_at:instant,ends_at:instant}
const PublicState=z.strictObject({
 serverNow:instant,todayIso:z.iso.date(),availableContribution:n,equippedAura:Aura.nullable(),effectsRevision:n,shopRevision:n,
 sessionOffer:z.strictObject({
  ...offer,ends_at:instant.nullable(),itemId:z.string().optional(),title:z.string().optional(),
  mult_milli:n,cap:n,charges:n,originalCharges:n.optional(),window:z.enum(['any','dawn']).optional(),
  match_by:z.enum(['start_at','end_at'])
 }).nullable(),
 timedOffer:z.strictObject({
  ...offer,itemId:z.string().optional(),title:z.string().optional(),
  bp:n,cap:n.optional(),remainingQi:n
 }).nullable(),
 inventoryCount:n.default(0),
 activeShopEffects:z.array(ActiveShopEffectSchema).default([]),
 bottleneckBonusQi:n,bottleneckHeartReduction:n,
 baseMicroBreakGraceMinutes:n,graceMinutes:n,graceByDate:z.record(z.iso.date(),n),
 sealPendingHint:z.boolean(),sealWhisperDue:z.boolean(),heartStrainPoints:z.number(),
 densityBonusBp:n,effectiveScore:z.number(),effectiveBonusPct:z.number(),weeklyAcceleratorMinutes:n,incensePoints:n,
 leaveToday:z.boolean(),bountyToday:z.boolean(),steadfastWardActive:z.boolean(),waiverActive:z.boolean(),titleUnlocked:z.boolean(),
 landmarkDiscountBp:n,foundationDiscountBp:n
})
export async function getWave3State(){
 const res=await dbRpc.wave3PublicState()
 return PublicState.parse(normalizeWard(res.body,'out'))
}

type Revision={effectsRevision:number;graceByDate:ReadonlyMap<string,number>}
export async function withFocusRevision<T extends {status:number;body:Record<string,unknown>}>(build:(snapshot:Revision)=>Promise<T>){
 const state=await getWave3State()
 const first=await build({effectsRevision:state.effectsRevision,graceByDate:new Map(Object.entries(state.graceByDate))})
 if(first.status!==409||first.body.error!=='STALE_EFFECTS_REVISION')return first
 return build({effectsRevision:n.parse(first.body.effects_revision),graceByDate:new Map(Object.entries(z.record(z.iso.date(),n).parse(first.body.grace_by_date)))})
}
