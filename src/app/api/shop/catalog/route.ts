import {shopCatalog,editCatalog} from '@/server/services/shop-catalog-service'
import {jsonNoStore,requireOwnerSession} from '@/server/security/auth'
import {rateLimit} from '@/server/security/rate-limit'
import {ownerAction} from '@/server/security/owner-action'
export async function GET(req:Request){
 const auth=await requireOwnerSession(req)
 if(!auth.ok)return auth.response
 const limit=rateLimit(req,auth.tokenHash,'reads')
 if(limit)return limit
 if(new URL(req.url).search)return jsonNoStore({error:'VALIDATION_ERROR'},400)
 try{return jsonNoStore(await shopCatalog())}catch{return jsonNoStore({error:'UNAVAILABLE'},503)}
}
export const POST=(req:Request)=>ownerAction(req,'composer',editCatalog)
