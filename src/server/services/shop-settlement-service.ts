import {z} from 'zod'
import {Aura,ItemId} from '@/domain/shop/effects'
import {dbRpc} from '../db/rpc'
import {DeltaSchema,digest,intentHash,invalid,response} from './shop-catalog-service'
const Buy=z.strictObject({itemId:ItemId,expectedRev:z.int().positive(),quote:digest})
const Equip=z.strictObject({code:Aura.nullable()})
const Receipt=z.strictObject({orderId:z.uuid(),ledgerId:z.string().regex(/^[1-9]\d*$/),itemId:ItemId,delta:DeltaSchema,
 stoneBalance:z.int(),creditBalance:z.int(),worldEssence:z.int(),sectContribution:z.int(),availableContribution:z.int(),cumulativeQi:z.int()})
export async function buyItem(raw:unknown,key:string){
 const parsed=Buy.safeParse(raw)
 if(!parsed.success)return invalid
 const {itemId,expectedRev,quote}=parsed.data
 return response(await dbRpc.shopBuy(itemId,expectedRev,quote,key,intentHash(parsed.data)),Receipt)
}
export async function equipAura(raw:unknown,key:string){
 const parsed=Equip.safeParse(raw)
 if(!parsed.success)return invalid
 return response(await dbRpc.shopEquip(parsed.data.code,key,intentHash(parsed.data)),z.strictObject({equippedAura:Aura.nullable()}))
}
// Retained RPCs settle inside the same lock. Preserve historical route and digest on retries.
export const purchasePack=dbRpc.buyBundle
export const redeemTreat=dbRpc.redeemCustomReward
export const purchasePavilion=dbRpc.buyPavilionItem
