import {z} from 'zod'
import {assertPublicZeroLeak} from '@/domain/public-privacy'
import {Aura,Effect,ItemVersion,ItemId,normalizeWard,Edit} from '@/domain/shop/effects'
import type {ShopSnapshot} from '@/domain/shop/model'
import {dbRpc} from '../db/rpc'
import {sha256Hex} from '../security/crypto'
export function intentHash(intent:unknown){
 return sha256Hex(JSON.stringify(intent,(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)
 ? Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value))
}
const n=z.int(), time=z.iso.datetime({offset:true})
export const DeltaSchema=z.strictObject({qi:n,stones:n,credits:n,essence:n,contribution:n,committed:n})
export const digest=z.string().regex(/^[a-f0-9]{64}$/)
const Quote=z.strictObject({itemId:ItemId,rev:n,category:z.union([z.literal(1),z.literal(2),z.literal(3),z.literal(4),z.literal(5),z.literal(6)]),
 version:ItemVersion,price:n,settingsVersion:n,fingerprint:digest,delta:DeltaSchema,
 resolved:z.array(Effect),amounts:z.array(n),purchasedToday:n,purchasedWeek:n,eligible:z.boolean(),
 reasons:z.array(z.string()),nextAt:time.nullable(),held:n,owned:z.boolean(),reservedBp:n,reservedQi:n,soleDose:z.boolean()})
const Snapshot=z.strictObject({serverNow:time,todayIso:z.iso.date(),revision:n,lockRevision:n,locked:z.boolean(),items:z.array(Quote),
 pending:z.array(z.strictObject({target:ItemId,dueAt:time,baseRev:n})),auras:z.array(Aura),equipped:Aura.nullable()})
const Result=z.strictObject({rev:n,target:ItemId,state:z.enum(['pending','mixed','applied']),dueAt:time.nullable()})
export const invalid={status:400,body:{error:'VALIDATION_ERROR'}}
export function response<T>(res:{status:number;body:Record<string,unknown>},schema:z.ZodType<T>){
 if(res.status!==200)return {status:res.status,body:{error:z.string().regex(/^[A-Z0-9_]+$/).parse(res.body.error)}}
 return {status:200,body:schema.parse(normalizeWard(res.body,'out'))}
}
export async function shopCatalog():Promise<ShopSnapshot>{
 const res=await dbRpc.shopSnapshot()
 const snapshot=Snapshot.parse(normalizeWard(res.body,'out'))
 const safe={...snapshot,items:snapshot.items.map(({reasons,...item})=>({...item,eligibilityCodes:reasons}))}
 assertPublicZeroLeak(safe)
 return safe
}
export async function editCatalog(raw:unknown,key:string,legacyIntent?:unknown){
 const parsed=Edit.safeParse(raw)
 if(!parsed.success)return invalid
 return response(await dbRpc.shopEdit(parsed.data,key,intentHash(legacyIntent??parsed.data)),Result)
}
