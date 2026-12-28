import type { z } from 'zod'
import type {EffectSpec,ItemVersion,Effect,Currency,Edit as EditSchema} from './effects'
export type ShopCategoryId=1|2|3|4|5|6
export type Edit=z.infer<typeof EditSchema>
export type EffectSpecV1 = z.infer<typeof EffectSpec>
export type ShopVersion = z.infer<typeof ItemVersion>
export type GameEffect = z.infer<typeof Effect>
export type ShopCurrency = z.infer<typeof Currency>
export type Delta = { qi:number; stones:number; credits:number; essence:number; contribution:number; committed:number }
export interface ItemQuote {
  itemId:string; rev:number; category:1|2|3|4|5|6; version:ShopVersion
  price:number; settingsVersion:number; fingerprint:string; delta:Delta; resolved:GameEffect[]; amounts:number[]
  soleDose?:boolean; reservedBp?:number; reservedQi?:number; purchasedToday:number; purchasedWeek:number; eligible:boolean
  eligibilityCodes:string[]; nextAt:string|null; held:number; owned:boolean
}

export type Clock = { serverNow:string; todayIso:string }
export type Receipt = { orderId:string; ledgerId:string; itemId:string; delta:Delta;
  stoneBalance:number; creditBalance:number; worldEssence:number;
  sectContribution:number; availableContribution:number; cumulativeQi:number }
export type Hints = { sealPendingHint:boolean; sealWhisperDue:boolean;
  heartStrainPoints:number }
export type ShopSnapshot = Clock & { revision:number; lockRevision?:number; items:ItemQuote[]; locked:boolean;
  pending:{target:string;dueAt:string;baseRev?:number}[]; auras:string[]; equipped:string|null }

export type EditResult={rev:number;target:string;state:'applied'|'pending'|'mixed';dueAt:string|null}
export type SessionOffer={mult_milli:number;cap:number;charges:number;starts_at:string;ends_at:string|null;match_by:'start_at'|'end_at'}
export type TimedOffer={bp:number;remainingQi:number;starts_at:string;ends_at:string}
