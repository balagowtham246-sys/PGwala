-- ==============================================================================
-- Migration 43: Remove Failed AI UPI Receipt Scanning Infrastructure
-- File: supabase/migrations/20260101000043_remove_ai_upi_scan.sql
--
-- Removes:
--   1. public.consume_owner_ai_scan_quota RPC
--   2. public.ai_scan_logs table and its indexes
--   3. AI scan quota columns from public.owner_plans
--
-- Preserves:
--   - public.owner_plans (plan_tier, max_properties, max_active_residents)
--   - public.owner_invite_codes
--   - public.get_storage_cleanup_candidates
--   - Manual UPI UTR fraud shield (normalize_upi_utr)
-- ==============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.consume_owner_ai_scan_quota(UUID, UUID, INTEGER);

DROP TABLE IF EXISTS public.ai_scan_logs;

ALTER TABLE public.owner_plans
    DROP COLUMN IF EXISTS monthly_ai_scan_limit,
    DROP COLUMN IF EXISTS ai_scans_used_month,
    DROP COLUMN IF EXISTS ai_scans_month_key;

COMMIT;
