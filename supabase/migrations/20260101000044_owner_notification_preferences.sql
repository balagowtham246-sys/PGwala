-- ==============================================================================
-- Migration 44: Owner Notification Preferences (DB-backed)
-- File: supabase/migrations/20260101000044_owner_notification_preferences.sql
--
-- Replaces local-only AsyncStorage notification settings with a real,
-- RLS-protected PostgreSQL table for PG owners.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.owner_notification_preferences (
    owner_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    push_enabled BOOLEAN NOT NULL DEFAULT true,
    quiet_hours_enabled BOOLEAN NOT NULL DEFAULT false,
    quiet_hours_window TEXT NOT NULL DEFAULT '10:00 PM – 7:00 AM'
        CHECK (quiet_hours_window IN (
            '10:00 PM – 7:00 AM',
            '11:00 PM – 6:00 AM',
            '9:00 PM – 7:00 AM'
        )),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.owner_notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS owner_notif_prefs_self_select ON public.owner_notification_preferences;
CREATE POLICY owner_notif_prefs_self_select
    ON public.owner_notification_preferences
    FOR SELECT
    TO authenticated
    USING (owner_id = (SELECT auth.uid()) AND public.is_owner());

DROP POLICY IF EXISTS owner_notif_prefs_self_insert ON public.owner_notification_preferences;
CREATE POLICY owner_notif_prefs_self_insert
    ON public.owner_notification_preferences
    FOR INSERT
    TO authenticated
    WITH CHECK (owner_id = (SELECT auth.uid()) AND public.is_owner());

DROP POLICY IF EXISTS owner_notif_prefs_self_update ON public.owner_notification_preferences;
CREATE POLICY owner_notif_prefs_self_update
    ON public.owner_notification_preferences
    FOR UPDATE
    TO authenticated
    USING (owner_id = (SELECT auth.uid()) AND public.is_owner())
    WITH CHECK (owner_id = (SELECT auth.uid()) AND public.is_owner());

REVOKE ALL ON TABLE public.owner_notification_preferences FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.owner_notification_preferences TO authenticated;

COMMIT;
