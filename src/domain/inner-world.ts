import { CANONICAL_REALMS } from './realms-data';
import type {
  InnerWorldConfig,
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
  const livingStonesPct = total.beings > 0 ? Math.min(2.5, round2((beingsLog / 48) * 1.9 * capFactor)) : 0;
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

export function computeCultivatorCensus(params: {
  rank: number;
  primaryBeings: number;
  cellsBeings: number;
  spiritVeinLevel: number;
}): CultivatorCensusRow[] {
  const maxHostedRank = params.rank <= 2 ? 0 : Math.min(params.rank - 1, 38);
  const totalBeings = params.primaryBeings + params.cellsBeings;
  if (maxHostedRank < 1 || totalBeings <= 0) return [];

  const cultRate = Math.min(0.28, 0.12 + params.spiritVeinLevel * 0.015 + params.rank * 0.002);
  const totalCultPrimary = params.primaryBeings * cultRate;
  const totalCultCells = params.cellsBeings * cultRate;
  const decay = maxHostedRank <= 6 ? 3.2 : maxHostedRank <= 15 ? 4.4 : 5.8;

  let weightSum = 0;
  const weights: Array<{ r: number; w: number }> = [];
  for (let r = 1; r <= maxHostedRank; r += 1) {
    const w = Math.pow(decay, maxHostedRank - r);
    weights.push({ r, w });
    weightSum += w;
  }

  const rows: CultivatorCensusRow[] = [];
  for (let i = weights.length - 1; i >= 0; i -= 1) {
    const item = weights[i]!;
    const share = item.w / weightSum;
    const pCount = Math.floor(totalCultPrimary * share);
    const cCount = Math.floor(totalCultCells * share);
    const finalPrimary =
      i === weights.length - 1 && pCount + cCount < 1 && params.primaryBeings > 1000
        ? Math.max(1, Math.min(3, params.rank - 5))
        : pCount;
    const finalSum = finalPrimary + cCount;
    if (finalSum <= 0) continue;
    const realm = CANONICAL_REALMS[item.r - 1]!;
    rows.push({
      rank: item.r,
      nameAr: realm.name_ar,
      tier: realm.tier,
      primaryCount: finalPrimary,
      cellsCount: cCount,
      totalCount: finalSum,
      isApex: i === weights.length - 1,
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

export interface FoundationMetricsInput {
  longestBlockMinutes: number;
  deepTwoHourBlocksCount: number;
  daoHeart7dAvg: number;
  totalLandmarkLevels: number;
  surplusQiAboveRank23: number;
  cleanTribulation7d: boolean;
  fledglingColorLevel: number | null;
}

export interface FoundationPillarBreakdown {
  id: string;
  labelAr: string;
  currentLabelAr: string;
  targetLabelAr: string;
  points: number;
  maxPoints: number;
  met: boolean;
  isCushion?: boolean;
}

export interface FoundationEligibilityResult {
  eligibleFledglingColor: number; // 1..8
  eligibleImmortalPotential: number; // 1..9
  fledglingProgressAr: string[];
  immortalProgressAr: string[];
  metrics: FoundationMetricsInput;
  fledglingPillars: FoundationPillarBreakdown[];
  immortalPillars: FoundationPillarBreakdown[];
}

/**
 * Deterministic server-authoritative Foundation eligibility calculator.
 * Computes Fledgling Color (1..8) and Immortal Potential (1..9) strictly from real productivity metrics.
 */
export function evaluateFoundationEligibility(
  metrics: FoundationMetricsInput,
  cfg: InnerWorldConfig
): FoundationEligibilityResult {
  const f = cfg.foundation;

  // Fledgling 8-Color Spectrum (starts at 1 Red; each pillar unlocks up to +7 steps -> max 8 Blood-Red)
  let fledglingPoints = 1;
  // Pillar 1: Seclusion Depth (0..3 points)
  const depthRatio = Math.max(
    metrics.longestBlockMinutes / Math.max(60, f.fledgling_pb_minutes_for_max),
    metrics.deepTwoHourBlocksCount / Math.max(2, f.fledgling_two_hour_blocks_for_max)
  );
  const depthPts = depthRatio >= 1.0 ? 3 : depthRatio >= 0.72 ? 2 : depthRatio >= 0.45 ? 1 : 0;
  fledglingPoints += depthPts;

  // Pillar 2: Soul Clarity / Dao Heart (0..2 points)
  const dhPts =
    metrics.daoHeart7dAvg >= f.fledgling_dao_heart_avg_for_max
      ? 2
      : metrics.daoHeart7dAvg >= f.fledgling_dao_heart_avg_for_max - 12
        ? 1
        : 0;
  fledglingPoints += dhPts;

  // Pillar 3: Inner World Landmarks (0..2 points)
  const landmarkHalf = Math.ceil(f.fledgling_landmark_levels_for_max / 2);
  const lmPts =
    metrics.totalLandmarkLevels >= f.fledgling_landmark_levels_for_max
      ? 2
      : metrics.totalLandmarkLevels >= landmarkHalf
        ? 1
        : 0;
  fledglingPoints += lmPts;

  // Pillar 4: Patience Surplus bonus (+1 optional cushion up to cap 8 if holding extra Qi)
  const surplusPts = metrics.surplusQiAboveRank23 >= f.fledgling_surplus_qi_bonus ? 1 : 0;
  fledglingPoints += surplusPts;

  const eligibleFledglingColor = Math.max(1, Math.min(8, fledglingPoints));

  const fledglingPillars: FoundationPillarBreakdown[] = [
    {
      id: 'fledgling_depth',
      labelAr: 'عمق الخلوة (أطول جلسة أو جلسات ساعتين فأكثر)',
      currentLabelAr: `${metrics.longestBlockMinutes}د · ${metrics.deepTwoHourBlocksCount} جلسة`,
      targetLabelAr: `${f.fledgling_pb_minutes_for_max}د أو ${f.fledgling_two_hour_blocks_for_max} جلسات`,
      points: depthPts,
      maxPoints: 3,
      met: depthPts >= 3,
    },
    {
      id: 'fledgling_dao_heart',
      labelAr: 'صفاء قلب الداو (متوسط 7 أيام)',
      currentLabelAr: `\u2066${metrics.daoHeart7dAvg.toFixed(1)}%\u2069`,
      targetLabelAr: `\u2066${f.fledgling_dao_heart_avg_for_max}%\u2069 فأكثر (نقطة عند \u2066${Math.max(0, f.fledgling_dao_heart_avg_for_max - 12)}%\u2069)`,
      points: dhPts,
      maxPoints: 2,
      met: dhPts >= 2,
    },
    {
      id: 'fledgling_landmarks',
      labelAr: 'مجموع مستويات معالم العالم الداخلي',
      currentLabelAr: `${metrics.totalLandmarkLevels} مستوى`,
      targetLabelAr:
        landmarkHalf < f.fledgling_landmark_levels_for_max
          ? `${f.fledgling_landmark_levels_for_max} مستوى (نقطة عند ${landmarkHalf})`
          : `${f.fledgling_landmark_levels_for_max} مستوى`,
      points: lmPts,
      maxPoints: 2,
      met: lmPts >= 2,
    },
    {
      id: 'fledgling_surplus',
      labelAr: 'صبر الفائض قبل رتبة 23 (تعويض اختياري حتى سقف 8)',
      currentLabelAr: `\u2066${Math.round(metrics.surplusQiAboveRank23).toLocaleString('en-US')} Qi\u2069`,
      targetLabelAr: `على الأقل \u2066${f.fledgling_surplus_qi_bonus.toLocaleString('en-US')} Qi\u2069`,
      points: surplusPts,
      maxPoints: 1,
      met: surplusPts >= 1,
      isCushion: true,
    },
  ];

  const fledglingProgressAr: string[] = [];
  if (depthRatio < 1.0) {
    fledglingProgressAr.push(
      `عمق الخلوة: وصلت ${metrics.longestBlockMinutes}د (أو ${metrics.deepTwoHourBlocksCount} خلوة ساعتين فأكثر) — المطلوب ${f.fledgling_pb_minutes_for_max}د أو ${f.fledgling_two_hour_blocks_for_max} خلوات`
    );
  }
  if (metrics.daoHeart7dAvg < f.fledgling_dao_heart_avg_for_max) {
    fledglingProgressAr.push(
      `صفاء قلب الداو (7 أيام): ${metrics.daoHeart7dAvg.toFixed(1)}% — المطلوب ${f.fledgling_dao_heart_avg_for_max}% على الأقل`
    );
  }
  if (metrics.totalLandmarkLevels < f.fledgling_landmark_levels_for_max) {
    fledglingProgressAr.push(
      `معالم العالم الداخلي: ${metrics.totalLandmarkLevels} / ${f.fledgling_landmark_levels_for_max} مستوى`
    );
  }

  // Immortal Potential (1..9, plot.md §11)
  let pot = 1;
  // Blood-Red foundation unlocks upper potential ceiling (+2)
  const hasBloodRed = (metrics.fledglingColorLevel ?? eligibleFledglingColor) >= 8;
  const bloodRedPts = hasBloodRed ? 2 : 0;
  pot += bloodRedPts;

  // Body stamina (0..2)
  const immPb75 = Math.round(f.immortal_pb_minutes_for_max * 0.75);
  const immPbPts =
    metrics.longestBlockMinutes >= f.immortal_pb_minutes_for_max
      ? 2
      : metrics.longestBlockMinutes >= immPb75
        ? 1
        : 0;
  pot += immPbPts;

  // Soul Dao Heart (0..2)
  const immDhPts =
    metrics.daoHeart7dAvg >= f.immortal_dao_heart_avg_for_max
      ? 2
      : metrics.daoHeart7dAvg >= f.immortal_dao_heart_avg_for_max - 10
        ? 1
        : 0;
  pot += immDhPts;

  // Inner World Landmarks (0..1) + Clean 7d Tribulation streak (0..1)
  const immLmPts = metrics.totalLandmarkLevels >= f.immortal_landmark_levels_for_max ? 1 : 0;
  const immCleanPts = metrics.cleanTribulation7d ? 1 : 0;
  pot += immLmPts + immCleanPts;

  const eligibleImmortalPotential = Math.max(1, Math.min(9, pot));

  const immortalPillars: FoundationPillarBreakdown[] = [
    {
      id: 'immortal_blood_red',
      labelAr: 'إتمام طيف الناشئ «أحمر دموي (8/8)»',
      currentLabelAr: hasBloodRed
        ? 'مكتمل (8/8)'
        : `${metrics.fledglingColorLevel ?? eligibleFledglingColor}/8`,
      targetLabelAr: '8/8 أحمر دموي',
      points: bloodRedPts,
      maxPoints: 2,
      met: hasBloodRed,
    },
    {
      id: 'immortal_stamina',
      labelAr: 'تحمل الجسد (أطول خلوة متصلة)',
      currentLabelAr: `${metrics.longestBlockMinutes}د`,
      targetLabelAr: `${f.immortal_pb_minutes_for_max}د فأكثر (نقطة عند ${immPb75}د)`,
      points: immPbPts,
      maxPoints: 2,
      met: immPbPts >= 2,
    },
    {
      id: 'immortal_dao_heart',
      labelAr: 'صفاء الروح وقلب الداو (متوسط 7 أيام)',
      currentLabelAr: `\u2066${metrics.daoHeart7dAvg.toFixed(1)}%\u2069`,
      targetLabelAr: `\u2066${f.immortal_dao_heart_avg_for_max}%\u2069 فأكثر (نقطة عند \u2066${Math.max(0, f.immortal_dao_heart_avg_for_max - 10)}%\u2069)`,
      points: immDhPts,
      maxPoints: 2,
      met: immDhPts >= 2,
    },
    {
      id: 'immortal_landmarks',
      labelAr: 'اتساع معالم العالم الداخلي',
      currentLabelAr: `${metrics.totalLandmarkLevels} مستوى`,
      targetLabelAr: `${f.immortal_landmark_levels_for_max} مستوى فأكثر`,
      points: immLmPts,
      maxPoints: 1,
      met: immLmPts >= 1,
    },
    {
      id: 'immortal_clean_7d',
      labelAr: '7 أيام متتالية بلا عقوبة محنة',
      currentLabelAr: metrics.cleanTribulation7d ? 'سجل نقي ✓' : 'توجد عقوبة خلال 7 أيام',
      targetLabelAr: '0 عقوبات / 7 أيام',
      points: immCleanPts,
      maxPoints: 1,
      met: immCleanPts >= 1,
    },
  ];

  const immortalProgressAr: string[] = [];
  if (!hasBloodRed) immortalProgressAr.push('يلزم إتمام طيف الناشئ «أحمر دموي (8)» لفتح آفاق الخلود.');
  if (metrics.longestBlockMinutes < f.immortal_pb_minutes_for_max) {
    immortalProgressAr.push(`أطول خلوة: ${metrics.longestBlockMinutes}د — المطلوب ${f.immortal_pb_minutes_for_max}د على الأقل لإمكانية 9`);
  }
  if (metrics.daoHeart7dAvg < f.immortal_dao_heart_avg_for_max) {
    immortalProgressAr.push(`متوسط قلب الداو (7 أيام): ${metrics.daoHeart7dAvg.toFixed(1)}% — المطلوب ${f.immortal_dao_heart_avg_for_max}% على الأقل`);
  }
  if (metrics.totalLandmarkLevels < f.immortal_landmark_levels_for_max) {
    immortalProgressAr.push(`مجموع مستويات المعالم: ${metrics.totalLandmarkLevels} / ${f.immortal_landmark_levels_for_max}`);
  }
  if (!metrics.cleanTribulation7d) {
    immortalProgressAr.push('أتمّ 7 أيام متتالية بلا عقوبة محنة لتثبيت الإمكانية الأسطورية (9).');
  }

  return {
    eligibleFledglingColor,
    eligibleImmortalPotential,
    fledglingProgressAr,
    immortalProgressAr,
    metrics,
    fledglingPillars,
    immortalPillars,
  };
}

export function computeInnerWorldWeather(daoHeartScore: number, tribulationActive: boolean): {
  id: 'tribulation' | 'radiant' | 'calm' | 'turbulent';
  labelAr: string;
  tone: 'jade' | 'gold' | 'danger';
  descAr: string;
} {
  if (tribulationActive) {
    return {
      id: 'tribulation',
      labelAr: 'عاصفة المحنة اليومية',
      tone: 'danger',
      descAr: 'اضطراب قانوني عابر يضغط على استقرار الاستضافة؛ خلوة واحدة تهدّئ الأفق.',
    };
  }
  if (daoHeartScore >= 80) {
    return {
      id: 'radiant',
      labelAr: 'صفاء فلكي ونسيم يشمي',
      tone: 'jade',
      descAr: 'قلب الداو مستقر؛ القوانين الداخلية متناغمة والكائنات الواعية تزدهر في أبهى حال.',
    };
  }
  if (daoHeartScore >= 60) {
    return {
      id: 'calm',
      labelAr: 'سكون غائم خفيف',
      tone: 'gold',
      descAr: 'استقرار جيد مع ضباب خفيف عند أطراف العالم؛ قليل من الانضباط يرفع الصفاء.',
    };
  }
  return {
    id: 'turbulent',
    labelAr: 'رياح قلق وضغط قانوني',
    tone: 'danger',
    descAr: 'انخفاض قلب الداو يبطئ ازدهار الأحياء؛ التزم بورد المحاسبة لتهدئة الأجواء.',
  };
}
