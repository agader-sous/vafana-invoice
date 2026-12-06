BEGIN;

-- Block invoice/customer inserts briefly during counter initialization.
LOCK TABLE public.invoices IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.customers IN SHARE ROW EXCLUSIVE MODE;

-- Set Free plan limits.
DO $$
DECLARE
  v_rows integer;
BEGIN
  UPDATE public.plan_catalog
  SET invoice_limit = 10,
      customer_limit = 10
  WHERE plan_code = 'free';

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one Free plan row; found %.', v_rows;
  END IF;
END;
$$;

-- Permanent invoice usage counters.
CREATE TABLE public.invoice_usage_counters (
  user_id uuid PRIMARY KEY,
  lifetime_count bigint NOT NULL DEFAULT 0,
  monthly_count bigint NOT NULL DEFAULT 0,
  month_start date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.invoice_usage_counters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.invoice_usage_counters
FROM PUBLIC, anon, authenticated;

-- Initialize counters from invoices that currently exist.
WITH utc_period AS (
  SELECT pg_catalog.date_trunc(
    'month',
    CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
  )::date AS month_start
)
INSERT INTO public.invoice_usage_counters (
  user_id,
  lifetime_count,
  monthly_count,
  month_start
)
SELECT
  i.user_id,
  COUNT(*)::bigint,
  COUNT(*) FILTER (
    WHERE i.created_at >= (p.month_start::timestamp AT TIME ZONE 'UTC')
      AND i.created_at < (
        (p.month_start + INTERVAL '1 month')::timestamp AT TIME ZONE 'UTC'
      )
  )::bigint,
  p.month_start
FROM public.invoices AS i
CROSS JOIN utc_period AS p
WHERE i.user_id IS NOT NULL
GROUP BY i.user_id, p.month_start;

-- Replace the existing shared trigger function.
-- Existing invoice and customer triggers remain in place.
CREATE OR REPLACE FUNCTION public.enforce_subscription_limits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_plan_code text := 'free';
  v_sub_status text;
  v_invoice_limit integer;
  v_customer_limit integer;
  v_current_count bigint;
  v_lifetime_count bigint;
  v_monthly_count bigint;
  v_user_id uuid;
  v_month_start date;
BEGIN
  v_user_id := NEW.user_id;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required.';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() <> v_user_id THEN
    RAISE EXCEPTION 'You cannot create records for another user.';
  END IF;

  -- Serialize quota checks for each user.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(
      'subscription_quota_' || v_user_id::text
    )::bigint
  );

  -- Resolve active subscription.
  SELECT us.plan_code, us.status
  INTO v_plan_code, v_sub_status
  FROM public.user_subscriptions AS us
  WHERE us.user_id = v_user_id
  LIMIT 1;

  IF NOT FOUND
     OR COALESCE(v_sub_status, '') NOT IN ('active', 'trialing') THEN
    v_plan_code := 'free';
  END IF;

  IF v_plan_code IS NULL
     OR v_plan_code NOT IN ('free', 'pro_starter', 'pro_business') THEN
    v_plan_code := 'free';
  END IF;

  SELECT pc.invoice_limit, pc.customer_limit
  INTO v_invoice_limit, v_customer_limit
  FROM public.plan_catalog AS pc
  WHERE pc.plan_code = v_plan_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscription plan configuration was not found.';
  END IF;

  IF TG_TABLE_NAME = 'invoices' THEN

    v_month_start := pg_catalog.date_trunc(
      'month',
      CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
    )::date;

    -- Increment lifetime and monthly counters atomically.
    INSERT INTO public.invoice_usage_counters AS counter (
      user_id,
      lifetime_count,
      monthly_count,
      month_start
    )
    VALUES (
      v_user_id,
      1,
      1,
      v_month_start
    )
    ON CONFLICT (user_id)
    DO UPDATE SET
      lifetime_count = counter.lifetime_count + 1,
      monthly_count = CASE
        WHEN counter.month_start = EXCLUDED.month_start
          THEN counter.monthly_count + 1
        ELSE 1
      END,
      month_start = EXCLUDED.month_start
    RETURNING lifetime_count, monthly_count
    INTO v_lifetime_count, v_monthly_count;

    -- Free: lifetime limit. Deleting invoices never reduces this counter.
    IF v_plan_code = 'free'
       AND v_lifetime_count > v_invoice_limit THEN
      RAISE EXCEPTION
        'INVOICE_LIMIT_REACHED: Your Free plan allows % lifetime invoices.',
        v_invoice_limit;
    END IF;

    -- Pro Starter: UTC calendar-month limit.
    IF v_plan_code = 'pro_starter'
       AND v_monthly_count > v_invoice_limit THEN
      RAISE EXCEPTION
        'INVOICE_LIMIT_REACHED: Your Pro Starter plan allows % invoices per UTC month.',
        v_invoice_limit;
    END IF;

    -- Pro Business: no invoice limit.

  ELSIF TG_TABLE_NAME = 'customers' THEN

    IF v_customer_limit IS NOT NULL THEN
      SELECT COUNT(*)
      INTO v_current_count
      FROM public.customers
      WHERE user_id = v_user_id;

      IF v_current_count >= v_customer_limit THEN
        RAISE EXCEPTION
          'CUSTOMER_LIMIT_REACHED: Your plan allows % customers.',
          v_customer_limit;
      END IF;
    END IF;

  END IF;

  RETURN NEW;
END;
$function$;


-- Securely return invoice usage for the currently authenticated user only.
CREATE OR REPLACE FUNCTION public.get_my_invoice_usage()
RETURNS TABLE (
  lifetime_count bigint,
  monthly_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    COALESCE(
      (
        SELECT c.lifetime_count
        FROM public.invoice_usage_counters AS c
        WHERE c.user_id = auth.uid()
      ),
      0
    )::bigint,
    COALESCE(
      (
        SELECT CASE
          WHEN c.month_start = pg_catalog.date_trunc(
            'month',
            CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
          )::date
          THEN c.monthly_count
          ELSE 0
        END
        FROM public.invoice_usage_counters AS c
        WHERE c.user_id = auth.uid()
      ),
      0
    )::bigint
  WHERE auth.uid() IS NOT NULL;
$function$;

REVOKE ALL ON FUNCTION public.get_my_invoice_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_invoice_usage() TO authenticated;
COMMIT;