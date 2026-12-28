import {ownerAction} from '@/server/security/owner-action'
import {redeemCustomReward} from '@/server/services/shop-service'
export async function POST(req:Request,ctx:{params:Promise<{itemId:string}>}){
 const {itemId}=await ctx.params
 return ownerAction(req,'shop',(_,idemKey)=>redeemCustomReward({itemId,idemKey,route:`/api/shop/custom/${itemId}/redeem`}),'empty')
}
