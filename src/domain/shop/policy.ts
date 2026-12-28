import type {ShopVersion,GameEffect} from './model'
import {family} from './effects'

function stronger(prev:GameEffect|undefined,next:GameEffect){
 if(!prev||prev.kind!==next.kind)return true
 const old:Record<string,unknown>=prev
 return Object.entries(next).some(([key,val])=>{
  if(val===old[key])return false
  if(key==='window')return val==='any'
  return typeof val==='number'?val>Number(old[key]):typeof val==='boolean'?val:true
 })
}
type Patch=Partial<ShopVersion>
export function splitChange(before:ShopVersion,after:ShopVersion,locked=true,gateQueued=false){
 const immediate:Patch={},pending:Patch={}
 const old=before.effect_spec,next=after.effect_spec
 const currency=before.currency!==after.currency
 const looser:Record<keyof ShopVersion,boolean>={
 title:false,description:false,currency,price:currency||Number(after.price)<Number(before.price),
 enabled:after.enabled&&!before.enabled,
 cooldown_minutes:after.cooldown_minutes<before.cooldown_minutes,
 min_contribution:after.min_contribution<before.min_contribution,
 daily_limit:(after.daily_limit??Infinity)>(before.daily_limit??Infinity),
 weekly_limit:(after.weekly_limit??Infinity)>(before.weekly_limit??Infinity),
 effect_spec:!!next.real_world_treat&&next.real_world_treat!==old.real_world_treat||next.effects.some(e=>stronger(old.effects.find(o=>family(o.kind)===family(e.kind)),e))
 }
 for(const key of Object.keys(looser) as (keyof ShopVersion)[]){
 if(JSON.stringify(before[key])!==JSON.stringify(after[key]))Object.assign(locked&&looser[key]?pending:immediate,{[key]:after[key]})
 }
 if(gateQueued&&Object.keys(pending).length)throw new Error('COUPLED_PENDING_SPLIT_REQUIRED')
 return {immediate,pending}
}
export function isLooseningChange(before:ShopVersion|null,after:ShopVersion|null){
 return !!after&&(!before||Object.keys(splitChange(before,after).pending).length>0)
}
export const lockOffDelayed=(locked:boolean,enabled:boolean)=>locked&&!enabled

