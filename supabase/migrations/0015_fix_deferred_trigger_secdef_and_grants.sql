-- Cultivation Tracker — Migration 0015
-- 1. Fix DEFERRABLE INITIALLY DEFERRED constraint trigger internal.inner_demon_allocation_guard()
--    failing with "42501: permission denied for schema internal" at COMMIT time when PostgREST
--    commits a transaction as service_role after SECURITY DEFINER rpc_vault_write() returns.
-- 2. Grant read-only SELECT on public.grace_day_activations to service_role (writes stay
--    exclusively inside SECURITY DEFINER rpc_activate_grace_day).

ALTER FUNCTION internal.inner_demon_allocation_guard()
  SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp;

REVOKE ALL ON FUNCTION internal.inner_demon_allocation_guard()
  FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.grace_day_activations TO service_role;
REVOKE ALL ON TABLE public.grace_day_activations FROM anon, authenticated;
