import {ownerAction} from '@/server/security/owner-action'
import {archiveCustomReward,updateCustomReward} from '@/server/services/shop-service'
type Context={params:Promise<{itemId:string}>}
export async function PATCH(req:Request,ctx:Context){
 const {itemId}=await ctx.params
 return ownerAction(req,'composer',(body,key)=>updateCustomReward(itemId,body,key))
}
export async function DELETE(req:Request,ctx:Context){
 const {itemId}=await ctx.params
 return ownerAction(req,'composer',(_,key)=>archiveCustomReward(itemId,key),'empty')
}
