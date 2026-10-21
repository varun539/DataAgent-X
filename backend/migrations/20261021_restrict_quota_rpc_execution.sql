BEGIN;

-- Restrict quota and billing RPCs to backend service-role calls.
REVOKE EXECUTE ON FUNCTION
    public.consume_analysis_slot(uuid, integer)
FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION
    public.release_analysis_slot(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION
    public.apply_billing_payment(
        uuid, text, integer, text, text, text
    )
FROM PUBLIC, anon, authenticated;

-- Explicitly grant required backend permissions.
GRANT EXECUTE ON FUNCTION
    public.consume_analysis_slot(uuid, integer)
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.release_analysis_slot(uuid)
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.apply_billing_payment(
        uuid, text, integer, text, text, text
    )
TO service_role;

COMMIT;
