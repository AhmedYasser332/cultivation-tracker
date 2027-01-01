import { FLEDGLING_SPECTRUM } from '@/domain/inner-world';

export const SPECTRUM_HEX = Object.freeze(FLEDGLING_SPECTRUM.map(s => s.hex));
export type StageScope = 'total' | 'primary' | 'cells';
export type StageActionKind = 'upgrade' | 'refine' | 'scope' | 'breakthrough' | 'claim' | 'pill' | 'deed' | 'equip' | 'tap';
export type StageActionDeltas = Partial<Record<'qi' | 'stones' | 'essence' | 'contribution' | 'credits', number>>;
export interface StageEvent {
  key: number;
  kind: StageActionKind;
  accentHex?: string;
  atMs: number;
  fromRank?: number;
  toRank?: number;
}
export interface StageSceneOptions {
  rank: number;
  scope: StageScope;
  level?: number | null;
  potential?: number | null;
  storm?: boolean;
  equippedAura?: string | null;
  onFailure?: (cause: unknown) => void;
  onContextLost?: (event: Event) => void;
  onRank?: (rank: number) => void;
  canvas?: HTMLCanvasElement;
}
export interface StageDriver {
  update(options: StageSceneOptions): void;
  react(event: StageEvent): void;
  pause(value: boolean): void;
  setOrbit(enabled: boolean): void;
  reset(): void;
  resize(): void;
  dispose(): void;
}

const entries = [
  ['pulse', 'تنفتح المسارات في الجذع والذراعين والرأس، وتسري نبضات التشي فيها قبل ظهور الدانتيان.'],
  ['mist', 'يظهر حوض الدانتيان أسفل البطن ويمتلئ بضباب التشي الساكن.'],
  ['currents', 'ينتظم التشي في الدانتيان ويدور بإرادة واعية في تيارات متّصلة.'],
  ['crystal', 'ينضغط التشي في نواة صلبة عالية الكثافة تدور داخل الدانتيان.'],
  ['rebirth', 'تتجاوب تسع حلقات للصقل معًا، ثلاث للجسد وثلاث للدانتيان وثلاث للروح.'],
  ['ocean', 'يتّسع الجوهر الدوار إلى بحر من التشي تتعاقب أمواجه داخل الدانتيان.'],
  ['continent', 'تستقر أول قارّة يشمية في العالم الداخلي فوق بحر التشي.'],
  ['weather', 'تنتظم الجبال والسحب والمطر والبرق تحت سلطة الصاقل داخل عالمه فقط.'],
  ['tethers', 'تمتد خيوط ذهبية من العالم الداخلي لتتصل بقوانين خارجية أعلى.'],
  ['barrier', 'تحيط بالصاقل قبة قانونية ثابتة تصدّ الاضطراب عن الجسد.'],
  ['sovereign-seal', 'يعلو ختم السيادة خلف الصاقل وتدور نقوشه مع انتظام القانون.'],
  ['tri-path', 'تتناغم قوانين الجسد والتشي والروح وتلمع شرارات أولى في الخلايا.'],
  ['foundation', 'تظهر شبكة نجوم دقيقة في الجسد مع بدء اتّساع الفراغ البدائي في خلاياه الخمسين تريليونًا.'],
  ['seed', 'يتآلف قانون المادة وقانون الحيوية فتستقر نواة أرضية في الفراغ الخلوي.'],
  ['solar', 'تنتظم شمس وكواكب في مدارات مائلة داخل الخلية الحاملة للفضاء.'],
  ['resonance', 'يضبط قانون التوافق عشرات المنظومات في بحر واحد متّزن.'],
  ['galaxy', 'ترتبط نواة المجرة بمرساة جسدية وتلتف حولها أذرع النجوم.'],
  ['clusters', 'تتصل العناقيد المجرّية بخيوط كونية ويستقر الفراغ بينها.'],
  ['universe', 'تتّسع الخلية لكون مركزي تحيط به تسعة أكوان تابعة تضبطها ثوابت محلية.'],
  ['governance', 'يجمع قانون الحوكمة أكوانًا متداخلة داخل الخلية ويمنع اضطرابها.'],
  ['hyperverse', 'يمتد محور إدراك من الرأس فيحفظ التماسك بين طبقات المالتي-فيرس.'],
  ['omniverse', 'تتّحد مرساة الجسد ووعي الروح وثابت القانون عبر شبكة الخمسين تريليون خلية.'],
  ['spectrum', 'يتبلور التشي في طيف الناشئ من الأحمر حتى البنفسجي، وثامنه الأحمر الدموي المرتبط بقانون الالتهام.'],
  ['lattice', 'تثبت ألوان الطيف في شبكة متوافقة داخل المسارات.'],
  ['internal-seal', 'يتوحّد الطيف مع القانون الشخصي في ختم داخلي مضيء.'],
  ['vessel', 'تتّسع الروح كوعاء بلّوري يحمل قوانين أثقل ويقاوم ضغط الدورات.'],
  ['roots', 'تربط مرساة الوجود الروح بالجسد وخلاياه وتمتد إلى قاعدة اللوتس.'],
  ['heavens', 'ترتفع قبة قانونية سماوية وتتّسع صلتها بالقوانين الخارجية.'],
  ['inscriptions', 'يسري القانون الشخصي في الدم والعظم والوعي والتشي حتى يستقر في الجسد كله.'],
  ['command', 'تنتشر موجات سلطان القانون من الصاقل وتنتظم في نطاق واسع.'],
  ['sovereignty', 'تستقر نواة سيادة مستقلة وتحافظ على انتظامها مع تغيّر المحيط.'],
  ['strand', 'تلمع أول شعرة من التشي الخالد داخل النواة، وبقية التشي ما زالت في طور الصقل.'],
  ['crown', 'يتحوّل التشي كله إلى تشي خالد ذهبي ويُظهر التاج درجة الإمكانية من واحدة إلى تسع.'],
  ['sky-vault', 'يتصل التشي الخالد بسماء قانونية أعلى ويتكيّف مع تغيّرها.'],
  ['royal-seal', 'ينصهر القانون الشخصي في قلب التشي الخالد ويظهر الختم الملكي.'],
  ['throne', 'ينسّق عرش قانوني داخلي طبقات القوانين ويمنع تشتّتها.'],
  ['legion', 'تعمل صفوف القوانين المتناغمة كوحدة واحدة بلا تعارض.'],
  ['eternal-heart', 'يظل القلب القانوني ثابتًا هادئًا وسط تبدّل دورات الداو.'],
  ['silence', 'يسكن الضوء الأبيض والذهبي حول الصاقل، وتبقى حقيقة المرتبة الأسطورية مستورة.'],
] as const;

const early = ['absent', 'basin', 'vortex', 'solid', 'resonance', 'sea'] as const;
const special: Record<number, Record<string,number>> = {
  5: { rebirthRings: 9 }, 16: { systems: 36 },
  19: { centralUniverse: 1, satelliteUniverses: 9 },
  20: { centralUniverse: 3, satelliteUniverses: 27 },
  23: { spectralWings: SPECTRUM_HEX.length }, 32: { goldenStrand: 1 },
  33: { potentialSegments: 9 }, 36: { throne: 1 },
};

export const REALM_STAGE_RECIPES = Object.freeze(entries.map(([signature, noteAr], i) => {
  const rank = i + 1;
  return Object.freeze({
    rank, signature, noteAr, abdomen: early[i] ?? 'world',
    cellMode: rank < 12 ? 'none' : rank === 12 ? 'sparks' : rank === 13 ? 'network' : 'cosmic',
    palette: rank === 39 ? 'whiteGold' : rank >= 33 ? 'gold' : rank >= 23 ? 'spectrum' : 'theme',
    objects: Object.freeze(special[rank] ?? { [signature]: 1 }),
  } as const);
}));
export function getRealmStageRecipe(rank: number) {
  return REALM_STAGE_RECIPES[rank - 1] ?? REALM_STAGE_RECIPES[0]!;
}
