-- Supérate: unlimited registered devices/sessions per account.
-- Preserve individual session registration, visibility and revocation.
-- The legacy optional disconnect argument remains accepted for compatibility,
-- but is deliberately ignored so a new login never evicts another device.
create or replace function public.register_device_session(
  p_session_id uuid,
  p_device_id uuid,
  p_device_label text default 'Android',
  p_disconnect_session_id uuid default null
)
returns table(session_id uuid, authorization_version bigint)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_auth_session_id uuid := nullif(auth.jwt() ->> 'session_id','')::uuid;
  v_version bigint;
begin
  if v_user_id is null or v_auth_session_id is null then
    raise exception 'Debes iniciar sesión.' using errcode='42501';
  end if;

  select ua.authorization_version into v_version
  from public.user_access ua
  where ua.user_id=v_user_id and ua.status='approved'
  for update;

  if v_version is null then
    raise exception 'La cuenta no está autorizada.' using errcode='42501';
  end if;

  if exists (
    select 1 from private.revoked_app_auth_sessions r
    where r.auth_session_id=v_auth_session_id
  ) then
    raise exception 'La sesión de autenticación fue revocada.' using errcode='42501';
  end if;

  if p_session_id is null or p_device_id is null then
    raise exception 'Identificador de dispositivo no válido.' using errcode='22023';
  end if;

  -- p_disconnect_session_id is intentionally ignored. There is no account
  -- device/session quota and login never revokes an existing session.
  insert into public.app_device_sessions(
    session_id,user_id,device_id,auth_session_id,device_label,authorization_version
  )
  values(
    p_session_id,v_user_id,p_device_id,v_auth_session_id,
    left(coalesce(nullif(trim(p_device_label),''),'Android'),80),v_version
  )
  on conflict(session_id) do update set
    user_id=excluded.user_id,
    device_id=excluded.device_id,
    auth_session_id=excluded.auth_session_id,
    device_label=excluded.device_label,
    last_seen_at=now(),
    revoked_at=null,
    authorization_version=excluded.authorization_version
  where public.app_device_sessions.user_id=excluded.user_id;

  if not found then
    raise exception 'El identificador de sesión ya está en uso.' using errcode='23505';
  end if;

  return query select p_session_id,v_version;
end;
$function$;
