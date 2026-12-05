CREATE OR REPLACE FUNCTION public.get_public_profile_name(p_username text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  select ua.public_name
  from public.user_access ua
  where private.is_session_authorized_for_app()
    and lower(ua.username) = lower(trim(p_username))
    and ua.status = 'approved'
    and ua.public_name is not null
    and length(trim(ua.public_name)) > 0
  limit 1;
$function$;
