/**
 * Inner World Shared Simulation Engine v2 (Wave 2 — Grand Synthesis)
 * Single source of truth for:
 * - 39 Canonical Realms (src/domain/realms-data.ts & plot.md)
 * - Halal cosmology (hosting/simulating/reproducing — zero "creation from nothing" wording)
 * - Custom Cultivation Cosmic Units (ألف، مليون، مليار، تريليون، مَجرّ، سَديم، فَلَك، مَدار، قُبّة، سَماء، نِطاق، عَرش، داو، أزَل، سَرمَد، مُطلَق)
 * - Hosting Capacity -> Living Beings -> Bounded Living Yield (فيض الأحياء) reward loop
 * - Rank 23 Fledgling 8-Color Spectrum Gate (1..8, unlocking Pseudo-Immortal ceilings up to Half-Immortal/Immortal)
 * - Rank 33 Immortal Potential Gate (1..9, per plot.md §11, unlocking Immortal ceilings up to OPM)
 * - Per-Rank Visual Evolution metadata (all 39 ranks + pivotal milestone bursts)
 */
(function (global) {
  'use strict';

  const TOTAL_CELLS_STANDARD = 50e12; // 50 Trillion cells (plot.md §1)

  const COSMIC_UNITS = [
    { exp: 3,  name: 'ألف',     short: 'ألف',   desc: '10^3 — ألف' },
    { exp: 6,  name: 'مليون',   short: 'مليون', desc: '10^6 — مليون' },
    { exp: 9,  name: 'مليار',   short: 'مليار', desc: '10^9 — مليار' },
    { exp: 12, name: 'تريليون', short: 'تريليون', desc: '10^12 — تريليون (معيار الـ 50 تريليون خلية)' },
    { exp: 15, name: 'مَجرّ',   short: 'مَجرّ', desc: '10^15 — ألف تريليون (أول عتبة فلكية)' },
    { exp: 18, name: 'سَديم',   short: 'سَديم', desc: '10^18 — ألف مَجرّ' },
    { exp: 21, name: 'فَلَك',   short: 'فَلَك', desc: '10^21 — ألف سَديم' },
    { exp: 24, name: 'مَدار',   short: 'مَدار', desc: '10^24 — ألف فَلَك' },
    { exp: 27, name: 'قُبّة',   short: 'قُبّة', desc: '10^27 — ألف مَدار' },
    { exp: 30, name: 'سَماء',   short: 'سَماء', desc: '10^30 — ألف قُبّة (مستوحى من السماوات الـ 33)' },
    { exp: 33, name: 'نِطاق',   short: 'نِطاق', desc: '10^33 — ألف سَماء' },
    { exp: 36, name: 'عَرش',    short: 'عَرش',  desc: '10^36 — ألف نِطاق' },
    { exp: 39, name: 'داو',     short: 'داو',   desc: '10^39 — ألف عَرش' },
    { exp: 42, name: 'أزَل',    short: 'أزَل',  desc: '10^42 — ألف داو' },
    { exp: 45, name: 'سَرمَد',  short: 'سَرمَد', desc: '10^45 — ألف أزَل' },
    { exp: 48, name: 'مُطلَق',  short: 'مُطلَق', desc: '10^48 — ألف سَرمَد (الذروة الكونية)' }
  ];

  const PIVOTAL_RANKS = new Set([7, 13, 14, 17, 19, 20, 22, 23, 33, 39]);

  const REALMS = [
    { rank: 1, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'تكثيف النبض', en: 'Condensing Pulse', qi: 0, phase: 'نبضة أولى تضيء عروق المسار', visualNote: 'شرارة دانتيان بدائية وخيطان من النبض' },
    { rank: 2, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'هوتيان', en: 'Houtian', qi: 300, phase: 'امتلاء الدانتيان بسديم التشي', visualNote: 'ضباب تشي متكاثف يملأ أسفل البطن' },
    { rank: 3, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'زيانتيان', en: 'Xiantian', qi: 800, phase: 'دوران التشي بوعي متزن', visualNote: 'دوامة تشي ناعمة تدور حول المحور' },
    { rank: 4, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'الجوهر الدوار', en: 'Revolving Core', qi: 1500, phase: 'تبلور النواة الدوارة عالية الكثافة', visualNote: 'جوهر مضيء صلب بمدار ذهبي واحد' },
    { rank: 5, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'تدمير الحياة', en: 'Life Destruction', qi: 2400, phase: 'تسع مصافٍ تنقّي الجسد والدانتيان والروح', visualNote: 'حلقات تنقية مزدوجة وشرارات تجدد' },
    { rank: 6, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'البحر الملكي', en: 'Royal Sea', qi: 3500, phase: 'اتساع الجوهر إلى بحر طاقة هادئ', visualNote: 'بحر يشمي مموّج يتسع داخل الدانتيان' },
    { rank: 7, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'التحول الملكي', en: 'Royal Transformation', qi: 4800, phase: 'تحول محوري: استقرار العالم الداخلي الأصلي وأول قارة مستضيفة', visualNote: 'تشكل كوكب وقارة العالم الداخلي المستقر داخل الدانتيان', pivotal: true },
    { rank: 8, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'اللورد الملكي', en: 'Royal Lord', qi: 6300, phase: 'توحيد سلطة الطقس والجبال داخل العالم الداخلي', visualNote: 'هالة سيادة ملكية تحيط بالقارة الداخلية' },
    { rank: 9, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'سيد العالم', en: 'World King', qi: 8000, phase: 'ولادة أول منظومة شمسية وأقمار حول العالم الأصلي', visualNote: 'شمس داخلية و4 كواكب تدور في مدار منتظم' },
    { rank: 10, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'امبريان', en: 'Empyrean', qi: 9900, phase: 'تثبيت القبة القانونية الدائمة حول الذات', visualNote: 'قبة هندسية قانونية شفافة تحمي الصاقل' },
    { rank: 11, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'عاهل حقيقي', en: 'True Sovereign', qi: 12000, phase: 'اتساع العالم الأصلي إلى أول مجرة متلألئة', visualNote: 'أذرع مجرية حلزونية وختم سيادة فوق الرأس' },
    { rank: 12, tier: 'العوالم الفانية', tierKey: 'mortal', name: 'الذروة الفانية المطلقة', en: 'Absolute Mortal Peak', qi: 14300, phase: 'اكتمال التحكم القانوني الفاني والتهيؤ لبناء الأساس', visualNote: 'اكتمال الإشعاع الفاني ووميض بوابة الخلايا' },
    { rank: 13, tier: 'بناء الأساس', tierKey: 'foundation', name: 'بناء الأساس', en: 'Foundation Building', qi: 16800, phase: 'تحول محوري: إشعال شبكة النجوم في الـ 50 تريليون خلية', visualNote: 'تضيء شبكة النجوم الخلوية عبر كامل جسد المتأمل', pivotal: true },
    { rank: 14, tier: 'الكوارث العظمى', tierKey: 'calamity', name: 'الكارثة 1 — بذرة العالم', en: '1st Calamity — World Seed', qi: 19500, phase: 'تحول محوري: تشكل بذرة أرض ومادة في كل خلية موقَظة', visualNote: 'كل نجمة خلوية تتحول إلى بذرة كوكب مضيء', pivotal: true },
    { rank: 15, tier: 'الكوارث العظمى', tierKey: 'calamity', name: 'الكارثة 2 — المنظومة', en: '2nd Calamity — Solar System', qi: 22300, phase: 'انتظام شمس وكواكب ومدارات داخل الخلايا', visualNote: 'حلقات مدارية متعددة تدور حول نقاط الجسد' },
    { rank: 16, tier: 'الكوارث العظمى', tierKey: 'calamity', name: 'الكارثة 3 — بحر المنظومات', en: '3rd Calamity — Sea of Systems', qi: 25200, phase: 'توافق عشرات المنظومات دون تنافر قانوني', visualNote: 'أنهار من المدارات النجمية تسبح حول الكتفين' },
    { rank: 17, tier: 'الكوارث العظمى', tierKey: 'calamity', name: 'الكارثة 4 — المجرة', en: '4th Calamity — Galaxy', qi: 28200, phase: 'تحول محوري: ترسيخ مجرة كاملة في كل خلية', visualNote: 'دوامات مجرية دقيقة تلمع عبر المسارات الخلوية', pivotal: true },
    { rank: 18, tier: 'الكوارث العظمى', tierKey: 'calamity', name: 'الكارثة 5 — العناقيد', en: '5th Calamity — Galactic Clusters', qi: 31300, phase: 'ترابط عناقيد مجرية عبر الفراغ البيني', visualNote: 'خيوط ضوئية تربط عناقيد المجرات كشبكة كونية' },
    { rank: 19, tier: 'الكوارث العظمى', tierKey: 'calamity', name: 'الكارثة 6 — الكون', en: '6th Calamity — Universe', qi: 34500, phase: 'تحول محوري: كون مركزي + 9 أكوان تابعة داخل كل خلية', visualNote: 'بنية الـ 1+9 أكوان تظهر بهالة مدارية مهيبة', pivotal: true },
    { rank: 20, tier: 'الكوارث العظمى', tierKey: 'calamity', name: 'الكارثة 7 — المالتي-فيرس', en: '7th Calamity — Multiverse', qi: 37800, phase: 'تحول محوري: تعدد الأكوان تحت قانون الحوكمة', visualNote: 'طبقات كونية متوازية تتداخل خلف المتأمل', pivotal: true },
    { rank: 21, tier: 'الكوارث العظمى', tierKey: 'calamity', name: 'الكارثة 8 — الهايبر-فيرس', en: '8th Calamity — Hyperverse', qi: 41200, phase: 'محور إدراك يجمع طبقات المالتي-فيرس في تماسك', visualNote: 'عمود ضوء مركزي يثبّت الطبقات الكونية المتعددة' },
    { rank: 22, tier: 'الكوارث العظمى', tierKey: 'calamity', name: 'الكارثة 9 — الأومني-فيرس', en: '9th Calamity — Omniverse', qi: 44700, phase: 'تحول محوري: اكتمال الـ 50 تريليون أومني-فيرس وتوحيد المحاور', visualNote: 'اكتمال الـ 50 تريليون خلية بهالة أومني-فيرس ذهبية', pivotal: true },
    { rank: 23, tier: 'الخالد المزيف', tierKey: 'pseudo', name: 'الناشئ (طيف الألوان)', en: 'Fledgling', qi: 48300, phase: 'تحول محوري: بزوغ ذيول طيف الألوان الثمانية وتحديد آفاق الصعود', visualNote: 'تتفتح الذيول الطيفية خلف المتأمل حسب اللون المكثّف (1 إلى 8)', pivotal: true },
    { rank: 24, tier: 'الخالد المزيف', tierKey: 'pseudo', name: 'المبتدئ', en: 'Beginner', qi: 52000, phase: 'استقرار النمط الطيفي المختار داخل المسارات', visualNote: 'تتصلب ألوان الطيف في خطوط طاقة ثابتة' },
    { rank: 25, tier: 'الخالد المزيف', tierKey: 'pseudo', name: 'الحقيقي', en: 'True', qi: 55800, phase: 'توحيد الطيف مع القانون الشخصي في ختم داخلي', visualNote: 'ختم قانوني دوّار يتوسط صدر المتأمل' },
    { rank: 26, tier: 'الخالد المزيف', tierKey: 'pseudo', name: 'الروح', en: 'Soul', qi: 59700, phase: 'اتساع وعاء الروح لتحمل ضغط الدورات الكونية', visualNote: 'هالة روحية شفافة تعلو التاج وتضبط النبض' },
    { rank: 27, tier: 'الخالد المزيف', tierKey: 'pseudo', name: 'الأرض', en: 'Earth', qi: 63700, phase: 'تأسيس مرساة الوجود المرتبطة بالخلايا-عوالم', visualNote: 'قاعدة لوتس صخرية نجمية ترسو تحت المتأمل' },
    { rank: 28, tier: 'الخالد المزيف', tierKey: 'pseudo', name: 'السماء', en: 'Heaven', qi: 67800, phase: 'فتح القبة القانونية العليا على النطاقات الواسعة', visualNote: 'قبة سماوية مزدوجة تظلل الأفق بأكمله' },
    { rank: 29, tier: 'الخالد المزيف', tierKey: 'pseudo', name: 'الإمبراطور', en: 'Emperor', qi: 72000, phase: 'رسوخ القانون في الدم والعظم والوعي والتشي', visualNote: 'تاج إمبراطوري من نور القانون فوق المتأمل' },
    { rank: 30, tier: 'الخالد المزيف', tierKey: 'pseudo', name: 'الطاغية', en: 'Tyrant', qi: 76300, phase: 'تحول حضور القانون إلى أمر نافذ يهيمن على النطاق', visualNote: 'موجات ضغط قانوني متتالية تشع من المركز' },
    { rank: 31, tier: 'الخالد المزيف', tierKey: 'pseudo', name: 'السيادة', en: 'Sovereign', qi: 80700, phase: 'تكثيف قانون ذاتي مستقل لا يتأثر بتبدل المحيط', visualNote: 'نواة سيادة مستقلة تحجب العواصف الخارجية' },
    { rank: 32, tier: 'الخالد المزيف', tierKey: 'pseudo', name: 'نصف خالد', en: 'Half-Immortal', qi: 85200, phase: 'ظهور أول شعرة من التشي الخالد قبل عتبة الخلود', visualNote: 'خيط ذهبي أبيض من التشي الخالد يلتف حول الدانتيان' },
    { rank: 33, tier: 'عوالم الخالد', tierKey: 'immortal', name: 'خالد', en: 'Immortal', qi: 89800, phase: 'تحول محوري: تحول التشي بالكامل إلى تشي خالد وتحديد إمكانية (1–9)', visualNote: 'نجوم الإمكانية التسع تشتعل في قوس سماوي فوق المتأمل', pivotal: true },
    { rank: 34, tier: 'عوالم الخالد', tierKey: 'immortal', name: 'خالد سماوي', en: 'Celestial Immortal', qi: 94500, phase: 'ربط التشي الخالد بسماء قانونية أعلى (يلزم إمكانية 4+)', visualNote: 'سحابة سماوية خالدة تحفّ بالهالة الكونية' },
    { rank: 35, tier: 'عوالم الخالد', tierKey: 'immortal', name: 'خالد ملكي', en: 'Immortal King', qi: 99300, phase: 'صهر القانون في ختم ملكي مهيمن (يلزم إمكانية 5+)', visualNote: 'ختم ملكي خالد يضيء في السماء العليا' },
    { rank: 36, tier: 'عوالم الخالد', tierKey: 'immortal', name: 'خالد مونارك', en: 'Immortal Monarch', qi: 104200, phase: 'بناء عرش قانوني ينسّق طبقات القوانين (يلزم إمكانية 6+)', visualNote: 'عرش هندسي من النور يحيط بالمتأمل' },
    { rank: 37, tier: 'عوالم الخالد', tierKey: 'immortal', name: 'خالد إمبراطور', en: 'Immortal Emperor', qi: 109200, phase: 'توحيد القوانين كمنظومة حكم واحدة (يلزم إمكانية 7+)', visualNote: 'حلقات جيش القوانين تدور بانتظام مطلق' },
    { rank: 38, tier: 'عوالم الخالد', tierKey: 'immortal', name: 'خالد سوبريم', en: 'Immortal Supreme', qi: 114400, phase: 'قلب قانوني صامد أمام تبدل الداو (يلزم إمكانية 8+)', visualNote: 'قلب قانوني أبيض-ذهبي ثابت وسط تقلبات الفضاء' },
    { rank: 39, tier: 'عوالم الخالد', tierKey: 'immortal', name: 'المرتبة الأسطورية (OPM)', en: 'OPM — One Perfect Man', qi: 120000, phase: 'تحول محوري: الذروة الأسطورية وإمكانية 9 الكاملة', visualNote: 'الاكتمال النجمي الأسمى واندماج جميع المسارات في سكينة مضيئة', pivotal: true }
  ];

  // Rank 23 Fledgling Spectrum (8 stages: 1 Red .. 8 Blood-Red) with exact Pseudo-Immortal ceilings
  const FLEDGLING_SPECTRUM = [
    { level: 1, id: 'red',       name: 'أحمر',        hex: '#D94343', maxRank: 25, ceilingLabel: 'الحقيقي (25)',     horizonDesc: 'اختراق سريع لكنه يغلق الطريق بعد مرتبة الحقيقي ما لم تُعد صقل الطيف.' },
    { level: 2, id: 'orange',    name: 'برتقالي',     hex: '#E07A38', maxRank: 26, ceilingLabel: 'الروح (26)',       horizonDesc: 'مستوى أقوى كيان في الكون المركزي بالبداية؛ سقفه مرتبة الروح.' },
    { level: 3, id: 'yellow',    name: 'أصفر',        hex: '#DDB945', maxRank: 27, ceilingLabel: 'الأرض (27)',       horizonDesc: 'كثافة متوسطة تفتح الطريق حتى مرساة الأرض.' },
    { level: 4, id: 'green',     name: 'أخضر',        hex: '#38A86C', maxRank: 28, ceilingLabel: 'السماء (28)',      horizonDesc: 'اتزان عالٍ يتيح بلوغ القبة السماوية.' },
    { level: 5, id: 'blue',      name: 'أزرق',        hex: '#3B8CD9', maxRank: 29, ceilingLabel: 'الإمبراطور (29)',  horizonDesc: 'طيف العباقرة المتقدمين؛ يفتح بوابة الإمبراطور.' },
    { level: 6, id: 'indigo',    name: 'نيلي',        hex: '#4F5BD5', maxRank: 30, ceilingLabel: 'الطاغية (30)',     horizonDesc: 'ضغط طيفي فائق يمتد حتى مرتبة الطاغية.' },
    { level: 7, id: 'violet',    name: 'بنفسجي',      hex: '#8A5AD8', maxRank: 31, ceilingLabel: 'السيادة (31)',     horizonDesc: 'قمة العباقرة المعتادة؛ يمتد حتى مرتبة السيادة.' },
    { level: 8, id: 'blood-red', name: 'أحمر دموي',   hex: '#C41E2A', maxRank: 39, ceilingLabel: 'مفتوح بالكامل (نصف خالد ← الخالد)', horizonDesc: 'اللون الثامن الخاص المرتبط بقانون الالتهام والمرشح الروحي؛ يفتح آفاق الخلود بالكامل.' }
  ];

  // Rank 33 Immortal Potential (1..9, exact plot.md §11 table!)
  const IMMORTAL_POTENTIALS = [
    { tier: 1, label: 'إمكانية 1', maxRank: 33, ceilingLabel: 'خالد (33) فقط',       note: 'مستقبل محدود عند عتبة الخلود الأولى.' },
    { tier: 2, label: 'إمكانية 2', maxRank: 33, ceilingLabel: 'خالد (33) فقط',       note: 'استقرار أفضل دون عبور للسماوي.' },
    { tier: 3, label: 'إمكانية 3', maxRank: 33, ceilingLabel: 'خالد (33) فقط',       note: 'ذروة المراتب المحدودة.' },
    { tier: 4, label: 'إمكانية 4', maxRank: 34, ceilingLabel: 'خالد سماوي (34)',     note: 'تفتح طريق الخالد السماوي.' },
    { tier: 5, label: 'إمكانية 5', maxRank: 35, ceilingLabel: 'خالد ملكي (35)',      note: 'تفتح طريق الختم الملكي الخالد.' },
    { tier: 6, label: 'إمكانية 6', maxRank: 36, ceilingLabel: 'خالد مونارك (36)',    note: 'تفتح طريق العرش القانوني.' },
    { tier: 7, label: 'إمكانية 7', maxRank: 37, ceilingLabel: 'خالد إمبراطور (37)',  note: 'تفتح طريق منظومة الحكم الإمبراطورية.' },
    { tier: 8, label: 'إمكانية 8', maxRank: 38, ceilingLabel: 'خالد سوبريم (38)',    note: 'قمة العباقرة الخالدين حتى السوبريم.' },
    { tier: 9, label: 'إمكانية 9 (أسطورية)', maxRank: 39, ceilingLabel: 'مفتوح حتى OPM (39)', note: 'الإمكانية الأسطورية الكاملة — الطريق مفتوح إلى One Perfect Man.' }
  ];

  // 6 Structures: EVERY structure strengthens Inner World Hosting Capacity + gives bounded direct bonuses!
  const STRUCTURES = [
    {
      id: 'sanctuary_gardens',
      name: 'جنائن الاستضافة والإسكان',
      short: 'جنائن الاستضافة',
      path: 'qi',
      maxLevel: 5,
      costs: [40, 85, 140, 220, 340],
      unlockRank: 7,
      capacityMultPerLv: 0.45, // +45% sentient hosting capacity per level!
      bonusPerLevel: '+45% سعة كائنات · +2% مساهمة طائفة',
      capText: 'يرفع فيض الأحياء + حد أقصى +10% مساهمة',
      effectDesc: 'توسع الأراضي الصالحة لاستضافة الأحياء وتكاثرها الطبيعي فترتفع مكافآت فيض الأحياء مباشرة.',
      metricKey: 'sectBonusPct',
      perLevelVal: 2
    },
    {
      id: 'spirit_vein_nexus',
      name: 'عروق التشي وشجرة الروح',
      short: 'عروق التشي',
      path: 'qi',
      maxLevel: 5,
      costs: [45, 90, 150, 240, 360],
      unlockRank: 1,
      capacityMultPerLv: 0.25,
      bonusPerLevel: '+25% سعة كائنات · +0.5% تشي',
      capText: 'حد أقصى +2.5% تشي مباشر + دعم فيض الأحياء',
      effectDesc: 'تضبط كثافة الطاقة وتزيد نسبة الصاقلين بين الكائنات المستضافة.',
      metricKey: 'qiBonusPct',
      perLevelVal: 0.5
    },
    {
      id: 'astral_law_observatory',
      name: 'مرصد الأفلاك والقوانين',
      short: 'مرصد الأفلاك',
      path: 'qi',
      maxLevel: 5,
      costs: [55, 110, 180, 280, 420],
      unlockRank: 1,
      capacityMultPerLv: 0.20,
      bonusPerLevel: '+20% سعة كائنات · +0.5% أحجار',
      capText: 'حد أقصى +2.5% أحجار مباشر + استقرار المدارات',
      effectDesc: 'يحاكي المدارات النجمية لاستقرار عدد أكبر من الكواكب المسكونة والمنظومات.',
      metricKey: 'stonesBonusPct',
      perLevelVal: 0.5
    },
    {
      id: 'soul_anchor_pavilion',
      name: 'مرساة الروح (الصندوق الساكن)',
      short: 'مرساة الروح',
      path: 'soul',
      maxLevel: 5,
      costs: [50, 100, 165, 250, 380],
      unlockRank: 1,
      capacityMultPerLv: 0.15,
      bonusPerLevel: '+15% تحمل استضافة · -3% عقوبة محنة',
      capText: 'حد أقصى -15% تخفيف محنة',
      effectDesc: 'مرشح روحي يمتص ضغط الأعداد الهائلة من الأحياء ويحمي اتزان العالم.',
      metricKey: 'tribulationReliefPct',
      perLevelVal: 3
    },
    {
      id: 'cellular_star_net',
      name: 'شبكة النجوم الخلوية (50T)',
      short: 'الشبكة الخلوية',
      path: 'body',
      maxLevel: 5,
      costs: [75, 140, 230, 350, 500],
      unlockRank: 13,
      capacityMultPerLv: 0.40,
      bonusPerLevel: '+40% سعة خلوية · +4% جوهر عالم',
      capText: 'حد أقصى +20% جوهر عالم + تسريع إيقاظ 50T خلية',
      effectDesc: 'توسع استيعاب الخلايا الخمسين تريليون فتضاعف الكائنات المستضافة وفيض المكافآت.',
      metricKey: 'essenceBonusPct',
      perLevelVal: 4
    },
    {
      id: 'law_equilibrium_dome',
      name: 'قبة التوازن القانوني',
      short: 'قبة التوازن',
      path: 'soul',
      maxLevel: 5,
      costs: [65, 130, 210, 320, 460],
      unlockRank: 9,
      capacityMultPerLv: 0.20,
      bonusPerLevel: '+20% سعة متوازنة · +1% سقف قلب الداو',
      capText: 'حد أقصى +5% سقف قلب الداو (إجمالي ≤ 25%)',
      effectDesc: 'توازن الضغط بين اتساع الخلايا-عوالم واتساع العالم الأصلي لرفع سقف الاستيعاب.',
      metricKey: 'daoCapBonusPct',
      perLevelVal: 1
    }
  ];

  function trimDec(v) {
    if (v >= 100) return Math.round(v).toLocaleString('en-US');
    if (v >= 10) return v.toFixed(1).replace(/\.0$/, '');
    return v.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  }

  // Format arbitrarily large numbers using Custom Cultivation Cosmic Units (or scientific mode if requested)
  function formatArabicScale(n, mode) {
    if (!Number.isFinite(n) || n <= 0) return '0';
    if (n < 1000) return Math.round(n).toLocaleString('en-US');
    const exp = Math.floor(Math.log10(n));
    if (mode === 'scientific' && exp >= 15) {
      const m = n / Math.pow(10, exp);
      return m.toFixed(2).replace(/\.00$/, '') + ' × 10^' + exp;
    }
    // Find highest cosmic unit <= exp
    let chosen = COSMIC_UNITS[0];
    for (let i = COSMIC_UNITS.length - 1; i >= 0; i--) {
      if (exp >= COSMIC_UNITS[i].exp) {
        chosen = COSMIC_UNITS[i];
        break;
      }
    }
    const scaled = n / Math.pow(10, chosen.exp);
    if (scaled >= 1000) {
      // Beyond 10^51: express in multiples of مُطلَق with compact tier
      const overExp = exp - 48;
      return trimDec(n / Math.pow(10, exp)) + ' مُطلَق^' + overExp;
    }
    return trimDec(scaled) + ' ' + chosen.name;
  }

  function formatCompact(n, mode) {
    return formatArabicScale(n, mode);
  }

  function formatScientificExact(n) {
    if (!Number.isFinite(n) || n <= 0) return '0';
    if (n < 1e6) return Math.round(n).toLocaleString('en-US');
    const exp = Math.floor(Math.log10(n));
    const m = n / Math.pow(10, exp);
    return m.toFixed(2).replace(/\.00$/, '') + ' × 10^' + exp;
  }

  function createDefaultState() {
    return {
      rank: 7, // User's live current rank: التحول الملكي
      daoHeart: 81.68,
      tribulationActive: false,
      worldEssence: 420,
      scope: 'total', // 'total' | 'primary' | 'cells'
      unitMode: 'cosmic', // 'cosmic' | 'scientific'
      fledglingColorLevel: 8, // 1..8 (Active ONLY at Rank >= 23! Default 8 = Blood-Red full horizon)
      immortalPotential: 9,   // 1..9 (Active ONLY at Rank >= 33! Default 9 = OPM full horizon)
      levels: {
        sanctuary_gardens: 1,
        spirit_vein_nexus: 2,
        astral_law_observatory: 1,
        soul_anchor_pavilion: 1,
        cellular_star_net: 0,
        law_equilibrium_dome: 0
      }
    };
  }

  function computeHostingMultiplier(levels) {
    const lv = levels || {};
    let mult = 1;
    for (const s of STRUCTURES) {
      mult += (lv[s.id] || 0) * s.capacityMultPerLv;
    }
    return mult;
  }

  function computeWeather(daoHeart, tribulationActive) {
    if (tribulationActive) {
      return {
        id: 'tribulation',
        label: 'عاصفة المحنة اليومية',
        tone: 'danger',
        desc: 'اضطراب قانوني عابر يضغط على استقرار الاستضافة؛ خلوة واحدة تهدّئ الأفق.'
      };
    }
    if (daoHeart >= 80) {
      return {
        id: 'radiant',
        label: 'صفاء فلكي ونسيم يشمي',
        tone: 'jade',
        desc: 'قلب الداو مستقر؛ القوانين الداخلية متناغمة والكائنات الواعية تزدهر في أبهى حال.'
      };
    }
    if (daoHeart >= 60) {
      return {
        id: 'calm',
        label: 'سكون غائم خفيف',
        tone: 'gold',
        desc: 'استقرار جيد مع ضباب خفيف عند أطراف العالم؛ قليل من الانضباط يرفع الصفاء.'
      };
    }
    return {
      id: 'turbulent',
      label: 'رياح قلق وضغط قانوني',
      tone: 'danger',
      desc: 'انخفاض قلب الداو يبطئ ازدهار الأحياء؛ التزم بورد المحاسبة لتهدئة الأجواء.'
    };
  }

  function computeSimulation(state) {
    const rank = Math.max(1, Math.min(39, Math.round(state.rank || 7)));
    const realm = REALMS[rank - 1];
    const lv = state.levels || {};
    const weather = computeWeather(state.daoHeart, state.tribulationActive);
    const hostingMult = computeHostingMultiplier(lv);
    const stabilityFactor = (state.tribulationActive ? 0.90 : 1.0) * (0.82 + (state.daoHeart / 100) * 0.28);
    const cellBoost = 1 + (lv.cellular_star_net || 0) * 0.25;

    // 1. Breakthrough Gates (Strictly lore-accurate!)
    const fledglingIdx = Math.max(0, Math.min(7, (state.fledglingColorLevel || 8) - 1));
    const fledglingSpec = FLEDGLING_SPECTRUM[fledglingIdx];
    const potentialIdx = Math.max(0, Math.min(8, (state.immortalPotential || 9) - 1));
    const immortalPot = IMMORTAL_POTENTIALS[potentialIdx];

    const isFledglingActive = rank >= 23;
    const isImmortalActive = rank >= 33;

    // Effective ceiling warning if user previews a rank higher than their chosen Fledgling color or Immortal Potential allows
    let horizonBlocked = false;
    let horizonMessage = '';
    if (rank > fledglingSpec.maxRank) {
      horizonBlocked = true;
      horizonMessage = 'سقف طيف الناشئ المختار (' + fledglingSpec.name + ') يتوقف عند ' + fledglingSpec.ceilingLabel + ' — كثّف الطيف نحو الأحمر الدموي لفتح الطريق.';
    } else if (rank >= 34 && rank > immortalPot.maxRank) {
      horizonBlocked = true;
      horizonMessage = 'سقف ' + immortalPot.label + ' يتوقف عند ' + immortalPot.ceilingLabel + ' — ارفع الإمكانية عند اختراق الخالد لفتح المراتب الأعلى.';
    }

    // 2. Awakened Cellular Worlds out of 50 Trillion (unlocks at Rank 13 Foundation Building)
    let awakenedCells = 0;
    if (rank >= 13) {
      const cellProgress = Math.min(1, (rank - 12) / 10);
      const curve = Math.pow(cellProgress, 1.85);
      awakenedCells = Math.min(
        TOTAL_CELLS_STANDARD,
        Math.max(1e9, Math.round(TOTAL_CELLS_STANDARD * curve * Math.min(1.5, cellBoost)))
      );
      if (rank >= 22) awakenedCells = TOTAL_CELLS_STANDARD;
    }

    // 3. Primary Inner World (Qi Path)
    const primary = { beings: 0, planets: 0, starSystems: 0, galaxies: 0, universes: 0, multiverses: 0, hyperverses: 0, omniverses: 0 };
    const popFactor = hostingMult * stabilityFactor;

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
      primary.planets = Math.round(1.2e4 * Math.pow(18, Math.min(expStep, 12)) * popFactor);
      primary.starSystems = rank >= 15 ? Math.round(primary.planets / 4.2) : Math.round(3200 * expStep);
      primary.galaxies = rank >= 17 ? Math.round(primary.starSystems / 8e4) || Math.round(12 * Math.pow(8, rank - 13)) : Math.round(10 * Math.pow(3, rank - 12));
      primary.universes = rank >= 19 ? Math.round(Math.pow(10, Math.min(18, (rank - 18) * 1.45)) * 12) : 0;
      primary.multiverses = rank >= 20 ? Math.round(Math.pow(10, Math.min(15, (rank - 19) * 1.35)) * 4) : 0;
      primary.hyperverses = rank >= 21 ? Math.round(Math.pow(10, Math.min(13, (rank - 20) * 1.25)) * 2) : 0;
      primary.omniverses = rank >= 22 ? Math.round(Math.pow(10, Math.min(11, (rank - 21) * 1.15))) : 0;
      primary.beings = primary.planets * 2.6e8 * (1 + (rank - 13) * 0.15);
    }

    // 4. 50 Trillion Cellular Worlds (Body Path)
    const cells = {
      awakened: awakenedCells,
      ratioPct: (awakenedCells / TOTAL_CELLS_STANDARD) * 100,
      beings: 0, planets: 0, starSystems: 0, galaxies: 0, universes: 0, multiverses: 0, hyperverses: 0, omniverses: 0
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
      cells.universes = awakenedCells * 10; // 1 Central + 9 Satellite per cell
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

    const total = {
      beings: primary.beings + cells.beings,
      planets: primary.planets + cells.planets,
      starSystems: primary.starSystems + cells.starSystems,
      galaxies: primary.galaxies + cells.galaxies,
      universes: primary.universes + cells.universes,
      multiverses: primary.multiverses + cells.multiverses,
      hyperverses: primary.hyperverses + cells.hyperverses,
      omniverses: primary.omniverses + cells.omniverses
    };

    // 5. Living Beings -> Bounded Scaling Rewards ("فيض الأحياء")
    // Logarithmic over hosted sentient beings + Hosting Capacity multiplier, strictly capped so zero exploits!
    const beingsLog = total.beings > 10 ? Math.log10(total.beings) : 0; // ~4.7 at rank 7, ~48 at rank 39
    const capacityBonusFactor = Math.min(1.6, 0.85 + (hostingMult - 1) * 0.14);
    const livingQiPct = total.beings > 0 ? Math.min(5.5, Number(((beingsLog / 48) * 4.2 * capacityBonusFactor).toFixed(2))) : 0;
    const livingStonesPct = total.beings > 0 ? Math.min(2.5, Number(((beingsLog / 48) * 1.9 * capacityBonusFactor).toFixed(2))) : 0;
    const livingEssencePct = total.beings > 0 ? Math.min(10.0, Number(((beingsLog / 48) * 7.5 * capacityBonusFactor).toFixed(1))) : 0;

    // Max theoretical hosting capacity at current realm + structures (shows fill bar!)
    const maxCapacityBeings = Math.max(1000, total.beings * 1.18);
    const capacityFillPct = total.beings > 0 ? Math.min(100, Math.round((total.beings / maxCapacityBeings) * 100)) : 0;

    // Direct structure passives + Living Yield = Total Active Passives (strict hard caps!)
    const structQiPct = Math.min(2.5, (lv.spirit_vein_nexus || 0) * 0.5);
    const structStonesPct = Math.min(2.5, (lv.astral_law_observatory || 0) * 0.5);
    const structEssencePct = Math.min(20, (lv.cellular_star_net || 0) * 4);

    const passives = {
      livingQiPct,
      livingStonesPct,
      livingEssencePct,
      structQiPct,
      structStonesPct,
      qiBonusPct: Number(Math.min(8.0, livingQiPct + structQiPct).toFixed(2)),
      stonesBonusPct: Number(Math.min(5.0, livingStonesPct + structStonesPct).toFixed(2)),
      tribulationReliefPct: Math.min(15, (lv.soul_anchor_pavilion || 0) * 3),
      sectBonusPct: Math.min(10, (lv.sanctuary_gardens || 0) * 2),
      essenceBonusPct: Number(Math.min(30, structEssencePct + livingEssencePct).toFixed(1)),
      daoCapBonusPct: Math.min(5, (lv.law_equilibrium_dome || 0) * 1),
      hostingMult: Number(hostingMult.toFixed(2)),
      maxCapacityBeings,
      capacityFillPct
    };

    // 6. Cultivator Census Pyramid
    const activeMetrics = state.scope === 'primary' ? primary : state.scope === 'cells' ? cells : total;
    const census = [];
    const maxHostedRank = rank <= 2 ? 0 : Math.min(rank - 1, 38);

    if (maxHostedRank >= 1 && total.beings > 0) {
      const cultRate = Math.min(0.28, 0.12 + (lv.spirit_vein_nexus || 0) * 0.015 + rank * 0.002);
      const totalCultPrimary = primary.beings * cultRate;
      const totalCultCells = cells.beings * cultRate;
      const decay = maxHostedRank <= 6 ? 3.2 : maxHostedRank <= 15 ? 4.4 : 5.8;
      let weightSum = 0;
      const weights = [];
      for (let r = 1; r <= maxHostedRank; r++) {
        const w = Math.pow(decay, maxHostedRank - r);
        weights.push({ r, w });
        weightSum += w;
      }
      for (let i = weights.length - 1; i >= 0; i--) {
        const item = weights[i];
        const share = item.w / weightSum;
        const pCount = Math.floor(totalCultPrimary * share);
        const cCount = Math.floor(totalCultCells * share);
        const finalPrimary = (i === weights.length - 1 && (pCount + cCount) < 1 && primary.beings > 1000) ? Math.max(1, Math.min(3, rank - 5)) : pCount;
        const finalSum = finalPrimary + cCount;
        if (finalSum <= 0) continue;
        const rDef = REALMS[item.r - 1];
        census.push({
          rank: item.r,
          name: rDef.name,
          tier: rDef.tier,
          tierKey: rDef.tierKey,
          primaryCount: finalPrimary,
          cellsCount: cCount,
          totalCount: finalSum,
          sharePct: share * 100,
          isApex: i === weights.length - 1
        });
      }
    }

    // 7. Three-Path Equilibrium (Body vs Qi vs Soul — plot.md §2.1)
    const qiPathScore = Math.min(100, Math.round(36 + rank * 1.35 + ((lv.spirit_vein_nexus || 0) + (lv.sanctuary_gardens || 0)) * 2.5));
    const bodyPathScore = rank < 13
      ? Math.round(18 + rank * 2.2)
      : Math.min(100, Math.round(46 + ((rank - 12) / 27) * 40 + (lv.cellular_star_net || 0) * 3));
    const soulPathScore = Math.min(100, Math.round(state.daoHeart * 0.85 + (lv.soul_anchor_pavilion || 0) * 3 + (lv.law_equilibrium_dome || 0) * 2));
    const pressureGap = Math.abs(qiPathScore - bodyPathScore);
    const equilibriumPct = Math.max(40, Math.min(100, Math.round(100 - pressureGap * 0.65 - (state.tribulationActive ? 14 : 0) + (lv.law_equilibrium_dome || 0) * 2)));

    // Aura color: Pure Jade/Cyan/Gold BEFORE Rank 23; Fledgling Spectrum color ONLY at Rank 23..32; Immortal Gold-White at Rank 33+!
    let auraColor = '#36C191';
    let auraLabel = 'هالة التشي النقي';
    if (rank >= 33) {
      auraColor = '#F2D078';
      auraLabel = 'تشي خالد · ' + immortalPot.label;
    } else if (rank >= 23) {
      auraColor = fledglingSpec.hex;
      auraLabel = 'طيف الناشئ · ' + fledglingSpec.name;
    } else if (rank >= 13) {
      auraColor = '#4CB9CE';
      auraLabel = 'نور الشبكة الخلوية (50T)';
    }

    return {
      rank,
      realm,
      isPivotal: PIVOTAL_RANKS.has(rank),
      passives,
      weather,
      primary,
      cells,
      total,
      activeMetrics,
      census,
      totalCultivators: census.reduce((acc, row) => acc + row.totalCount, 0),
      apexCultivator: census.length > 0 ? census[0] : null,
      paths: { qi: qiPathScore, body: bodyPathScore, soul: soulPathScore, equilibriumPct },
      fledgling: { active: isFledglingActive, current: fledglingSpec, level: fledglingSpec.level },
      immortal: { active: isImmortalActive, current: immortalPot, tier: immortalPot.tier },
      horizon: { blocked: horizonBlocked, message: horizonMessage },
      aura: { hex: auraColor, label: auraLabel },
      // Backwards compatibility for w01..w10
      spectrum: isFledglingActive ? fledglingSpec : { id: 'jade', name: 'تشي يشمي', hex: auraColor },
      spectrumIndex: isFledglingActive ? fledglingIdx : 3
    };
  }

  function canUpgrade(state, structureId) {
    const def = STRUCTURES.find((s) => s.id === structureId);
    if (!def) return { ok: false, reason: 'معلم غير معروف' };
    const lv = (state.levels && state.levels[structureId]) || 0;
    if (lv >= def.maxLevel) return { ok: false, reason: 'بلغ المستوى الأقصى' };
    if (state.rank < def.unlockRank) {
      const req = REALMS[def.unlockRank - 1];
      return { ok: false, reason: 'يفتح عند ' + req.name + ' (رتبة ' + def.unlockRank + ')' };
    }
    const cost = def.costs[lv];
    if (state.worldEssence < cost) return { ok: false, reason: 'يلزم ' + cost + ' جوهر عالم' };
    return { ok: true, cost, nextLevel: lv + 1 };
  }

  function applyUpgrade(state, structureId) {
    const check = canUpgrade(state, structureId);
    if (!check.ok) return false;
    state.worldEssence -= check.cost;
    state.levels[structureId] = check.nextLevel;
    return true;
  }

  const PRESET_RANKS = [
    { rank: 7,  label: 'حالي · 7 (التحول الملكي)' },
    { rank: 13, label: '13 · بناء الأساس (50T)' },
    { rank: 14, label: '14 · الكارثة 1' },
    { rank: 17, label: '17 · الكارثة 4 (المجرة)' },
    { rank: 19, label: '19 · الكارثة 6 (الكون)' },
    { rank: 22, label: '22 · الكارثة 9 (أومني)' },
    { rank: 23, label: '23 · الناشئ (ذيول الطيف)' },
    { rank: 33, label: '33 · خالد (إمكانية 1–9)' },
    { rank: 39, label: '39 · OPM الأسطوري' }
  ];

  global.InnerWorldEngine = {
    TOTAL_CELLS_STANDARD,
    COSMIC_UNITS,
    PIVOTAL_RANKS,
    REALMS,
    FLEDGLING_SPECTRUM,
    IMMORTAL_POTENTIALS,
    STRUCTURES,
    PRESET_RANKS,
    formatArabicScale,
    formatCompact,
    formatScientificExact,
    createDefaultState,
    computeWeather,
    computeSimulation,
    canUpgrade,
    applyUpgrade
  };
})(window);
