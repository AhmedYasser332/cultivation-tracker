import {purchaseBundle} from '@/server/services/shop-service'
import {ownerAction} from '@/server/security/owner-action'
export const POST=(req:Request)=>ownerAction(req,'shop',(rawBody,idemKey)=>purchaseBundle({rawBody,idemKey,route:'/api/shop/purchase'}),'json')
