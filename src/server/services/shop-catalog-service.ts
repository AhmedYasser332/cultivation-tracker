import {z} from 'zod'
import {assertPublicZeroLeak} from '@/domain/public-privacy'
import {Aura,Currency,Effect,EffectSpec,ItemVersion,ItemId,normalizeWard,Edit} from '@/domain/shop/effects'
import type {ShopSnapshot} from '@/domain/shop/model'
import {dbRpc} from '../db/rpc'
import {sha256Hex} from '../security/crypto'
export function intentHash(intent:unknown){
 return sha256Hex(JSON.stringify(intent,(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)
 ? Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value))
}
const n=z.int(), time=z.iso.datetime({offset:true})
const CategorySchema=z.union([z.literal(1),z.literal(2),z.literal(3),z.literal(4),z.literal(5),z.literal(6)])
export const DeltaSchema=z.strictObject({qi:n,stones:n,credits:n,essence:n,contribution:n,committed:n})
export const digest=z.string().regex(/^[a-f0-9]{64}$/)
const Quote=z.strictObject({
 itemId:ItemId,rev:n,category:CategorySchema,
 version:ItemVersion,price:n,settingsVersion:n,fingerprint:digest,delta:DeltaSchema,
 purchaseDelta:DeltaSchema.optional(),
 resolved:z.array(Effect),amounts:z.array(n),purchasedToday:n,purchasedWeek:n,eligible:z.boolean(),
 reasons:z.array(z.string()),storable:z.boolean().default(false),storeEligible:z.boolean().default(false),
 storeReasons:z.array(z.string()).default([]),inventoryCount:n.default(0),
 nextAt:time.nullable(),held:n,owned:z.boolean(),reservedBp:n,reservedQi:n,
 directBp:n.optional(),directQi:n.optional(),soleDose:z.boolean()
})
const InventoryRow=z.strictObject({
 id:z.uuid(),orderId:z.uuid(),itemId:ItemId,rev:n,title:z.string(),description:z.string().default(''),
 category:CategorySchema,currency:Currency,effectSpec:EffectSpec,acquiredAt:time,
 amounts:z.array(n),delta:DeltaSchema,useEligible:z.boolean(),useReasons:z.array(z.string())
})
export const ActiveShopEffectSchema=z.strictObject({
 id:z.uuid(),itemId:z.string(),title:z.string(),kind:z.string(),
 remaining:n.nullable(),originalCharges:n.nullable(),
 startsAt:time,endsAt:time.nullable(),localDay:z.iso.date().nullable(),
 spec:z.record(z.string(),z.unknown()),remainingQi:n.nullable()
})
const ArchivedRow=z.strictObject({
 itemId:ItemId,rev:n,category:CategorySchema,title:z.string(),
 currency:Currency,price:n.nullable(),archivedAt:time
})
const Snapshot=z.strictObject({
 serverNow:time,todayIso:z.iso.date(),revision:n,lockRevision:n,locked:z.boolean(),
 items:z.array(Quote),
 inventory:z.array(InventoryRow).default([]),
 activeEffects:z.array(ActiveShopEffectSchema).default([]),
 archivedItems:z.array(ArchivedRow).default([]),
 pending:z.array(z.strictObject({target:ItemId,dueAt:time,baseRev:n})),
 auras:z.array(Aura),equipped:Aura.nullable()
})
const Result=z.strictObject({rev:n,target:ItemId,state:z.enum(['pending','mixed','applied']),dueAt:time.nullable()})
export const invalid={status:400,body:{error:'VALIDATION_ERROR'}}
export function response<T>(res:{status:number;body:Record<string,unknown>},schema:z.ZodType<T>){
 if(res.status!==200)return {status:res.status,body:{error:z.string().regex(/^[A-Z0-9_]+$/).parse(res.body.error)}}
 return {status:200,body:schema.parse(normalizeWard(res.body,'out'))}
}
export async function shopCatalog():Promise<ShopSnapshot>{
 const res=await dbRpc.shopSnapshot()
 const snapshot=Snapshot.parse(normalizeWard(res.body,'out'))
 const safe:ShopSnapshot={
  ...snapshot,
  items:snapshot.items.map(({reasons,storeReasons,...item})=>({
   ...item,
   eligibilityCodes:reasons,
   storeEligibilityCodes:storeReasons,
  })),
  inventory:snapshot.inventory.map(({useReasons,...row})=>({
   ...row,
   useEligibilityCodes:useReasons,
  })),
 }
 assertPublicZeroLeak(safe)
 return safe
}
export async function editCatalog(raw:unknown,key:string,legacyIntent?:unknown){
 const parsed=Edit.safeParse(raw)
 if(!parsed.success)return invalid
 return response(await dbRpc.shopEdit(parsed.data,key,intentHash(legacyIntent??parsed.data)),Result)
}
