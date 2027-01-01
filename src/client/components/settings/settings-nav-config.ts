import { matchesArabicQuery } from '@/domain/i18n/ar';

export type SettingsSectionKey =
  | 'appearance'
  | 'connectors'
  | 'seclusion'
  | 'gate'
  | 'sect_tribulation'
  | 'inner_world'
  | 'realms_backup';

export type SettingsNavGroupId = 'core' | 'cultivation' | 'system';

export interface SettingsNavGroupDef {
  id: SettingsNavGroupId;
  labelAr: string;
}

export interface SettingsSectionDef {
  key: SettingsSectionKey;
  groupId: SettingsNavGroupId;
  navLabelAr: string;
  subtitleAr: string;
  keywords: string;
  coolingOffPrefixes: readonly string[];
  zodRootKeys: readonly string[];
}

export const SETTINGS_NAV_GROUPS: readonly SettingsNavGroupDef[] = [
  { id: 'core', labelAr: 'الأساسيات والواجهة' },
  { id: 'cultivation', labelAr: 'أنظمة الصقل واللعبة' },
  { id: 'system', labelAr: 'النظام والبيانات' },
];

export const SETTINGS_SECTIONS: readonly SettingsSectionDef[] = [
  {
    key: 'appearance',
    groupId: 'core',
    navLabelAr: 'المظهر والواجهة',
    subtitleAr: 'الثيمات، الصوت الطبيعي، شريط التنقل، الهجري والتوقيت',
    keywords: 'المظهر الثيمات الصوت الطبيعي الهجري التوقيت شريط التنقل الاطلس حجم الخط الحركة الانيميشن المؤثرات 3D خروج PWA اختصارات',
    coolingOffPrefixes: ['account.'],
    zodRootKeys: ['account'],
  },
  {
    key: 'connectors',
    groupId: 'core',
    navLabelAr: 'المصادر والربط',
    subtitleAr: 'Toggl Track وTimestripe وموقع محاسبة وأوزان الأعمال',
    keywords: 'المصادر الربط Toggl Timestripe محاسبة قلب الداو المشاريع الاوزان الاعمال مفاتيح API',
    coolingOffPrefixes: ['toggl.stone_project_weight_cap', 'toggl.project_weights.', 'timestripe.', 'mohasba.'],
    zodRootKeys: ['timestripe', 'mohasba'],
  },
  {
    key: 'seclusion',
    groupId: 'core',
    navLabelAr: 'منحنى التركيز والخلوة',
    subtitleAr: 'شرائح 30د–4س، سماح الراحة، الحجر الصحي وسقف وزن الأحجار',
    keywords: 'منحنى التركيز الخلوة الاستراحة سماح الراحة الحجر الصحي الشرائح المضاعف سقف الوزن',
    coolingOffPrefixes: [
      'toggl.quarantine_threshold_minutes',
      'toggl.micro_break_grace_minutes',
      'toggl.context_rule',
      'toggl.stone_brackets',
    ],
    zodRootKeys: ['toggl'],
  },
  {
    key: 'gate',
    groupId: 'cultivation',
    navLabelAr: 'بوابة الرواية والاختراق',
    subtitleAr: 'أسعار الفصول والباقات، التهدئة 24س، وتيرة المراتب والحد اليدوي',
    keywords: 'بوابة الرواية الاقتصاد الباقات الاسعار الفصول التهدئة الاختراق وتيرة المراتب الحد اليومي اليدوي',
    coolingOffPrefixes: ['novel_gate.', 'manual.'],
    zodRootKeys: ['novel_gate', 'manual', 'progression'],
  },
  {
    key: 'sect_tribulation',
    groupId: 'cultivation',
    navLabelAr: 'الطائفة والمحنة والخزانة',
    subtitleAr: 'مهام الطائفة، حد المحنة اليومي وأيام الراحة، وأسعار الخزانة',
    keywords: 'الطائفة المهام المحنة العقوبة الكسل الراحة الجمعة الخزانة الحبوب الكنوز البخور الدرع الاكسير تاليسمان',
    coolingOffPrefixes: ['toggl.ice_breaker_', 'sect.', 'tribulation.', 'pavilion.'],
    zodRootKeys: ['sect', 'tribulation', 'pavilion'],
  },
  {
    key: 'inner_world',
    groupId: 'cultivation',
    navLabelAr: 'العالم الداخلي والتأسيس',
    subtitleAr: 'بوابات ألوان الناشئ (8) وإمكانية الخالد (9) وتكلفة إعادة الصقل',
    keywords: 'العالم الداخلي التأسيس بوابات السقف الناشئ الخالد الوان درجات صقل الأساس جوهر العالم المعالم',
    coolingOffPrefixes: ['inner_world.'],
    zodRootKeys: ['inner_world'],
  },
  {
    key: 'realms_backup',
    groupId: 'system',
    navLabelAr: 'أطلس المراتب والنسخ الاحتياطي',
    subtitleAr: 'تخصيص أسماء وحدود المراتب الـ 39 والتصدير والاستيراد JSON',
    keywords: 'المراتب ال39 الاطلس النسخ الاحتياطي التصدير الاستيراد الاستعادة JSON',
    coolingOffPrefixes: [],
    zodRootKeys: [],
  },
];

const VALID_KEYS = new Set<string>(SETTINGS_SECTIONS.map((s) => s.key));
const STORAGE_KEY = 'cultivation.ui.settings-active-section';

export function readStoredSettingsSection(): SettingsSectionKey {
  if (typeof window === 'undefined') return 'appearance';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && VALID_KEYS.has(raw)) return raw as SettingsSectionKey;
  } catch {
    // Private browsing or disabled storage
  }
  return 'appearance';
}

export function writeStoredSettingsSection(key: SettingsSectionKey): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, key);
  } catch {
    // Ignore storage quota errors
  }
}

export function searchSettingsSections(query: string): readonly SettingsSectionDef[] {
  const trimmed = query.trim();
  if (!trimmed) return SETTINGS_SECTIONS;
  return SETTINGS_SECTIONS.filter((sec) =>
    matchesArabicQuery(`${sec.navLabelAr} ${sec.subtitleAr} ${sec.keywords}`, trimmed)
  );
}

export function mapZodPathToSection(path: readonly (string | number)[]): SettingsSectionKey {
  const root = String(path[0] ?? '');
  const child = String(path[1] ?? '');
  if (root === 'toggl' && child.startsWith('ice_breaker_')) return 'sect_tribulation';
  if (root === 'toggl' && ['enabled', 'poll_interval_minutes', 'project_weights', 'stone_project_weight_cap'].includes(child)) return 'connectors';
  const match = SETTINGS_SECTIONS.find((sec) => sec.zodRootKeys.includes(root));
  return match?.key ?? 'appearance';
}

export function countCoolingOffForSection(
  section: SettingsSectionDef,
  pendingKeys: readonly string[]
): number {
  if (section.coolingOffPrefixes.length === 0) return 0;
  return pendingKeys.filter((k) =>
    section.coolingOffPrefixes.some((prefix) => k === prefix || k.startsWith(prefix))
  ).length;
}
