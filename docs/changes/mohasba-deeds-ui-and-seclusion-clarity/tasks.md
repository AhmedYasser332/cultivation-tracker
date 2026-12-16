# Implementation Tasks & Verification: Fix Mohasba deed titles, period-grouped rules UI & Seclusion curve clarity

## Tasks
- [ ] Update `MohasbaActionLike` in `src/domain/dao-heart.ts` and `MohasbaCatalogRow` / `MohasbaCatalogAction` in `src/client/types/bootstrap.ts` to include `title`, `periods_json`, `period_id`, `sort_order`, `supports_percentage`, and `archived_at`.
- [ ] Fix action display-name resolution in `src/server/connectors/mohasba.ts` (`title || name || id` + period disambiguation for repeated deed titles).
- [ ] Build `src/client/components/settings/MohasbaDeedsAccordion.tsx` (period accordions matching Mohasba, expand/collapse all, mode filters, Arabic search, honest Dao Heart checkbox, 360px mobile parity) and wire it into `src/client/components/settings/SettingsConnectorsSection.tsx`.
- [ ] Upgrade `src/client/components/settings/SettingsSeclusionSection.tsx` with plain-Arabic helper text for stitching/quarantine controls, marginal-bracket explainer, human-friendly Arabic stage labels, and live effective multiplier readout.
- [ ] Add unit tests verifying Mohasba title resolution and duplicate-title disambiguation.
- [ ] Seed the user-confirmed classification for all 53 Mohasba deeds into live `Cultivation` Supabase `settings_versions` and trigger live Mohasba sync.
- [ ] Run full verification (`typecheck`, `test:unit`, `lint`, theme contrast), deploy updated app to Oracle VPS, verify live HTTPS UI, and update `docs/baseline/system-map.md`.

## Verification Evidence
- Pending execution in `implement` stage (will log via `sfs_log_evidence`).
