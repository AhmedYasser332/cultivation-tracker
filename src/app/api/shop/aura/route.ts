import {equipAura} from '@/server/services/shop-settlement-service'
import {ownerAction} from '@/server/security/owner-action'
export const PATCH=(req:Request)=>ownerAction(req,'shop',equipAura,'json')
