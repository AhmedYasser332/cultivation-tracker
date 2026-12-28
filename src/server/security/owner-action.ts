import {normalizeWard} from '@/domain/shop/effects'
import {jsonNoStore,requireIdempotencyKey,requireOwnerMutation,requireOwnerSession} from './auth'
import {rateLimit,type RateGroup} from './rate-limit'
type Handler=(body:unknown,key:string)=>Promise<{status:number;body:unknown}>
export async function ownerAction(req:Request,group:RateGroup,handle:Handler,bodyMode:'json'|'empty'|'settings'='json'){
 const csrf=requireOwnerMutation(req)
 if(csrf)return csrf
 const auth=await requireOwnerSession(req)
 if(!auth.ok)return auth.response
 const limited=rateLimit(req,auth.tokenHash,group)
 if(limited)return limited
 const idem=bodyMode==='settings'?{ok:true as const,key:''}:requireIdempotencyKey(req)
 if(!idem.ok)return idem.response
 const invalid=()=>jsonNoStore({error:'VALIDATION_ERROR'},400)
 if(new URL(req.url).search)return invalid()
 let body:unknown={}
 try{
  const max=group==='backup'?33554432:bodyMode==='settings'?524288:32768
  const reader=req.body?.getReader()
  const chunks:Uint8Array[]=[]
  let length=0
  while(reader){
   const next=await reader.read()
   if(next.done)break
   length+=next.value.byteLength
   if(length>max){await reader.cancel();return jsonNoStore({error:'TOO_LARGE'},413)}
   chunks.push(next.value)
  }
  if(length||bodyMode!=='empty'){
   if(req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()!=='application/json')return invalid()
   body=normalizeWard(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))),'in')
   if(bodyMode==='empty'&&JSON.stringify(body)!=='{}')return invalid()
  }
 }catch{return invalid()}
 try{
  const res=await handle(body,idem.key)
  if(res.status>=400){
   const code=(res.body as {error?:string})?.error
   return jsonNoStore({error:code&&/^[A-Z0-9_]+$/.test(code)?code:'VALIDATION_ERROR'},res.status)
  }
  return jsonNoStore(normalizeWard(res.body,'out'),res.status)
 }catch{return jsonNoStore({error:'UNAVAILABLE'},503)}
}
