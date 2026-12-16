# Delta Spec: Fix Mohasba deed titles, period-grouped rules UI & Seclusion curve clarity

## ADDED Behavior
- `MohasbaDeedsAccordion` component in Settings → Connectors → Mohasba:
  - Groups all active Mohasba deeds by `periods_json` (`TIME_BOUND` sorted by `sort_order`, then `DAILY_GROUP` sorted by `sort_order`, then fallback ungrouped bucket).
  - Displays each period as a collapsible accordion row (`min-h-[44px]`, theme-aware hover) with deed count badge and a summary pill showing how many deeds inside award Qi/Stones.
  - Provides `توسيع الفترات` / `طي الفترات` buttons, quick mode filter chips (`الكل`, `تشي وأحجار`, `قلب الداو فقط`, `معطّل`), and instant Arabic search by deed or period title.
  - Displays a `يدعم النسبة %` badge on deeds where `supports_percentage === true` and `مؤرشف` on archived deeds still referenced in `action_rules`.
  - Uses responsive card layout below `640px` (`360px` zero horizontal overflow, `44px` tap targets).
- `SettingsSeclusionSection` clarity upgrades:
  - Plain-Arabic helper descriptions directly beneath `سماح الاستراحة القصيرة`, `قاعدة دمج الجلسات`, and `حد الجلسة الطويلة (الحجر الصحي)`.
  - Concise marginal-bracket explainer callout above the Qi and Spirit Stones bracket editors.
  - Human-readable Arabic bracket labels (`أول 30 دقيقة · إحماء`, `النصف ساعة الثانية · دخول في التركيز`, `الساعة الثانية · تركيز عميق`, `الساعة الثالثة · خلوة قوية`, `الساعة الرابعة · ذروة الخلوة`, `بعد 4 ساعات · تهدئة للراحة`).
  - Effective session multiplier readout inside the live preview card next to the earned Qi & Stones.
- Initial live seeding of `settings_versions.config_json.mohasba.action_rules` for all 53 deeds matching the user-confirmed classification.

## MODIFIED Behavior
- `MohasbaActionLike` (`src/domain/dao-heart.ts`) and `MohasbaCatalogAction` / `MohasbaCatalogRow` (`src/client/types/bootstrap.ts`) include `title`, `period_id`, `sort_order`, `supports_percentage`, `analytics_role`, and `periods_json`.
- `src/server/connectors/mohasba.ts` resolves action display names via `a.title || a.name || a.id` and appends `(${periodTitle})` when a title is duplicated across multiple periods so ledger entries are always readable and unambiguous.
- `MohasbaDeedsAccordion` enforces honest Dao Heart checkbox state: checked & disabled when `mode === 'DAO_HEART_ONLY'`, unchecked & disabled when `mode === 'OFF'`, toggleable when `mode === 'QI_ONLY' | 'QI_AND_STONES'`.
- `SettingsConnectorsSection.tsx` delegates the Mohasba deed rules rendering to `MohasbaDeedsAccordion.tsx` to stay modular and maintainable.

## REMOVED Behavior
- Raw UUID fallback display for cataloged Mohasba actions and the ungrouped flat 53-row table in `SettingsConnectorsSection.tsx`.

## Acceptance Criteria
1. Every one of the 53 Mohasba deeds displays its exact Arabic `title` inside its exact Mohasba period accordion (12 periods total, ordered identically to Mohasba).
2. Expand/Collapse All, mode filters, and Arabic search filter deeds cleanly on both desktop and `360px` mobile with zero horizontal overflow.
3. Mohasba sync ledger entries use Arabic `title` (plus period disambiguator for repeated names) rather than UUIDs.
4. All 53 deeds are seeded into the active `settings_versions` row per user-confirmed classification, and live Mohasba sync computes a non-zero Dao Heart score when 7-day logs exist.
5. `SettingsSeclusionSection` explains every stitching rule and marginal bracket in plain Arabic without altering underlying calculation math.
6. `npm run typecheck`, `npm run test:unit`, `npm run lint`, and `verify-theme-contrast.mjs` all pass cleanly, and the updated container is deployed and verified live on `https://cult.medolingo.me`.
