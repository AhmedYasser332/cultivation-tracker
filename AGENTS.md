# Cultivation Tracker — Repository Agent Rules (`AGENTS.md`)

## 1. Git Workflow (Mandatory)
- **Commit & Push After Every Verified Change:** After completing and verifying any change (code, docs, migrations, or Chrome extension updates), ALWAYS create a clean Conventional Commit and immediately push to GitHub (`origin` → `https://github.com/AhmedYasser332/cultivation-tracker`).
- **Pre-Push Verification:** Run relevant checks (`npm run typecheck`, `npm run test:unit`, and `node --check` for `extensions/toggl-seclusion-hud/**/*.js`) before committing and pushing.
- **Zero Secrets in Git:** Never commit `.env*` (except `.env.example`), API keys, Supabase service role keys, SSH keys, or tokens.

## 2. Architecture & Domain Invariants
- **Single SQL Authority (ADR-001 / ADR-002 / ADR-003 / ADR-005):**
  - Explicit `WHERE` clauses on all `UPDATE`/`DELETE` statements.
  - All 6 progression counters (`qi`, `spirit_stones`, `chapter_credits`, `world_essence`, `sect_contribution`, plus bounded debt) mutate ONLY through `ledger_entries` triggers; `world_essence` and `sect_contribution` never convert to `spirit_stones`.
  - Inner World passives (`internal.compute_inner_world_passives`), foundation eligibility (`internal.compute_foundation_eligibility`), Shop Inventory (`rpc_shop_buy_v2` / `rpc_shop_use`), and Vault payouts (`internal.inner_demon_compute_payout` / `internal.inner_demon_scaling_at`) execute atomically inside SQL under `pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))` with zero RPC function overloads.
  - **Stealth Vault Zero-Leak & Scaling Parity:** Public endpoints (`/api/bootstrap`, `/api/ledger`, `/api/backup/export`) MUST mask Vault entries as `source = 'inner_balance'` (`توازن داخلي`) and pass `assertPublicZeroLeak`. TS Vault scaling (`src/domain/vault/{curve,penalty}.ts`) MUST match SQL half-away-from-zero `roundDivBigInt` parity and Rank 39 apex clamping.
  - Every new Zod settings field must provide `.default(...)` so legacy `settings_versions` rows parse cleanly. Keep modules under the `600`-LOC soft cap.
- **Extension Parity:** `extensions/toggl-seclusion-hud/shared/seclusion-math.js` must remain strictly aligned with `src/domain/seclusion.ts`, `src/domain/gamification.ts`, and SQL `internal.reconcile_toggl_blocks`.

## 3. UI, RTL, Audio & Halal Lore Constraints
- **Arabic RTL & BiDi Hygiene:** Zero `letter-spacing` on Arabic text, zero Arabic italics, `tabular-nums`, and isolated `dir="ltr"` spans for ratios (`7/39`), multipliers (`×2.4`), and signed values (`+71 Qi`).
- **Dual Desktop & Mobile Parity:** Maintain `>= 44px` tap targets and zero horizontal overflow down to `360px` mobile width.
- **Halal Lore, Visuals & Audio:** Never use creation-from-nothing verbs (`خلق`/`يخلق`/`مخلوق` — use `استضافة`, `محاكاة القوانين`, `إعادة تشكيل`, `تكاثر طبيعي`). Zero music or melodic chimes — natural non-musical sounds only. Strictly observe `مطموس الوجه` (zero facial features — no eyes, eyelashes, eyebrows, nose, or mouth) on all 2D/3D/SVG human or cultivator depictions; masculine hair and beard silhouettes without facial features are permitted.
