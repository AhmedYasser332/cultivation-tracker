import { formatNumber } from '@/domain/i18n/ar';
import type { ActiveShopEffect, GameEffect, ShopCurrency } from '@/domain/shop/model';

export const CURRENCY_META: Record<
  ShopCurrency,
  { labelAr: string; shortAr: string; colorVar: string; washVar: string; borderVar: string }
> = {
  stones: {
    labelAr: 'أحجار روحية',
    shortAr: 'حجر',
    colorVar: 'var(--gold)',
    washVar: 'var(--gold-wash)',
    borderVar: 'var(--gold-border)',
  },
  sect_contribution: {
    labelAr: 'مساهمة الطائفة',
    shortAr: 'مساهمة',
    colorVar: 'var(--jade)',
    washVar: 'var(--jade-wash)',
    borderVar: 'var(--jade-border)',
  },
  world_essence: {
    labelAr: 'جوهر العالم',
    shortAr: 'جوهر',
    colorVar: 'var(--sky-accent)',
    washVar: 'var(--jade-wash)',
    borderVar: 'var(--jade-border)',
  },
};

export const AURA_META: Record<
  'jade' | 'ember' | 'rain' | 'filament' | 'lotus',
  { titleAr: string; descAr: string; hex: string }
> = {
  jade: { titleAr: 'وشاح اليشم', descAr: 'تيارات يشمية هادئة تحيط بالصاقل.', hex: '#2dd4bf' },
  ember: { titleAr: 'شفق الجمر', descAr: 'أقواس جمر دافئة تتوهج مع كل نبضة تشي.', hex: '#f97316' },
  rain: { titleAr: 'مطر الفضة', descAr: 'هطول فضي ناعم يصفّي سماء العالم الداخلي.', hex: '#cbd5e1' },
  filament: { titleAr: 'خيوط الأفق', descAr: 'خيوط قانونية مضيئة تمتد عبر الأفق.', hex: '#facc15' },
  lotus: { titleAr: 'ضياء اللوتس', descAr: 'تموجات ضياء اللوتس المنعكسة على البحيرة.', hex: '#38bdf8' },
};

export const NON_STONE_ALLOWED_KINDS = new Set<GameEffect['kind']>([
  'unlock_dao_title',
  'unlock_3d_aura',
  'boost_density_today',
  'arm_landmark_discount',
  'arm_foundation_discount',
]);

export const REASON_LABELS_AR: Record<string, string> = {
  COOLDOWN: 'العنصر في فترة التهدئة حالياً',
  LIMIT_REACHED: 'بلغت الحد اليومي أو الأسبوعي لهذا العنصر',
  DISABLED: 'العنصر أو الخزانة معطّلة حالياً',
  CONTRIBUTION_REQUIRED: 'تحتاج مساهمة طائفة تراكمية أعلى لفتحه',
  RECONCILIATION_DEBT: 'مشتريات الأحجار متوقفة أثناء الدين — المساهمة والجوهر متاحان',
  INSUFFICIENT_FUNDS: 'الرصيد الحالي غير كافٍ للشراء',
  MAX_REALM_REACHED: 'بلغت المرتبة القصوى (#39)',
  ZERO_BENEFIT: 'لا توجد منفعة حالية لتطبيق هذا العنصر',
  NO_STRAIN: 'لا يوجد إجهاد نشط في قلب الداو حالياً',
  BANK_FULL: 'رصيد بطاقات السماح ممتلئ بالفعل',
  EXEMPT_DAY: 'اليوم معفي تلقائياً (يوم راحة أو إجازة نشطة)',
  RANK_LOCKED: 'يتطلب بلوغ رتبة صقل أعلى (الرتبة 7 فأعلى)',
  ALREADY_MET: 'تحقّق هدف الساعات الأسبوعي بالفعل',
  WINDOW_CLOSED: 'انتهت نافذة الفجر لهذا اليوم (قبل 08:00 صباحاً)',
  GRACE_NOT_INCREASED: 'سماح الاستراحة اليومي يساوي أو يفوق هذه المدة بالفعل',
  ALREADY_HELD: 'لديك أثر نشط من نفس العائلة لم يُستهلك بعد',
  ALREADY_OWNED: 'تم اقتناء هذا العنصر الدائم مسبقاً',
  WEEKLY_QI_LIMIT: 'تجاوز السقف الأسبوعي الآمن لتشي المتجر',
  NOT_STORABLE: 'هذا العنصر يُطبّق مباشرة ولا يُخزّن في المخزن',
  INVENTORY_STACK_FULL: 'بلغت الحد الأقصى لتخزين هذا العنصر في المخزن (10 نسخ)',
  INVENTORY_FULL: 'المخزن ممتلئ حالياً (الحد الأقصى 100 عنصر)',
  ALREADY_USED: 'تم استخدام هذا العنصر من المخزن مسبقاً',
  INVENTORY_NOT_FOUND: 'لم يُعثر على هذا العنصر في المخزن — أعد التحديث',
  INVALID_MODE: 'وضع التسليم غير صالح',
};

export function translateShopReason(code: string): string {
  return REASON_LABELS_AR[code] ?? code;
}

export const EFFECT_KIND_OPTIONS: ReadonlyArray<{
  kind: GameEffect['kind'];
  labelAr: string;
  stonesOnly: boolean;
}> = [
  { kind: 'grant_qi_realm_gap_pct', labelAr: 'تشي فوري (% من فجوة المرتبة)', stonesOnly: true },
  { kind: 'grant_qi_fixed', labelAr: 'تشي فوري ثابت', stonesOnly: true },
  { kind: 'arm_session_qi_multiplier', labelAr: 'مضاعف تشي للخلوة القادمة', stonesOnly: true },
  { kind: 'arm_timed_qi_boost', labelAr: 'تعزيز تشي مؤقت لساعات', stonesOnly: true },
  { kind: 'arm_bottleneck_discount', labelAr: 'حبة كسر عنق الزجاجة للاختراق', stonesOnly: true },
  { kind: 'arm_qadaa', labelAr: 'تعزيز قضاء محاسبة القادم', stonesOnly: true },
  { kind: 'boost_dao_heart_today', labelAr: 'رفع قلب الداو اليوم', stonesOnly: true },
  { kind: 'grant_tribulation_leave', labelAr: 'إعفاء من محنة اليوم', stonesOnly: true },
  { kind: 'arm_tribulation_ward', labelAr: 'درع تخفيف المحنة القادمة', stonesOnly: true },
  { kind: 'grant_grace_day_pass', labelAr: 'إضافة بطاقة يوم تنفّس', stonesOnly: true },
  { kind: 'heal_heart_strain', labelAr: 'تخفيف أثر القلب', stonesOnly: true },
  { kind: 'extend_micro_break_today', labelAr: 'تمديد سماح الاستراحة اليوم', stonesOnly: true },
  { kind: 'grant_world_essence_scaled', labelAr: 'جوهر عالم متصاعد مع المعالم', stonesOnly: true },
  { kind: 'grant_world_essence_fixed', labelAr: 'جوهر عالم ثابت', stonesOnly: true },
  { kind: 'grant_sect_contribution', labelAr: 'مساهمة طائفة فورية', stonesOnly: true },
  { kind: 'boost_density_today', labelAr: 'زيادة كثافة العالم الداخلي اليوم', stonesOnly: false },
  { kind: 'arm_landmark_discount', labelAr: 'خصم ترقية معلم قادم', stonesOnly: false },
  { kind: 'arm_foundation_discount', labelAr: 'خصم إعادة صقل الأساس القادم', stonesOnly: false },
  { kind: 'grant_extra_daily_mission', labelAr: 'فتح مهمة طائفة إضافية اليوم', stonesOnly: true },
  { kind: 'arm_sect_double_contribution', labelAr: 'مضاعفة مساهمة المهمة القادمة', stonesOnly: true },
  { kind: 'accelerate_weekly', labelAr: 'تخفيض شرط الساعات الأسبوعية', stonesOnly: true },
  { kind: 'arm_debt_surcharge_waiver', labelAr: 'إعفاء زيادة الاستدانة للفصل القادم', stonesOnly: true },
  { kind: 'arm_emergency_relief', labelAr: 'قسيمة سداد طارئ عند جلسة ثقيلة', stonesOnly: true },
  { kind: 'unlock_3d_aura', labelAr: 'فتح هالة ثلاثية الأبعاد', stonesOnly: false },
  { kind: 'unlock_dao_title', labelAr: 'فتح تخصيص لقب الداو', stonesOnly: false },
  { kind: 'grant_chapter_credits', labelAr: 'أرصدة فصول الرواية', stonesOnly: true },
];

export function createDefaultEffect(kind: GameEffect['kind']): GameEffect {
  switch (kind) {
    case 'grant_qi_fixed': return { kind, amount: 50 };
    case 'grant_qi_realm_gap_pct': return { kind, bp: 800, floor: 20 };
    case 'grant_world_essence_fixed': return { kind, amount: 50 };
    case 'grant_world_essence_scaled': return { kind, base: 60 };
    case 'grant_sect_contribution': return { kind, amount: 40 };
    case 'boost_dao_heart_today': return { kind, points: 8, clear: true };
    case 'arm_session_qi_multiplier': return { kind, mult_milli: 1300, charges: 1, window: 'any', cap_bp: 600, floor: 25 };
    case 'arm_timed_qi_boost': return { kind, bp: 2000, hours: 3, cap_bp: 700, floor: 30 };
    case 'grant_tribulation_leave': return { kind };
    case 'arm_tribulation_ward': return { kind, bp: 5000 };
    case 'grant_grace_day_pass': return { kind };
    case 'extend_micro_break_today': return { kind, minutes: 15 };
    case 'heal_heart_strain': return { kind, points: 25 };
    case 'arm_bottleneck_discount': return { kind, bp: 1000, floor: 30, heart: 10 };
    case 'arm_debt_surcharge_waiver': return { kind };
    case 'arm_foundation_discount': return { kind, bp: 2000 };
    case 'arm_sect_double_contribution': return { kind };
    case 'grant_extra_daily_mission': return { kind };
    case 'unlock_3d_aura': return { kind, code: 'jade' };
    case 'unlock_dao_title': return { kind };
    case 'grant_chapter_credits': return { kind, count: 1 };
    case 'arm_emergency_relief': return { kind, amount: 20 };
    case 'arm_qadaa': return { kind, bp: 1500, cap_bp: 300, floor: 10 };
    case 'boost_density_today': return { kind, bp: 1500 };
    case 'arm_landmark_discount': return { kind, bp: 2000 };
    case 'accelerate_weekly': return { kind, minutes: 60 };
  }
}

function ltr(token: string): string {
  return `\u2066${token}\u2069`;
}

export function formatPct(bp: number): string {
  const pct = bp / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

export function describeEffectAr(effect: GameEffect, resolvedAmount?: number): string {
  const amt = typeof resolvedAmount === 'number' && resolvedAmount > 0 ? resolvedAmount : null;
  switch (effect.kind) {
    case 'grant_qi_fixed':
      return `${ltr(`+${formatNumber(effect.amount)} Qi`)} فوري`;
    case 'grant_qi_realm_gap_pct':
      return amt
        ? `${ltr(`+${formatNumber(amt)} Qi`)} فوري (${ltr(formatPct(effect.bp))} من الفجوة)`
        : `${ltr(formatPct(effect.bp))} من فجوة المرتبة (حد أدنى ${ltr(`${effect.floor} Qi`)})`;
    case 'grant_world_essence_fixed':
      return `${ltr(`+${formatNumber(effect.amount)}`)} جوهر عالم`;
    case 'grant_world_essence_scaled':
      return amt
        ? `${ltr(`+${formatNumber(amt)}`)} جوهر عالم (أساس ${ltr(String(effect.base))})`
        : `${ltr(`+${effect.base}`)} جوهر متصاعد مع المعالم`;
    case 'grant_sect_contribution':
      return `${ltr(`+${formatNumber(effect.amount)}`)} مساهمة طائفة`;
    case 'boost_dao_heart_today':
      return `${ltr(`+${effect.points}`)} لقلب الداو اليوم${effect.clear ? ' ومحو شائبة التقصير' : ''}`;
    case 'arm_session_qi_multiplier': {
      const x = (effect.mult_milli / 1000).toFixed(2);
      const win = effect.window === 'dawn' ? ` (خلوة الفجر ${ltr('04:00–08:00')})` : '';
      const cap = amt ? `سقف ${ltr(`+${formatNumber(amt)} Qi`)}` : `سقف ${ltr(formatPct(effect.cap_bp))}`;
      return `${ltr(`×${x}`)} للخلوة${effect.charges > 1 ? ` ${ltr(`×${effect.charges}`)}` : ''}${win} · ${cap}`;
    }
    case 'arm_timed_qi_boost':
      return `${ltr(`+${formatPct(effect.bp)}`)} تشي لمدة ${ltr(`${effect.hours}س`)} · ${amt ? `سقف ${ltr(`+${formatNumber(amt)} Qi`)}` : `سقف ${ltr(formatPct(effect.cap_bp))}`}`;
    case 'grant_tribulation_leave':
      return 'إعفاء كامل من محنة التقصير لهذا اليوم';
    case 'arm_tribulation_ward':
      return `تخفيض أول محنة قادمة بنسبة ${ltr(formatPct(effect.bp))}`;
    case 'grant_grace_day_pass':
      return `${ltr('+1')} بطاقة يوم تنفّس إلى البنك الأسبوعي`;
    case 'extend_micro_break_today':
      return `تمديد سماح الاستراحة اليوم إلى ${ltr(String(effect.minutes))} دقيقة`;
    case 'heal_heart_strain':
      return `تخفيف أثر القلب حتى ${ltr(String(effect.points))} نقطة`;
    case 'arm_bottleneck_discount':
      return `${amt ? ltr(`+${formatNumber(amt)} Qi`) : ltr(formatPct(effect.bp))} عند الاختراق وخفض شرط القلب بـ ${ltr(String(effect.heart))}`;
    case 'arm_debt_surcharge_waiver':
      return 'إعفاء زيادة الاستدانة للفصل المقترض القادم';
    case 'arm_foundation_discount':
      return `خصم ${ltr(formatPct(effect.bp))} على إعادة صقل الأساس القادمة`;
    case 'arm_sect_double_contribution':
      return `مضاعفة المساهمة الأساسية لمهمة الطائفة القادمة ${ltr('×2')}`;
    case 'grant_extra_daily_mission':
      return 'تفعيل مهمة الطائفة الإضافية اليوم (45د)';
    case 'unlock_3d_aura':
      return `فتح هالة ثلاثية الأبعاد: ${AURA_META[effect.code].titleAr}`;
    case 'unlock_dao_title':
      return 'فتح دائم لتخصيص لقب الداو';
    case 'grant_chapter_credits':
      return `${ltr(`+${effect.count}`)} رصيد فصل للرواية`;
    case 'arm_emergency_relief':
      return `سداد حتى ${ltr(String(effect.amount))} حجر من الدين بعد جلسة ثقيلة (${ltr('60')} دقيقة فأكثر)`;
    case 'arm_qadaa':
      return `${ltr(`+${formatPct(effect.bp)}`)} تشي لأول قضاء محاسبة خلال ${ltr('24')}س · ${amt ? `سقف ${ltr(`+${formatNumber(amt)} Qi`)}` : `سقف ${ltr(formatPct(effect.cap_bp))}`}`;
    case 'boost_density_today':
      return `${ltr(`+${formatPct(effect.bp)}`)} لكثافة كائنات العالم الداخلي اليوم`;
    case 'arm_landmark_discount':
      return `خصم ${ltr(formatPct(effect.bp))} على ترقية المعلم القادمة`;
    case 'accelerate_weekly':
      return `تخفيض هدف الساعات الأسبوعية بـ ${ltr(String(effect.minutes))} دقيقة هذا الأسبوع`;
  }
}

export function formatShortDueAt(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toLocaleString('ar-EG-u-nu-latn', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRemainingCountdownAr(endsAtIso: string | null, nowMs: number): string | null {
  if (!endsAtIso) return null;
  const endMs = Date.parse(endsAtIso);
  if (!Number.isFinite(endMs)) return null;
  const sec = Math.max(0, Math.floor((endMs - nowMs) / 1000));
  if (sec <= 0) return 'انتهى';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    const remH = hrs % 24;
    return remH > 0 ? `${days} يوم و ${remH}س` : `${days} يوم`;
  }
  if (hrs > 0) return `${hrs}س ${mins}د`;
  if (mins > 0) return `${mins} دقيقة`;
  return `${sec} ثانية`;
}

export function describeActiveShopEffectAr(eff: ActiveShopEffect): string {
  const spec = eff.spec ?? {};
  const cap = typeof spec.cap === 'number' ? spec.cap : Number(spec.cap ?? 0);
  switch (eff.kind) {
    case 'arm_session_qi_multiplier': {
      const x = (Number(spec.mult_milli ?? 1250) / 1000).toFixed(2);
      const win = spec.window === 'dawn' ? ` (الفجر ${ltr('04:00–08:00')})` : '';
      return `مضاعف ${ltr(`×${x}`)} للخلوة${win}${cap > 0 ? ` · سقف ${ltr(`+${formatNumber(cap)} Qi`)}` : ''}`;
    }
    case 'arm_timed_qi_boost': {
      const bp = Number(spec.bp ?? 0);
      const rem = eff.remainingQi ?? cap;
      return `${ltr(`+${formatPct(bp)}`)} تشي للخلوات · متبقٍ ${ltr(`${formatNumber(Math.max(0, rem))} Qi`)}${cap > 0 ? ` من ${ltr(formatNumber(cap))}` : ''}`;
    }
    case 'extend_micro_break_today':
      return `سماح الاستراحة اليوم ممتد إلى ${ltr(`${Number(spec.minutes ?? 15)}`)} دقيقة`;
    case 'boost_dao_heart_today':
      return `${ltr(`+${Number(spec.points ?? 0)}`)} لقلب الداو اليوم${spec.clear ? ' مع محو الشائبة' : ''}`;
    case 'grant_tribulation_leave':
      return 'إعفاء كامل من محنة التقصير اليوم';
    case 'arm_tribulation_ward':
      return `درع يخفض أول محنة قادمة بنسبة ${ltr(formatPct(Number(spec.bp ?? 5000)))}`;
    case 'arm_bottleneck_discount':
      return `${cap > 0 ? `${ltr(`+${formatNumber(cap)} Qi`)} للاختراق` : 'دعم الاختراق'} وخفض شرط القلب بـ ${ltr(String(Number(spec.heart ?? 0)))}`;
    case 'arm_debt_surcharge_waiver':
      return 'إعفاء زيادة الاستدانة للفصل المقترض القادم';
    case 'arm_emergency_relief':
      return `سداد حتى ${ltr(String(Number(spec.amount ?? 20)))} حجر بعد جلسة ثقيلة (${ltr('60')} دقيقة فأكثر)`;
    case 'arm_foundation_discount':
      return `خصم ${ltr(formatPct(Number(spec.bp ?? 0)))} على إعادة صقل الأساس القادمة`;
    case 'arm_landmark_discount':
      return `خصم ${ltr(formatPct(Number(spec.bp ?? 0)))} على ترقية المعلم القادمة`;
    case 'arm_sect_double_contribution':
      return `مضاعفة المساهمة الأساسية لمهمة الطائفة القادمة ${ltr('×2')}`;
    case 'grant_extra_daily_mission':
      return 'مهمة الطائفة الإضافية (45د) متاحة اليوم';
    case 'accelerate_weekly':
      return `تخفيض هدف الساعات الأسبوعية بـ ${ltr(String(Number(spec.minutes ?? 60)))} دقيقة`;
    case 'arm_qadaa':
      return `${ltr(`+${formatPct(Number(spec.bp ?? 0))}`)} تشي لأول قضاء محاسبة${cap > 0 ? ` · سقف ${ltr(`+${formatNumber(cap)} Qi`)}` : ''}`;
    case 'boost_density_today':
      return `${ltr(`+${formatPct(Number(spec.bp ?? 0))}`)} لكثافة كائنات العالم الداخلي اليوم`;
    default:
      return eff.title;
  }
}
