import {jsonNoStore, resolveClientIp} from './auth'
import {sha256Hex} from './crypto'
const rates={reads:120,shop:40,composer:15,open:5,vaultRead:60,vaultWrite:30,backup:2}
export type RateGroup=keyof typeof rates
type Bucket={tokens:number;at:number}
const shared=globalThis as typeof globalThis & {cultivationBuckets?:Map<string,Bucket>}
const buckets=shared.cultivationBuckets??=new Map<string,Bucket>()
const maxEntries=8192
export function consumeBudget(group:RateGroup,ip:string,session:string,now=performance.now()){
 const capacity=rates[group]
 const keys=[group+':ip:'+sha256Hex(ip),group+':session:'+sha256Hex(session)]
 for(const [key,b] of buckets){
  if(now-b.at<120000)break
  buckets.delete(key)
 }
 if(buckets.size+keys.filter(k=>!buckets.has(k)).length>maxEntries)return 60
 const available=keys.map(k=>{
  const b=buckets.get(k)
  return b?Math.min(capacity,b.tokens+Math.max(0,now-b.at)*capacity/60000):capacity
 })
 const wait=Math.max(0,Math.ceil((1-Math.min(...available))*60/capacity))
 if(!wait)keys.forEach((key,i)=>{buckets.delete(key);buckets.set(key,{tokens:available[i]!-1,at:now})})
 return wait
}
export function rateLimit(req:Request,session:string,group:RateGroup){
 const retryAfterSeconds=consumeBudget(group,resolveClientIp(req)??'unknown',session)
 if(retryAfterSeconds)return jsonNoStore({error:'RATE_LIMITED',retryAfterSeconds},429,{'Retry-After':String(retryAfterSeconds)})
 return null
}
