-- ============================================================================
-- VAFANA INVOICE - SUBSCRIPTION & INVOICE LIMIT ENFORCEMENT MIGRATION
-- Migration Name: 20261124_subscription_invoice_limits.sql
-- Description:
--   1. Updates plan catalog definitions:
--      - Free: 10 invoices lifetime (never resets monthly), 10 customers
--      - Pro Starter: 50 invoices per calendar month, 100 customers
--      - Pro Business: Unlimited invoices & customers (subject to fair use)
--   2. Implements a database-level BEFORE INSERT trigger on public.invoices:
--      - Transactional per-user advisory locking prevents concurrent race conditions.
--      - Accurately checks lifetime count for Free users and monthly count for Starter users.
--      - Raises clear exception 'INVOICE_LIMIT_REACHED: ...' if limit is exceeded.
--   3. Fully non-destructive:
--      - Preserves all existing invoices and user data.
--      - Existing Free users who already created 10+ invoices retain full access to
--        their invoices, but will be blocked from creating additional invoices until upgrading.
-- NOTE: DO NOT RUN AUTOMATICALLY. Review in Supabase SQL Editor and execute manually.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- STEP 1: Ensure public.plan_catalog exists and update plan limits
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'plan_catalog'
  ) THEN
    -- Update Free plan: 10 lifetime invoices, 10 customers
    UPDATE public.plan_catalog
    SET invoice_limit = 10,
        customer_limit = 10,
        plan_name = 'Free'
    WHERE plan_code = 'free';

    -- If Free row didn't exist, insert it
    IF NOT FOUND THEN
      INSERT INTO public.plan_catalog (plan_code, plan_name, invoice_limit, customer_limit)
      VALUES ('free', 'Free', 10, 10);
    END IF;

    -- Update Starter plan: 50 monthly invoices, 100 customers
    UPDATE public.plan_catalog
    SET invoice_limit = 50,
        customer_limit = 100,
        plan_name = 'Pro Starter'
    WHERE plan_code = 'starter';

    IF NOT FOUND THEN
      INSERT INTO public.plan_catalog (plan_code, plan_name, invoice_limit, customer_limit)
      VALUES ('starter', 'Pro Starter', 50, 100);
    END IF;

    -- Update Business plan: NULL (unlimited) invoices, NULL (unlimited) customers
    UPDATE public.plan_catalog
    SET invoice_limit = NULL,
        customer_limit = NULL,
        plan_name = 'Pro Business'
    WHERE plan_code = 'business';

    IF NOT FOUND THEN
      INSERT INTO public.plan_catalog (plan_code, plan_name, invoice_limit, customer_limit)
      VALUES ('business', 'Pro Business', NULL, NULL);
    END IF;

    RAISE NOTICE 'Updated public.plan_catalog records successfully.';
  ELSE
    RAISE NOTICE 'Table public.plan_catalog does not exist; skipping catalog update.';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- STEP 2: Create or Replace Invoice Limit Enforcement Function
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_invoice_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_plan_code text := 'free';
  v_sub_status text := NULL;
  v_invoice_count integer := 0;
  v_month_start timestamptz;
BEGIN
  -- Validate that user_id is provided
  IF NEW.user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required to create an invoice'
      USING ERRCODE = '23502';
  END IF;

  -- 1. CONCURRENCY CONTROL:
  -- Acquire a transaction-level advisory lock on a hash of the user's UUID.
  -- This serializes concurrent invoice creation for the same user without locking
  -- tables or interfering with other users, completely preventing race conditions.
  PERFORM pg_advisory_xact_lock(hashtext('invoice_quota_' || NEW.user_id::text));

  -- 2. RESOLVE CURRENT SUBSCRIPTION:
  -- Query active subscription from public.user_subscriptions if table exists
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'user_subscriptions'
  ) THEN
    SELECT plan_code, status
    INTO v_plan_code, v_sub_status
    FROM public.user_subscriptions
    WHERE user_id = NEW.user_id
    ORDER BY created_at DESC
    LIMIT 1;

    -- Default to 'free' if subscription record is missing or not active/trialing
    IF v_plan_code IS NULL OR v_sub_status NOT IN ('active', 'trialing') THEN
      v_plan_code := 'free';
    END IF;
  ELSE
    v_plan_code := 'free';
  END IF;

  -- 3. ENFORCE LIMITS BASED ON PLAN:
  IF v_plan_code = 'free' THEN
    -- FREE PLAN: Exactly 10 invoices total lifetime per account (never resets monthly)
    SELECT COUNT(*)
    INTO v_invoice_count
    FROM public.invoices
    WHERE user_id = NEW.user_id;

    IF v_invoice_count >= 10 THEN
      RAISE EXCEPTION 'INVOICE_LIMIT_REACHED: Free plan limit of 10 lifetime invoices reached. Please upgrade to Pro Starter or Pro Business to create more invoices.'
        USING ERRCODE = 'P0001',
              HINT = 'Upgrade subscription at /plans';
    END IF;

  ELSIF v_plan_code = 'starter' THEN
    -- PRO STARTER PLAN: 50 invoices per calendar month (UTC)
    v_month_start := date_trunc('month', (now() AT TIME ZONE 'UTC'));

    SELECT COUNT(*)
    INTO v_invoice_count
    FROM public.invoices
    WHERE user_id = NEW.user_id
      AND created_at >= v_month_start;

    IF v_invoice_count >= 50 THEN
      RAISE EXCEPTION 'INVOICE_LIMIT_REACHED: Pro Starter limit of 50 invoices per calendar month reached. Please upgrade to Pro Business for unlimited invoices.'
        USING ERRCODE = 'P0001',
              HINT = 'Upgrade to Pro Business at /plans';
    END IF;

  ELSIF v_plan_code = 'business' THEN
    -- PRO BUSINESS PLAN: Unlimited invoices with reasonable fair-use protection (e.g. 10,000/month)
    v_month_start := date_trunc('month', (now() AT TIME ZONE 'UTC'));

    SELECT COUNT(*)
    INTO v_invoice_count
    FROM public.invoices
    WHERE user_id = NEW.user_id
      AND created_at >= v_month_start;

    IF v_invoice_count >= 10000 THEN
      RAISE EXCEPTION 'FAIR_USE_LIMIT_REACHED: Monthly fair-use threshold of 10,000 invoices reached. Please contact support.'
        USING ERRCODE = 'P0001';
    END IF;

  ELSE
    -- Unknown plan tier: default to Free plan rules
    SELECT COUNT(*)
    INTO v_invoice_count
    FROM public.invoices
    WHERE user_id = NEW.user_id;

    IF v_invoice_count >= 10 THEN
      RAISE EXCEPTION 'INVOICE_LIMIT_REACHED: Free plan limit of 10 lifetime invoices reached. Please upgrade to create more invoices.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- STEP 3: Attach Trigger to public.invoices
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_check_invoice_limit ON public.invoices;

CREATE TRIGGER trg_check_invoice_limit
BEFORE INSERT ON public.invoices
FOR EACH ROW
EXECUTE FUNCTION public.check_invoice_limit();

COMMIT;
-- ============================================================================
-- END OF MIGRATION
-- ============================================================================
