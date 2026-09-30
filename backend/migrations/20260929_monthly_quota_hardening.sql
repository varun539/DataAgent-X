ALTER TABLE public.usage
ADD COLUMN IF NOT EXISTS is_test_account boolean NOT NULL DEFAULT false;

ALTER TABLE public.usage
ADD COLUMN IF NOT EXISTS last_billing_invoice_id text;

CREATE OR REPLACE FUNCTION public.consume_analysis_slot(
    target_user_id uuid,
    max_allowed integer
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE public.usage
    SET analyses_used = analyses_used + 1
    WHERE user_id = target_user_id
      AND analyses_used < max_allowed
    RETURNING true;
$$;

REVOKE ALL ON FUNCTION public.consume_analysis_slot(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_analysis_slot(uuid, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.release_analysis_slot(
    target_user_id uuid
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE public.usage
    SET analyses_used = GREATEST(analyses_used - 1, 0)
    WHERE user_id = target_user_id
      AND analyses_used > 0
    RETURNING true;
$$;

REVOKE ALL ON FUNCTION public.release_analysis_slot(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_analysis_slot(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.apply_billing_payment(
    target_user_id uuid,
    target_plan text,
    target_limit integer,
    target_customer_id text,
    target_invoice_id text,
    target_billing_reason text
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE public.usage
    SET
        plan = target_plan,
        analyses_limit = target_limit,
        stripe_customer_id = NULLIF(target_customer_id, ''),
        analyses_used = CASE
            WHEN target_invoice_id IS NOT NULL
                 AND target_invoice_id <> ''
                 AND last_billing_invoice_id IS DISTINCT FROM target_invoice_id
                 AND target_billing_reason IN ('initial', 'renewal')
            THEN 0
            ELSE analyses_used
        END,
        last_billing_invoice_id = CASE
            WHEN target_invoice_id IS NOT NULL
                 AND target_invoice_id <> ''
                 AND target_billing_reason IN ('initial', 'renewal')
            THEN target_invoice_id
            ELSE last_billing_invoice_id
        END
    WHERE user_id = target_user_id
    RETURNING true;
$$;

REVOKE ALL ON FUNCTION public.apply_billing_payment(
    uuid, text, integer, text, text, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.apply_billing_payment(
    uuid, text, integer, text, text, text
) TO service_role;
