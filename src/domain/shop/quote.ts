import type {GameEffect} from './model'

function safe(n:number){
 if(!Number.isSafeInteger(n)||n<0)throw new RangeError('UNSAFE_AMOUNT')
 return n
}
export function threshold(base:number,scale:number){
 return safe(Math.round(safe(base)*scale))
}
export function realmGap(bases:readonly number[],rank:number,scale:number){
 const t=bases.map(b=>threshold(b,scale))
 if(t.length!==39 || !Number.isInteger(rank)||rank<1||rank>39 || t.some((n,i)=>i>0&&n<=t[i-1]!))throw new RangeError('INVALID_REALMS')
 const floorQi=t[rank-1]!, nextQi=t[rank]??null
 return {floorQi,nextQi,gap:nextQi===null?null:nextQi-floorQi}
}
export function portion(gap:number,bp:number,floor:number){
 return Math.max(safe(floor),safe(Number((BigInt(safe(gap))*BigInt(safe(bp))+5000n)/10000n)))
}
export const scaledEssence=(base:number,levels:readonly number[])=>Math.round(safe(base)*(30+levels.slice(0,6).reduce((sum,l)=>sum+Math.min(5,Math.max(0,Math.trunc(l))),0))/30)
export const discountedCost=(cost:number,bp:number)=>Math.max(1,Math.ceil(safe(cost)*(10000-safe(bp))/10000))
export interface Reservation {reserved_bp:number;reserved_qi:number}
export function weeklyReservation(effects:readonly GameEffect[],gap:number|null,scale:number,used:Reservation={reserved_bp:0,reserved_qi:0}){
 let bp=0,qi=0,doses=0
 for(const e of effects){
 if(e.kind==='grant_qi_fixed'){
  doses++
  qi+=e.amount
  bp+=gap?Math.ceil(10000*e.amount/gap):0
 }else if('cap_bp' in e||e.kind==='arm_bottleneck_discount'||e.kind==='grant_qi_realm_gap_pct'){
  const charges='charges' in e?e.charges:1
  const rate='cap_bp' in e?e.cap_bp:e.bp
  doses+=charges
  bp+=charges*rate
  if(gap)qi+=portion(gap,rate,e.floor)*charges
 }
 }
 const ceiling=Math.round(1250*scale)
 const soleDose=!!gap&&doses===1&&bp===2500&&qi>ceiling&&qi<=portion(gap,2500,60)&&!used.reserved_bp&&!used.reserved_qi&&effects.some(e=>e.kind==='grant_qi_realm_gap_pct'&&e.bp===2500)
 // Weekly shop Qi cap (WEEKLY_QI_LIMIT) removed in migration 0013; only rank 39 (gap=null) disables Qi grants.
 return {reserved_bp:bp,reserved_qi:safe(qi),soleDose,eligible:!doses||!!gap}
}

