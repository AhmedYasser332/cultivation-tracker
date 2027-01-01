import {callRpc, type RpcStatusBody} from './caller'
import type {Edit} from '@/domain/shop/model'
export const shopRpc={
  shopSnapshot:()=>callRpc<RpcStatusBody>('rpc_shop_snapshot'),
  wave3PublicState:()=>callRpc<RpcStatusBody>('rpc_wave3_public_state'),
  shopEdit:(command:Edit,key:string,hash:string)=>callRpc<RpcStatusBody>('rpc_shop_edit',{p_command:command,p_idem_key:key,p_params_hash:hash}),
  shopBuy:(id:string,rev:number,quote:string,key:string,hash:string,mode:'store'|'use'='use')=>callRpc<RpcStatusBody>('rpc_shop_buy_v2',{p_item_id:id,p_expected_rev:rev,p_quote:quote,p_mode:mode,p_idem_key:key,p_params_hash:hash}),
  shopUse:(inventoryId:string,key:string,hash:string)=>callRpc<RpcStatusBody>('rpc_shop_use',{p_inventory_id:inventoryId,p_idem_key:key,p_params_hash:hash}),
  shopEquip:(aura:string|null,key:string,hash:string)=>callRpc<RpcStatusBody>('rpc_shop_equip',{p_aura:aura,p_idem_key:key,p_params_hash:hash}),
  buyPavilionItem: (params: {
    itemId: string;
    title: string;
    effectiveDate: string;
    periodWeek: string;
    defaultCost: number;
    minContribution: number;
    dailyLimit: number | null;
    weeklyLimit: number | null;
    maxHeld: number | null;
    sameDayUnique: boolean;
    oneTimeUnlock: boolean;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_buy_pavilion_item', {
      p_item_id: params.itemId,
      p_title: params.title,
      p_effective_date: params.effectiveDate,
      p_period_week: params.periodWeek,
      p_default_cost: params.defaultCost,
      p_min_contribution: params.minContribution,
      p_daily_limit: params.dailyLimit,
      p_weekly_limit: params.weeklyLimit,
      p_max_held: params.maxHeld,
      p_same_day_unique: params.sameDayUnique,
      p_one_time_unlock: params.oneTimeUnlock,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  buyBundle: (params: {
    bundleId: 'pack_1' | 'pack_5' | 'pack_10';
    effectiveDate: string;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_buy_bundle', {
      p_bundle_id: params.bundleId,
      p_effective_date: params.effectiveDate,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  unlockChapter: (params: {
    agreement: import('@/domain/validation').ChapterAgreement | null;
    novelSlug: string;
    chapterId: number;
    effectiveDate: string;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_unlock_chapter', {
      p_expected_payment_method: params.agreement?.expectedPaymentMethod ?? null,
      p_max_stone_charge: params.agreement?.maxStoneCharge ?? null,
      p_allow_debt: params.agreement?.allowDebt ?? false,
      p_novel_slug: params.novelSlug,
      p_chapter_id: params.chapterId,
      p_effective_date: params.effectiveDate,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  redeemCustomReward: (params: {
    itemId: string;
    effectiveDate: string;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_redeem_custom_reward', {
      p_item_id: params.itemId,
      p_effective_date: params.effectiveDate,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  setDaoTitle: (title: string | null) =>
    callRpc<RpcStatusBody>('rpc_set_dao_title', { p_title: title }),

};
