DROP FUNCTION IF EXISTS public.get_edge_signing_secret(text);
DROP FUNCTION IF EXISTS public.set_edge_signing_secret(text, text);

CREATE OR REPLACE FUNCTION public.get_edge_signing_key_pair(p_kind text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_private_name text;
  v_public_name text;
  v_private text;
  v_public text;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'No autorizado.' USING errcode = '42501';
  END IF;
  IF p_kind = 'catalog' THEN
    v_private_name := 'APK_CATALOG_PRIVATE_KEY';
    v_public_name := 'APK_CATALOG_PUBLIC_KEY';
  ELSIF p_kind = 'offline' THEN
    v_private_name := 'OFFLINE_LEASE_PRIVATE_KEY';
    v_public_name := 'OFFLINE_LEASE_PUBLIC_KEY';
  ELSE
    RAISE EXCEPTION 'Tipo de clave no permitido.' USING errcode = '22023';
  END IF;
  SELECT decrypted_secret INTO v_private FROM vault.decrypted_secrets WHERE name = v_private_name LIMIT 1;
  SELECT decrypted_secret INTO v_public FROM vault.decrypted_secrets WHERE name = v_public_name LIMIT 1;
  RETURN jsonb_build_object('privatePem',v_private,'publicKeyDerBase64',v_public);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_edge_signing_key_pair(
  p_kind text,
  p_private_pem text,
  p_public_key_der_base64 text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_private_name text;
  v_public_name text;
  v_private_id uuid;
  v_public_id uuid;
  v_existing_private text;
  v_existing_public text;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'No autorizado.' USING errcode = '42501';
  END IF;
  IF p_kind = 'catalog' THEN
    v_private_name := 'APK_CATALOG_PRIVATE_KEY';
    v_public_name := 'APK_CATALOG_PUBLIC_KEY';
  ELSIF p_kind = 'offline' THEN
    v_private_name := 'OFFLINE_LEASE_PRIVATE_KEY';
    v_public_name := 'OFFLINE_LEASE_PUBLIC_KEY';
  ELSE
    RAISE EXCEPTION 'Tipo de clave no permitido.' USING errcode = '22023';
  END IF;
  IF p_private_pem IS NULL OR length(p_private_pem) < 100
     OR p_public_key_der_base64 IS NULL OR length(p_public_key_der_base64) < 100 THEN
    RAISE EXCEPTION 'Par de claves no válido.' USING errcode = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('edge-signing:' || p_kind, 0));
  SELECT id,decrypted_secret INTO v_private_id,v_existing_private FROM vault.decrypted_secrets WHERE name = v_private_name LIMIT 1;
  SELECT id,decrypted_secret INTO v_public_id,v_existing_public FROM vault.decrypted_secrets WHERE name = v_public_name LIMIT 1;
  IF v_existing_private IS NOT NULL AND v_existing_public IS NOT NULL THEN RETURN false; END IF;
  IF v_private_id IS NULL THEN
    PERFORM vault.create_secret(p_private_pem,v_private_name,'Production RSA signing key; server-only',NULL);
  ELSE
    PERFORM vault.update_secret(v_private_id,p_private_pem,v_private_name,'Production RSA signing key; server-only',NULL);
  END IF;
  IF v_public_id IS NULL THEN
    PERFORM vault.create_secret(p_public_key_der_base64,v_public_name,'Production RSA public key; pinned by Android',NULL);
  ELSE
    PERFORM vault.update_secret(v_public_id,p_public_key_der_base64,v_public_name,'Production RSA public key; pinned by Android',NULL);
  END IF;
  RETURN true;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_edge_signing_key_pair(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_edge_signing_key_pair(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_edge_signing_key_pair(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_edge_signing_key_pair(text, text, text) TO service_role;
