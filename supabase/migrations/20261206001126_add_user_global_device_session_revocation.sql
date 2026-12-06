CREATE OR REPLACE FUNCTION public.revoke_all_device_sessions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_count integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión.' USING errcode = '42501';
  END IF;

  WITH revoked AS (
    UPDATE public.app_device_sessions ds
    SET revoked_at = now()
    WHERE ds.user_id = v_user_id
      AND ds.revoked_at IS NULL
    RETURNING ds.session_id, ds.auth_session_id, ds.user_id
  ),
  logged AS (
    INSERT INTO private.revoked_app_auth_sessions(auth_session_id,user_id,reason)
    SELECT r.auth_session_id,r.user_id,'PASSWORD_RESET'
    FROM revoked r
    ON CONFLICT(auth_session_id) DO NOTHING
    RETURNING auth_session_id
  ),
  deleted_tokens AS (
    DELETE FROM public.app_push_tokens pt
    USING revoked r
    WHERE pt.app_device_session_id = r.session_id
    RETURNING pt.app_device_session_id
  )
  SELECT count(*) INTO v_count FROM revoked;

  RETURN v_count;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.revoke_all_device_sessions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_all_device_sessions() TO authenticated;
