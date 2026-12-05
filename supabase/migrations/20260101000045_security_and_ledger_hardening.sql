-- ============================================================================
-- Migration 45: Security, Billing Ledger Integrity & Query Performance Hardening
-- ============================================================================
-- 1. record_partial_payment & confirm_monthly_payment:
--    - Scope p_report_id updates strictly to (charge_id = v_charge.id AND
--      property_id = v_charge.property_id AND status = 'pending') to prevent
--      cross-tenant or cross-charge report tampering.
--    - Reject payments against cancelled charges (v_charge.status = 'cancelled').
--    - Acquire FOR UPDATE OF c in confirm_monthly_payment to prevent double-tap races.
-- 2. update_resident_rent & toggle_resident_wm_billing:
--    - Prevent lowering an outstanding bill's amount below already-recorded
--      active payment_allocations.
--    - Explicitly REVOKE EXECUTE FROM PUBLIC, anon on migration 40 helper & billing RPCs.
-- 3. storage.objects (payment-proofs):
--    - Scope owner INSERT policy strictly to resident folders owned by caller.
-- 4. resident_join_requests & generate_property_invite_code:
--    - Add SET search_path = '' on generate_property_invite_code().
--    - Revoke anon access and scope RLS policies to authenticated with (SELECT auth.uid()).
-- 5. get_residents_directory_summary:
--    - Scope payment_allocations aggregation strictly to p_property_id (fixes full-table scan).
-- 6. checkout_resident_atomic:
--    - Atomic SECURITY DEFINER RPC for resident checkout (pro-rata final bill +
--      washing machine release + request cleanup + resident deactivation + push invalidation).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Harden record_partial_payment (cross-tenant report scope + cancelled guard)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_partial_payment(
    p_charge_id UUID,
    p_amount_paise BIGINT,
    p_method TEXT DEFAULT 'cash',
    p_notes TEXT DEFAULT NULL,
    p_report_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_owner_id UUID;
    v_charge RECORD;
    v_already_paid BIGINT := 0;
    v_remaining BIGINT := 0;
    v_alloc_paise BIGINT := 0;
    v_advance_paise BIGINT := 0;
    v_total_paid BIGINT := 0;
    v_is_fully_settled BOOLEAN := false;
    v_payment_method public.billing_payment_method;
    v_receipt_no TEXT;
    v_payment_id UUID;
BEGIN
    v_owner_id := (SELECT auth.uid());
    IF v_owner_id IS NULL OR NOT public.is_owner() THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Unauthorized: Only PG owners can record payments.'
        );
    END IF;

    IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Payment amount must be greater than zero.'
        );
    END IF;

    SELECT c.id, c.property_id, c.resident_id, c.amount_paise, c.status, c.billing_period_start
    INTO v_charge
    FROM public.charges c
    JOIN public.properties p ON p.id = c.property_id
    WHERE c.id = p_charge_id
      AND p.owner_id = v_owner_id
      AND p.is_active = true
    FOR UPDATE OF c;

    IF NOT FOUND THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Bill not found or you do not own this property.'
        );
    END IF;

    IF v_charge.status = 'cancelled' THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Cannot record payment against a cancelled bill.'
        );
    END IF;

    IF v_charge.status = 'settled' THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'This bill has already been settled in full.'
        );
    END IF;

    SELECT COALESCE(SUM(pa.settled_amount_paise), 0)::BIGINT
    INTO v_already_paid
    FROM public.payment_allocations pa
    WHERE pa.charge_id = v_charge.id
      AND pa.status = 'active';

    v_remaining := GREATEST(0, v_charge.amount_paise - v_already_paid);
    IF v_remaining <= 0 THEN
        UPDATE public.charges SET status = 'settled', updated_at = pg_catalog.now() WHERE id = v_charge.id;
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'This bill has no remaining balance.'
        );
    END IF;

    v_alloc_paise := LEAST(p_amount_paise, v_remaining);
    v_advance_paise := GREATEST(0, p_amount_paise - v_remaining);
    v_total_paid := v_already_paid + v_alloc_paise;
    v_is_fully_settled := v_total_paid >= v_charge.amount_paise;

    IF pg_catalog.lower(COALESCE(p_method, 'cash')) = 'upi' THEN
        v_payment_method := 'upi'::public.billing_payment_method;
    ELSE
        v_payment_method := 'cash'::public.billing_payment_method;
    END IF;

    v_receipt_no := 'RCT-' || pg_catalog.to_char(CURRENT_DATE, 'YYYYMM') || '-' ||
                    pg_catalog.lpad(pg_catalog.nextval('public.receipt_number_seq')::TEXT, 4, '0');

    INSERT INTO public.payments (
        property_id,
        resident_id,
        receipt_number,
        amount_paise,
        unallocated_amount_paise,
        method,
        payment_date,
        status,
        recorded_by,
        notes
    ) VALUES (
        v_charge.property_id,
        v_charge.resident_id,
        v_receipt_no,
        p_amount_paise,
        v_advance_paise,
        v_payment_method,
        CURRENT_DATE,
        'approved',
        v_owner_id,
        COALESCE(
            NULLIF(pg_catalog.btrim(p_notes), ''),
            CASE WHEN v_is_fully_settled THEN 'Monthly bill payment confirmed' ELSE 'Partial payment received' END
        )
    ) RETURNING id INTO v_payment_id;

    INSERT INTO public.payment_allocations (
        charge_id,
        payment_id,
        settled_amount_paise,
        status
    ) VALUES (
        v_charge.id,
        v_payment_id,
        v_alloc_paise,
        'active'
    );

    -- Scoped strictly to this charge and property to prevent cross-tenant tampering
    IF v_is_fully_settled THEN
        UPDATE public.charges
        SET status = 'settled',
            updated_at = pg_catalog.now()
        WHERE id = v_charge.id;

        UPDATE public.student_payment_reports
        SET status = 'approved',
            reviewed_by = v_owner_id,
            reviewed_at = pg_catalog.now(),
            updated_at = pg_catalog.now()
        WHERE property_id = v_charge.property_id
          AND charge_id = v_charge.id
          AND status = 'pending'
          AND (p_report_id IS NULL OR id = p_report_id OR charge_id = v_charge.id);
    ELSIF p_report_id IS NOT NULL THEN
        UPDATE public.student_payment_reports
        SET status = 'approved',
            reviewed_by = v_owner_id,
            reviewed_at = pg_catalog.now(),
            updated_at = pg_catalog.now()
        WHERE id = p_report_id
          AND property_id = v_charge.property_id
          AND charge_id = v_charge.id
          AND status = 'pending';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'receipt_number', v_receipt_no,
        'charge_id', v_charge.id,
        'payment_id', v_payment_id,
        'allocated_paise', v_alloc_paise,
        'unallocated_paise', v_advance_paise,
        'total_paid_paise', v_total_paid,
        'remaining_paise', GREATEST(0, v_charge.amount_paise - v_total_paid),
        'is_fully_settled', v_is_fully_settled
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_partial_payment(UUID, BIGINT, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_partial_payment(UUID, BIGINT, TEXT, TEXT, UUID) TO authenticated;
ALTER FUNCTION public.record_partial_payment(UUID, BIGINT, TEXT, TEXT, UUID) OWNER TO postgres;

-- ----------------------------------------------------------------------------
-- 2. Harden confirm_monthly_payment (FOR UPDATE lock + cancelled guard)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_monthly_payment(
    p_charge_id UUID,
    p_report_id UUID DEFAULT NULL,
    p_method TEXT DEFAULT 'upi',
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_owner_id UUID;
    v_charge RECORD;
    v_already_paid BIGINT := 0;
    v_remaining BIGINT := 0;
BEGIN
    v_owner_id := (SELECT auth.uid());
    IF v_owner_id IS NULL OR NOT public.is_owner() THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Unauthorized: Only PG owners can confirm payments.'
        );
    END IF;

    SELECT c.id, c.amount_paise, c.status
    INTO v_charge
    FROM public.charges c
    JOIN public.properties p ON p.id = c.property_id
    WHERE c.id = p_charge_id
      AND p.owner_id = v_owner_id
      AND p.is_active = true
    FOR UPDATE OF c;

    IF NOT FOUND THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Bill not found or you do not own this property.'
        );
    END IF;

    IF v_charge.status = 'cancelled' THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Cannot confirm payment for a cancelled bill.'
        );
    END IF;

    IF v_charge.status = 'settled' THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'This bill has already been confirmed as Paid.'
        );
    END IF;

    SELECT COALESCE(SUM(pa.settled_amount_paise), 0)::BIGINT
    INTO v_already_paid
    FROM public.payment_allocations pa
    WHERE pa.charge_id = v_charge.id
      AND pa.status = 'active';

    v_remaining := GREATEST(0, v_charge.amount_paise - v_already_paid);
    IF v_remaining <= 0 THEN
        UPDATE public.charges SET status = 'settled', updated_at = pg_catalog.now() WHERE id = v_charge.id;
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'This bill has already been paid in full.'
        );
    END IF;

    RETURN public.record_partial_payment(
        p_charge_id,
        v_remaining,
        p_method,
        COALESCE(p_notes, 'Monthly bill payment confirmed'),
        p_report_id
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.confirm_monthly_payment(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_monthly_payment(UUID, UUID, TEXT, TEXT) TO authenticated;
ALTER FUNCTION public.confirm_monthly_payment(UUID, UUID, TEXT, TEXT) OWNER TO postgres;

-- ----------------------------------------------------------------------------
-- 3. Protect partial-payment integrity in update_resident_rent & toggle_resident_wm_billing
--    and revoke PUBLIC/anon execute on migration 40 helper & billing functions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_resident_rent(
    p_property_id UUID,
    p_resident_id UUID,
    p_rent_paise BIGINT,
    p_billing_month DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_owner_id UUID;
    v_month_start DATE;
    v_month_label TEXT;
    v_wm_paise BIGINT;
    v_ac_paise BIGINT;
    v_total_paise BIGINT;
    v_already_paid BIGINT := 0;
    v_desc TEXT;
    v_charge RECORD;
BEGIN
    v_owner_id := (SELECT auth.uid());
    IF v_owner_id IS NULL OR NOT public.is_owner() THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Unauthorized: Only authenticated PG owners can update rent.'
        );
    END IF;

    IF p_rent_paise IS NULL OR p_rent_paise <= 0 THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Rent amount must be greater than zero.'
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.residents r
        JOIN public.properties p ON p.id = r.property_id
        WHERE r.id = p_resident_id
          AND r.property_id = p_property_id
          AND p.owner_id = v_owner_id
    ) THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Resident not found or you do not own this property.'
        );
    END IF;

    IF p_billing_month IS NOT NULL THEN
        v_month_start := pg_catalog.date_trunc('month', p_billing_month)::DATE;
        v_month_label := pg_catalog.to_char(v_month_start, 'FMMonth YYYY');

        SELECT c.id, c.wm_amount_paise, c.ac_amount_paise, c.status
        INTO v_charge
        FROM public.charges c
        WHERE c.resident_id = p_resident_id
          AND c.billing_period_start = v_month_start
          AND c.category = 'rent'
          AND c.status != 'cancelled'
        LIMIT 1
        FOR UPDATE OF c;

        IF FOUND AND v_charge.status = 'outstanding' THEN
            v_wm_paise := COALESCE(v_charge.wm_amount_paise, 0);
            v_ac_paise := COALESCE(v_charge.ac_amount_paise, 0);
            v_total_paise := p_rent_paise + v_wm_paise + v_ac_paise;

            SELECT COALESCE(SUM(pa.settled_amount_paise), 0)::BIGINT
            INTO v_already_paid
            FROM public.payment_allocations pa
            WHERE pa.charge_id = v_charge.id
              AND pa.status = 'active';

            IF v_already_paid > 0 AND v_total_paise < v_already_paid THEN
                RETURN pg_catalog.jsonb_build_object(
                    'success', false,
                    'error', 'Cannot reduce this month''s bill below the partial payment already received (₹' || (v_already_paid / 100)::TEXT || '). Reverse the partial payment first.'
                );
            END IF;

            v_desc := public.build_monthly_rent_description(v_month_label, p_rent_paise, v_wm_paise, v_ac_paise);

            UPDATE public.charges
            SET rent_amount_paise = p_rent_paise,
                amount_paise = v_total_paise,
                description = v_desc,
                status = CASE WHEN v_already_paid >= v_total_paise THEN 'settled'::public.charge_status ELSE status END,
                updated_at = pg_catalog.now()
            WHERE id = v_charge.id;
        END IF;
    END IF;

    UPDATE public.residents
    SET monthly_rent_paise = p_rent_paise,
        updated_at = pg_catalog.now()
    WHERE id = p_resident_id;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'resident_id', p_resident_id,
        'monthly_rent_paise', p_rent_paise
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_resident_wm_billing(
    p_property_id UUID,
    p_resident_id UUID,
    p_is_enabled BOOLEAN,
    p_billing_month DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_owner_id UUID;
    v_month_start DATE;
    v_month_label TEXT;
    v_rent_paise BIGINT;
    v_wm_paise BIGINT;
    v_ac_paise BIGINT;
    v_total_paise BIGINT;
    v_already_paid BIGINT := 0;
    v_desc TEXT;
    v_charge RECORD;
BEGIN
    v_owner_id := (SELECT auth.uid());
    IF v_owner_id IS NULL OR NOT public.is_owner() THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Unauthorized: Only authenticated PG owners can update washing machine settings.'
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.residents r
        JOIN public.properties p ON p.id = r.property_id
        WHERE r.id = p_resident_id
          AND r.property_id = p_property_id
          AND p.owner_id = v_owner_id
    ) THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Resident not found or you do not own this property.'
        );
    END IF;

    IF p_billing_month IS NOT NULL THEN
        v_month_start := pg_catalog.date_trunc('month', p_billing_month)::DATE;
        v_month_label := pg_catalog.to_char(v_month_start, 'FMMonth YYYY');

        SELECT c.id, c.rent_amount_paise, c.ac_amount_paise, c.status
        INTO v_charge
        FROM public.charges c
        WHERE c.resident_id = p_resident_id
          AND c.billing_period_start = v_month_start
          AND c.category = 'rent'
          AND c.status != 'cancelled'
        LIMIT 1
        FOR UPDATE OF c;

        IF FOUND AND v_charge.status = 'outstanding' THEN
            v_rent_paise := COALESCE(v_charge.rent_amount_paise, 800000::BIGINT);
            v_wm_paise := CASE WHEN p_is_enabled THEN 50000::BIGINT ELSE 0::BIGINT END;
            v_ac_paise := COALESCE(v_charge.ac_amount_paise, 0);
            v_total_paise := v_rent_paise + v_wm_paise + v_ac_paise;

            SELECT COALESCE(SUM(pa.settled_amount_paise), 0)::BIGINT
            INTO v_already_paid
            FROM public.payment_allocations pa
            WHERE pa.charge_id = v_charge.id
              AND pa.status = 'active';

            IF v_already_paid > 0 AND v_total_paise < v_already_paid THEN
                RETURN pg_catalog.jsonb_build_object(
                    'success', false,
                    'error', 'Cannot reduce this month''s bill below the partial payment already received (₹' || (v_already_paid / 100)::TEXT || '). Reverse the partial payment first.'
                );
            END IF;

            v_desc := public.build_monthly_rent_description(v_month_label, v_rent_paise, v_wm_paise, v_ac_paise);

            UPDATE public.charges
            SET wm_amount_paise = v_wm_paise,
                amount_paise = v_total_paise,
                description = v_desc,
                status = CASE WHEN v_already_paid >= v_total_paise THEN 'settled'::public.charge_status ELSE status END,
                updated_at = pg_catalog.now()
            WHERE id = v_charge.id;
        END IF;
    END IF;

    INSERT INTO public.resident_opt_ins (resident_id, feature_name, is_enabled, effective_from_date)
    VALUES (p_resident_id, 'washing_machine', p_is_enabled, CURRENT_DATE)
    ON CONFLICT (resident_id, feature_name)
    DO UPDATE SET is_enabled = p_is_enabled;

    IF p_is_enabled THEN
        UPDATE public.washing_machine_requests
        SET status = 'accepted', updated_at = pg_catalog.now()
        WHERE property_id = p_property_id AND resident_id = p_resident_id AND status = 'pending';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'resident_id', p_resident_id,
        'is_enabled', p_is_enabled
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.is_room_ac(UUID, TEXT) FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.is_room_ac(UUID, TEXT) OWNER TO postgres;

REVOKE EXECUTE ON FUNCTION public.build_monthly_rent_description(TEXT, BIGINT, BIGINT, BIGINT) FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.build_monthly_rent_description(TEXT, BIGINT, BIGINT, BIGINT) OWNER TO postgres;

REVOKE EXECUTE ON FUNCTION public.generate_monthly_bills(UUID, DATE, BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_monthly_bills(UUID, DATE, BIGINT) TO authenticated;
ALTER FUNCTION public.generate_monthly_bills(UUID, DATE, BIGINT) OWNER TO postgres;

REVOKE EXECUTE ON FUNCTION public.update_resident_rent(UUID, UUID, BIGINT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_resident_rent(UUID, UUID, BIGINT, DATE) TO authenticated;
ALTER FUNCTION public.update_resident_rent(UUID, UUID, BIGINT, DATE) OWNER TO postgres;

REVOKE EXECUTE ON FUNCTION public.toggle_resident_wm_billing(UUID, UUID, BOOLEAN, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_resident_wm_billing(UUID, UUID, BOOLEAN, DATE) TO authenticated;
ALTER FUNCTION public.toggle_resident_wm_billing(UUID, UUID, BOOLEAN, DATE) OWNER TO postgres;

-- ----------------------------------------------------------------------------
-- 4. Tighten payment-proofs Storage INSERT policy (owner property-scoped)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'storage' AND table_name = 'objects'
    ) THEN
        EXECUTE 'DROP POLICY IF EXISTS "payment_proofs_secure_insert" ON storage.objects';
        EXECUTE $policy$
            CREATE POLICY "payment_proofs_secure_insert"
            ON storage.objects FOR INSERT
            TO authenticated
            WITH CHECK (
                bucket_id = 'payment-proofs' AND (
                    (storage.foldername(name))[1] IN (
                        SELECT r.id::text FROM public.residents r
                        WHERE r.profile_id = (SELECT auth.uid()) AND r.is_active = true
                    )
                    OR
                    EXISTS (
                        SELECT 1 FROM public.residents r
                        WHERE r.profile_id = (SELECT auth.uid())
                          AND r.is_active = true
                          AND storage.objects.name LIKE (r.id::text || '%')
                    )
                    OR
                    (
                        public.is_owner() AND (
                            (storage.foldername(name))[1] IN (
                                SELECT r.id::text FROM public.residents r
                                WHERE r.property_id IN (SELECT public.get_my_property_ids())
                            )
                            OR
                            EXISTS (
                                SELECT 1 FROM public.residents r
                                WHERE r.property_id IN (SELECT public.get_my_property_ids())
                                  AND storage.objects.name LIKE (r.id::text || '%')
                            )
                        )
                    )
                )
            )
        $policy$;
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5. Harden generate_property_invite_code + resident_join_requests RLS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_property_invite_code()
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    chars CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    candidate TEXT;
    i INT;
    attempts INT := 0;
BEGIN
    LOOP
        attempts := attempts + 1;
        candidate := '';
        FOR i IN 1..6 LOOP
            candidate := candidate || pg_catalog.substr(chars, 1 + pg_catalog.floor(pg_catalog.random() * pg_catalog.length(chars))::INT, 1);
        END LOOP;

        IF NOT EXISTS (SELECT 1 FROM public.properties WHERE invite_code = candidate) THEN
            RETURN candidate;
        END IF;

        IF attempts > 50 THEN
            RAISE EXCEPTION 'Could not generate unique invite code after 50 attempts';
        END IF;
    END LOOP;
END;
$$;

REVOKE ALL ON TABLE public.resident_join_requests FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.resident_join_requests FROM authenticated;
GRANT SELECT ON TABLE public.resident_join_requests TO authenticated;

DROP POLICY IF EXISTS join_requests_owner_select ON public.resident_join_requests;
CREATE POLICY join_requests_owner_select
    ON public.resident_join_requests
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.properties p
            WHERE p.id = resident_join_requests.property_id
              AND p.owner_id = (SELECT auth.uid())
              AND public.is_owner()
        )
    );

DROP POLICY IF EXISTS join_requests_self_select ON public.resident_join_requests;
CREATE POLICY join_requests_self_select
    ON public.resident_join_requests
    FOR SELECT
    TO authenticated
    USING (profile_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 6. Fix full-table scan in get_residents_directory_summary (scope payment_allocations)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_residents_directory_summary(
    p_property_id UUID
)
RETURNS TABLE (
    id UUID,
    property_id UUID,
    full_name TEXT,
    room_number TEXT,
    bed_label TEXT,
    phone_number TEXT,
    gender TEXT,
    joining_date DATE,
    monthly_rent_paise BIGINT,
    deposit_paise INTEGER,
    is_active BOOLEAN,
    updated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ,
    gate_status TEXT,
    last_gate_event_time TIMESTAMPTZ,
    pending_dues_paise BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $$
    WITH latest_gate AS (
        SELECT DISTINCT ON (ml.resident_id)
            ml.resident_id,
            ml.direction::TEXT AS direction,
            ml.event_time
        FROM public.movement_logs ml
        WHERE ml.property_id = p_property_id
        ORDER BY ml.resident_id, ml.event_time DESC
    ),
    open_charges AS (
        SELECT
            c.id,
            c.resident_id,
            c.amount_paise
        FROM public.charges c
        WHERE c.property_id = p_property_id
          AND c.status::TEXT NOT IN ('settled', 'voided', 'paid', 'cancelled')
    ),
    charge_allocs AS (
        SELECT
            pa.charge_id,
            COALESCE(SUM(pa.settled_amount_paise), 0)::BIGINT AS paid_paise
        FROM public.payment_allocations pa
        JOIN open_charges oc ON oc.id = pa.charge_id
        WHERE pa.status = 'active'
        GROUP BY pa.charge_id
    ),
    unpaid_dues AS (
        SELECT
            oc.resident_id,
            COALESCE(
                SUM(GREATEST(0, oc.amount_paise - COALESCE(ca.paid_paise, 0))),
                0
            )::BIGINT AS total_due_paise
        FROM open_charges oc
        LEFT JOIN charge_allocs ca ON ca.charge_id = oc.id
        GROUP BY oc.resident_id
    )
    SELECT
        r.id,
        r.property_id,
        r.full_name,
        r.room_number,
        r.bed_label,
        r.phone_number,
        r.gender,
        r.joining_date,
        COALESCE(r.monthly_rent_paise, 0)::BIGINT AS monthly_rent_paise,
        COALESCE(r.deposit_paise, 0)::INTEGER AS deposit_paise,
        r.is_active,
        r.updated_at,
        r.created_at,
        COALESCE(lg.direction, 'IN') AS gate_status,
        lg.event_time AS last_gate_event_time,
        COALESCE(ud.total_due_paise, 0)::BIGINT AS pending_dues_paise
    FROM public.residents r
    JOIN public.properties p ON p.id = r.property_id
    LEFT JOIN latest_gate lg ON lg.resident_id = r.id
    LEFT JOIN unpaid_dues ud ON ud.resident_id = r.id
    WHERE r.property_id = p_property_id
      AND r.is_active = true
      AND (
          (p.owner_id = (SELECT auth.uid()) AND public.is_owner())
          OR EXISTS (
              SELECT 1
              FROM public.property_wardens pw
              WHERE pw.property_id = p.id
                AND pw.warden_profile_id = (SELECT auth.uid())
                AND pw.is_active = true
          )
      )
    ORDER BY r.room_number ASC, r.full_name ASC;
$$;

REVOKE EXECUTE ON FUNCTION public.get_residents_directory_summary(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_residents_directory_summary(UUID) TO authenticated;
ALTER FUNCTION public.get_residents_directory_summary(UUID) OWNER TO postgres;

-- ----------------------------------------------------------------------------
-- 7. Atomic Resident Checkout RPC (fixes silent RLS failure on pro-rata final bill
--    and collapses 5 sequential client round trips into 1 atomic transaction)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.checkout_resident_atomic(
    p_property_id UUID,
    p_resident_id UUID,
    p_leaving_date DATE DEFAULT CURRENT_DATE,
    p_generate_final_bill BOOLEAN DEFAULT false,
    p_final_bill_paise BIGINT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_owner_id UUID;
    v_resident RECORD;
    v_leave_date DATE := COALESCE(p_leaving_date, CURRENT_DATE);
    v_month_start DATE := pg_catalog.date_trunc('month', COALESCE(p_leaving_date, CURRENT_DATE))::DATE;
    v_month_label TEXT := pg_catalog.to_char(pg_catalog.date_trunc('month', COALESCE(p_leaving_date, CURRENT_DATE))::DATE, 'FMMonth YYYY');
    v_existing_charge RECORD;
    v_already_paid BIGINT := 0;
    v_final_bill_created BOOLEAN := false;
    v_released_wm_count INTEGER := 0;
    v_released_m1 BOOLEAN := false;
BEGIN
    v_owner_id := (SELECT auth.uid());
    IF v_owner_id IS NULL OR NOT public.is_owner() THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Unauthorized: Only authenticated PG owners can check out residents.'
        );
    END IF;

    SELECT r.id, r.property_id, r.profile_id, r.is_active
    INTO v_resident
    FROM public.residents r
    JOIN public.properties p ON p.id = r.property_id
    WHERE r.id = p_resident_id
      AND r.property_id = p_property_id
      AND p.owner_id = v_owner_id
    FOR UPDATE OF r;

    IF NOT FOUND THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', false,
            'error', 'Resident not found or you do not own this property.'
        );
    END IF;

    -- 1. Optional pro-rata final rent bill (safe against existing monthly charge)
    IF COALESCE(p_generate_final_bill, false) AND COALESCE(p_final_bill_paise, 0) > 0 THEN
        SELECT c.id, c.status
        INTO v_existing_charge
        FROM public.charges c
        WHERE c.resident_id = p_resident_id
          AND c.category = 'rent'
          AND c.billing_period_start = v_month_start
          AND c.status != 'cancelled'
        LIMIT 1
        FOR UPDATE OF c;

        IF NOT FOUND THEN
            INSERT INTO public.charges (
                property_id,
                resident_id,
                category,
                description,
                billing_period_start,
                billing_period_end,
                due_date,
                amount_paise,
                rent_amount_paise,
                wm_amount_paise,
                ac_amount_paise,
                status,
                is_opening_balance
            ) VALUES (
                p_property_id,
                p_resident_id,
                'rent',
                v_month_label || ' Final Pro-Rata Bill (₹' || (p_final_bill_paise / 100)::TEXT || ')',
                v_month_start,
                v_leave_date,
                v_leave_date,
                p_final_bill_paise,
                p_final_bill_paise,
                0,
                0,
                'outstanding',
                false
            );
            v_final_bill_created := true;
        ELSIF v_existing_charge.status = 'outstanding' THEN
            SELECT COALESCE(SUM(pa.settled_amount_paise), 0)::BIGINT
            INTO v_already_paid
            FROM public.payment_allocations pa
            WHERE pa.charge_id = v_existing_charge.id
              AND pa.status = 'active';

            IF v_already_paid = 0 THEN
                UPDATE public.charges
                SET amount_paise = p_final_bill_paise,
                    rent_amount_paise = p_final_bill_paise,
                    wm_amount_paise = 0,
                    ac_amount_paise = 0,
                    billing_period_end = v_leave_date,
                    due_date = v_leave_date,
                    description = v_month_label || ' Final Pro-Rata Bill (₹' || (p_final_bill_paise / 100)::TEXT || ')',
                    updated_at = pg_catalog.now()
                WHERE id = v_existing_charge.id;
                v_final_bill_created := true;
            END IF;
        END IF;
    END IF;

    -- 2. Release any active washing machine sessions held by this resident
    WITH released AS (
        UPDATE public.washing_machines
        SET status = 'free',
            current_resident_id = NULL,
            started_at = NULL,
            updated_at = pg_catalog.now()
        WHERE property_id = p_property_id
          AND current_resident_id = p_resident_id
          AND status::TEXT = 'in_use'
        RETURNING machine_number
    )
    SELECT COUNT(*)::INTEGER, COALESCE(bool_or(machine_number = 1), false)
    INTO v_released_wm_count, v_released_m1
    FROM released;

    IF v_released_m1 THEN
        UPDATE public.washing_machine_status
        SET status = 'free',
            current_resident_id = NULL,
            started_at = NULL,
            updated_at = pg_catalog.now()
        WHERE property_id = p_property_id
          AND current_resident_id = p_resident_id
          AND status::TEXT = 'in_use';
    END IF;

    -- 3. Reject any pending washing machine access requests
    UPDATE public.washing_machine_requests
    SET status = 'rejected',
        updated_at = pg_catalog.now()
    WHERE property_id = p_property_id
      AND resident_id = p_resident_id
      AND status = 'pending';

    -- 4. Soft-deactivate resident (preserves full billing, receipt & gate history)
    UPDATE public.residents
    SET is_active = false,
        left_at = v_leave_date,
        updated_at = pg_catalog.now()
    WHERE id = p_resident_id;

    -- 5. Invalidate push tokens for the checked-out resident if linked
    IF v_resident.profile_id IS NOT NULL THEN
        UPDATE public.push_tokens
        SET is_valid = false
        WHERE profile_id = v_resident.profile_id
          AND is_valid = true;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'final_bill_created', v_final_bill_created,
        'released_machines_count', v_released_wm_count
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.checkout_resident_atomic(UUID, UUID, DATE, BOOLEAN, BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkout_resident_atomic(UUID, UUID, DATE, BOOLEAN, BIGINT) TO authenticated;
ALTER FUNCTION public.checkout_resident_atomic(UUID, UUID, DATE, BOOLEAN, BIGINT) OWNER TO postgres;

COMMIT;
