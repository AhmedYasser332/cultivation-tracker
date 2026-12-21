import type { NaturalSoundId, ThemeId } from './types';

export type ThemeGroup = 'dual' | 'dark' | 'light';

export interface ThemeMeta {
  id: ThemeId;
  group: ThemeGroup;
  name_ar: string;
  name_en: string;
  swatches: readonly [string, string, string];
}

export const THEME_CATALOG: readonly ThemeMeta[] = [
  // Dual-Tone (5)
  { id: 'starlight-paper', group: 'dual', name_ar: 'سماء النجوم والورق', name_en: 'Starlight Paper', swatches: ['#070E1A', '#FAF9F6', '#0E6E7D'] },
  { id: 'jade-horizon', group: 'dual', name_ar: 'أفق اليشم والحبر', name_en: 'Jade Horizon', swatches: ['#0A1311', '#FAF9F6', '#0F766E'] },
  { id: 'crimson-ink', group: 'dual', name_ar: 'ختم الحبر القرمزي', name_en: 'Crimson Ink', swatches: ['#120B0C', '#FBF8F4', '#B41E24'] },
  { id: 'amber-dusk', group: 'dual', name_ar: 'غسق الكهرمان والورق', name_en: 'Amber Dusk', swatches: ['#15100B', '#F7F2E8', '#8A5B10'] },
  { id: 'celadon-mist', group: 'dual', name_ar: 'ضباب السيلادون', name_en: 'Celadon Mist', swatches: ['#0F1D19', '#EEF3EF', '#16684F'] },
  // Full Dark (4)
  { id: 'obsidian-jade', group: 'dark', name_ar: 'اليشم الأسود الليلي', name_en: 'Obsidian Jade', swatches: ['#070B0A', '#0B100E', '#32BD8A'] },
  { id: 'midnight-astrum', group: 'dark', name_ar: 'المرصد الليلي', name_en: 'Midnight Astrum', swatches: ['#050911', '#090F1A', '#47B7CE'] },
  { id: 'crimson-forge', group: 'dark', name_ar: 'فرن الطيف الدموي', name_en: 'Crimson Forge', swatches: ['#0A0708', '#0E0A0B', '#DF4A50'] },
  { id: 'pine-monastery', group: 'dark', name_ar: 'صومعة الصنوبر', name_en: 'Pine Monastery', swatches: ['#08100C', '#0D1612', '#52B886'] },
  // Full Light (3)
  { id: 'monochrome-scroll', group: 'light', name_ar: 'لفافة الحبر الصافي', name_en: 'Monochrome Scroll', swatches: ['#F3F2EC', '#FAF9F6', '#0F766E'] },
  { id: 'warm-parchment', group: 'light', name_ar: 'مخطوطة الداو الدافئة', name_en: 'Warm Parchment', swatches: ['#EDE4D3', '#F5EFE4', '#1C6B55'] },
  { id: 'frost-lotus', group: 'light', name_ar: 'اللوتس الجليدي', name_en: 'Frost Lotus', swatches: ['#E5EEF1', '#F4F8F9', '#0E7490'] },
] as const;

export interface NaturalSoundMeta {
  id: NaturalSoundId;
  name_ar: string;
  file: string;
}

export const NATURAL_SOUNDS_CATALOG: readonly NaturalSoundMeta[] = [
  { id: 'water_drop', name_ar: 'قطرة ماء', file: '/sounds/natural/water_drop.wav' },
  { id: 'cave_drops', name_ar: 'قطرات كهف', file: '/sounds/natural/cave_drops.wav' },
  { id: 'pebble_tap', name_ar: 'نقرة حصى', file: '/sounds/natural/pebble_tap.wav' },
  { id: 'soft_wood', name_ar: 'خشب ناعم', file: '/sounds/natural/soft_wood.wav' },
  { id: 'paper_rustle', name_ar: 'حفيف ورق', file: '/sounds/natural/paper_rustle.wav' },
  { id: 'mountain_stream', name_ar: 'جدول جبلي', file: '/sounds/natural/mountain_stream.wav' },
  { id: 'rain_leaves', name_ar: 'مطر أوراق', file: '/sounds/natural/rain_leaves.wav' },
] as const;

export const FONT_SCALE_OPTIONS = [90, 100, 115, 130] as const;
export type FontScaleOption = (typeof FONT_SCALE_OPTIONS)[number];
