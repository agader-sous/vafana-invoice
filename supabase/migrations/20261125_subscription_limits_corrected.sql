BEGIN;

-- 1. Set the Free plan to 10 lifetime invoices and 10 customers.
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

-- 2. Replace the existing enforcement function.
-- Existing invoice and customer triggers are preserved.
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
  v_user_id uuid;
  v_month_start timestamptz;
  v_month_end timestamptz;
BEGIN
  v_user_id := NEW.user_id;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required.';
  END IF;

  -- Prevent one authenticated user from creating records for another.
  IF auth.uid() IS NOT NULL AND auth.uid() <> v_user_id THEN
    RAISE EXCEPTION 'You cannot create records for another user.';
  END IF;

  -- Serialize invoice/customer inserts for the same user.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('subscription_quota_' || v_user_id::text)::bigint
  );

  -- Resolve active subscription; otherwise use Free.
  SELECT us.plan_code, us.status
  INTO v_plan_code, v_sub_status
  FROM public.user_subscriptions AS us
  WHERE us.user_id = v_user_id
  LIMIT 1;

  IF NOT FOUND OR COALESCE(v_sub_status, '') NOT IN ('active', 'trialing') THEN
    v_plan_code := 'free';
  END IF;

  IF v_plan_code NOT IN ('free', 'pro_starter', 'pro_business') THEN
    v_plan_code := 'free';
  END IF;

  -- Read configured limits from the existing catalog.
  SELECT pc.invoice_limit, pc.customer_limit
  INTO v_invoice_limit, v_customer_limit
  FROM public.plan_catalog AS pc
  WHERE pc.plan_code = v_plan_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscription plan configuration was not found.';
  END IF;

  -- UTC calendar-month boundaries for Pro Starter.
  v_month_start :=
    pg_catalog.date_trunc(
      'month',
      CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
    ) AT TIME ZONE 'UTC';

  v_month_end := v_month_start + INTERVAL '1 month';

  IF TG_TABLE_NAME = 'invoices' THEN

    IF v_invoice_limit IS NOT NULL THEN

      IF v_plan_code = 'free' THEN
        -- Free: lifetime invoice count.
        SELECT COUNT(*)
        INTO v_current_count
        FROM public.invoices
        WHERE user_id = v_user_id;
      ELSE
        -- Pro Starter: current UTC calendar month.
        SELECT COUNT(*)
        INTO v_current_count
        FROM public.invoices
        WHERE user_id = v_user_id
          AND created_at >= v_month_start
          AND created_at < v_month_end;
      END IF;

      IF v_current_count >= v_invoice_limit THEN
        RAISE EXCEPTION
          'INVOICE_LIMIT_REACHED: Your plan allows % invoices.',
          v_invoice_limit;
      END IF;
    END IF;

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

COMMIT;
