# Vault Seals Freedom, Multi-Seal Relapse, No-Seconds, 15-Day Logs & Mobile Stealth Entry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver five cohesive Vault & Ledger upgrades: (1) copy/reuse last relapse timestamp + multi-seal batch relapse/slip submission, (2) complete removal of seconds from seal displays and recording (preserving `MM:SS` only on the active Crisis breathing countdown), (3) full immediate freedom to edit or delete/undo logged vault events (`relapse`, `near`, `resist`, `offline_resist`) and edit seal `tracked_at` with full atomic ledger/streak/wound/offset accounting and Backup v2 parity, (4) 15-full-day pagination on both Public Ledger and Vault Day Ledger, and (5) reliable mobile stealth entry (touch-safe 7-tap + 1.6s silent long-press on `RankBadge` + `AtlasDrawer`/`VaultBoundary` touch fixes).

**Architecture:** All authoritative vault mutations execute atomically inside PostgreSQL `SECURITY DEFINER` RPCs (`rpc_vault_read`, `rpc_vault_write`) under `pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))` in Migration `0017_vault_freedom_batch_days.sql` (explicitly extending `0016_vault_layout_and_order.sql` so `viewMode`, `habitOrder`, and `op='layout'` are preserved verbatim, without touching `0012`'s `rpc_restore_backup`). Append-only `public.ledger_entries`, `wave3_mask`/`wave3_exchange` CHECK constraints, Stealth Vault zero-leak (`assertPublicZeroLeak`), and Backup v2 `inner_demon_verify_import()` parity are preserved via an internal `inner_demon_adjustments` table (`ledger_id NOT NULL REFERENCES public.ledger_entries(id)`). TypeScript Zod contracts (`src/domain/vault/contracts.ts`) and modular client components stay well under the 600-LOC module soft cap.

**Tech Stack:** PostgreSQL / Supabase Migrations (PL/pgSQL), Next.js App Router, TypeScript, Zod v4, React 19, Tailwind CSS, Vitest.

**Spec:** User-approved requirements & Q1–Q3 grilling decisions from conversation `53e2bf78-153b-4573-a41e-1465eae1913b`, hardened by Pass 1 Neon High architecture review.

## Global Constraints

- Single SQL Authority (ADR-001/002/003/005): explicit `WHERE` on every `UPDATE`/`DELETE`; zero RPC function overloads (all new helpers use distinct names); `pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))`; `SECURITY DEFINER SET search_path = pg_catalog, pg_temp`; `service_role`-only grants on `public.rpc_*` and `REVOKE ALL` on `internal.*`.
- Append-Only Public Ledger & Masking: `public.ledger_entries` forbids `UPDATE`/`DELETE` (`ledger_entries_no_mutate`), enforces `contribution_delta >= 0`, `wave3_exchange` (`(essence_delta >= 0 AND committed_delta = 0) OR (stone_delta <= 0 AND credit_delta <= 0)`), and `wave3_mask` (`source = 'tribulation'`, `kind = 'inner_balance'`, `external_id IS NULL`, `metadata_json = '{}'::jsonb`, `title IN ('ثبات ختم داخلي','تصدّع ختم داخلي','صدّ هجمة داخلية','إنذار انزلاق ختم')`). Public APIs MUST pass `assertPublicZeroLeak`.
- Immediate Mistake Correction: `deleteEvent`, `editEvent`, and `setTrackedAt` MUST execute immediately on active (`archived_at IS NULL`) habits even when `covenant = true` (24h Covenant Lock never delays fixing mistakes). Archived habits' events are strictly read-only.
- Zero LocalStorage Privacy Leaks: `lastRelapse` MUST be derived server-side in `rpc_vault_read(op='snapshot')` ordered by `logged_at DESC, id DESC` (most recently recorded), never stored in browser storage.
- Arabic RTL, Halal Lore, Audio & Dual Desktop/Mobile Parity: zero `letter-spacing` on Arabic, zero Arabic italics, `tabular-nums`, isolated `<bdi dir="ltr">` for numbers/times/ratios, `>= 44px` tap targets, zero horizontal overflow down to `360px`, zero creation-from-nothing verbs, zero music.
- Backup v2 Backward Compatibility: pre-0017 backups (without `private.adjustments`) MUST restore cleanly; post-0017 backups export & verify `private.adjustments` inside `internal.inner_demon_verify_import()`. Never touch `public.rpc_restore_backup` (since `inner_demon_adjustments.ledger_id NOT NULL REFERENCES public.ledger_entries(id)` guarantees empty-workspace parity automatically via `ledger_entries`).
- Module Cap: keep every modified/created file under the `600`-LOC soft cap.

## Review Focus

1. **Mixed-sign compensating ledger entry & zero currency duplication:** `inner_demon_post_net(p_at, p_qi, p_stones, p_essence, p_contribution)` MUST split mixed-sign deltas into a purely positive `'ثبات ختم داخلي'` row (carrying `p_contribution >= 0`) and a purely negative `'تصدّع ختم داخلي'` row (`contribution_delta = 0`), respecting `wave3_mask`, `wave3_exchange`, and public ledger `earn`/`spend` filters. Un-voiding claimed `B_rev` in place prevents `B_rev` contribution/essence duplication; un-clawbackable `S_next` `minted_contribution > 0` or clamped debt returns `PT410` rather than minting free currency — pinned in Task 1 & Task 2.
2. **Batch multi-seal penalty sequential clamping & unified `PREVIEW_CHANGED` shape:** `inner_demon_penalty_batch` uses a distinct helper `inner_demon_penalty_step` (zero GUCs, zero overloads), runs a full rolled-back `PT200` simulation first so Seal 2 sees Seal 1's updated balance and `floorQi` clamp, and raises `PT409` with the full batch preview shape `{ error: 'PREVIEW_CHANGED', preview: batchPreview, revisions }` on any digest or `expectedRev` mismatch — pinned in Task 1 & Task 2.
3. **Relapse deletion with `O_E` absorbed by `B_other` (on another habit) + strict FK/unique deletion order:** For `B_other` rows whose `ledger_id IS NULL` (100% absorbed by `O_E`), post one dedicated `'ثبات ختم داخلي'` row equal to their `sum(oa.*)` and assign it to `B_other.ledger_id`; for `B_other` rows with non-null `ledger_id`, record `-oa.*` in `inner_demon_adjustments` and include `+oa.*` in `net_*`. Delete `E` BEFORE remapping any later relapse `E2` to `S_prev` (avoiding `one_relapse` unique collision), and clear `inner_demon_crises.event_id` / child `salve` / `wounds` before deleting events — pinned in Task 1.
4. **Public & Vault 15-day pagination boundary integrity:** Public ledger uses discriminated cursor `{ kind: 'day', date } | { kind: 'row', date, id }`, queries `.lt('effective_date', date)`, drops the potentially truncated oldest day when hitting the 1,500-row SQL fetch cap so days are never split, and handles `isAuditOnly` cleanly. Vault `inner_demon_history` computes `dayLimit` distinct days strictly over `WHERE section <> 'runs'` and returns `e.percent` and `wound` for edit prefill — pinned in Task 1 & Task 2.
5. **Minute-only input vs. legacy non-zero-second `streak_started_at` + Mobile Stealth Entry:** Legacy `streak_started_at` with non-zero seconds snaps same-minute `near` timestamps to `run.streak_started_at` (when `<= p_at`) so the user has no 59-second dead zone; `AtlasDrawer` queries `[data-rank-badge]:not([data-mirror])` directly; `RankBadge` passes `e.nativeEvent` into long-press/tap activation and sets `-webkit-touch-callout: none` + `select-none`; `VaultBoundary` accepts `Event` and synchronously closes open `<dialog>` before `client.open()` — pinned in Task 3 & Task 6.

---

## File Map

| File | Action | Responsibility |
| :--- | :--- | :--- |
| `supabase/migrations/0017_vault_freedom_batch_days.sql` | Create | `inner_demon_adjustments`, `inner_demon_post_net`, `inner_demon_penalty_step`, `inner_demon_penalty_batch`, `inner_demon_delete_event`, `inner_demon_edit_event`, `inner_demon_set_tracked_at`, `dayLimit`/`dayCursor`/`percent`/`wound` in `inner_demon_history`, `trackedAt` & `lastRelapse` in `snapshot`/`stats`, updated `rpc_vault_read`/`write`/`export`/`restore`/`verify_import` (preserving `0016` layout/order verbatim) |
| `src/domain/vault/contracts.ts` | Modify | Zod schemas for `previewBatch`, `penaltyBatch`, `previewEventDelete`, `deleteEvent`, `previewEventEdit`, `editEvent`, `previewTrackedAt`, `setTrackedAt`, `history` (`dayLimit`/`dayCursor`/`nextDayCursor`/`percent`/`wound`), `lastRelapse`, `trackedAt`, optional `private.adjustments`, typed `changedPreview` union |
| `src/server/services/vault-service.ts` | Modify | Handle `PREVIEW_CHANGED` union for single/batch/event/trackedAt previews; validate `VaultResults` for new ops |
| `src/server/services/ledger-service.ts` | Modify | Discriminated `day:` vs row cursor, `dayLimit` (15 full days), 1,500-row cap boundary protection, `isAuditOnly` day-cursor support, exported `sliceByWholeDays` helper |
| `src/app/api/ledger/route.ts` | Modify | Parse optional `dayLimit` query param (1–60) and pass to `queryLedgerFeed` |
| `src/client/vault/time.ts` | Modify | `duration(s)` → `DD:HH:MM`, new `countdown(s)` → `MM:SS`, `localMinute(ms, zone)` → `YYYY-MM-DDTHH:MM`, `instants()` supporting minute-only & second-precision strings |
| `src/client/vault/volatile-store.ts` | Modify | Trigger `onPublicBalanceMutated()` on `penaltyBatch`, `deleteEvent`, `editEvent`, `setTrackedAt` |
| `src/client/components/vault/Fields.tsx` | Modify | Minute-only `Stamp` (`YYYY-MM-DD HH:MM`), minute-only `useOccurrence` (`step={60}` + programmatic `setLocalFromInstant`) |
| `src/client/components/vault/HabitTimer.tsx` | Modify | Update label to `أيام : ساعات : دقائق` |
| `src/client/components/vault/SealCardViews.tsx` | Modify | Update `minimal` tile `HH:MM` slice (`duration` already `DD:HH:MM`) |
| `src/client/components/vault/AbstinenceStats.tsx` | Modify | Update footnote to remove `والثواني` |
| `src/client/components/vault/CrisisScreen.tsx` | Modify | Use `countdown(remaining)` (`MM:SS`) for active breathing countdown only |
| `src/client/components/vault/PenaltySheet.tsx` | Modify | 1-click "استخدام وقت آخر نكسة" + clipboard copy + multi-seal checkbox batch selection & combined preview/confirm |
| `src/client/components/vault/EventManageModal.tsx` | Create | Dedicated modal/panel for editing (`occurredAt`, `kind`, `percent`, `wound`, `trigger`, `mood`, `note`) and deleting (`relapse`/`near`/`resist`/`offline_resist`) with live server preview |
| `src/client/components/vault/VaultDayLedger.tsx` | Modify | 15-day pagination (`dayLimit: 15`, `dayCursor`), per-event Edit/Delete buttons (active habits only) wired to `EventManageModal`, "تحميل 15 يومًا أقدم" |
| `src/client/components/vault/PrivateHistory.tsx` | Modify | Per-event Edit/Delete buttons in `DayEvents` (active habits only) wired to `EventManageModal` |
| `src/client/components/vault/SealSettings.tsx` | Modify | Immediate "تعديل تاريخ ووقت بداية الختم" (`trackedAt`) editor with live `previewTrackedAt` preview |
| `src/client/components/ledger/LedgerView.tsx` | Modify | Use `dayLimit=15` and `day:` cursor pagination, label "تحميل 15 يومًا أقدم" |
| `src/client/vault/stealth-trigger.ts` | Modify | Add pure `createLongPressController` helper for testable silent long-press timing & drag cancellation |
| `src/client/components/shell/RankBadge.tsx` | Modify | Forgiving mobile 7-tap (`5000ms`, `28px` jitter) + silent `1600ms` long-press passing `e.nativeEvent` + `onContextMenu` suppression + `-webkit-touch-callout: none` + `select-none` |
| `src/client/components/shell/AtlasDrawer.tsx` | Modify | Locate `[data-rank-badge]:not([data-mirror])` directly instead of `document.activeElement` |
| `src/client/components/vault/VaultBoundary.tsx` | Modify | Accept `Event` (`PointerEvent`/`MouseEvent`) on `ct:rank-activate`; synchronously close open `<dialog>` before `client.open()` |
| `tests/domain/vault-contracts-0017.test.ts` | Create | Unit tests for all new Zod schemas, `lastRelapse`, batch/edit/delete/trackedAt contracts, `changedPreview` union, `PairedArchiveSchema` backward compatibility |
| `tests/client/vault-time-and-stealth.test.ts` | Create | Unit tests for `duration` (`DD:HH:MM`), `countdown` (`MM:SS`), `localMinute`, `instants` minute-only + DST folds, `createLongPressController` |
| `tests/domain/ledger-day-pagination.test.ts` | Create | Unit tests for 15-full-day cursor pagination in `queryLedgerFeed` (never splitting days, 1,500-row cap boundary handling, `isAuditOnly` cursor) |

---

### Task 1: SQL Migration `0017_vault_freedom_batch_days.sql`

**Files:**
- Create: `supabase/migrations/0017_vault_freedom_batch_days.sql`

**Interfaces:**
- Consumes: `0007` (`ledger_entries` constraints), `0008` (vault tables, `inner_demon_allocation_guard`, `inner_demon_check_carry`, `inner_demon_instant`, `inner_demon_post`), `0014` (`inner_demon_scaling_at`, `inner_demon_compute_payout`, `inner_demon_accrue`, `inner_demon_penalty`, `inner_demon_history`, `inner_demon_verify_import`), `0016` (`rpc_vault_read`, `rpc_vault_write`, `inner_demon_layout`, `view_mode`, `habit_order`).
- Produces:
  - Table `internal.inner_demon_adjustments(id uuid PK, ledger_id bigint NOT NULL REFERENCES public.ledger_entries(id), qi_delta bigint NOT NULL DEFAULT 0, stone_delta bigint NOT NULL DEFAULT 0, essence_delta bigint NOT NULL DEFAULT 0, contribution_delta bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now())` with RLS enabled and `REVOKE ALL`.
  - `internal.inner_demon_post_net(p_at timestamptz, p_qi bigint, p_stones bigint, p_essence bigint, p_contribution bigint DEFAULT 0) RETURNS bigint` — splits mixed-sign deltas into a purely positive `'ثبات ختم داخلي'` row (with `p_contribution >= 0`) and a purely negative `'تصدّع ختم داخلي'` row (with `contribution_delta = 0`), obeying `wave3_mask`, `wave3_exchange`, and public ledger `earn`/`spend` classification; posts nothing and returns `NULL` when all 4 args are `0`.
  - `internal.inner_demon_penalty_step(p_value jsonb, p_at timestamptz, p_apply boolean, p_check_rev boolean) RETURNS jsonb` — distinct helper (zero overloads, zero GUCs) used by `inner_demon_penalty_batch` (and supports legacy same-minute `near` snap when `date_trunc('minute', t) = date_trunc('minute', run.streak_started_at)` and `run.streak_started_at <= p_at`). Also add the same-minute `near` snap to `internal.inner_demon_penalty`.
  - `internal.inner_demon_penalty_batch(p_command jsonb, p_at timestamptz, p_apply boolean) RETURNS jsonb` — validates 1–20 items with unique `habitId`s; always runs a full sequential simulation inside a rolled-back `PT200` subtransaction first to produce fresh `{ items, combined, digest }` and `revisions: Record<habitId, rev>`; checks every item's `expectedRev` and (when `p_apply`) `batchDigest`, raising `PT409` with `{ error: 'PREVIEW_CHANGED', preview: batchPreview, revisions }` on any mismatch; when `p_apply = true` and checks pass, executes the sequential apply loop atomically.
  - `internal.inner_demon_delete_event(p_command jsonb, p_at timestamptz, p_apply boolean) RETURNS jsonb` — previews/applies immediate deletion (bypassing `covenant`) of `relapse`, `near`, `resist`, or `offline_resist` on an active habit (`archived_at IS NULL`):
    - **`near`**: refunds exact `-L_E.(qi_delta, stone_delta, essence_delta)` via `inner_demon_post_net`, deletes child `salve` events (`WHERE wound_event_id = eid`) and `inner_demon_wounds` (`WHERE event_id = eid`), deletes `E`.
    - **`resist` / `offline_resist`**: if `E.ledger_id IS NOT NULL`, rejects with `PT410` if `L_E.contribution_delta > 0` or if clawback exceeds `available`/`world_essence`, else posts negative clawback via `inner_demon_post_net`; updates `inner_demon_crises SET state = 'cancelled', event_id = NULL WHERE event_id = eid`; deletes `E`.
    - **`relapse`**:
      1. Guards (`PT410` if violated so zero free currency or broken history can occur): (a) `S_next` has a later relapse that reversed claimed buckets on `S_next`, (b) any unreversed claimed bucket on `S_next` has `minted_contribution > 0`, (c) any reopened `offset_app` on claimed `B_rev` references an earlier offset `O_prev` whose remaining balance `< oa.*`, or (d) computed negative Qi/Essence clawback exceeds `available` / `world_essence`.
      2. **Un-void claimed `B_rev` in place** on `S_prev` (`voided_at = NULL`, `reversed_by_event_id = NULL`, re-apply reopened `offset_apps` and decrement `O_prev` cleanly — zero `B_rev` duplication!). Delete unclaimed voided buckets on `S_prev` (`due_at > E.occurred_at AND claimed_at IS NULL`).
      3. **Clean up `S_next` buckets**: reopen `offset_apps` pointing to non-`O_E` offsets; record claimed `S_next` buckets' `minted_*` in `inner_demon_adjustments` (against their `ledger_id`); sum `minted_next` (unreversed claimed `S_next` buckets) and `absorbed_next` (`O_E` apps on `S_next`); delete `S_next`'s `offset_apps`, `bucket_settlements`, and `buckets`.
      4. **Reconcile `B_other` (surviving buckets on other habits that absorbed `O_E`)**:
         - Group 1 (`B_other.ledger_id IS NULL`, 100% absorbed by `O_E`): sum `oa.(qi, essence, contribution)`; post one dedicated `'ثبات ختم داخلي'` ledger row `b_other_lid` with those exact positive deltas; delete those `oa` rows; update `B_other`'s `settlement.minted_* += oa.*` and `B_other.ledger_id = b_other_lid` (zero `adjustments` needed!).
         - Group 2 (`B_other.ledger_id IS NOT NULL`, partially absorbed by `O_E`): sum `oa.(qi, essence, contribution)` into `absorbed_other_existing`; delete those `oa` rows; update `B_other`'s `settlement.minted_* += oa.*`; insert `-oa.*` rows into `inner_demon_adjustments(ledger_id = B_other.ledger_id)` so `sum(settlement.minted) + sum(adjustments) = ledger.*_delta` holds identically!
      5. **Post exact net refund**:
         - `net_q = -L_E.qi_delta + absorbed_other_existing.q - minted_next.q`
         - `net_s = -L_E.stone_delta - minted_next.s`
         - `net_e = -L_E.essence_delta + absorbed_other_existing.e - minted_next.e`
         - `net_c = absorbed_other_existing.c` (always `>= 0`!)
         - Post via `inner_demon_post_net(p_at, net_q, net_s, net_e, net_c)`.
      6. **Strict FK & unique cleanup order**: delete remaining reopened `offset_apps` referencing `O_E`, delete `O_E`, delete child `salve`/`redemption` events (`WHERE wound_event_id = eid`), delete `inner_demon_wounds` (`WHERE event_id = eid`), remap non-relapse events on `S_next` to `S_prev.id`, **DELETE `E` FIRST** (freeing `one_relapse` unique slot on `S_prev`), THEN remap any later `relapse` `E2` on `S_next` to `S_prev.id`, update `S_prev` (`ended_at = S_next.ended_at, end_kind = S_next.end_kind`), delete `S_next`, run `inner_demon_accrue(h.id, p_at)` and `inner_demon_check_carry()`, bump `h.revision` and sync `inner_demon_pending.base_rev`.
  - `internal.inner_demon_edit_event(p_command jsonb, p_at timestamptz, p_apply boolean) RETURNS jsonb` — previews/applies immediate editing (bypassing `covenant`) of `relapse`/`near` on an active habit:
    - **Metadata-only edit** (unchanged `kind`, `occurredAt`, `percent`, `wound`): updates `trigger_tag`, `mood`, `note` in place with zero financial/streak impact (works even on older historical relapses!).
    - **Non-latest `relapse` structural edit**: rejects with `PT410` (must delete newer relapse first; UI disables time/kind controls with clear Arabic notice).
    - **Latest `relapse` or `near` on live streak**: atomically executes `delete` of old event + `inner_demon_penalty_step` for the new event inside one transaction (and rolled-back `PT200` subtransaction on preview), returning exact net delta (`afterQi - beforeQi`, `afterStones - beforeStones`), new wound/dates, and digest.
    - **Historical `near` on a closed streak**: allows editing `occurredAt`, `percent`, `wound`, `trigger`, `mood`, `note` by deleting old `near` and inserting the replacement `near` onto the matching streak `S_target` (`streak_started_at <= new_t AND (ended_at IS NULL OR new_t < ended_at)`) with rule at `new_t` and scaling at `p_at`; forbids `near → relapse` when `S_target.ended_at IS NOT NULL` (`PT410`).
  - `internal.inner_demon_set_tracked_at(p_command jsonb, p_at timestamptz, p_apply boolean) RETURNS jsonb` — previews/applies immediate editing of `h.tracked_at` on an active habit (`archived_at IS NULL`):
    - Enforces all bounds: `new_t <= p_at`, `new_t < S_1.ended_at` (if closed), `new_t <= min(e.occurred_at)` on `S_1` (strictly `<` first relapse), `new_t < min(r.starts_at WHERE rev > 1)`.
    - Guards (`PT410`): rejects if `S_1` has relapse-reversed buckets, claimed `S_1` buckets with `minted_contribution > 0`, un-clawbackable Qi/Essence, or if `S_2` has a non-voided `record_bonus = true` milestone at a `day_no` that `S_1` would newly reach under `new_t`.
    - Otherwise reopens `offset_apps` on `S_1` claimed buckets, records claimed `S_1` `minted_*` in `inner_demon_adjustments`, posts net clawback via `inner_demon_post_net`, deletes `S_1` buckets, updates `h.tracked_at = new_t`, `S_1.streak_started_at = new_t`, `rev = 1` rule `starts_at = new_t`, runs `inner_demon_accrue(h.id, p_at)`, bumps `h.revision` and syncs `inner_demon_pending.base_rev`.
  - Updated `internal.inner_demon_stats`: adds `'trackedAt', h.tracked_at`.
  - Updated `internal.inner_demon_edit`: `op = 'create'` uses `date_trunc('minute', t)` so new seals start at `:00` seconds.
  - Updated `internal.inner_demon_history(q jsonb)`:
    - Adds `'percent', e.percent` and `'wound', COALESCE((e.payload->>'wound')::numeric, 0)` to event objects.
    - Supports optional `dayLimit` (`1..60`) and `dayCursor` (`YYYY-MM-DD`): computes distinct `local_day`s strictly over `WHERE section <> 'runs' AND (day_cursor IS NULL OR local_day < day_cursor)`, takes `dayLimit + 1` days, returns all events & buckets in the first `dayLimit` days (with safety cap 600 rows) + `breakthroughs` + `nextDayCursor` (`YYYY-MM-DD` or `NULL`), preserving legacy `cursor`/`limit` when `dayLimit` is omitted.
  - Updated `internal.inner_demon_verify_import()`: adds `COALESCE((SELECT sum(adj.qi_delta) FROM internal.inner_demon_adjustments adj WHERE adj.ledger_id = l.id), 0)` (and `stone_delta`, `essence_delta`, `contribution_delta`) to the bucket-to-ledger sum check.
  - Updated `public.rpc_vault_export` & `public.rpc_vault_restore`: exports `'adjustments'` in `private`, accepts optional `'adjustments'` on restore (backward-compatible with pre-0017 archives).
  - Updated `public.rpc_vault_read` & `public.rpc_vault_write`: **based verbatim on `0016_vault_layout_and_order.sql`** (preserving `viewMode`, `habitOrder`, custom `habit_order` sorting, `op = 'layout'`), adding `lastRelapse` (ordered by `logged_at DESC, id DESC`) in `snapshot`, routing `previewBatch`, `previewEventDelete`, `previewEventEdit`, `previewTrackedAt` inside `PT200` subtransactions in `rpc_vault_read`, and routing `penaltyBatch`, `deleteEvent`, `editEvent`, `setTrackedAt` in `rpc_vault_write`.
  - Final ACL & zero-overload assertion block (`REVOKE ALL` on `internal.*`, `GRANT EXECUTE TO service_role` on `public.rpc_vault_*`, verify zero overloads across `internal` and `public.rpc_*`).

- [ ] **Step 1: Author `supabase/migrations/0017_vault_freedom_batch_days.sql`**
- [ ] **Step 2: Statically audit migration SQL against every constraint (`WHERE` on all UPDATE/DELETE, zero `DROP`, zero overloads, `0016` layout preservation, `wave3_mask`/`wave3_exchange`, FK order, ACLs)**

---

### Task 2: Domain Contracts, Vault Service & Public Ledger 15-Day Pagination

**Files:**
- Modify: `src/domain/vault/contracts.ts`
- Modify: `src/server/services/vault-service.ts`
- Modify: `src/server/services/ledger-service.ts`
- Modify: `src/app/api/ledger/route.ts`
- Test: `tests/domain/vault-contracts-0017.test.ts`
- Test: `tests/domain/ledger-day-pagination.test.ts`

**Interfaces:**
- Consumes: SQL RPC payloads from Task 1.
- Produces:
  - `src/domain/vault/contracts.ts`:
    - `LastRelapseSchema` on `VaultSnapshot` (`lastRelapse: LastRelapseSchema.nullable().optional().default(null)`).
    - `trackedAt: instant.optional()` on `HabitCard`.
    - `PenaltyBatchSchema` (`z.strictObject({ items: z.array(PenaltySchema).min(1).max(20) })` with unique `habitId` refinement).
    - `EventDeleteInputSchema` (`z.strictObject({ eventId: id, expectedRev: rev })`).
    - `EventEditInputSchema` (discriminated union on `kind`: `'relapse'` | `'near'`, with `eventId`, `expectedRev`, `occurredAt`, `offsetMinutes`, `trigger`, `mood`, `note`, plus `percent` & `wound` for `'near'`).
    - `TrackedAtInputSchema` (`z.strictObject({ habitId: id, expectedRev: rev, trackedAt: instant, offsetMinutes: z.int().min(-840).max(840) })`).
    - `VaultQuerySchema` additions: `previewBatch`, `previewEventDelete`, `previewEventEdit`, `previewTrackedAt`; and `history` adds `dayLimit: z.int().min(1).max(60).optional()`, `dayCursor: z.iso.date().optional()`.
    - `VaultCommandSchema` additions: `penaltyBatch`, `deleteEvent`, `editEvent`, `setTrackedAt`.
    - `VaultResults` additions matching exact SQL return shapes, `percent` & `wound` optional fields on `history.events`, `nextDayCursor: z.iso.date().nullable().optional().default(null)` on `VaultResults.history`, and `adjustments: rows.optional().default([])` on `PairedArchiveSchema.private`.
    - `changedPreview` updated to validate single-penalty (`preview`, `revision`), batch-penalty (`preview: batchPreview`, `revisions`), and event/trackedAt (`preview`, `revision`) 409 replacement responses cleanly.
  - `src/server/services/ledger-service.ts`:
    - `LedgerQueryParams.dayLimit?: number | null`
    - Discriminated cursor parser: `{ kind: 'day'; date: string } | { kind: 'row'; date: string | null; id: number } | null`.
    - `sliceByWholeDays(items: LedgerFeedItem[], dayLimit: number, dbRowCapHit?: boolean, maxItems?: number): { page: LedgerFeedItem[]; hasMore: boolean; nextCursor: string | null }` (exported pure helper).
    - In `queryLedgerFeed`: when `parsedCursor?.kind === 'day'`, uses `.lt('effective_date', parsedCursor.date)`; in `isAuditOnly`, supports `kind === 'day'` (`localDay < parsedCursor.date`) and `kind === 'row'` (`id < parsedCursor.id`).

- [ ] **Step 1: Write failing unit tests in `tests/domain/vault-contracts-0017.test.ts` and `tests/domain/ledger-day-pagination.test.ts`**

Assertions:
- `VaultCommandSchema`: valid 2-habit `penaltyBatch` passes; duplicate `habitId` fails; >20 items fails; `deleteEvent`, `editEvent` (`relapse` & `near`), `setTrackedAt` pass.
- `VaultQuerySchema`: `history` with `dayLimit: 15, dayCursor: '2026-12-15'` passes; `dayLimit: 0` and `dayLimit: 61` fail.
- `PairedArchiveSchema`: accepts both pre-0017 (no `adjustments`) and 0017 (`adjustments: [...]`).
- `sliceByWholeDays`: 20 distinct days with `dayLimit = 15` returns all rows of top 15 days, `hasMore = true`, `nextCursor = 'day:<15th_date>'`; remaining 5 days return `hasMore = false`, `nextCursor = null`; when `dbRowCapHit = true` and `<= 15` distinct days (`> 1` day), drops the potentially truncated oldest day and returns `hasMore = true` with `nextCursor` pointing to the oldest complete returned day.

- [ ] **Step 2: Run unit tests to verify failure**

Run: `npx vitest run tests/domain/vault-contracts-0017.test.ts tests/domain/ledger-day-pagination.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `contracts.ts`, `vault-service.ts`, `ledger-service.ts`, and `src/app/api/ledger/route.ts`**

- [ ] **Step 4: Run unit tests to verify pass**

Run: `npx vitest run tests/domain/vault-contracts-0017.test.ts tests/domain/ledger-day-pagination.test.ts tests/server/wave3-security.test.ts tests/domain/seals.test.ts`
Expected: PASS.

---

### Task 3: Remove Seconds Across Time Utilities, Timers & Inputs (Keep Crisis `MM:SS`)

**Files:**
- Modify: `src/client/vault/time.ts`
- Modify: `src/client/components/vault/Fields.tsx`
- Modify: `src/client/components/vault/HabitTimer.tsx`
- Modify: `src/client/components/vault/SealCardViews.tsx`
- Modify: `src/client/components/vault/AbstinenceStats.tsx`
- Modify: `src/client/components/vault/CrisisScreen.tsx`
- Modify: `src/client/vault/volatile-store.ts`
- Test: `tests/client/vault-time-and-stealth.test.ts`

**Interfaces:**
- Produces:
  - `duration(seconds: number): string` → `DD:HH:MM` (zero seconds).
  - `countdown(seconds: number): string` → `MM:SS` (for `CrisisScreen` countdown only; `HH:MM:SS` if `>= 3600`).
  - `localMinute(ms: number, zone: string): string` → `YYYY-MM-DDTHH:MM` (`h23`).
  - `instants(local: string, zone: string)` — supports both `YYYY-MM-DDTHH:MM` (normalizing to `:00` seconds) and `YYYY-MM-DDTHH:MM:SS`.
  - `useOccurrence(habit, now, options?: { retrospective?: boolean; minMs?: number; initialMs?: number; allowSameMinuteAsStart?: boolean })` → returns `{ field, selected, local, setLocalFromInstant }`.

- [ ] **Step 1: Write failing tests in `tests/client/vault-time-and-stealth.test.ts`**

Assertions:
- `duration(0)` === `'00:00:00'`, `duration(90061)` === `'01:01:01'`.
- `countdown(599)` === `'09:59'`, `countdown(600)` === `'10:00'`, `countdown(0)` === `'00:00'`.
- `localMinute(Date.parse('2026-12-27T08:05:49Z'), 'Africa/Cairo')` === `'2026-12-27T10:05'`.
- `instants('2026-12-27T10:05', 'Africa/Cairo')` === `[{ occurredAt: '2026-12-27T10:05:00+02:00', offsetMinutes: 120 }]`.
- `instants('2026-03-08T02:30', 'America/New_York')` === `[]`.
- `instants('2026-11-01T01:30', 'America/New_York')` returns offsets `[-240, -300]` with `:00` seconds.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run tests/client/vault-time-and-stealth.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `time.ts`, `Fields.tsx`, `HabitTimer.tsx`, `SealCardViews.tsx`, `AbstinenceStats.tsx`, `CrisisScreen.tsx`, `volatile-store.ts`**

- Update `volatile-store.ts` to call `onPublicBalanceMutated()` on `['claim', 'penalty', 'penaltyBatch', 'deleteEvent', 'editEvent', 'setTrackedAt', 'finish', 'resisted']`.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run tests/client/vault-time-and-stealth.test.ts tests/client/vault-stealth.test.ts`
Expected: PASS.

---

### Task 4: Copy Last Relapse Time & Multi-Seal Batch Relapse UI (`PenaltySheet.tsx`)

**Files:**
- Modify: `src/client/components/vault/PenaltySheet.tsx`
- Modify: `src/client/components/vault/vault.module.css`

**Interfaces:**
- Consumes: `session.snapshot.lastRelapse`, `useOccurrence().setLocalFromInstant`, `preview` / `previewBatch`, `penalty` / `penaltyBatch`.
- Produces: Enhanced `PenaltySheet` with:
  1. Quick bar when `snapshot.lastRelapse` exists: 1-click **"استخدام وقت آخر نكسة"** button (`<Stamp>` + habit title) filling the minute-only input, plus **"نسخ الوقت"** clipboard copy button with `✓ تم النسخ` feedback.
  2. Optional **"تطبيق نفس النكسة على أختام إضافية معًا"** multi-select list of other active habits (`!archivedAt && h.id !== habit.id`), automatically warning & disabling any habit whose `streakStartedAt` is after the selected `occurredAt`.
  3. Live debounced preview switching cleanly between `preview` (1 habit) and `previewBatch` (≥2 habits), displaying combined Qi/Stones/Wound impact + per-seal breakdown + 1-click atomic confirmation.
  4. Confirmation success screen with **"نسخ وقت النكسة"** button.

- [ ] **Step 1: Implement `PenaltySheet.tsx` (and minimal CSS tweaks if needed)**
- [ ] **Step 2: Run `npm run typecheck`**

---

### Task 5: Full Freedom Event Edit/Delete UI, Seal Start Time Editor & 15-Day Ledger Pagination UI

**Files:**
- Create: `src/client/components/vault/EventManageModal.tsx`
- Modify: `src/client/components/vault/VaultDayLedger.tsx`
- Modify: `src/client/components/vault/PrivateHistory.tsx`
- Modify: `src/client/components/vault/SealSettings.tsx`
- Modify: `src/client/components/ledger/LedgerView.tsx`

**Interfaces:**
- Consumes: `previewEventDelete`, `deleteEvent`, `previewEventEdit`, `editEvent`, `previewTrackedAt`, `setTrackedAt`, `history` (`dayLimit`, `dayCursor`, `percent`, `wound`), `/api/ledger?dayLimit=15&cursor=day:...`.
- Produces:
  - `EventManageModal({ session, event, habit, hasNewerRelapse, initialMode: 'edit' | 'delete', onClose })`:
    - Delete mode: previews via `previewEventDelete`, displays exact refund/clawback/wound/streak-merge preview, confirms via `deleteEvent`.
    - Edit mode (`relapse`/`near`): prefills exact `kind`, `occurredAt`, `percent`, `wound`, `trigger`, `mood`, `note`; includes 1-click "استخدام وقت آخر نكسة"; disables time/kind controls with clear Arabic explanation if `hasNewerRelapse` (metadata-only still enabled); previews via `previewEventEdit`, confirms via `editEvent`.
  - `VaultDayLedger.tsx`: requests `dayLimit: 15`, paginates via `dayCursor` (**"تحميل 15 يومًا أقدم"**), renders **"تعديل"** / **"حذف"** buttons on editable events of active habits.
  - `PrivateHistory.tsx`: renders **"تعديل"** / **"حذف"** buttons on `DayEvents` rows for active habits.
  - `SealSettings.tsx`: adds **"تعديل تاريخ ووقت بداية الختم"** (`trackedAt`) editor for active seals with minute-only picker, live `previewTrackedAt` preview, and immediate save.
  - `LedgerView.tsx`: passes `dayLimit: '15'` in `buildLedgerParams`, button label **"تحميل 15 يومًا أقدم"**.

- [ ] **Step 1: Create `EventManageModal.tsx`**
- [ ] **Step 2: Update `VaultDayLedger.tsx`, `PrivateHistory.tsx`, `SealSettings.tsx`, and `LedgerView.tsx`**
- [ ] **Step 3: Run `npm run typecheck && npm run test:unit`**

---

### Task 6: Fix Mobile Stealth Entry (`RankBadge`, `AtlasDrawer`, `VaultBoundary`, `stealth-trigger`)

**Files:**
- Modify: `src/client/vault/stealth-trigger.ts`
- Modify: `src/client/components/shell/RankBadge.tsx`
- Modify: `src/client/components/shell/AtlasDrawer.tsx`
- Modify: `src/client/components/vault/VaultBoundary.tsx`
- Test: `tests/client/vault-time-and-stealth.test.ts`

**Interfaces:**
- Produces:
  - `createLongPressController({ holdMs, maxDriftPx, onTrigger })` in `src/client/vault/stealth-trigger.ts`.
  - `RankBadge.tsx`: `createTapCounter({ required: 7, windowMs: 5000 })`, `28px` touch jitter tolerance, `createLongPressController({ holdMs: 1600, maxDriftPx: 20, onTrigger })` receiving `e.nativeEvent`, `onContextMenu={e => e.preventDefault()}`, `select-none`, inline style `WebkitTouchCallout: 'none'`, `data-mirror={mirror ? 'true' : undefined}`.
  - `AtlasDrawer.tsx`: locates `[data-rank-badge]:not([data-mirror])` directly instead of `document.activeElement`.
  - `VaultBoundary.tsx`: accepts `event.detail instanceof Event && event.detail.isTrusted`, synchronously closes open `<dialog>` elements before `await client.open()`.

- [ ] **Step 1: Add failing unit tests for `createLongPressController` in `tests/client/vault-time-and-stealth.test.ts`**
- [ ] **Step 2: Run test to verify failure**
- [ ] **Step 3: Implement `stealth-trigger.ts`, `RankBadge.tsx`, `AtlasDrawer.tsx`, and `VaultBoundary.tsx`**
- [ ] **Step 4: Run `npm run typecheck && npm run test:unit && npm run lint && npm run build`**

---

### Task 7: Verification, Docs Sync, Migration Apply & Git Push

**Files:**
- Modify: `docs/baseline/` (if migration count or vault RPC inventory needs syncing)

- [ ] **Step 1: Run full verification suite (`typecheck`, `test:unit`, `lint`, `build`)**
- [ ] **Step 2: Verify every modified/created file is under 600 LOC and passes `assertPublicZeroLeak`**
- [ ] **Step 3: Apply migration `0017` to Supabase if live project is connected & verify**
- [ ] **Step 4: Conventional commit & push to `origin main`**

---

## Pass 2 (GPT Astra 6.3 High) Resolutions Locked Into Implementation

- **C1 (`one_live_run`):** Delete `S_next` BEFORE reopening `S_prev` (`ended_at = v_next_ended_at, end_kind = v_next_end_kind`), after caching `S_next`'s ending fields and remapping dependent events (`DELETE E` before remapping any `E2`).
- **C2 (`record_once`):** Delete `S_next` buckets BEFORE un-voiding `S_prev` reversed buckets.
- **C3 (Historical relapse deletion boundary):** Partition `B_rev` by `COALESCE(v_merged_end, 'infinity')`; un-void only `due_at <= v_merged_end`; delete & adjust any `due_at > v_merged_end` buckets without double-refunding.
- **C4 & C5 (Cross-habit reopened apps & grouped offset sufficiency):** Partition `O_E` apps by `reopened_by_event_id`; guard reopened cross-habit apps cleanly with `PT410`; aggregate released (`S_next`) and required (`B_rev`) offset deltas by `offset_event_id` and validate once before grouped update.
- **C6 (Adjustment-only ledger verification & zero-minted skip):** Never insert zero-minted or `ledger_id IS NULL` rows into `inner_demon_adjustments`; verify the UNION of ledger IDs referenced by `inner_demon_buckets` and `inner_demon_adjustments` with separate CTE sums; normalize optional `private.adjustments` to `[]` in `rpc_vault_restore` and insert before `inner_demon_verify_import()`.
- **C7 & B2 (Deterministic digests across batch/delete/edit/trackedAt):** Compute confirmation digests from original pre-mutation state + ordered inputs + economic outputs (NEVER hashing simulation-generated UUIDs or timestamps); run identical `promote_due_pending_settings` / `shop_promote` / `inner_demon_promote` in preview and write; require digests on all financial corrections and return typed `PREVIEW_CHANGED` replacements.
- **C8 (Resistance editing):** Support `offline_resist` timestamp editing (preserving weekly allowance, overlap, and streak bounds) in SQL, Zod, and `EventManageModal`.
- **C9 (Preserve purchased `salve` healing):** Snapshot & replay eligible `salve` rows (keeping original `ledger_id` & `occurred_at`) when structurally editing an event's timestamp/type.
- **C10 (`setTrackedAt` chronological `record_bonus` ownership):** Reconcile unclaimed later-streak milestone buckets on changed milestone days and guard claimed record-ownership flips with `PT410`.
- **C11 (Minute-only contracts):** Align `near` (`>=`) vs `relapse` (`>`) predicates in SQL and batch UI; return nullable `percent`, `woundPoints`, and boolean `woundEnabled` in `history.events`; track `timeTouched` in `EventManageModal` so untouched legacy timestamps stay metadata-only edits.
- **C12 (Lossless 15-day pagination):** Keyset-chunk public ledger up to `dayLimit + 1` complete matching days (with single-day row-cursor fallback if one day exceeds cap) and SQL-filter `isAuditOnly` before cap; in Vault `inner_demon_history`, return all rows belonging to the selected `dayLimit` days without an arbitrary mid-day row truncation cap.
- **C13 (Mobile gesture & dialog isolation):** Cancel `atlasTimer` on `pointerdown`, track single `pointerId` (cancel on multi-touch), consume trailing click after long-press, restrict `ct:rank-activate` to trusted badge-originated `MouseEvent`/`PointerEvent`, and close ONLY `dialog[data-atlas-dialog][open]`.
- **B1 (Executable DB verification):** Verify migration `0017` and transactional SQL scenarios against PostgreSQL after applying migration.
