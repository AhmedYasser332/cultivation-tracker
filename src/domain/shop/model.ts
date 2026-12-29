import type { z } from 'zod'
import type {EffectSpec,ItemVersion,Effect,Currency,Edit as EditSchema} from './effects'
export type ShopCategoryId=1|2|3|4|5|6
export type DeliveryMode='store'|'use'
export type Edit=z.infer<typeof EditSchema>
export type EffectSpecV1 = z.infer<typeof EffectSpec>
export type ShopVersion = z.infer<typeof ItemVersion>
export type GameEffect = z.infer<typeof Effect>
export type ShopCurrency = z.infer<typeof Currency>
export type Delta = { qi:number; stones:number; credits:number; essence:number; contribution:number; committed:number }
export interface ItemQuote {
  itemId:string; rev:number; category:1|2|3|4|5|6; version:ShopVersion
  price:number; settingsVersion:number; fingerprint:string; delta:Delta; purchaseDelta?:Delta; resolved:GameEffect[]; amounts:number[]
  soleDose?:boolean; reservedBp?:number; reservedQi?:number; directBp?:number; directQi?:number
  purchasedToday:number; purchasedWeek:number; eligible:boolean; eligibilityCodes:string[]
  storable:boolean; storeEligible:boolean; storeEligibilityCodes:string[]; inventoryCount:number
  nextAt:string|null; held:number; owned:boolean
}

export interface InventoryItem {
  id:string; orderId:string; itemId:string; rev:number; title:string; description:string
  category:ShopCategoryId; currency:ShopCurrency; effectSpec:EffectSpecV1; acquiredAt:string
  amounts:number[]; delta:Delta; useEligible:boolean; useEligibilityCodes:string[]
}

export interface ActiveShopEffect {
  id:string; itemId:string; title:string; kind:string
  remaining:number|null; originalCharges:number|null
  startsAt:string; endsAt:string|null; localDay:string|null
  spec:Record<string,unknown>; remainingQi:number|null
}

export interface ArchivedShopItem {
  itemId:string; rev:number; category:ShopCategoryId; title:string
  currency:ShopCurrency; price:number|null; archivedAt:string
}

export type Clock = { serverNow:string; todayIso:string }
export type Receipt = { orderId:string; ledgerId:string; itemId:string; deliveryMode:'immediate'|'inventory'; inventoryId:string|null; delta:Delta;
  stoneBalance:number; creditBalance:number; worldEssence:number;
  sectContribution:number; availableContribution:number; cumulativeQi:number }
export type UseReceipt = { inventoryId:string; orderId:string; ledgerId:string|null; itemId:string; title:string; delta:Delta;
  stoneBalance:number; creditBalance:number; worldEssence:number;
  sectContribution:number; availableContribution:number; cumulativeQi:number }
export type Hints = { sealPendingHint:boolean; sealWhisperDue:boolean;
  heartStrainPoints:number }
export type ShopSnapshot = Clock & { revision:number; lockRevision?:number; items:ItemQuote[]; inventory:InventoryItem[];
  activeEffects:ActiveShopEffect[]; archivedItems:ArchivedShopItem[]; locked:boolean;
  pending:{target:string;dueAt:string;baseRev?:number}[]; auras:string[]; equipped:string|null }

export type EditResult={rev:number;target:string;state:'applied'|'pending'|'mixed';dueAt:string|null}
export type SessionOffer={itemId?:string;title?:string;mult_milli:number;cap:number;charges:number;originalCharges?:number;window?:'any'|'dawn';starts_at:string;ends_at:string|null;match_by:'start_at'|'end_at'}
export type TimedOffer={itemId?:string;title?:string;bp:number;cap?:number;remainingQi:number;starts_at:string;ends_at:string}
