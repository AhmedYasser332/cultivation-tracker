import {saveSettingsWithCoolingOff} from '@/server/services/settings-service'
import {ownerAction} from '@/server/security/owner-action'
export const PUT=(req:Request)=>ownerAction(req,'composer',body=>saveSettingsWithCoolingOff(body),'settings')
