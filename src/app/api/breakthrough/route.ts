import {attemptBreakthrough} from '@/server/services/breakthrough-service'
import {ownerAction} from '@/server/security/owner-action'
export const POST=(req:Request)=>ownerAction(req,'shop',attemptBreakthrough,'json')
