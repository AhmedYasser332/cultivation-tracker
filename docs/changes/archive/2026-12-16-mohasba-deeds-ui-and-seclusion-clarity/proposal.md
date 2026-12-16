# Change Proposal: Fix Mohasba deed titles, period-grouped rules UI & Seclusion curve clarity

- **Track ID:** `lane2-mohasba-deeds-ui-and-seclusion-clarity`
- **Lane:** `lane2`
- **Capabilities:** `mohasba-connector`, `settings-ui`

## Problem & Goal
1. **Raw UUIDs instead of Arabic deed titles:** Mohasba `/api/bootstrap` returns each deed's Arabic name under `title` (along with `period_id`, `sort_order`, `supports_percentage`, and `periods_json` containing each period's `title`, `side`, and `sort_order`). Cultivation Tracker previously looked up `label_ar || name || id`, causing both the Settings rules table and Mohasba ledger entry descriptions to fall back to raw UUIDs.
2. **Flat, ungrouped 53-row table:** Displaying 53 deeds in a flat list makes it impossible to distinguish repeated titles across periods (e.g. `الجماعة الأولى`, `السنة قبلية`, `أذكار بعد الصلاة`) or scan them the way Mohasba organizes them.
3. **Empty initial `action_rules` (`{}`):** Because `settings_versions.config_json.mohasba.action_rules` started empty, `computeDaoHeart` excluded every deed (`!rule => false`), leaving Dao Heart stuck at `0.00%` even while the UI visually defaulted unconfigured rows to `DAO_HEART_ONLY`.
4. **Unclear Seclusion Stamina Curve settings:** The controls beneath the live preview slider (`سماح الاستراحة القصيرة`, `قاعدة دمج الجلسات`, `حد الحجر الصحي`, `شرائح مضاعف التشي`, `شرائح مضاعف الأحجار الروحية`) lack plain-Arabic guidance explaining marginal brackets and session stitching.

## Scope & Non-Goals
- **In scope:**
  - Fix Mohasba deed title resolution (`title || label_ar || name || id`) across `src/domain/dao-heart.ts`, `src/server/connectors/mohasba.ts` (including period context for duplicate titles in ledger descriptions), and `src/client/types/bootstrap.ts`.
  - Extract a dedicated `src/client/components/settings/MohasbaDeedsAccordion.tsx` component (reducing `SettingsConnectorsSection.tsx` LOC) that mirrors Mohasba's `الفترات والأعمال` hierarchy: collapsible period accordions (`TIME_BOUND` periods 1–7, `DAILY_GROUP` groups 101–105, plus an ungrouped fallback), expand/collapse all, mode filter chips, search, `supports_percentage` indicator, accurate Dao Heart checkbox state, and 360px mobile parity.
  - Enhance `src/client/components/settings/SettingsSeclusionSection.tsx` with plain-Arabic helper descriptions for every stitching/quarantine control, an intuitive explanation of marginal brackets with human-readable Arabic stage labels (`أول 30 دقيقة — إحماء` through `بعد 4 ساعات — تهدئة للراحة`), and effective session multiplier badges in the live preview.
  - Seed the initial smart classification for all 53 Mohasba deeds into `Cultivation` Supabase active `settings_versions` (prayers/adhkar/fasting/routine -> `DAO_HEART_ONLY`; dedicated time/effort tasks like Quran, revision, Islamic lessons, gym, etc. -> `QI_AND_STONES` with `dao_heart_enabled: true`) and trigger a live Mohasba sync so Dao Heart computes immediately.
  - Add unit test coverage for Mohasba title resolution and period formatting.
- **Out of scope:**
  - Database schema or RLS changes (no new tables/columns needed; `mohasba_catalog_cache` already stores `periods_json` and `actions_json` with full metadata).
  - Changes to the underlying marginal-bracket scoring math or cooling-off policy.

## Risks & Edge Cases
- **Duplicate deed titles across periods:** Deeds such as `الجماعة الأولى` and `أذكار بعد الصلاة` repeat across 5 prayers. Grouping by `period_id` in the UI and appending `(${periodTitle})` in ledger descriptions prevents ambiguity.
- **Orphan / archived / newly added Mohasba deeds:** Any deed whose `period_id` is null or missing from `periods_json` renders inside an `أعمال أخرى / غير مصنّفة` fallback group rather than disappearing silently. Archived actions (`archived_at !== null`) are filtered out unless already present in `action_rules` (in which case they show an `مؤرشف` badge).
- **UI vs domain Dao Heart mismatch:** `isDaoHeartParticipatingRule` always returns `true` for `DAO_HEART_ONLY` and `false` for `OFF`. Locking the Dao Heart checkbox to checked for `DAO_HEART_ONLY` and unchecked for `OFF` (while freely editable for `QI_ONLY` and `QI_AND_STONES`) eliminates silent state confusion.
- **Double-counting with Toggl:** Deeds like `كلية` and `شغل` overlap with Toggl projects (`College Studying`, `Freelancing`, `Business`). Keeping Mohasba rewards modest (or `DAO_HEART_ONLY` per user confirmation) prevents Spirit Stone inflation.

## Decisions & User Input
- User explicitly requested:
  1. Replace UUIDs with real Arabic deed titles from Mohasba.
  2. Group deeds cleanly by periods matching Mohasba's `الفترات والأعمال` layout.
  3. Classify all 53 deeds proactively: prayers/worship/quick adhkar -> `DAO_HEART_ONLY`; dedicated time-investment tasks (Quran, seeking knowledge, etc.) -> `QI_AND_STONES`.
  4. Clarify the Seclusion Stamina Curve fields beneath the preview slider in plain Arabic.
- Open confirmation surfaced to user at `spec_approval`: whether `كلية` and `شغل` (and any of the 8 proposed `QI_AND_STONES` deeds) should stay on modest `QI_AND_STONES` completion bonuses or be `DAO_HEART_ONLY` since Toggl already tracks them.
