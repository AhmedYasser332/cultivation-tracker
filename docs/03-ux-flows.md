# Stage 3 — UX & User Flows Specification

> **Status:** Ready for Stage 3 Multi-Model Gate Review (`stage_3`).
> **Approved Visual Reference:** [p26-floating-scroll-atlas.html](file:///d:/Ahmed/Projects/cultivation/prototypes/p26-floating-scroll-atlas.html) (Round 3 synthesis of `#14` + `#22` + `#24`, with hideable Right Realm Atlas, 12-theme engine, and configurable bottom/top navigation).
> **Requirements Baseline:** [docs/02-requirements.md](file:///d:/Ahmed/Projects/cultivation/docs/02-requirements.md) (`FR-01`–`FR-12`, `US-01`–`US-14`, `NFR-01`–`NFR-09`).

---

## 1. Locked Visual Direction & Design System Contract

Every decision below was explicitly confirmed by the user across three prototype rounds (29 standalone Arabic RTL HTML prototypes in `prototypes/`).

| ID | Confirmed Design Decision | Specification |
| :--- | :--- | :--- |
| **`UX-D1`** | **Canonical Layout Base (`p26`)** | Synthesis of `#14` (circular Qi meridian ring + mountain silhouette valley + crisp editorial ledger strip), `#22` (dual-tone dark upper horizon transitioning into calm light reading paper), and `#24` (sticky right-edge vertical realm progression panel). |
| **`UX-D2`** | **Dual-Tone Comfort Architecture** | Upper **Sky Band** (`var(--sky-bg)`) houses utility controls, circular Qi ring, monumental realm title, breakthrough action, and 5-bracket stamina mini-ladder, bridging via a layered SVG mountain silhouette into the calm lower **Earth Canvas** (`var(--canvas)`). |
| **`UX-D3`** | **3-State Hideable Right Realm Atlas** | On Desktop (`>= 901px`), the right-edge (`inline-start` in RTL) Realm Atlas supports 3 user-controlled states: **Expanded (`300px`)**, **Collapsed Rail (`72px`)**, and **Fully Hidden (`0px`, content takes full width)**. Toggleable anytime from inside the panel, a **single** header toggle button (`إخفاء المراتب` / `إظهار المراتب`, rendered in the Sticky Top Bar when `data-nav="top"` OR in the Sky Utility Row when `data-nav="bottom"`, never duplicated), and Settings. Persisted **per-device only** in `localStorage` (`ct_atlas_state`). On Mobile (`<= 900px`), renders as a compact collapsible strip inside the Sky Band. |
| **`UX-D4`** | **Configurable Section Navigation** | Settings lets the user switch between **Floating Bottom Command Dock (Default)** and **Fixed Sticky Top Bar**. Persisted **per-device only** (`ct_nav_position`) so desktop and mobile layouts never overwrite each other. See §2.1 for exact Desktop & Mobile matrix. |
| **`UX-D5`** | **12-Theme Xianxia Engine** | 12 curated, identity-authentic themes (5 Dual-Tone, 4 Full Dark, 3 Full Light) switchable live from Settings and a 1-click top-bar quick-picker modal (`الثيمات (12)`), synced server-side across devices + cached in `localStorage` for zero-flash hydration. Default: **`starlight-paper` (سماء النجوم والورق)**. |
| **`UX-D6`** | **Arabic RTL & Typography Hygiene** | `<html lang="ar" dir="rtl">`. Display font: **`Amiri`** (`700`) for realm names and ceremonial titles; UI font: **`IBM Plex Sans Arabic`** (`400/500/600/700`). Strict `letter-spacing: 0` on all Arabic script; zero italics; consistent Western numerals via `'ar-EG-u-nu-latn'` / `numberingSystem: 'latn'` with `<bdi dir="ltr">` around signed deltas (`+305 Qi`, `-12`), dates, and Latin strings + `font-variant-numeric: tabular-nums`; logical CSS properties (`margin-inline`, `padding-inline`, `border-inline`, `inset-inline`) throughout; dual Arabic + English realm names. |
| **`UX-D7`** | **Craft Floor & Anti-Slop Rules** | Zero kickers/eyebrows above headings; zero nested cards; zero gradient text; zero one-sided accent borders on rounded boxes; zero emoji/Unicode icons (consistent-stroke SVGs only); custom-themed browser surfaces (`::selection`, `caret-color`, `scrollbar-color`, `:focus-visible`). |
| **`UX-D8`** | **Halal Lore & Audio Invariants (`NFR-06`)** | Zero divine terms (`God`, `Deity`, `Godhood`, `Omnipotent`), shirk, gambling, alcohol (*Spirit Tea / Elixirs* only), or "creating souls/worlds from nothing". **Zero music or melodic chimes**; reuses Mohasba's curated natural non-musical sound library (`water_drop`, `cave_drops`, `pebble_tap`, `soft_wood`, `paper_rustle`, `mountain_stream`, `rain_leaves`) with Sound Picker, Test button, and Volume slider in Settings (default **OFF**). |

### 1.1 Curated 12-Theme Catalogue (Token Contract for `DESIGN.md`)

All 12 themes share an identical semantic token contract (`--sky-*`, `--mtn-*`, `--spine-*`, `--canvas`, `--surface`, `--surface-lift`, `--hairline`, `--hairline-strong`, `--ink`, `--ink-soft`, `--ink-muted`, `--jade*`, `--gold*`, `--crimson*`, `--backdrop`, `--shadow`) with mandatory WCAG AA contrast (`>= 4.5:1` body/placeholder text, `>= 3:1` large display/UI components) and hue-tinted secondary text (never flat un-tinted gray).

| Group | Theme IDs & Arabic Labels | Visual Mood |
| :--- | :--- | :--- |
| **Dual-Tone (5)** *(Dark Top → Light Body)* | **`starlight-paper`** (سماء النجوم والورق — **Default**) · `jade-horizon` (أفق اليشم والحبر) · `crimson-ink` (ختم الحبر القرمزي) · `amber-dusk` (غسق الكهرمان والورق) · `celadon-mist` (ضباب السيلادون) | Midnight/obsidian sky hero over high-comfort light paper reading surface. |
| **Full Dark (4)** | `obsidian-jade` (اليشم الأسود الليلي) · `midnight-astrum` (المرصد الليلي) · `crimson-forge` (فرن الطيف الدموي) · `pine-monastery` (صومعة الصنوبر) | Low-glare nocturnal cultivation palettes for late-night sessions. |
| **Full Light (3)** | `monochrome-scroll` (لفافة الحبر الصافي) · `warm-parchment` (مخطوطة الداو الدافئة) · `frost-lotus` (اللوتس الجليدي) | Pure daylight editorial calligraphy & parchment readability. |

---

## 2. Information Architecture & Dual-Viewport Shell

```text
Cultivation Tracker (Single-Owner PWA)
├── /login                          Single-owner password login (HttpOnly session cookie)
└── / (Authenticated App Shell)
    ├── Right Realm Atlas Panel     [Desktop: Expanded 300px | Collapsed 72px | Hidden]
    │                               [Mobile <=900px: Collapsible Sky Strip]
    ├── Upper Sky Band              Utility bar (Sync status, Quota x/12, Themes 12, Atlas toggle, Manual +)
    │                               + Hero (Circular Qi Ring, Realm Title AR/EN, Breakthrough CTA, 5-Bracket Stamina Bar)
    │                               + SVG Mountain Silhouette Horizon Bridge
    ├── Primary Navigation          4 Sections (Floating Bottom Dock [default] OR Fixed Top Bar)
    │   ├── المحراب (Sanctum)       KPI strip, Quarantine Inbox banner (if pending), Today/7d Seclusion Blocks,
    │   │                           Stamina Personal Bests, Novel Gate Quick Panel, Day-1 Onboarding Checklist (if new)
    │   ├── السوق   (Shop)          Chapter Unlock Bundles (1/5/10), Direct Next-Chapter Unlock, Custom Rewards CRUD
    │   ├── السجل   (Ledger)        Filterable immutable ledger (All / Toggl / Timestripe / Mohasba / Manual / Spend / Audit)
    │   └── الإعدادات (Settings)    Appearance (12 Themes, Nav Pos, Atlas, Sound), Connectors & Rules,
    │                               Seclusion Curve & Live Preview, Economy & 24h Cooling-Off Queue,
    │                               Realm Pacing + JSON Import/Export + Full Backup/Restore
    └── Overlays (Modals / Drawers) Breakthrough Ritual, Manual Quick Entry, Quarantine Review Drawer,
                                    12-Theme Quick Picker, Mohasba 401 Reconnect Modal, Sync Diagnostics Drawer
```

### 2.1 Desktop vs. Mobile (`360px`) Navigation & Shell Parity Matrix (`NFR-05`)

| Setting / Component | Desktop (`>= 901px`) | Mobile (`360px` – `900px`) |
| :--- | :--- | :--- |
| **Nav = Bottom Dock (Default)** | Floating pill dock centered over the main column (`sticky` / `fixed` bottom `14px`), auto-centers when Atlas collapses/hides; `>= 44px` items. | Full-width pinned bottom navigation bar (`grid-template-columns: repeat(4, 1fr)`, `>= 44px` tap targets, `padding-bottom: env(safe-area-inset-bottom)`). |
| **Nav = Fixed Top Bar** | Sticky full-width top bar (`inset-block-start: 0`, `z-index: 45`) holding 4 tabs + the single `إخفاء/إظهار المراتب` button; bottom dock hidden and Sky Utility Row omits the duplicate Atlas button. | Sticky compact top bar (`4` equal-width `>= 44px` tabs); mobile bottom bar hidden so bottom viewport stays clear. |
| **Right Realm Atlas** | Sticky right (`inline-start`) column: `300px` Expanded, `72px` Collapsed (rank circle numbers with `title`/`aria-label`; clicking any rank circle opens a compact realm popover or expands the rail so clicks always give feedback), or `0px` Hidden. | Collapsible accordion strip directly below Sky Utility Row (`أطلس المراتب · بناء الأساس (13/39)`) expanding inline (`max-height: 240px` scrollable) without horizontal overflow. |
| **Viewport & Touch Floor** | Zero overflow at `100%` and `125%` Windows DPI scaling. All `p26` prototype sub-44px controls (`.l-tab` `36px`, `.collapse-btn`/`.hide-btn`/`.pill-btn` `40px`, `.r-item` `42px`) MUST be bumped to `>= 44px` in Stage 7. | Strict **zero horizontal overflow at `360px`**, `box-sizing: border-box`, wrapped flex/grid rows, `>= 44px` tap targets on every control, and max 3 compact controls in the Sky Utility Row (`[حالة المزامنة x/12]`, `[الثيمات]`, `[+ يدوي]`) so utility controls stay on 1–2 compact lines. |

---

## 3. Screen-by-Screen UX Specifications (Cultivation Tracker)

### 3.1 Login & Cold-Start Day-1 Onboarding (`FR-01`, `US-01`)
- **Login Screen (`/login`):** Centered single-column dark-sky card over subtle mountain silhouette. Single password field (or owner username + password), show/hide toggle (`>= 44px`), submit button (`دخول المحراب`), inline rate-limit/invalid-password feedback (`بيانات الدخول غير صحيحة` / `محاولات كثيرة، انتظر N دقيقة`). Never exposes account creation or public links.
- **Cold-Start Day-1 Guided Banner (on `المحراب` when no connector is configured or `gate_initialized = false`):**
  - Displays a clean 3-step dismissible checklist above the empty sessions list:
    1. **ربط المصادر:** Configure Toggl Track, Timestripe, and/or Mohasba in `الإعدادات` (each independently optional).
    2. **تثبيت نقطة البداية للرواية:** Set initial `grandfathered_until_chapter` (e.g., `400`) and confirm `تفعيل البوابة` (`gate_initialized = true`, clearly explaining that *future* gate-loosening edits require 24h Cooling-Off).
    3. **تخصيص الواجهة:** Choose preferred theme (12 options) and navigation bar position (bottom/top).
  - Even with zero connectors linked, Manual Quick Entry works immediately so Day-1 feels functional, never broken.

### 3.2 App Shell — Right Realm Atlas & Sky Hero (`FR-07`, `FR-11`, `US-07`)
- **Right Realm Atlas Panel:**
  - Header: `أطلس المراتب` + `إخفاء` (full hide) + Collapse icon (`300px` ↔ `72px`).
  - Overall progress meter: `تقدم المسار الكلي` (`13 / 39` + linear bar).
  - View toggle: **`موقعي (حالي ± 4)`** (default neighborhood around active rank) vs **`الكل (39)`** (scrollable canonical 39 realms from Rank `1` Condensing Pulse through Rank `39` OPM).
  - Row visual states: `passed` (accent circle + check), `current` (gold badge + `أنت هنا`), `upcoming` (muted outline). Clicking any realm updates the pinned footer Inspector (Arabic + English name, cumulative Qi threshold, lore note, status).
- **Sky Hero Band:**
  - **Utility Row (Compact, Zero Mobile Bloat):** Combines all 3 connectors into **one single Sync Status + Toggl Quota pill** (e.g., `● مزامنة · Toggl 6/12` with amber/crimson dot if any connector degraded; clicking opens the **Sync Diagnostics Drawer** containing per-source last run, status, fetched count, deltas, error code, and the `مزامنة الآن` button with 2-min manual cooldown countdown), alongside `الثيمات (12)`, `تسجيل يدوي`, and (on desktop when `data-nav="bottom"` ONLY) `إخفاء/إظهار المراتب`. Logout (`تسجيل الخروج`) is accessible inside Settings (§3.6) and the Sync/Account menu.
  - **Circular Qi Meridian Ring (`184px`):** Displays `%` toward next realm + `current_in_realm / step_delta Qi` (and cumulative Qi on hover/sub-label).
    - **Qi Deficit State (`FR-07` Non-Demotion Invariant):** If a 7-day reversal or `realm_pacing_scale` increase pushes `cumulative_qi` below the current realm's threshold, `current_realm_rank` NEVER demotes; the ring floors cleanly at **`0%`**, shifts arc stroke to muted crimson/amber, and displays an explicit **`عجز طاقة (-N Qi)`** badge explaining how much Qi is needed to resume positive progress.
    - **Realm 23 (Fledgling) 8-Color Spectrum (`plot.md` §6 & `FR-07`):** While in Realm 23, an 8-segment horizontal Fledgling Spectrum progress strip renders beneath the realm subtitle in the exact canonical sequence **`أحمر ← برتقالي ← أصفر ← أخضر ← أزرق ← نيلي ← بنفسجي ← أحمر دموي`** (`Red → Orange → Yellow → Green → Blue → Indigo → Violet → Blood-Red`), lighting segments progressively from `0%` to `100%` ending in Blood-Red.
    - **Realm 39 (`OPM`) Terminal Apex State:** At Rank `39/39` (`nextRealm = null`, `step_delta = null`), the Qi Ring renders **`100%`** (`الذروة القصوى · إجمالي N Qi`) with zero `NaN%` division, and replaces the Breakthrough CTA with a calm Apex completion badge (while still transitioning to the Qi Deficit state if `realm_pacing_scale` is later raised above `cumulative_qi`).
  - **Breakthrough CTA (`محاولة الاختراق` — 4 Explicit States):**
    1. **Accumulating (`Qi < 100%`):** Disabled with remaining Qi hint (`متبقي N Qi`).
    2. **Dao Heart Blocked (`Qi >= 100%` AND `require_dao_heart_for_breakthrough = true` AND `dao_heart_score < min_breakthrough_dao_heart`):** Displays muted amber state **`عنق الزجاجة · مطلوب قلب الداو ≥ X% (الحالي Y%)`**; excess Qi continues accumulating without loss while Breakthrough confirmation stays blocked until Dao Heart meets the threshold.
    3. **Ready (`Bottleneck Reached`):** Solid ceremonial crimson CTA (`محاولة الاختراق`); if a large sync overflows multiple realms (`FR-07`), displays badge `N اختراقات جاهزة`.
    4. **Terminal Apex (`Rank 39 / OPM`):** Replaces CTA with non-interactive Apex completion badge (`اكتمل المسار · المرتبة الأسطورية OPM`).
  - **Stamina Mini-Ladder (`FR-02`, `US-02`):** Compact 5-bar escalation indicator (`30د ×0.70`, `1س ×1.30`, `2س ×1.90`, `3س ×2.50`, `4س ×3.20`) highlighting today's longest continuous Seclusion Block, plus an explicit **`+4س ×1.00 (تخفيف الإرهاق)`** 6th-bracket pill badge whenever a session exceeds `240m` (`[240,∞)` Anti-Burnout Taper).

### 3.3 المحراب (Sanctum — Home Workspace) (`FR-02`, `FR-06`, `FR-11`, `US-02`, `US-03`, `US-13`)
- **4-Cell Hairline KPI Strip:**
  1. **الأحجار الروحية (`Spirit Stones`):** Balance (`tabular-nums`) + manual daily cap (`x / 24 اليوم`). If balance `< 0`, switches to crimson **`دين تسوية (-N حجر)`** state (`402 RECONCILIATION_DEBT`).
  2. **تذاكر الفصول (`Chapter Credits`):** Available credits + next locked chapter (`الفصل 401 مقفل`).
  3. **قلب الداو (`Dao Heart`):** 7 completed Mohasba logical days `%` + active positive-only Qi bonus (`+0%`..`+20% Qi`). If Mohasba returns `401`, shows inline **`يلزم إعادة الربط`** button opening the 1-click reconnect modal.
  4. **أفضل خلوة متصلة (`Personal Best`):** Displays **Verified Toggl PB** (primary) and **Overall PB** (secondary, if a manual entry exceeds Toggl) tracking growth toward the 3–4h goal (`FR-11`, `US-13`).
- **Read-Only "Active Seclusion" Pill (Conditional — `FR-02`):** Whenever Toggl reports a currently running timer (`duration < 0`), displays a calm read-only status strip above today's sessions (`خلوة نشطة الآن في Toggl · [اسم المشروع] · N دقيقة — تُحتسب تلقائيًا فور الإيقاف`) with `0` Qi/Stones credited until stopped.
- **Pending Quarantine Banner (Conditional — `FR-02`, `US-03`):**
  - Renders prominently above sessions whenever any Toggl entry exceeds `quarantine_threshold` (`> 360m` default): `"يوجد N جلسة Toggl تتجاوز 6 ساعات بانتظار المراجعة (0 طاقة/أحجار محتسبة حتى التأكيد)"` + **`مراجعة الحجر الصحي`** button opening the **Quarantine Review Drawer**:
    - Shows entry title, project, raw `start → stop` duration.
    - All three actions use the `sessionStorage`-pinned `Idempotency-Key` lifecycle (§3.4) **and send optimistic precondition `expected_status = 'pending'`** (on `409 Conflict` from another device, refresh the drawer cleanly instead of double-applying):
      1. **`تحديد المدة الحقيقية (Cap)`** (recommended default): numeric minute input strictly bounded to **`1 <= capped_duration <= raw_duration`** (showing an extra warning confirmation if `capped_duration > quarantine_threshold`), with live recalculated `effective_stop = start + capped_duration` and exact stitched Qi/Stones preview.
      2. **`اعتماد المدة كاملة (Approve Full)`**: requires confirmation checkbox for `> 6h` entries.
      3. **`استبعاد الجلسة (Dismiss)`**: marks dismissed with `0` Qi/Stones permanently.
- **2-Column Editorial Workspace (stacks vertically `<= 1040px`):**
  - **Primary Column — Seclusion Blocks & Stamina Trend (`US-02`, `US-13`):**
    - Toggle tabs: **`اليوم`** | **`آخر 7 أيام`** (showing per-block active duration, stitch count + excluded micro-break minutes e.g. `فصلان مدمجان · استراحة 5 د مستبعدة`, bracket multiplier, Dao Heart Qi bonus snapshot, and net `+Qi` / `+Stones`).
    - Compact 7-day breakdown bar summarizing earnings by source (`Toggl` / `Timestripe` / `المحاسبة` / `يدوي`).
  - **Secondary Column — Novel Gate Quick Panel (`FR-08`, `FR-09`):**
    - Lists the next 4 chapters around `nextLockedChapter` (`unlocked` / `locked` badges), 1-click **`فتح الفصل N`** button (uses Credit first, else live `singleChapterCost` Stones from `gate-state`; pinned `Idempotency-Key` lifecycle per §3.4; **disabled with crimson debt explanation whenever `stoneBalance < 0`** per `FR-06`), and shortcut to `السوق`. Refreshes automatically on `visibilitychange`/`focus` so unlocks performed inside `temp-novel` appear immediately without manual reload.

### 3.4 السوق (Spirit Pavilion Shop) (`FR-08`, `US-08`)
- **Debt Guard Banner (Conditional):** When `stoneBalance < 0`, displays a non-dismissible crimson notice explaining that **all spend & unlock actions (Spirit Stones, existing Chapter Unlock Credits, Direct Unlock, and Custom Rewards) are locked** (`402 RECONCILIATION_DEBT`) until the deficit of `N` Stones is earned back, disabling every purchase/unlock/redeem button across both `السوق` and `المحراب` Quick Panel, with a link to `السجل` to inspect the reconciliation entry.
- **Chapter Unlock Bundles Grid (`3` columns desktop, `1` column mobile — prices bound dynamically to Settings / `gate-state`):**
  - `فصل واحد` (default `12` حجر → `+1` تذكرة)
  - `باقة 5 فصول` (default `55` حجر → `+5` تذاكر · dynamic savings label)
  - `باقة 10 فصول` (default `100` حجر → `+10` تذاكر · dynamic savings label)
- **Client `Idempotency-Key` Retention Lifecycle (All Spend, Unlock, Manual, Void & Quarantine Mutations Across Both Apps):**
  - Persist the pending **`{ intent, key, ts }` in `sessionStorage`** (client TTL `< 24h`, matching server replay window) pinned per `(actionType, targetId)` user intent while buttons are disabled in-flight — surviving mobile tab evictions, page reloads, and `401` redirects to `/login?returnTo`. After any reload or re-login, **re-fetch balances / `gate-state` before re-enabling the action button**.
  - **Keep & reuse the exact same UUID** on ambiguous or transient failures: **network error / timeout, `408`, `409` (same key still in-flight), `429`, `5xx`, and `401`** (showing inline reassurance `"تعذر تأكيد العملية — أعد المحاولة بأمان دون تكرار الخصم أو التسجيل"`).
  - **Discard & rotate the UUID** ONLY after any other terminal `2xx`/`4xx` response (**`200`, `402`, `403`, `404`, `422`**) or when the user explicitly cancels or changes target/bundle.
- **Direct Next-Chapter Unlock Row:** Shows next locked chapter of `fantasy-simulator` with 1-click unlock (disabled when `stoneBalance < 0`; shows neutral toast `"الفصل مفتوح مسبقًا — لم يُخصم أي رصيد"` if server returns `alreadyUnlocked: true`).
- **Custom Personal Rewards CRUD (`FR-08`):** List of active custom rewards (name, cost, optional cooldown badge, `استبدال` button disabled when `stoneBalance < 0` or insufficient Stones, edit/archive actions) + inline `إضافة مكافأة جديدة` form (`اسم المكافأة`, `التكلفة بالأحجار`, `فترة التهدئة الاختيارية`).

### 3.5 السجل (Immutable Ledger & Audit Log) (`FR-06`, `FR-11`)
- **Filter Chips:** `الكل` · `Toggl` · `Timestripe` · `المحاسبة` · `يدوي` · `إنفاق الفصول` · `تسويات وتدقيق`.
- **Ledger Rows:** Chronological feed (paginated/load-more; never unbounded DOM dump) showing title, source icon/tag, timestamp (in user `iana_timezone`), effective calculation breakdown tooltip/expand (e.g. `107 د · ×1.90 · قلب الداو +15%`), and signed deltas (`+Qi`, `+Stones` / `-Stones` / `-1 تذكرة`).
- **Manual Entry Void Action (`US-06` — Single-Use Guard):** Non-voided manual entries show an explicit `إلغاء القيد (Void)` button opening a confirmation prompt (explicitly warning if reversal will trigger `RECONCILIATION_DEBT` or `Qi Deficit`). Submission uses the `sessionStorage`-pinned `Idempotency-Key` lifecycle (§3.4). Once confirmed, the server posts an exact negative reversal entry and marks the original row permanently **`ملغى (Voided)`** with the Void button disabled/hidden so an entry can never be double-voided.
- **Audit Entries:** Settings changes (including 24h Cooling-Off queued/cancelled/activated events) and reconciliation reversals appear transparently with `تسوية` / `تدقيق` badges.

### 3.6 الإعدادات (Maximum Customizability Hub — Mohasba Progressive-Disclosure Ergonomics) (`FR-12`, `US-01`, `US-05`, `US-14`)
Organized into 5 clean stacked editorial sections (zero cramped tabs-inside-tabs, clear inline validation on every numeric input, **optimistic `settings_version` concurrency lock** returning `409 Conflict` with a reload-diff prompt on stale second-device saves so concurrent edits never silently overwrite each other, **unsaved-changes sticky Save bar & leave guard (`isDirty`)** on form sections, and **all multi-column Settings tables — Toggl project weights, Mohasba 4-mode action mapping, and the 6-bracket curve editor — collapsing cleanly into vertical stacked cards below `<= 720px` so `360px` viewports have zero horizontal overflow**):
- **Arabic-Normalized Setting-Level Search Bar (adapted from Mohasba `ADR-003`):** Pinned at the top of `الإعدادات` with Arabic orthographic normalization (`أ/إ/آ`, `ة/ه`, `ى/ي`, diacritics); selecting a result smoothly scrolls to and briefly highlights the exact target setting (honoring `prefers-reduced-motion`).
- **Contextual `<SettingsAdvancedDrawer>` with `"مُخصّص (N)"` Badges (adapted from Mohasba `ADR-003`):** Power/niche overrides (`stone_project_weight_cap`, 6-bracket fine-tuning, fallback duration rates, 39-realm JSON import/export) tuck cleanly inside contextual drawers within their parent section, displaying a deterministic `"مُخصّص (N)"` badge whenever values differ from defaults so the main Settings surface stays uncluttered.
1. **المظهر وتخطيط الواجهة والحساب:**
   - **إعدادات متزامنة عبر الأجهزة (Synced):**
     - **12-Theme Visual Swatch Grid** grouped (`ثيمات ثنائية 5` / `ثيمات داكنة 4` / `ثيمات فاتحة 3`) with live instant preview.
     - **الأصوات الطبيعية (حزمة المحاسبة بدون موسيقى · `NFR-06`):** Master toggle (`معطّل افتراضيًا`) + selectable natural sound (`قطرة ماء`, `قطرات كهف`, `نقرة حصى`, `خشب ناعم`, `حفيف ورق`, `جدول جبلي`, `مطر أوراق`) + volume slider + `تجربة الصوت` button.
     - **التاريخ الهجري المرافق (`show_hijri_date`):** Toggle (default `true`, zero-KB `Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn')`) displaying a subtle Hijri companion date beside today's Gregorian date in `المحراب`.
     - **المنطقة الزمنية (`iana_timezone`):** Searchable timezone selector (default `Africa/Cairo`), used for daily stone caps, `reconcile_from`, and ledger timestamps. After `gate_initialized = true`, timezone changes are logged to the Audit Log and queued through the 24h Cooling-Off window (preventing UTC+14 / UTC-11 hopping to open extra manual stone-cap dates).
   - **إعدادات خاصة بكل جهاز (`localStorage` — Per-Device Only):**
     - **موضع شريط الأقسام:** `شريط سفلي عائم (افتراضي)` | `شريط علوي ثابت`.
     - **لوحة المراتب اليمنى:** `معروضة` | `مخفية` (plus in-panel collapse).
     - **مقياس حجم الخط (`ct_font_scale`):** `90%` / `100% (افتراضي)` / `115%` / `130%` for personal visual comfort without breaking `360px` layout.
   - **تثبيت التطبيق (`PWA`) والجلسة (`Account`):** Guided PWA install card (`beforeinstallprompt` button on Chromium/Android + 2-step iOS Safari instructions) + explicit **`تسجيل الخروج (Logout)`** button clearing the `HttpOnly` session cookie and redirecting to `/login`.
2. **المصادر المتصلة (`US-01`, `US-05`):**
   - **Toggl Track v9:** Enable toggle, masked API token input + `اختبار وحفظ` (non-destructive on invalid key), **Workspace selector** (populated on test), **`تحديث المشاريع` (Refresh Projects)** button (backing `FR-02`'s 24h TTL + manual refresh), **first-connect baseline toggle** (`toggl_baseline_connected_at`: `من لحظة الربط` default vs `بداية اليوم` — **locked read-only after initial connection** to prevent retroactive window manipulation), polling interval, per-project weight table (`w_p`) + `stone_project_weight_cap` (`1.25` default), explicit note: *"تعديلات الأوزان تُطبّق على الجلسات الجديدة فقط (effective-dated) دون تعديل السجل السابق"*. When Toggl's shared `12/12` rolling-60-min budget is exhausted, **`اختبار وحفظ` and `تحديث المشاريع` disable alongside `مزامنة الآن`** with the exact minutes-until-reset countdown.
   - **Timestripe v3:** Enable toggle, masked Personal API key + `اختبار وحفظ`, **multi-space selector** (`spaces[]`, default `["دنيا"]`), **first-connect baseline toggle** (locked read-only after initial connection), all horizon bonus inputs (`day / week / month / quarter / year / null`), independent **`parse_timestripe_durations`** toggle (default **OFF**), and conditional **fallback duration rate** inputs shown when duration parsing is ON.
   - **المحاسبة (`Mohasba`):** Enable toggle, base URL + **one-time native credential-exchange form** (`POST /api/auth/native/login` — explicitly informs user that Mohasba password is NEVER persisted, only encrypted `mhs_dt_*` device token) + `mohasba_baseline_date` first-connect toggle (locked read-only after initial connection) + 1-click reconnect when expired, **Per-Action Custom Mapping Table** listing all active Mohasba periods & actions with 4-way selector (`موقوف OFF` / `قلب الداو فقط DAO_HEART_ONLY` / `طاقة فقط QI_ONLY` / `طاقة وأحجار QI_AND_STONES`), per-action base `Qi` / `Stone` inputs, optional Dao Heart participation checkbox on `QI_ONLY`, plus Dao Heart `floor %` (`50%`) and `max Qi bonus %` (`+20%`) with validation (`0 <= floor < 100`).
3. **منحنى الخلوة العميقة ومعاينة مباشرة (`FR-02`, `US-14`):**
   - Micro-break grace minutes (`0–15`, default `7`), stitch context rule (`same_project` / `any_eligible_project`), quarantine threshold (`360m` default — **raising/weakening quarantine protection after `gate_initialized = true` triggers the 24h Cooling-Off rule and displays its own inline pending countdown + `إلغاء التعديل المعلّق` banner right beneath this control**), and the 6 half-open bracket multipliers (`[0,30)` .. `[240,∞)`).
   - **Live Interactive Curve Preview Slider (`15–240 min`):** Updating any multiplier immediately recalculates sample `30m / 60m / 120m / 180m / 240m` Qi, Stones, and equivalent chapter count before clicking Save.
4. **بوابة الرواية وضوابط منع التحايل (`FR-05`, `FR-08`, `FR-12`, `US-14`):**
   - **Persistent Gate Initialization Card (when `gate_initialized = false`):** Always visible at the top of Section 4 (even if the user dismissed the Day-1 checklist on `المحراب`), letting the user set initial `grandfathered_until_chapter` and click **`تفعيل البوابة (Finalize Initial Setup)`** to lock `gate_initialized = true` and activate 24h Cooling-Off protection.
   - Edit `grandfathered_until_chapter`, single/5-pack/10-pack prices, and `manual_daily_stone_cap` (`24 Stones/day` default).
   - **24-Hour Cooling-Off Pending Banner (Single-Pending-Per-Key & Split-Outcome Semantics):**
     - Tightening changes (e.g., raising chapter price, lowering manual cap, or tightening quarantine threshold) apply **immediately** and automatically **cancel any pending loosening change on the same key** (logged to Audit Log).
     - Any gate-loosening change after `gate_initialized = true` — including raising `grandfathered_until_chapter`, lowering single or per-chapter bundle price, raising `manual_daily_stone_cap`, **raising** `quarantine_threshold`, changing `iana_timezone`, OR **any edit that increases Spirit Stone earning potential** (raising `stone_project_weight_cap`, Seclusion Stone bracket multipliers, Toggl project weight `w_p`, Mohasba/Timestripe Stone bonuses or fallback Stone rates, or expanding `micro_break_grace_minutes`) — displays an amber pending box **inline beside each affected setting** (across Sections 1–4): `"تعديل مخفّف للقيود بانتظار التهدئة: [التفاصيل] — يتفعّل تلقائيًا في [التاريخ والوقت بعد 24 ساعة]"` with a 1-click **`إلغاء التعديل المعلّق`** button. Submitting a newer loosening edit for a key that already has a pending change **replaces the pending value and resets `effective_at = now + 24h`** (logged immediately to the Audit Log).
     - **Mixed Save Feedback:** If a single Save mixes immediate tightening edits and 24h-queued loosening edits, display explicit split-outcome confirmation: `"تم تطبيق القيود المشدّدة فورًا، وجدولة التعديلات المخفّفة بعد 24 ساعة"`.
5. **المراتب والنسخ الاحتياطي (`FR-07`, `FR-12`, `NFR-08`):**
   - `realm_pacing_scale` scalar (`0.5×`–`3.0×`, default `1.0×`) with live total-Qi preview (`120,000 Qi`).
   - Breakthrough Dao Heart requirement toggle (`require_dao_heart_for_breakthrough`, default OFF) paired with **`min_breakthrough_dao_heart`** numeric threshold input (`1–100%`, default `60%`).
   - **JSON Import/Export** for the 39 canonical realms (names/lore/thresholds with monotonicity validation) + **Full Workspace Backup Export & Immutable-Safe Restore (`NFR-08`, `FR-06`)**:
     - **Disaster Recovery Full Restore (Empty Workspace Only):** Server permits full workspace restore (ledger + unlocked chapters + settings) **ONLY into an empty workspace (`ledger_rows === 0`, e.g., fresh VPS migration)** and returns **`409 Conflict`** on any already-populated workspace — guaranteeing that backups can NEVER roll back spent Spirit Stones, re-lock read chapters for free refunds, or violate `FR-06` ledger immutability.
     - **In-Place Settings-Only Import (Populated Workspace):** On an active workspace (`ledger_rows > 0`), the UI explicitly offers **`استيراد الإعدادات فقط (Settings-Only Import)`** (disclosing that ledger & unlocked chapters remain immutable). Imported settings are diffed against live values and routed through the **exact same tighten-now / loosen-after-24h Cooling-Off pipeline** as manual edits, and **`gate_initialized` can NEVER transition `true → false`**.
     - **2-Step Pre-Restore / Pre-Import Preview Modal:** Shows backup timestamp, schema version, row counts, explicit diff of settings that apply now vs. queue for 24h, and a security notice stating that **JSON backups exclude encrypted API tokens (`FR-01`)** (preserving existing server-side encrypted tokens on in-place settings import; requiring credential re-entry on a fresh-VPS full restore). Hard-blocks in-place settings import with `409` if any 24h Cooling-Off change is already pending or `stoneBalance < 0`; requires explicit typed confirmation (`استعادة` / `استيراد`) and logs to the immutable Audit Log.

### 3.7 Overlays, Breakthrough Celebration & Keyboard Ergonomics
- **Bounded Dialog Architecture (adapted from Mohasba `Batch E`):** All modals (`<AppDialog>`) render as bounded flex columns (`max-height: calc(100dvh - 24px); overflow: hidden;`) with a single inner `.dialog-body-scroll` container and a wrapped `.dialog-foot` (`flex-direction: column-reverse` on `<= 640px`) so Confirm/Cancel controls are never clipped on `360px` screens or at `130%` font scale.
- **Breakthrough Ritual Modal & Ceremonial `CelebrationLayer` (`US-07`, adapted from Mohasba `celebration-layer.tsx`):** Shows current realm → next realm (Arabic + English + lore quote). Not reachable at Terminal Apex (Rank `39/39`). If `require_dao_heart_for_breakthrough = true` and `dao_heart_score < min_breakthrough_dao_heart`, displays the clear blocked status (`مطلوب قلب الداو ≥ X%، الحالي Y%`) with Confirm disabled while preserving all overflow Qi. When unblocked and multiple realms are ready, offers `اختراق للمرتبة التالية` (1 step) and `اختراق جميع المراتب الجاهزة (N)`. Breakthrough submission MUST send optimistic precondition **`expected_rank = current_realm_rank`** (on `409 Conflict` from a double-tap or second device, refresh Hero & Atlas cleanly so no milestone is ever skipped). On confirm: triggers a lightweight, zero-dependency **Ceremonial Celebration Seal** (`role="status" aria-live="polite"`, `2.5s–3.8s`) with subtle jade/gold geometric diamond & sliver particles scaled to tier (`Minor Realm` / `Major Tier` / `Realm 23 Blood-Red` / `OPM Peak`, suppressed under `prefers-reduced-motion`), updates Atlas & Hero, and plays the selected natural non-musical sound if enabled.
- **Manual Quick Entry Modal (`FR-05`, `US-06`):**
  - Submission uses the `sessionStorage`-pinned `Idempotency-Key` lifecycle (§3.4) so flaky-network retries never double-credit Qi or Stones.
  - Mode switcher: **`جلسة تركيز (Focus Session)`** | **`إنجاز مخصص (Custom Milestone)`**.
  - Shared fields: `effective_date` date picker strictly bounded in both UI (`min`/`max`) and server validation — **never allows future dates (`<= today` in `iana_timezone`)**, and limits Stone-eligible backdating to **`[yesterday, today]`** (1-day grace for post-midnight logging; dates older than yesterday are disallowed or strictly Qi-only with `0` Stones, with helper copy `"الأحجار الروحية اليدوية متاحة لليوم أو الأمس فقط منعًا للتحايل على السقف اليومي"`), dynamically recalculating remaining `manual_daily_stone_cap` for the selected date + `note` / description.
  - **Focus Session mode:** duration input (`5` min up to `quarantine_threshold` — e.g. `360m`, so legitimate 3–4h offline focus blocks are never blocked!) + optional project multiplier `w_p` selector, scored through the Seclusion curve + Dao Heart Qi bonus.
  - **Custom Milestone mode:** `title`, requested `Qi`, requested `Spirit Stones`, and `note`.
  - Live preview clearly shows exact Qi and capped Stones; if remaining daily cap is `0` (or lower than requested), displays `"سيتم احتساب الطاقة (+N Qi) و +M حجر فقط (سقف اليوم 24 حجر)"` instead of silently zeroing Stones.
- **12-Theme Quick Picker Modal:** Same grouped 12-theme swatch grid accessible from the Sky utility bar without leaving the current screen.
- **Desktop Keyboard Shortcuts & `?` Help Dialog (Arabic-Layout Safe, adapted from Mohasba `ADR-004`):** Strictly guarded against focused text inputs (`input`/`textarea`/`select`/`isContentEditable`), `e.defaultPrevented`, and held modifiers (**ignore whenever `ctrlKey || metaKey || altKey` is true** so `Ctrl+S`/`Ctrl+T` never hijack browser shortcuts). Match physical key codes via **`e.code`** so shortcuts work identically on Arabic AND English keyboard layouts: `Digit1`–`Digit4` jump between `المحراب` / `السوق` / `السجل` / `الإعدادات`; `KeyM` opens Manual Entry; `KeyS` triggers Sync Now (respecting cooldown/quota); `KeyT` opens 12-Theme Quick Picker; `BracketLeft` toggles Right Realm Atlas; `e.key === '?' || e.key === '؟'` opens the Shortcuts Cheat-Sheet dialog; `Escape` follows strict non-destructive precedence (closes open modal → drawer → popover, never modifies data).

---

## 4. `temp-novel` Companion Reader Upgraded UX (`FR-10`, `US-09`–`US-12`)

The upgraded `temp-novel` web app (`D:\Ahmed\Projects\other\temp-novel\site`) preserves its focused Arabic novel-reading comfort while adding true server-side locking and porting `no game`'s ergonomics.

### 4.1 Authentication, Logout & Routing Flows
- **Personal Login & Logout:** Single password form posting to `POST /api/auth/login` → sets separate `HttpOnly; Secure; SameSite=Lax` auth cookie (completely separate from the `FS-XXXX` reading-position sync code). Rate-limited brute-force lockout displays clear Arabic countdown. Reader header/settings includes **`تسجيل الخروج`** (`POST /api/auth/logout`).
- **`401 Unauthorized` Mid-Session Expiry:** If any reader/preload/unlock request returns `401`, halt preloading immediately and redirect to `/login?returnTo=<encoded>` using a **URL-encoded, strictly same-origin-validated relative path** (rejecting protocol-relative `//` or external origins) capturing the **currently visible viewport chapter** (not just initial landing `?ch=` in Continuous-Scroll mode) and active reading mode (`mode=full|summary|juice`), so re-authentication returns to the exact spot seamlessly.
- **Legacy `/chapter/:id` Links:** Server issues an **HTTP `302` redirect** to `/read?ch=:id` so bookmarked links work cleanly on Next.js static export without hydration 404 flashes.

### 4.2 Chapters List Homepage (`ChaptersList`) (`US-12`)
- **Dynamic Non-Empty Range Filter Pills:** Computes range buckets (`1–100`, `101–200`, …) dynamically from `GET /api/chapters` (proxying the VPS manifest) and renders **only ranges where `countInRange > 0`**.
- **Lock Status Badges:** Fetches `GET /api/gate-state` once on load and badges every chapter row:
  - `مفتوح` (unlocked or `<= grandfatheredUntil` — subtle jade indicator).
  - `مقفل` (locked — muted lock icon + dynamic `gate-state.singleChapterCost` Stones).
- **Independent Reading Pointer:** Reading-position sync (`fs:` in `NOVEL_SYNC`) highlights `متابعة من الفصل N` and NEVER overwrites or re-locks permanent Cultivation unlocks if the user re-reads an earlier chapter.

### 4.3 Chapter Reader (`/read?ch=N`) (`US-09`–`US-12`)
- **Top AND Bottom Previous/Next Navigation Bars (Explicit User Request):**
  - Identical `>= 44px` tap-target navigation bars rendered at **both the top** (immediately below chapter header & mode switcher) **and the bottom** of the active chapter in Single-Chapter mode — **including on locked chapter pages (`/read?ch=401`) alongside a `قائمة الفصول` back-link** so the user is never trapped on a lock screen. In Continuous-Scroll mode, renders the **Top bar on the first loaded chapter and the Bottom bar on the last loaded chapter** (avoiding duplicate stacked nav bars between adjacent chapters `N` and `N+1`).
  - RTL directional alignment: **Right (`inline-start`) = `→ الفصل السابق`** (`prevId`), **Left (`inline-end`) = `الفصل التالي ←`** (`nextId`), cleanly disabled at chapter boundaries (`1` / latest).
- **3-Mode View Switcher (`no game` Parity):**
  - Segmented control (`>= 44px` height): **`الفصل`** (full chapter) | **`ملخص (~25%)`** | **`Juice (~12%)`**.
  - Disabled/dimmed gracefully if `hasSummary`/`hasJuice` is `false` for a chapter. If the user navigates, scrolls, or unlocks into a chapter lacking the currently active mode (`summary` or `juice`), **automatically fall back to `الفصل` (Full)** with a subtle non-blocking inline notice (`"لا يتوفر ملخص/Juice لهذا الفصل — يتم عرض النص الكامل"`) so the reader body is never blank.
  - All three modes use theme-aware semantic tokens (`tk`) verified across **Dark**, **Light**, and **Sepia** reader themes, with `fontSize`-responsive Juice cards.
- **Inline Spirit Lock Gate Card (`403 locked` — Single Chapter & Continuous Scroll):**
  - Triggered immediately when `GET /api/chapter/[id]` returns `403 { locked: true, ... }` (zero chapter text/summary/juice leaked). All displayed prices bind dynamically to `singleChapterCost` and `bundles[]` returned by the gate API (never hardcoded literals).
  - Card content:
    - Chapter title & lock icon (`الفصل N مقفل بالبوابة الروحية`).
    - Live balance line: `رصيدك: X تذاكر فصول · Y حجر روحي`.
    - Primary CTA: **`فتح الفصل الآن (تذكرة واحدة)`** if `creditBalance >= 1`, else **`فتح الفصل الآن (${singleChapterCost} حجرًا روحيًا)`** (follows the pinned `Idempotency-Key` lifecycle in §3.4 — reuses exact UUID on timeout/`5xx` retry; rotates only on terminal response; invalidates cached gate state on `200`, renders unlocked chapter payload immediately from the unlock response, and shows a neutral `"الفصل مفتوح مسبقًا — لم يُخصم أي رصيد"` toast if `alreadyUnlocked: true` from another device).
    - Inline Bundle Quick-Buy Row: dynamically rendered from `bundles[]` calling `POST /api/buy-bundle` with pinned `Idempotency-Key` retention; upon success, refreshes balances and transitions the inline Lock Card CTA **in-place** to `فتح الفصل الآن (تذكرة واحدة)` without losing scroll position.
    - Direct link: `العودة إلى متتبع الصقل لجمع الأحجار ←`.
- **Continuous-Scroll Safe Lock Halting (`US-11` — Zero Negative-Caching):**
  - `preloadBatch` uses cached `gate-state` **only to cap ahead-preloading to `3–5` unlocked chapters**, while **always issuing one live `GET /api/chapter/[id]` probe at the first suspected-locked boundary** (never trusting a stale local `locked` guess across devices, honoring `FR-10`'s zero negative-caching rule!).
  - If the live probe returns `200` (e.g., unlocked on Desktop while Phone stayed open), the chapter appends seamlessly; if it returns `403 locked`, preloading **halts immediately with `0` spend** and renders the inline **Spirit Lock Gate Card** from the fresh `403` balances/prices beneath the last unlocked chapter.
- **Explicit Error & Debt States in Reader:**
  - **`402 RECONCILIATION_DEBT`:** Disables/hides **both** the Unlock CTA AND the Inline Bundle Quick-Buy Row, replacing them with a crimson warning: `"الإنفاق متوقف مؤقتًا لوجود دين تسوية (-N حجر) في متتبع الصقل. أكمل جلسة تركيز لتصفية الدين ثم أعد المحاولة."` + link to Cultivation Ledger (blocking both Credits and Stones).
  - **`402 INSUFFICIENT_FUNDS`:** Shows exact shortfall (`تحتاج N حجرًا إضافيًا لفتح هذا الفصل`) + link to Cultivation Sanctum.
  - **`422 IDEMPOTENCY_KEY_REUSE_MISMATCH`:** Discards the stale client key, re-fetches `gate-state`, and presents a clean retry button with a newly generated UUID (never retrying the mismatched key).
  - **`503 GATE_UNAVAILABLE` (Fail-Closed):** Never leaks or unlocks content; displays calm retry card (`"بوابة الصقل غير متاحة مؤقتًا — الخادم قيد التحديث أو الاتصال متقطع"`) with **`إعادة المحاولة`** button while preserving the user's authenticated session cookie.

---

## 5. End-to-End Critical User Flows

1. **`F1` — Automatic Deep-Focus Credit & Micro-Break Stitching (`US-02`):** User works in Toggl (e.g., `30m` + `5m` stretch + `30m`) → periodic poll (or manual `مزامنة الآن`, hard-capped `<= 12 req/60m`) stitches entries (`gap <= 7m`, gap excluded) → posts incremental delta (`+58 Qi`, `+36 Stones`) → Sanctum updates Qi Ring, Stamina 5-bracket bar, KPI strip, and Ledger row.
2. **`F2` — Forgotten Timer Quarantine (`US-03`):** Toggl entry `> 360m` arrives → `0` Qi/Stones credited → Quarantine Banner appears on `المحراب` → user opens Quarantine Drawer → selects `Cap` (`120m`) → previews recalculated `effective_stop` + Qi/Stones → confirms → session enters today's list & Ledger cleanly.
3. **`F3` — Attempt Breakthrough & Realm 23 Spectrum (`US-07`):** Qi hits `100%` → `محاولة الاختراق` activates → user clicks → Breakthrough Modal opens → user confirms → realm advances (`13 → 14`, overflow preserved), Atlas advances `أنت هنا`, optional water-drop sound plays. Entering Realm 23 activates the 8-color Fledgling Spectrum.
4. **`F4` — Frictionless Novel Unlock on Mobile (`US-09`–`US-11`):** User reads chapter `400` in `temp-novel` continuous scroll → preloader hits `401` (`403 locked`) → stops cleanly without auto-spending → inline Spirit Lock Gate Card renders → user taps `فتح الفصل الآن` → `POST /api/unlock` (`Idempotency-Key`) atomically inserts unlock before debit → returns chapter `401` payload in same response → chapter renders immediately with Top & Bottom Prev/Next bars and 3-mode switcher.
5. **`F5` — Post-Setup Gate Loosening Cooling-Off (`US-14`):** User tries to raise `grandfathered_until_chapter` from `400` to `450` after `gate_initialized = true` → Settings queues pending change with `effective_at = now + 24h`, logs to Audit Log, and shows `إلغاء التعديل المعلّق` countdown banner.
6. **`F6` — Live Workspace Personalization (`UX-D3`–`UX-D5`):** User switches theme (among 12), switches Nav (`سفلي عائم` ↔ `علوي ثابت`), or toggles Right Realm Atlas (`معروضة` / `مطوية` / `مخفية`) → instant zero-reload update persisted across refreshes.

---

## 6. Comprehensive UI States Matrix (Empty, Loading, Error, Offline)

| Surface | Empty State | Loading State | Error / Degraded State | Offline Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **Seclusion Sessions (`المحراب`)** | `"لا توجد جلسات خلوة اليوم بعد"` + Day-1 Connect CTA or `تسجيل يدوي` button | 3 hairline skeleton rows matching row height (zero CLS) | Inline non-blocking connector error banner with timestamp + `إعادة المحاولة` | Displays cached last-known shell + offline notice banner |
| **Quarantine Inbox** | Banner completely hidden when `count === 0` | Inline spinner on action button during confirm | Inline error inside drawer without closing user's typed cap value | Action buttons disabled with `"يتطلب اتصالًا بالخادم"` |
| **Novel Gate Panel & `temp-novel` Reader** | `"جميع الفصول المتاحة مفتوحة حاليًا"` | Skeleton chapter rows / lock card shimmer | `401` redirect preserving `?ch=N`, `402 RECONCILIATION_DEBT` (blocks Unlock & Bundles), `402 INSUFFICIENT_FUNDS`, `422` reset key + refresh `gate-state`, `503 GATE_UNAVAILABLE` fail-closed retry | **Spend/Unlock disabled offline** (no offline spend queue in MVP to preserve strict server-side ACID economy) |
| **Shop (`السوق`)** | `"لم تُضف مكافآت شخصية بعد"` + inline Add form | Disabled button spinner on purchase | Inline alert for insufficient Stones or `402 RECONCILIATION_DEBT` | Purchase/Redeem buttons disabled offline |
| **Ledger (`السجل`)** | `"لا توجد حركات مطابقة لهذا الفلتر"` + `إظهار الكل` reset button | Skeleton rows | Inline retry bar preserving active filter | Cached shell notice |
| **Toggl Quota Indicator** | `0/12 طلب/ساعة` | Subtle pulse during active sync | At `12/12`: disables `مزامنة الآن`, `اختبار وحفظ`, and `تحديث المشاريع` with `"المزامنة التالية متاحة بعد N دقيقة"` | Shows `غير متصل` pill |
| **Mohasba Connector** | `"غير مربوط"` in Settings | `جارٍ الاختبار...` | On `401`: shows `يلزم إعادة الربط` badge + 1-click re-login modal (Toggl/Timestripe unaffected) | Preserves last known Dao Heart `%` read-only |

---

## 7. Accessibility, RTL & Responsive Verification Checklist

- **Touch & Viewport (`NFR-05`):** Minimum `44px × 44px` tap targets on every interactive control across both apps; zero horizontal overflow at `360px` width; `env(safe-area-inset-bottom)` padding on pinned bottom navs and modals; verified at `100%` and `125%` desktop DPI scaling.
- **Keyboard & Screen Reader:** Logical RTL tab order; visible `:focus-visible` outlines using theme accent; `aria-current="page"` on active nav; `aria-pressed` on theme/nav/filter toggles; `aria-expanded` on mobile Atlas accordion; `role="dialog" aria-modal="true"` with Escape-key close and focus return on all modals/drawers; `role="status" aria-live="polite"` on toasts and Atlas inspector.
- **Motion & Contrast:** `@media (prefers-reduced-motion: reduce)` disables ring/drawer transitions; zero color-only state indicators (every status carries explicit Arabic text or icon); automated WCAG AA contrast check across all **12 Cultivation themes** and **3 `temp-novel` themes (Dark/Light/Sepia)** in Stage 7.

---

## 8. Risks & Edge Cases (UX Level)

| Risk / Edge Case | Impact | UX Mitigation |
| :--- | :--- | :--- |
| **12 Themes Multiplying Contrast Regressions** | Low contrast in secondary/muted text or dark sky vs light paper transitions across 12 palettes. | Strictly standardized semantic token schema + automated token contrast check in Stage 7 CI + Playwright visual checks on default (`starlight-paper`), darkest (`obsidian-jade`), and lightest (`monochrome-scroll`). |
| **Hiding Right Realm Atlas Hiding Progression Context** | User hides right panel for focus and loses track of rank or how close they are to breakthrough. | Circular Qi Ring, Arabic+English Realm Title, rank (`13/39`), and Breakthrough CTA remain always visible in the Sky Hero; `إظهار المراتب` toggle stays reachable in both Top Bar and Settings. |
| **Nav Position Toggle Clashing with Mobile Safe-Area or Sky Bar** | Switching between Bottom Dock and Fixed Top Bar could obscure content or collide with mobile OS gesture bars. | Explicit viewport matrix (§2.1) adding matching bottom or top padding + `env(safe-area-inset-bottom)` dynamically via `html[data-nav]`. |
| **Cross-App Stale Balances (`temp-novel` ↔ Cultivation)** | User unlocks chapters in `temp-novel` or buys a bundle in Cultivation, switches browser tab, and sees stale balances or lock badges. | Never negative-cache `locked` or balances (`FR-10`); re-fetch balances & `gate-state` on `focus` / `visibilitychange` in **both** apps, immediately after any `POST /api/unlock` or `POST /api/buy-bundle`, and via a live `GET /api/chapter/[id]` probe at any suspected-locked boundary in continuous scroll. |
| **Design Lint Flagging Warm Paper Surface (`#FAF9F6` / `#F7F2E8`)** | Generic anti-beige rule may flag archival rice-paper palettes. | Deliberate user-confirmed ink-and-paper identity (`#14`/`#22`/`p26`) paired with crisp midnight sky (`#070E1A`); documented explicitly so Stage 7 styling stays faithful to approved direction. |
| **Prototype Mock State vs. Real Domain Logic** | `p26` prototype uses static client-side demo numbers (e.g., manual `0.5` stones/min estimate). | Stage 7 UI binds strictly to server-computed `src/domain/` values (`FR-02`–`FR-08`); prototype governs visual hierarchy and interaction ergonomics only. |

---

## 9. Decisions & User Input

All UX choices trace directly to interactive user sign-offs in this session:
- **Approved Layout Direction:** [p26-floating-scroll-atlas.html](file:///d:/Ahmed/Projects/cultivation/prototypes/p26-floating-scroll-atlas.html) (`#14` ring & valley + `#22` dark-sky-to-light-paper dual-tone comfort + `#24` right vertical realm progression panel).
- **Approved Customizations:**
  - **Right Realm Atlas:** 3 states (`Expanded` / `Collapsed` / `Fully Hidden` anytime).
  - **Section Navigation Position:** User-selectable in Settings — **Floating Bottom Dock (Default)** vs **Fixed Top Bar**.
  - **12-Theme Engine:** User-selectable in Settings + quick picker — default **`starlight-paper` (سماء النجوم والورق)**.
- **Proven Ergonomics Adopted from Mohasba (`d:\Ahmed\Projects\mohasba`):** Natural non-musical sound library (`sounds/natural/*.wav`), lightweight Ceremonial `CelebrationLayer` for breakthroughs, Arabic-normalized Settings search + contextual `<SettingsAdvancedDrawer>` (`"مُخصّص (N)"`) + `isDirty` unsaved guard, desktop keyboard shortcuts + `?` help dialog, bounded single-scroll `<AppDialog>` for `360px` @ `130%` font scale, per-device font scale, optional zero-KB Hijri companion date, and guided PWA install card.
- **Companion Reader (`temp-novel`):** True server-side lock gate (VPS-hosted payloads), Top **and** Bottom Prev/Next buttons, `no game` 3-mode switcher (`الفصل`/`ملخص`/`Juice`), dynamic non-empty range filters, and continuous-scroll safe lock halt.
- **Deferred to v2+:** Inner World (`Dantian -> Main World & 10 Cells`), 12 Dao Laws, Cosmetics, Rest Countdown Timer, Tauri/Capacitor native wrappers.
- **Stage 3 Opus Gate — Confirmed Full-Economy 24h Cooling-Off Scope (Option A — User Confirmed):** Post-setup 24h Cooling-Off covers **all Stone-earning rate increases** (`stone_project_weight_cap`, Seclusion Stone bracket multipliers, Toggl `w_p`, Mohasba/Timestripe Stone bonuses & fallback Stone rates, and expanding `micro_break_grace_minutes`) in addition to chapter prices, `grandfathered_until_chapter`, `manual_daily_stone_cap`, **raising** `quarantine_threshold`, and `iana_timezone` changes. *(Stage 4–5 Architecture will also record the `FR-12` wording clarification confirming that raising `quarantine_threshold` is the loosening direction.)*

---

## 10. Requirements Traceability Matrix

| Requirement / Story | Covered UX Sections |
| :--- | :--- |
| `FR-01`, `US-01` (Auth & Connectors) | §3.1 (Login & Day-1 Onboarding), §3.6 (Connectors + `Test & Save`), §6 (Mohasba `401` Reconnect) |
| `FR-02`, `US-02`, `US-03` (Toggl Stitching, Curve, Quarantine) | §3.2 (5-Bracket Mini-Ladder), §3.3 (Seclusion Blocks & Quarantine Review Drawer), §3.6 (Curve Preview Slider) |
| `FR-03`, `US-04` (Timestripe Bonuses & Anti-Uncheck) | §3.5 (Reversal Ledger Rows), §3.6 (Space, Horizon Bonuses & `parse_timestripe_durations` toggle) |
| `FR-04`, `US-05` (Mohasba Per-Action Rules & Dao Heart) | §3.3 (Dao Heart KPI), §3.6 (Per-Action 4-Mode Table & Positive-Only Bonus Config) |
| `FR-05`, `US-06` (Manual Entry & `24 Stones/day` Cap) | §3.3 (KPI Cap Indicator), §3.5 (Manual Void Action), §3.7 (Manual Entry Modal Cap Preview) |
| `FR-06` (Ledger Integrity & Debt Transparency) | §3.2 (Qi Deficit Ring Floor), §3.4 (Debt Guard Banner), §3.5 (Immutable Filterable Ledger) |
| `FR-07`, `US-07` (39 Realms, Breakthrough & Realm 23 Spectrum) | §3.2 (39-Realm Atlas, Qi Ring, Realm 23 8-Color Spectrum), §3.7 (Single & Multi-Realm Breakthrough Modal) |
| `FR-08`, `US-08` (Spirit Pavilion Shop & Custom Rewards) | §3.4 (1/5/10 Packs, Custom Rewards CRUD, Scoped Idempotency UI States) |
| `FR-09`, `FR-10`, `US-09`–`US-12` (`temp-novel` Gate & Reader UX) | §3.3 (Quick Gate Panel), §4.1–§4.3 (Login, `302` redirect, Range Filters, Top+Bottom Nav, 3-Mode Switcher, Inline Lock Card, Continuous-Scroll Safe Halt, `402`/`503` States) |
| `FR-11`, `US-13` (Stamina Analytics & Diagnostics) | §3.2 (Sync Diagnostics Drawer & Quota Counter), §3.3 (Verified Toggl PB vs Overall PB, Today/7d Blocks, Source Breakdown) |
| `FR-12`, `US-14` (Settings Hub & 24h Cooling-Off) | §1.1 (12 Themes), §2.1 (Nav Position & Atlas), §3.6 (24h Cooling-Off Pending Queue, Validation, Backup Export/Restore) |
| `NFR-01`–`NFR-09` | §1 (`UX-D6`–`UX-D8`), §2.1 (`360px` Parity), §6 (Offline/Fail-Closed/Idempotent States), §7 (A11y/Contrast/Motion) |
