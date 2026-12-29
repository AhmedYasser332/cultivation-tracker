import {useInventoryItem} from '@/server/services/shop-settlement-service'
import {ownerAction} from '@/server/security/owner-action'
export const POST=(req:Request)=>ownerAction(req,'shop',useInventoryItem,'json')
