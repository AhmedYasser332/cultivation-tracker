import {buyPavilionItem} from '@/server/services/pavilion-service'
import {ownerAction} from '@/server/security/owner-action'
export const POST=(req:Request)=>ownerAction(req,'shop',(rawBody,idemKey)=>buyPavilionItem({rawBody,idemKey,route:'/api/shop/pavilion/buy'}),'json')
