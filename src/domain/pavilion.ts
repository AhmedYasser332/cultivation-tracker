import { DEFAULT_ACTIVE_EFFECTS, DEFAULT_PAVILION_CONFIG } from './defaults';
import { SECT_RANKS, getIsoWeekBounds, resolveSectRank } from './sect';
import type { ActiveEffectsState, PavilionCategory, PavilionConfig, PavilionItemId } from './types';

export interface PavilionItemDefinition {
  id: PavilionItemId;
  category: PavilionCategory;
  nameAr: string;
  nameEn: string;
  effectSummaryAr: string;
  defaultCostStones: number;
  minSectRank: number;
  minContribution: number;
  dailyLimit: number | null;
  weeklyLimit: number | null;
  maxHeld: number | null;
  oneTimeUnlock: boolean;
  sameDayUnique: boolean;
}

const rankMin = (rank: number) => SECT_RANKS.find((r) => r.rank === rank)?.min_contribution ?? 0;

export const PAVILION_CATALOG: readonly PavilionItemDefinition[] = [
  {
    id: 'qi_gathering_pill',
    category: 'pills',
    nameAr: 'حبة جمع التشي',
    nameEn: 'Qi Gathering Pill',
    effectSummaryAr: '+120 Qi فوري يُضاف لرصيد الصقل مباشرة.',
    defaultCostStones: 25,
    minSectRank: 1,
    minContribution: rankMin(1),
    dailyLimit: 2,
    weeklyLimit: null,
    maxHeld: null,
    oneTimeUnlock: false,
    sameDayUnique: false,
  },
  {
    id: 'meridian_elixir',
    category: 'pills',
    nameAr: 'إكسير صفاء الميريديان',
    nameEn: 'Meridian Elixir',
    effectSummaryAr: 'يضاعف تشي جلسة Toggl القادمة ×1.25 بحد أقصى +250 Qi للجلسة (للجلسات ≥ 15د المنتهية بعد الشراء).',
    defaultCostStones: 75,
    minSectRank: 1,
    minContribution: rankMin(1),
    dailyLimit: 1,
    weeklyLimit: null,
    maxHeld: 1,
    oneTimeUnlock: false,
    sameDayUnique: false,
  },
  {
    id: 'bottleneck_pill',
    category: 'pills',
    nameAr: 'حبة كسر العنق الزجاجي',
    nameEn: 'Bottleneck Pill',
    effectSummaryAr: 'تخفض شرط قلب الداو للاختراق القادم بـ 10 نقاط وتمنح +200 Qi عند الاختراق.',
    defaultCostStones: 60,
    minSectRank: 2,
    minContribution: rankMin(2),
    dailyLimit: null,
    weeklyLimit: 1,
    maxHeld: 1,
    oneTimeUnlock: false,
    sameDayUnique: false,
  },
  {
    id: 'heart_calming_incense',
    category: 'dao_protection',
    nameAr: 'بخور صفاء القلب',
    nameEn: 'Heart-Calming Incense',
    effectSummaryAr: 'يمسح شائبة التقصير فوراً ويضيف +8 نقاط لقلب الداو لبقية اليوم.',
    defaultCostStones: 20,
    minSectRank: 1,
    minContribution: rankMin(1),
    dailyLimit: 1,
    weeklyLimit: null,
    maxHeld: null,
    oneTimeUnlock: false,
    sameDayUnique: true,
  },
  {
    id: 'seclusion_leave_talisman',
    category: 'dao_protection',
    nameAr: 'تعويذة الإجازة المشروعة',
    nameEn: 'Seclusion Leave Talisman',
    effectSummaryAr: 'تعفيك من محنة التقصير لليوم بالكامل (تُفعّل قبل نهاية اليوم، لا تُطبّق بأثر رجعي).',
    defaultCostStones: 35,
    minSectRank: 1,
    minContribution: rankMin(1),
    dailyLimit: 1,
    weeklyLimit: 2,
    maxHeld: null,
    oneTimeUnlock: false,
    sameDayUnique: true,
  },
  {
    id: 'inner_demon_ward',
    category: 'dao_protection',
    nameAr: 'درع الشيطان الداخلي',
    nameEn: 'Inner Demon Ward',
    effectSummaryAr: 'يُخفّض أول عقوبة تقصير قادمة بنسبة 50% تلقائياً (يُستهلك عند التفعيل).',
    defaultCostStones: 20,
    minSectRank: 1,
    minContribution: rankMin(1),
    dailyLimit: null,
    weeklyLimit: null,
    maxHeld: 1,
    oneTimeUnlock: false,
    sameDayUnique: false,
  },
  {
    id: 'extended_sandglass',
    category: 'relics',
    nameAr: 'ساعة الرمل الممدودة',
    nameEn: 'Extended Sandglass',
    effectSummaryAr: 'توسّع سماح الاستراحة القصيرة إلى 15 دقيقة طوال اليوم (في الموقع والإضافة).',
    defaultCostStones: 25,
    minSectRank: 1,
    minContribution: rankMin(1),
    dailyLimit: 1,
    weeklyLimit: null,
    maxHeld: null,
    oneTimeUnlock: false,
    sameDayUnique: true,
  },
  {
    id: 'sect_bounty_scroll',
    category: 'relics',
    nameAr: 'لفيفة المهمة الإضافية',
    nameEn: 'Sect Bounty Scroll',
    effectSummaryAr: 'تفتح مهمة طائفة إضافية سريعة اليوم (45د → +40 جوهر، +35 مساهمة، +30 Qi).',
    defaultCostStones: 20,
    minSectRank: 1,
    minContribution: rankMin(1),
    dailyLimit: 1,
    weeklyLimit: null,
    maxHeld: null,
    oneTimeUnlock: false,
    sameDayUnique: true,
  },
  {
    id: 'world_essence_crystal',
    category: 'inner_world',
    nameAr: 'بلورة جوهر العالم',
    nameEn: 'World Essence Crystal',
    effectSummaryAr: 'تحويل باتجاه واحد: تمنح +60 جوهر عالم تجهيزاً لعالمك الداخلي.',
    defaultCostStones: 30,
    minSectRank: 1,
    minContribution: rankMin(1),
    dailyLimit: 3,
    weeklyLimit: null,
    maxHeld: null,
    oneTimeUnlock: false,
    sameDayUnique: false,
  },
  {
    id: 'dao_title_seal',
    category: 'inner_world',
    nameAr: 'ختم اللقب المخصص',
    nameEn: 'Dao Title Seal',
    effectSummaryAr: 'فتح دائم لتخصيص لقب صاقل يظهر بجانب اسمك في المحراب ومراسم الاختراق.',
    defaultCostStones: 80,
    minSectRank: 3,
    minContribution: rankMin(3),
    dailyLimit: null,
    weeklyLimit: null,
    maxHeld: null,
    oneTimeUnlock: true,
    sameDayUnique: false,
  },
] as const;

export const PRESET_DAO_TITLES: readonly string[] = [
  'حارس الجبل الهادئ',
  'صاحب الإرادة الفولاذية',
  'ناسك الساعات الطوال',
  'سيد المحراب الصامت',
  'سالك طريق التوازن',
] as const;

export function getPavilionItemById(id: PavilionItemId): PavilionItemDefinition {
  const found = PAVILION_CATALOG.find((i) => i.id === id);
  if (!found) throw new Error(`Unknown pavilion item: ${id}`);
  return found;
}

export function resolvePavilionItemConfig(
  item: PavilionItemDefinition,
  pavilionConfig: PavilionConfig | undefined
): { enabled: boolean; costStones: number } {
  const cfg = pavilionConfig ?? DEFAULT_PAVILION_CONFIG;
  if (!cfg.enabled) {
    return { enabled: false, costStones: item.defaultCostStones };
  }
  const override = cfg.items?.[item.id];
  return {
    enabled: override ? override.enabled : true,
    costStones: override ? Math.max(1, Math.round(override.cost_stones)) : item.defaultCostStones,
  };
}

export interface PavilionPurchaseLite {
  item_id: string;
  effective_date: string;
  period_week: string;
}

export interface PavilionItemStatus {
  item: PavilionItemDefinition;
  enabled: boolean;
  costStones: number;
  rankLocked: boolean;
  requiredRankNameAr: string;
  purchasedToday: number;
  purchasedThisWeek: number;
  isActiveOrHeld: boolean;
  canBuy: boolean;
  disabledReasonAr: string | null;
  warningAr: string | null;
}

export function normalizeActiveEffects(raw: Partial<ActiveEffectsState> | null | undefined): ActiveEffectsState {
  return {
    meridian_elixir_charges: Math.max(0, Number(raw?.meridian_elixir_charges ?? 0) || 0),
    meridian_elixir_armed_at: typeof raw?.meridian_elixir_armed_at === 'string' ? raw.meridian_elixir_armed_at : null,
    bottleneck_pill_active: Boolean(raw?.bottleneck_pill_active),
    inner_demon_ward_active: Boolean(raw?.inner_demon_ward_active),
    dao_title_unlocked: Boolean(raw?.dao_title_unlocked),
    equipped_dao_title: typeof raw?.equipped_dao_title === 'string' ? raw.equipped_dao_title : null,
  };
}

export function evaluatePavilionCatalog(params: {
  todayIso: string;
  pavilionConfig: PavilionConfig | undefined;
  sectContribution: number;
  stoneBalance: number;
  activeEffects: Partial<ActiveEffectsState> | null | undefined;
  recentPurchases: readonly PavilionPurchaseLite[];
  effectiveDaoHeartScore: number;
  activeTribulationDebuff: number;
}): PavilionItemStatus[] {
  const effects = normalizeActiveEffects(params.activeEffects ?? DEFAULT_ACTIVE_EFFECTS);
  const { weekKey } = getIsoWeekBounds(params.todayIso);
  const rankProgress = resolveSectRank(params.sectContribution);

  return PAVILION_CATALOG.map((item) => {
    const { enabled, costStones } = resolvePavilionItemConfig(item, params.pavilionConfig);
    const rankLocked = rankProgress.current.rank < item.minSectRank;
    const reqRank = SECT_RANKS.find((r) => r.rank === item.minSectRank)?.name_ar ?? 'تلميذ خارجي';

    const purchasedToday = params.recentPurchases.filter(
      (p) => p.item_id === item.id && p.effective_date === params.todayIso
    ).length;
    const purchasedThisWeek = params.recentPurchases.filter(
      (p) => p.item_id === item.id && p.period_week === weekKey
    ).length;

    let isActiveOrHeld = false;
    if (item.id === 'meridian_elixir') isActiveOrHeld = effects.meridian_elixir_charges >= 1;
    else if (item.id === 'bottleneck_pill') isActiveOrHeld = effects.bottleneck_pill_active;
    else if (item.id === 'inner_demon_ward') isActiveOrHeld = effects.inner_demon_ward_active;
    else if (item.id === 'dao_title_seal') isActiveOrHeld = effects.dao_title_unlocked;
    else if (item.sameDayUnique) isActiveOrHeld = purchasedToday > 0;

    let disabledReasonAr: string | null = null;
    if (!enabled) {
      disabledReasonAr = 'معطّل من الإعدادات';
    } else if (rankLocked) {
      disabledReasonAr = `يتطلب رتبة «${reqRank}»`;
    } else if (item.oneTimeUnlock && effects.dao_title_unlocked) {
      disabledReasonAr = 'مفتوح بالفعل';
    } else if (item.maxHeld !== null && isActiveOrHeld) {
      disabledReasonAr = 'مفعّل/مخزّن بالفعل';
    } else if (item.sameDayUnique && purchasedToday > 0) {
      disabledReasonAr = 'مفعّل اليوم بالفعل';
    } else if (item.dailyLimit !== null && purchasedToday >= item.dailyLimit) {
      disabledReasonAr = `وصلت للحد اليومي (${item.dailyLimit})`;
    } else if (item.weeklyLimit !== null && purchasedThisWeek >= item.weeklyLimit) {
      disabledReasonAr = `وصلت للحد الأسبوعي (${item.weeklyLimit})`;
    } else if (params.stoneBalance < 0) {
      disabledReasonAr = 'سدّد دَين المزامنة أولاً';
    } else if (params.stoneBalance < costStones) {
      disabledReasonAr = 'أحجارك الروحية غير كافية';
    }

    let warningAr: string | null = null;
    if (
      item.id === 'heart_calming_incense' &&
      !disabledReasonAr &&
      params.activeTribulationDebuff <= 0 &&
      params.effectiveDaoHeartScore >= 100
    ) {
      warningAr = 'قلب الداو لديك 100% بالفعل ولا توجد شائبة نشطة.';
    }

    return {
      item,
      enabled,
      costStones,
      rankLocked,
      requiredRankNameAr: reqRank,
      purchasedToday,
      purchasedThisWeek,
      isActiveOrHeld,
      canBuy: disabledReasonAr === null,
      disabledReasonAr,
      warningAr,
    };
  });
}
