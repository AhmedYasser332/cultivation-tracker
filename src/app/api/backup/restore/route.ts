import {restoreEmptyWorkspaceBackup} from '@/server/services/backup-service'
import {ownerAction} from '@/server/security/owner-action'
export const POST=(req:Request)=>ownerAction(req,'backup',restoreEmptyWorkspaceBackup,'json')
