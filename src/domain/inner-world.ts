import { CANONICAL_REALMS } from './realms-data';
import type {

  InnerWorldLandmarkId,
  InnerWorldLandmarksMap,
  InnerWorldUnitMode,
} from './types';

export const TOTAL_CELLS_STANDARD = 50e12; // 50 Trillion cells (plot.md §1)

export interface CosmicUnitDef {
  exp: number;
  name: string;
  desc: string;
}

export const COSMIC_UNITS: readonly CosmicUnitDef[] = [
  { exp: 3, name: 'ألف', desc: '10^3 — ألف' },
  { exp: 6, name: 'مليون', desc: '10^6 — مليون' },
  { exp: 9, name: 'مليار', desc: '10^9 — مليار' },
  { exp: 12, name: 'تريليون', desc: '10^12 — تريليون (معيار الـ 50 تريليون خلية)' },
  { exp: 15, name: 'مَجرّ', desc: '10^15 — ألف تريليون' },
  { exp: 18, name: 'سَديم', desc: '10^18 — ألف مَجرّ' },
  { exp: 21, name: 'فَلَك', desc: '10^21 — ألف سَديم' },
  { exp: 24, name: 'مَدار', desc: '10^24 — ألف فَلَك' },
  { exp: 27, name: 'قُبّة', desc: '10^27 — ألف مَدار' },
  { exp: 30, name: 'سَماء', desc: '10^30 — ألف قُبّة' },
  { exp: 33, name: 'نِطاق', desc: '10^33 — ألف سَماء' },
  { exp: 36, name: 'عَرش', desc: '10^36 — ألف نِطاق' },
  { exp: 39, name: 'داو', desc: '10^39 — ألف عَرش' },
  { exp: 42, name: 'أزَل', desc: '10^42 — ألف داو' },
  { exp: 45, name: 'سَرمَد', desc: '10^45 — ألف أزَل' },
  { exp: 48, name: 'مُطلَق', desc: '10^48 — ألف سَرمَد' },
] as const;

export const PIVOTAL_RANKS = new Set<number>([7, 13, 14, 17, 19, 20, 22, 23, 33, 39]);

export interface FledglingSpectrumDef {
  level: number;
  id: string;
  nameAr: string;
  hex: string;
  maxRank: number;
  ceilingLabelAr: string;
  horizonDescAr: string;
}

export const FLEDGLING_SPECTRUM: readonly FledglingSpectrumDef[] = [
  { level: 1, id: 'red', nameAr: 'أحمر', hex: '#D94343', maxRank: 25, ceilingLabelAr: 'الحقيقي (25)', horizonDescAr: 'اختراق سريع لكنه يغلق الطريق بعد مرتبة الحقيقي ما لم تُعد صقل الأساس.' },
  { level: 2, id: 'orange', nameAr: 'برتقالي', hex: '#E07A38', maxRank: 26, ceilingLabelAr: 'الروح (26)', horizonDescAr: 'مستوى أقوى كيان في الكون المركزي بالبداية؛ سقفه مرتبة الروح.' },
  { level: 3, id: 'yellow', nameAr: 'أصفر', hex: '#DDB945', maxRank: 27, ceilingLabelAr: 'الأرض (27)', horizonDescAr: 'كثافة متوسطة تفتح الطريق حتى مرساة الأرض.' },
  { level: 4, id: 'green', nameAr: 'أخضر', hex: '#38A86C', maxRank: 28, ceilingLabelAr: 'السماء (28)', horizonDescAr: 'اتزان عالٍ يتيح بلوغ القبة السماوية.' },
  { level: 5, id: 'blue', nameAr: 'أزرق', hex: '#3B8CD9', maxRank: 29, ceilingLabelAr: 'الإمبراطور (29)', horizonDescAr: 'طيف العباقرة المتقدمين؛ يفتح بوابة الإمبراطور.' },
  { level: 6, id: 'indigo', nameAr: 'نيلي', hex: '#4F5BD5', maxRank: 30, ceilingLabelAr: 'الطاغية (30)', horizonDescAr: 'ضغط طيفي فائق يمتد حتى مرتبة الطاغية.' },
  { level: 7, id: 'violet', nameAr: 'بنفسجي', hex: '#8A5AD8', maxRank: 31, ceilingLabelAr: 'السيادة (31)', horizonDescAr: 'قمة العباقرة المعتادة؛ يمتد حتى مرتبة السيادة.' },
  { level: 8, id: 'blood-red', nameAr: 'أحمر دموي', hex: '#C41E2A', maxRank: 39, ceilingLabelAr: 'مفتوح بالكامل (نصف خالد ← الخالد)', horizonDescAr: 'اللون الثامن الخاص المرتبط بقانون الالتهام والمرشح الروحي؛ يفتح آفاق الخلود بالكامل.' },
] as const;

export interface ImmortalPotentialDef {
  tier: number;
  labelAr: string;
  maxRank: number;
  ceilingLabelAr: string;
  noteAr: string;
}

export const IMMORTAL_POTENTIALS: readonly ImmortalPotentialDef[] = [
  { tier: 1, labelAr: 'إمكانية 1', maxRank: 33, ceilingLabelAr: 'خالد (33) فقط', noteAr: 'مستقبل محدود عند عتبة الخلود الأولى.' },
  { tier: 2, labelAr: 'إمكانية 2', maxRank: 33, ceilingLabelAr: 'خالد (33) فقط', noteAr: 'استقرار أفضل دون عبور للسماوي.' },
  { tier: 3, labelAr: 'إمكانية 3', maxRank: 33, ceilingLabelAr: 'خالد (33) فقط', noteAr: 'ذروة المراتب المحدودة.' },
  { tier: 4, labelAr: 'إمكانية 4', maxRank: 34, ceilingLabelAr: 'خالد سماوي (34)', noteAr: 'تفتح طريق الخالد السماوي.' },
  { tier: 5, labelAr: 'إمكانية 5', maxRank: 35, ceilingLabelAr: 'خالد ملكي (35)', noteAr: 'تفتح طريق الختم الملكي الخالد.' },
  { tier: 6, labelAr: 'إمكانية 6', maxRank: 36, ceilingLabelAr: 'خالد مونارك (36)', noteAr: 'تفتح طريق العرش القانوني.' },
  { tier: 7, labelAr: 'إمكانية 7', maxRank: 37, ceilingLabelAr: 'خالد إمبراطور (37)', noteAr: 'تفتح طريق منظومة الحكم الإمبراطورية.' },
  { tier: 8, labelAr: 'إمكانية 8', maxRank: 38, ceilingLabelAr: 'خالد سوبريم (38)', noteAr: 'قمة العباقرة الخالدين حتى السوبريم.' },
  { tier: 9, labelAr: 'إمكانية 9 (أسطورية)', maxRank: 39, ceilingLabelAr: 'مفتوح حتى OPM (39)', noteAr: 'الإمكانية الأسطورية الكاملة — الطريق مفتوح إلى One Perfect Man.' },
] as const;

export interface InnerWorldLandmarkDef {
  id: InnerWorldLandmarkId;
  nameAr: string;
  shortAr: string;
  path: 'qi' | 'body' | 'soul';
  maxLevel: number;
  unlockRank: number;
  costs: readonly [number, number, number, number, number];
  capacityMultPerLv: number;
  bonusPerLevelAr: string;
  effectDescAr: string;
}

export const INNER_WORLD_LANDMARKS: readonly InnerWorldLandmarkDef[] = [
  {
    id: 'sanctuary_gardens',
    nameAr: 'جنائن الاستضافة والإسكان',
    shortAr: 'جنائن الاستضافة',
    path: 'qi',
    maxLevel: 5,
    unlockRank: 7,
    costs: [40, 85, 140, 220, 340],
    capacityMultPerLv: 0.45,
    bonusPerLevelAr: '\u2066+45%\u2069 سعة أحياء · \u2066+2%\u2069 مساهمة طائفة',
    effectDescAr: 'توسع الأراضي الآمنة لاستضافة الأحياء وتكاثرها الطبيعي فترتفع مكافآت فيض الأحياء مباشرة.',
  },
  {
    id: 'spirit_vein_nexus',
    nameAr: 'عروق التشي وشجرة الروح',
    shortAr: 'عروق التشي',
    path: 'qi',
    maxLevel: 5,
    unlockRank: 1,
    costs: [45, 90, 150, 240, 360],
    capacityMultPerLv: 0.25,
    bonusPerLevelAr: '\u2066+25%\u2069 سعة أحياء · \u2066+0.5%\u2069 تشي',
    effectDescAr: 'تضبط كثافة الطاقة وتزيد نسبة الصاقلين المستضافين داخل العالم الداخلي.',
  },
  {
    id: 'astral_law_observatory',
    nameAr: 'مرصد الأفلاك والقوانين',
    shortAr: 'مرصد الأفلاك',
    path: 'qi',
    maxLevel: 5,
    unlockRank: 1,
    costs: [55, 110, 180, 280, 420],
    capacityMultPerLv: 0.2,
    bonusPerLevelAr: '\u2066+20%\u2069 سعة أحياء · \u2066+0.5%\u2069 أحجار',
    effectDescAr: 'يحاكي المدارات النجمية لاستقرار عدد أكبر من الكواكب المسكونة والمنظومات.',
  },
  {
    id: 'soul_anchor_pavilion',
    nameAr: 'مرساة الروح (الصندوق الساكن)',
    shortAr: 'مرساة الروح',
    path: 'soul',
    maxLevel: 5,
    unlockRank: 1,
    costs: [50, 100, 165, 250, 380],
    capacityMultPerLv: 0.15,
    bonusPerLevelAr: '\u2066+15%\u2069 تحمل استضافة · \u2066-3%\u2069 عقوبة محنة',
    effectDescAr: 'مرشح روحي يمتص ضغط الأعداد الهائلة من الأحياء ويخفف أثر محنة التقصير.',
  },
  {
    id: 'cellular_star_net',
    nameAr: 'شبكة النجوم الخلوية (50T)',
    shortAr: 'الشبكة الخلوية',
    path: 'body',
    maxLevel: 5,
    unlockRank: 13,
    costs: [75, 140, 230, 350, 500],
    capacityMultPerLv: 0.4,
    bonusPerLevelAr: '\u2066+40%\u2069 سعة خلوية · \u2066+4%\u2069 جوهر عالم',
    effectDescAr: 'تنسّق إيقاظ الخلايا الخمسين تريليون كأوعية فضاء مترابطة في الجسد.',
  },
  {
    id: 'law_equilibrium_dome',
    nameAr: 'قبة التوازن القانوني',
    shortAr: 'قبة التوازن',
    path: 'soul',
    maxLevel: 5,
    unlockRank: 9,
    costs: [65, 130, 210, 320, 460],
    capacityMultPerLv: 0.2,
    bonusPerLevelAr: '\u2066+20%\u2069 سعة متوازنة · \u2066+1%\u2069 سقف قلب الداو',
    effectDescAr: 'توازن الضغط بين اتساع الخلايا-عوالم واتساع العالم الأصلي وترفع سقف مكافأة قلب الداو (حتى 25%).',
  },
] as const;

export const DEFAULT_INNER_WORLD_LANDMARKS: InnerWorldLandmarksMap = {
  sanctuary_gardens: 0,
  spirit_vein_nexus: 0,
  astral_law_observatory: 0,
  soul_anchor_pavilion: 0,
  cellular_star_net: 0,
  law_equilibrium_dome: 0,
};

export function normalizeLandmarksMap(raw: unknown): InnerWorldLandmarksMap {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const clamp = (v: unknown) => Math.max(0, Math.min(5, Math.floor(Number(v ?? 0) || 0)));
  return {
    sanctuary_gardens: clamp(obj.sanctuary_gardens),
    spirit_vein_nexus: clamp(obj.spirit_vein_nexus),
    astral_law_observatory: clamp(obj.astral_law_observatory),
    soul_anchor_pavilion: clamp(obj.soul_anchor_pavilion),
    cellular_star_net: clamp(obj.cellular_star_net),
    law_equilibrium_dome: clamp(obj.law_equilibrium_dome),
  };
}

export function getFledglingCeiling(level: number | null | undefined): number {
  if (level === null || level === undefined) return 39;
  return FLEDGLING_SPECTRUM.find((s) => s.level === level)?.maxRank ?? 25;
}

export function getImmortalCeiling(tier: number | null | undefined): number {
  if (tier === null || tier === undefined) return 39;
  return IMMORTAL_POTENTIALS.find((p) => p.tier === tier)?.maxRank ?? 33;
}

function trimDec(v: number): string {
  if (v >= 100) return Math.round(v).toLocaleString('en-US');
  if (v >= 10) return v.toFixed(1).replace(/\.0$/, '');
  return v.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

export function formatCosmicScale(n: number, mode: InnerWorldUnitMode = 'cosmic'): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n < 1000) return Math.round(n).toLocaleString('en-US');
  const exp = Math.floor(Math.log10(n));
  if (mode === 'scientific' && exp >= 15) {
    const m = n / Math.pow(10, exp);
    return `${m.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')} × 10^${exp}`;
  }
  let chosen = COSMIC_UNITS[0]!;
  for (let i = COSMIC_UNITS.length - 1; i >= 0; i -= 1) {
    if (exp >= COSMIC_UNITS[i]!.exp) {
      chosen = COSMIC_UNITS[i]!;
      break;
    }
  }
  const scaled = n / Math.pow(10, chosen.exp);
  if (scaled >= 1000) {
    const overExp = exp - 48;
    return `${trimDec(n / Math.pow(10, exp))} مُطلَق^${overExp}`;
  }
  return `${trimDec(scaled)} ${chosen.name}`;
}

export function formatScientificExact(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n < 1e6) return Math.round(n).toLocaleString('en-US');
  const exp = Math.floor(Math.log10(n));
  const m = n / Math.pow(10, exp);
  return `${m.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')} × 10^${exp}`;
}

export interface CosmicMetricsBucket {
  beings: number;
  planets: number;
  starSystems: number;
  galaxies: number;
  universes: number;
  multiverses: number;
  hyperverses: number;
  omniverses: number;
}

export interface InnerWorldPassives {
  hostingMult: number;
  livingQiPct: number;
  livingStonesPct: number;
  livingEssencePct: number;
  structQiPct: number;
  structStonesPct: number;
  totalQiBonusPct: number;
  totalStonesBonusPct: number;
  totalEssenceBonusPct: number;
  tribulationReliefPct: number;
  sectContributionBonusPct: number;
  daoCapBonusPct: number;
}

/**
 * Computes deterministic sentient beings total (Primary + 50T Cells) and bounded passives.
 * Mirrors PL/pgSQL `internal.compute_inner_world_passives` identically!
 */
export function computeInnerWorldDomains(params: {
  densityBonusBp?: number;
  rank: number;
  daoHeartScore: number;
  tribulationActive: boolean;
  landmarks: InnerWorldLandmarksMap;
}): {
  primary: CosmicMetricsBucket;
  cells: CosmicMetricsBucket & { awakened: number; ratioPct: number };
  total: CosmicMetricsBucket;
  passives: InnerWorldPassives;
} {
  const rank = Math.max(1, Math.min(39, Math.round(params.rank || 1)));
  const lv = normalizeLandmarksMap(params.landmarks);
  const daoHeart = Math.max(0, Math.min(100, Number(params.daoHeartScore ?? 0) || 0));

  const hostingMult =
    1 +
    lv.sanctuary_gardens * 0.45 +
    lv.spirit_vein_nexus * 0.25 +
    lv.astral_law_observatory * 0.2 +
    lv.soul_anchor_pavilion * 0.15 +
    lv.cellular_star_net * 0.4 +
    lv.law_equilibrium_dome * 0.2;

  const stabilityFactor = (params.tribulationActive ? 0.9 : 1.0) * (0.82 + (daoHeart / 100) * 0.28);
  const popFactor = hostingMult * stabilityFactor;
  const cellBoost = Math.min(1.5, 1 + lv.cellular_star_net * 0.25);

  let awakenedCells = 0;
  if (rank >= 13) {
    if (rank >= 22) {
      awakenedCells = TOTAL_CELLS_STANDARD;
    } else {
      const cellProgress = Math.min(1, (rank - 12) / 10);
      awakenedCells = Math.min(
        TOTAL_CELLS_STANDARD,
        Math.max(1e9, Math.round(TOTAL_CELLS_STANDARD * Math.pow(cellProgress, 1.85) * cellBoost))
      );
    }
  }

  const primary: CosmicMetricsBucket = {
    beings: 0,
    planets: 0,
    starSystems: 0,
    galaxies: 0,
    universes: 0,
    multiverses: 0,
    hyperverses: 0,
    omniverses: 0,
  };

  if (rank < 7) {
    primary.beings = rank >= 5 ? Math.round(180 * Math.pow(4.5, rank - 5) * popFactor) : 0;
  } else if (rank === 7) {
    primary.planets = 1;
    primary.beings = Math.round(52000 * popFactor);
  } else if (rank === 8) {
    primary.planets = 1;
    primary.beings = Math.round(680000 * popFactor);
  } else if (rank === 9) {
    primary.planets = 4;
    primary.starSystems = 1;
    primary.beings = Math.round(22e6 * popFactor);
  } else if (rank === 10) {
    primary.planets = 36;
    primary.starSystems = 8;
    primary.beings = Math.round(480e6 * popFactor);
  } else if (rank === 11) {
    primary.planets = 480;
    primary.starSystems = 120;
    primary.galaxies = 1;
    primary.beings = Math.round(1.6e10 * popFactor);
  } else if (rank === 12) {
    primary.planets = 8500;
    primary.starSystems = 2400;
    primary.galaxies = 6;
    primary.beings = Math.round(5.4e11 * popFactor);
  } else {
    const expStep = rank - 12;
    primary.planets = 1.2e4 * Math.pow(18, Math.min(expStep, 12)) * popFactor;
    primary.starSystems = rank >= 15 ? primary.planets / 4.2 : 3200 * expStep;
    primary.galaxies =
      rank >= 17
        ? Math.max(12 * Math.pow(8, Math.min(rank - 13, 12)), primary.starSystems / 8e4)
        : 10 * Math.pow(3, rank - 12);
    primary.universes = rank >= 19 ? Math.pow(10, Math.min(18, (rank - 18) * 1.45)) * 12 : 0;
    primary.multiverses = rank >= 20 ? Math.pow(10, Math.min(15, (rank - 19) * 1.35)) * 4 : 0;
    primary.hyperverses = rank >= 21 ? Math.pow(10, Math.min(13, (rank - 20) * 1.25)) * 2 : 0;
    primary.omniverses = rank >= 22 ? Math.pow(10, Math.min(11, (rank - 21) * 1.15)) : 0;
    primary.beings = primary.planets * 2.6e8 * (1 + (rank - 13) * 0.15);
  }

  const cells: CosmicMetricsBucket & { awakened: number; ratioPct: number } = {
    awakened: awakenedCells,
    ratioPct: (awakenedCells / TOTAL_CELLS_STANDARD) * 100,
    beings: 0,
    planets: 0,
    starSystems: 0,
    galaxies: 0,
    universes: 0,
    multiverses: 0,
    hyperverses: 0,
    omniverses: 0,
  };

  if (rank === 14) {
    cells.planets = awakenedCells;
    cells.beings = cells.planets * 2.4e5 * popFactor;
  } else if (rank === 15) {
    cells.starSystems = awakenedCells;
    cells.planets = awakenedCells * 4.5;
    cells.beings = cells.planets * 1.2e7 * popFactor;
  } else if (rank === 16) {
    cells.starSystems = awakenedCells * 36;
    cells.planets = cells.starSystems * 5;
    cells.beings = cells.planets * 6e7 * popFactor;
  } else if (rank === 17) {
    cells.galaxies = awakenedCells;
    cells.starSystems = awakenedCells * 1.2e7;
    cells.planets = cells.starSystems * 3.5;
    cells.beings = cells.planets * 1.8e8 * popFactor;
  } else if (rank === 18) {
    cells.galaxies = awakenedCells * 40;
    cells.starSystems = cells.galaxies * 2e7;
    cells.planets = cells.starSystems * 4;
    cells.beings = cells.planets * 4e8 * popFactor;
  } else if (rank === 19) {
    cells.universes = awakenedCells * 10;
    cells.galaxies = cells.universes * 2e5;
    cells.starSystems = cells.galaxies * 5e7;
    cells.planets = cells.starSystems * 4;
    cells.beings = cells.planets * 1e9 * popFactor;
  } else if (rank === 20) {
    cells.multiverses = awakenedCells;
    cells.universes = awakenedCells * 1000;
    cells.galaxies = cells.universes * 5e5;
    cells.starSystems = cells.galaxies * 5e7;
    cells.planets = cells.starSystems * 4;
    cells.beings = cells.planets * 2e9 * popFactor;
  } else if (rank === 21) {
    cells.hyperverses = awakenedCells;
    cells.multiverses = awakenedCells * 500;
    cells.universes = cells.multiverses * 1000;
    cells.galaxies = cells.universes * 1e6;
    cells.starSystems = cells.galaxies * 5e7;
    cells.planets = cells.starSystems * 4;
    cells.beings = cells.planets * 3e9 * popFactor;
  } else if (rank >= 22) {
    const highMult = Math.pow(3.2, rank - 22);
    cells.omniverses = awakenedCells * highMult;
    cells.hyperverses = cells.omniverses * 300;
    cells.multiverses = cells.hyperverses * 500;
    cells.universes = cells.multiverses * 1000;
    cells.galaxies = cells.universes * 1e6;
    cells.starSystems = cells.galaxies * 5e7;
    cells.planets = cells.starSystems * 4;
    cells.beings = cells.planets * 5e9 * popFactor;
  }

  const original = primary.beings + cells.beings;
  const stoneLog = original > 10 ? Math.log10(original) : 0;
  const density = Math.max(0, Math.min(1500, params.densityBonusBp ?? 0));
  if (density) {
    primary.beings = Math.round(primary.beings * (10000 + density) / 10000);
    cells.beings = Math.round(cells.beings * (10000 + density) / 10000);
  }
  const total: CosmicMetricsBucket = {
    beings: primary.beings + cells.beings,
    planets: primary.planets + cells.planets,
    starSystems: primary.starSystems + cells.starSystems,
    galaxies: primary.galaxies + cells.galaxies,
    universes: primary.universes + cells.universes,
    multiverses: primary.multiverses + cells.multiverses,
    hyperverses: primary.hyperverses + cells.hyperverses,
    omniverses: primary.omniverses + cells.omniverses,
  };

  // Bounded logarithmic Living Beings Yield (exact mirror of SQL internal.compute_inner_world_passives)
  const beingsLog = total.beings > 10 ? Math.log10(total.beings) : 0;
  const capFactor = Math.min(1.6, 0.85 + (hostingMult - 1) * 0.14);
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const round1 = (v: number) => Math.round(v * 10) / 10;

  const livingQiPct = total.beings > 0 ? Math.min(5.5, round2((beingsLog / 48) * 4.2 * capFactor)) : 0;
  const livingStonesPct = total.beings > 0 ? Math.min(2.5, round2((stoneLog / 48) * 1.9 * capFactor)) : 0;
  const livingEssencePct = total.beings > 0 ? Math.min(10.0, round1((beingsLog / 48) * 7.5 * capFactor)) : 0;

  const structQiPct = Math.min(2.5, round2(lv.spirit_vein_nexus * 0.5));
  const structStonesPct = Math.min(2.5, round2(lv.astral_law_observatory * 0.5));
  const structEssencePct = Math.min(20.0, lv.cellular_star_net * 4);

  const passives: InnerWorldPassives = {
    hostingMult: round2(hostingMult),
    livingQiPct,
    livingStonesPct,
    livingEssencePct,
    structQiPct,
    structStonesPct,
    totalQiBonusPct: Math.min(8.0, round2(livingQiPct + structQiPct)),
    totalStonesBonusPct: Math.min(5.0, round2(livingStonesPct + structStonesPct)),
    totalEssenceBonusPct: Math.min(30.0, round1(structEssencePct + livingEssencePct)),
    tribulationReliefPct: Math.min(15, lv.soul_anchor_pavilion * 3),
    sectContributionBonusPct: Math.min(10, lv.sanctuary_gardens * 2),
    daoCapBonusPct: Math.min(5, lv.law_equilibrium_dome * 1),
  };

  return { primary, cells, total, passives };
}

export function computeInnerWorldPassives(params: {
  densityBonusBp?: number;
  rank: number;
  daoHeartScore: number;
  tribulationActive: boolean;
  landmarks: InnerWorldLandmarksMap;
}): InnerWorldPassives {
  return computeInnerWorldDomains(params).passives;
}

export interface CultivatorCensusRow {
  rank: number;
  nameAr: string;
  tier: string;
  primaryCount: number;
  cellsCount: number;
  totalCount: number;
  isApex: boolean;
}

function distributeDomainPyramid(beings: number, maxRank: number, cultRate: number): Map<number, number> {
  const out = new Map<number, number>();
  if (!Number.isFinite(beings) || beings <= 0 || maxRank < 1) return out;
  const totalCult = Math.floor(beings * cultRate);
  if (totalCult < 1) return out;
  if (maxRank === 1) {
    out.set(1, totalCult);
    return out;
  }

  const minRatio = maxRank <= 5 ? 5.5 : maxRank <= 10 ? 11.5 : 14.0;
  const logPop = Math.log10(Math.max(10, totalCult));
  const targetApex = Math.max(1, Math.round(Math.pow(Math.max(1, logPop - 2), 1.35) * 0.35));
  const eliteRatio = totalCult > targetApex ? Math.pow(totalCult / targetApex, 1 / (maxRank - 1)) : minRatio;
  const ratio = Math.max(minRatio, eliteRatio);
  const geomDenom = 1 - Math.pow(ratio, -maxRank);
  const baseCount = (totalCult * (1 - 1 / ratio)) / (geomDenom > 0 ? geomDenom : 1);

  for (let r = 1; r <= maxRank; r += 1) {
    const count = Math.floor(baseCount * Math.pow(ratio, -(r - 1)));
    if (count >= 1) out.set(r, count);
  }
  return out;
}

export function computeCultivatorCensus(params: {
  rank: number;
  primaryBeings: number;
  cellsBeings: number;
  spiritVeinLevel: number;
}): CultivatorCensusRow[] {
  // Law-pressure ceiling: hosted worlds cannot nurture cultivators within 3 realms of the host
  const maxHostedRank = params.rank < 7 ? 0 : Math.min(params.rank - 3, 36);
  const totalBeings = params.primaryBeings + params.cellsBeings;
  if (maxHostedRank < 1 || totalBeings <= 0) return [];

  // Realistic awakening rate: 0.2%..1.5% of sentient beings step onto the cultivation path
  const cultRate = Math.min(0.015, 0.002 + params.spiritVeinLevel * 0.0015 + params.rank * 0.00015);
  const cellsMaxRank = params.rank >= 22 ? maxHostedRank : Math.max(1, maxHostedRank - 2);
  const primaryDist = distributeDomainPyramid(params.primaryBeings, maxHostedRank, cultRate);
  const cellsDist = distributeDomainPyramid(params.cellsBeings, cellsMaxRank, cultRate);

  const rows: CultivatorCensusRow[] = [];
  for (let r = maxHostedRank; r >= 1; r -= 1) {
    const primaryCount = primaryDist.get(r) ?? 0;
    const cellsCount = cellsDist.get(r) ?? 0;
    const totalCount = primaryCount + cellsCount;
    if (totalCount <= 0) continue;
    const realm = CANONICAL_REALMS[r - 1]!;
    rows.push({
      rank: r,
      nameAr: realm.name_ar,
      tier: realm.tier,
      primaryCount,
      cellsCount,
      totalCount,
      isApex: rows.length === 0,
    });
  }
  return rows;
}

export interface ThreePathEquilibrium {
  qi: number;
  body: number;
  soul: number;
  equilibriumPct: number;
}

export function computeThreePathEquilibrium(params: {
  rank: number;
  daoHeartScore: number;
  tribulationActive: boolean;
  landmarks: InnerWorldLandmarksMap;
}): ThreePathEquilibrium {
  const lv = normalizeLandmarksMap(params.landmarks);
  const qi = Math.min(100, Math.round(36 + params.rank * 1.35 + (lv.spirit_vein_nexus + lv.sanctuary_gardens) * 2.5));
  const body =
    params.rank < 13
      ? Math.round(18 + params.rank * 2.2)
      : Math.min(100, Math.round(46 + ((params.rank - 12) / 27) * 40 + lv.cellular_star_net * 3));
  const soul = Math.min(
    100,
    Math.round(params.daoHeartScore * 0.85 + lv.soul_anchor_pavilion * 3 + lv.law_equilibrium_dome * 2)
  );
  const gap = Math.abs(qi - body);
  const equilibriumPct = Math.max(
    40,
    Math.min(100, Math.round(100 - gap * 0.65 - (params.tribulationActive ? 14 : 0) + lv.law_equilibrium_dome * 2))
  );
  return { qi, body, soul, equilibriumPct };
}

export * from './foundation';
