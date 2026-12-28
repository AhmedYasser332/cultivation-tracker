import {claimSectMission} from '@/server/services/sect-service'
import {ownerAction} from '@/server/security/owner-action'
export const POST=(req:Request)=>ownerAction(req,'shop',claimSectMission,'json')
