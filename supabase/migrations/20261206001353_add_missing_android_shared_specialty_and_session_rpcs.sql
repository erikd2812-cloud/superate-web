CREATE OR REPLACE FUNCTION private.admin_accredit_specialty(p_user_id uuid, p_specialty_id bigint, p_accredited_at bigint DEFAULT NULL::bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_request_id bigint;
  v_accredited_at timestamptz := CASE
    WHEN p_accredited_at IS NULL OR p_accredited_at <= 0 THEN now()
    ELSE to_timestamp(p_accredited_at::double precision / 1000.0)
  END;
BEGIN
  IF v_admin_id IS NULL
     OR NOT private.is_session_authorized_for_app()
     OR NOT private.has_app_permission('ACCREDITATIONS','MANAGE') THEN
    RAISE EXCEPTION 'No autorizado para acreditar especialidades.' USING errcode = '42501';
  END IF;
  IF p_user_id IS NULL OR p_specialty_id IS NULL THEN
    RAISE EXCEPTION 'Usuario y especialidad son obligatorios.' USING errcode = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_access ua
    WHERE ua.user_id = p_user_id AND ua.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'La cuenta de destino no está aprobada.' USING errcode = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.specialties s WHERE s.id = p_specialty_id) THEN
    RAISE EXCEPTION 'La especialidad no existe.' USING errcode = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.specialty_requests r
    WHERE r.user_id = p_user_id AND r.specialty_id = p_specialty_id
      AND (r.status = 'pending' OR (r.status = 'approved' AND r.revoked_at IS NULL))
  ) THEN
    RAISE EXCEPTION 'Ya existe una solicitud activa o una acreditación para esta especialidad.' USING errcode = '23505';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.specialty_prerequisites required
    WHERE required.specialty_id = p_specialty_id
      AND NOT EXISTS (
        SELECT 1 FROM public.specialty_requests r
        WHERE r.user_id = p_user_id
          AND r.specialty_id = required.prerequisite_specialty_id
          AND r.status = 'approved'
          AND r.revoked_at IS NULL
      )
  ) THEN
    RAISE EXCEPTION 'No se puede acreditar: faltan requisitos previos acreditados.' USING errcode = '23514';
  END IF;

  INSERT INTO public.specialty_requests
    (user_id,specialty_id,status,submitted_at,reviewed_at,reviewed_by,review_note)
  VALUES
    (p_user_id,p_specialty_id,'approved',v_accredited_at,v_accredited_at,v_admin_id,
     'Acreditación directa por administración')
  RETURNING id INTO v_request_id;

  RETURN v_request_id;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Ya existe una solicitud activa o una acreditación para esta especialidad.' USING errcode = '23505';
END;
$function$;

CREATE OR REPLACE FUNCTION private.revoke_current_device_session()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_auth_session_id uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
BEGIN
  IF v_user_id IS NULL OR v_auth_session_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión.' USING errcode = '28000';
  END IF;

  UPDATE public.app_device_sessions ds
  SET revoked_at = coalesce(ds.revoked_at, now())
  WHERE ds.user_id = v_user_id
    AND ds.auth_session_id = v_auth_session_id
    AND ds.revoked_at IS NULL;

  INSERT INTO private.revoked_app_auth_sessions(auth_session_id,user_id,reason)
  VALUES (v_auth_session_id,v_user_id,'signed_out')
  ON CONFLICT (auth_session_id) DO NOTHING;

  DELETE FROM public.app_push_tokens pt
  WHERE pt.app_device_session_id IN (
    SELECT ds.session_id
    FROM public.app_device_sessions ds
    WHERE ds.user_id = v_user_id AND ds.auth_session_id = v_auth_session_id
  );
END;
$function$;

CREATE OR REPLACE FUNCTION private.submit_specialty_requests(p_specialty_ids bigint[])
 RETURNS bigint[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_is_accreditation_manager boolean := false;
  v_specialty_id bigint;
  v_request_id bigint;
  v_result bigint[] := ARRAY[]::bigint[];
  v_now timestamptz := now();
BEGIN
  IF v_user_id IS NULL OR NOT private.is_session_authorized_for_app() THEN
    RAISE EXCEPTION 'Necesitas una sesión activa y autorizada.' USING errcode = '42501';
  END IF;

  IF p_specialty_ids IS NULL
     OR cardinality(p_specialty_ids) < 1
     OR cardinality(p_specialty_ids) > 20
     OR array_position(p_specialty_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Selecciona entre 1 y 20 especialidades válidas.' USING errcode = '22023';
  END IF;

  IF (SELECT count(DISTINCT selected.id) FROM unnest(p_specialty_ids) AS selected(id))
      <> cardinality(p_specialty_ids) THEN
    RAISE EXCEPTION 'La selección contiene especialidades repetidas.' USING errcode = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_access ua
    WHERE ua.user_id = v_user_id AND ua.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Tu cuenta todavía no está aprobada o tiene acceso restringido.' USING errcode = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(p_specialty_ids) AS selected(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.specialties s WHERE s.id = selected.id)
  ) THEN
    RAISE EXCEPTION 'La selección contiene una especialidad que no existe.' USING errcode = '22023';
  END IF;

  v_is_accreditation_manager := private.has_app_permission('ACCREDITATIONS','MANAGE');

  IF EXISTS (
    SELECT 1 FROM unnest(p_specialty_ids) AS selected(id)
    WHERE EXISTS (
      SELECT 1 FROM public.specialty_requests r
      WHERE r.user_id = v_user_id AND r.specialty_id = selected.id
        AND (r.status = 'pending' OR (r.status = 'approved' AND r.revoked_at IS NULL))
    )
  ) THEN
    RAISE EXCEPTION 'Una o más especialidades ya tienen una solicitud pendiente o una acreditación.' USING errcode = '23505';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_specialty_ids) AS selected(id)
    JOIN public.specialty_prerequisites required ON required.specialty_id = selected.id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.specialty_requests r
      WHERE r.user_id = v_user_id
        AND r.specialty_id = required.prerequisite_specialty_id
        AND r.status = 'approved'
        AND r.revoked_at IS NULL
    )
  ) THEN
    RAISE EXCEPTION 'No puedes enviar la selección: primero debes tener acreditados todos los requisitos previos.' USING errcode = '23514';
  END IF;

  FOREACH v_specialty_id IN ARRAY p_specialty_ids LOOP
    IF v_is_accreditation_manager THEN
      INSERT INTO public.specialty_requests
        (user_id,specialty_id,status,submitted_at,reviewed_at,reviewed_by,review_note)
      VALUES
        (v_user_id,v_specialty_id,'approved',v_now,v_now,v_user_id,'Acreditación directa por administración')
      RETURNING id INTO v_request_id;
    ELSE
      INSERT INTO public.specialty_requests(user_id,specialty_id,submitted_at)
      VALUES (v_user_id,v_specialty_id,v_now)
      RETURNING id INTO v_request_id;
    END IF;
    v_result := array_append(v_result,v_request_id);
  END LOOP;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Una o más especialidades ya tienen una solicitud activa o acreditación.' USING errcode = '23505';
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_accredit_specialty(p_user_id uuid, p_specialty_id bigint, p_accredited_at bigint DEFAULT NULL::bigint)
 RETURNS bigint
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  SELECT private.admin_accredit_specialty(p_user_id,p_specialty_id,p_accredited_at);
$function$;

CREATE OR REPLACE FUNCTION public.revoke_current_device_session()
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  SELECT private.revoke_current_device_session();
$function$;

CREATE OR REPLACE FUNCTION public.submit_specialty_request(p_specialty_id bigint)
 RETURNS bigint
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  SELECT (public.submit_specialty_requests(ARRAY[p_specialty_id]))[1];
$function$;

CREATE OR REPLACE FUNCTION public.submit_specialty_requests(p_specialty_ids bigint[])
 RETURNS bigint[]
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  SELECT private.submit_specialty_requests(p_specialty_ids);
$function$;

REVOKE EXECUTE ON FUNCTION private.revoke_current_device_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.revoke_current_device_session() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.revoke_current_device_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_current_device_session() TO authenticated;

REVOKE EXECUTE ON FUNCTION private.submit_specialty_requests(bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.submit_specialty_requests(bigint[]) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_specialty_requests(bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_specialty_requests(bigint[]) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_specialty_request(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_specialty_request(bigint) TO authenticated;

REVOKE EXECUTE ON FUNCTION private.admin_accredit_specialty(uuid,bigint,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.admin_accredit_specialty(uuid,bigint,bigint) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_accredit_specialty(uuid,bigint,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_accredit_specialty(uuid,bigint,bigint) TO authenticated;
