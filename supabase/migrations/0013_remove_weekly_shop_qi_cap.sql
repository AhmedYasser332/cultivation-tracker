-- 0013_remove_weekly_shop_qi_cap.sql
-- User decision (2026-12-30): remove the shared weekly shop Qi budget lock
-- (WEEKLY_QI_LIMIT) from internal.shop_eval_effects and internal.shop_quote.
-- Per-item daily/weekly limits, cooldowns, contribution gates, inventory stack
-- caps, and rank-39 (gap_qi IS NULL) guards remain enforced.
-- Idempotent: safe to re-run when already applied.

BEGIN;

DO $$
DECLARE
  v_def text;
  v_new text;
BEGIN
  SELECT pg_get_functiondef(oid) INTO STRICT v_def
  FROM pg_proc
  WHERE pronamespace = 'internal'::regnamespace
    AND proname = 'shop_eval_effects';

  IF v_def ~ 'array_append\([^)]*''WEEKLY_QI_LIMIT''' THEN
    v_new := replace(
      v_def,
      'runtime_reasons := array_append(runtime_reasons, ''WEEKLY_QI_LIMIT'');',
      'NULL;'
    );
    IF v_new = v_def OR v_new ~ 'array_append\([^)]*''WEEKLY_QI_LIMIT''' THEN
      RAISE EXCEPTION 'Target not fully replaced in internal.shop_eval_effects';
    END IF;
    EXECUTE v_new;
  END IF;

  SELECT pg_get_functiondef(oid) INTO STRICT v_def
  FROM pg_proc
  WHERE pronamespace = 'internal'::regnamespace
    AND proname = 'shop_quote';

  IF v_def ~ 'array_append\([^)]*''WEEKLY_QI_LIMIT''' THEN
    v_new := replace(
      replace(
        v_def,
        'purchase_reasons := array_append(purchase_reasons, ''WEEKLY_QI_LIMIT'');',
        'NULL;'
      ),
      'immediate_reasons := array_append(immediate_reasons, ''WEEKLY_QI_LIMIT'');',
      'NULL;'
    );
    IF v_new = v_def OR v_new ~ 'array_append\([^)]*''WEEKLY_QI_LIMIT''' THEN
      RAISE EXCEPTION 'Target not fully replaced in internal.shop_quote';
    END IF;
    EXECUTE v_new;
  END IF;
END $$;

COMMIT;
