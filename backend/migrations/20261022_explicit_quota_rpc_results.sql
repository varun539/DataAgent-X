BEGIN;

CREATE OR REPLACE FUNCTION public.consume_analysis_slot(
    target_user_id uuid,
    max_allowed integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    rows_updated integer;
BEGIN
    UPDATE public.usage
    SET analyses_used = analyses_used + 1
    WHERE user_id = target_user_id
      AND analyses_used < max_allowed;

    GET DIAGNOSTICS rows_updated = ROW_COUNT;
    RETURN rows_updated > 0;
END;
$function$;

CREATE OR REPLACE FUNCTION public.release_analysis_slot(
    target_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    rows_updated integer;
BEGIN
    UPDATE public.usage
    SET analyses_used = GREATEST(analyses_used - 1, 0)
    WHERE user_id = target_user_id
      AND analyses_used > 0;

    GET DIAGNOSTICS rows_updated = ROW_COUNT;
    RETURN rows_updated > 0;
END;
$function$;

REVOKE EXECUTE ON FUNCTION
    public.consume_analysis_slot(uuid, integer)
FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION
    public.release_analysis_slot(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.consume_analysis_slot(uuid, integer)
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.release_analysis_slot(uuid)
TO service_role;

COMMIT;
