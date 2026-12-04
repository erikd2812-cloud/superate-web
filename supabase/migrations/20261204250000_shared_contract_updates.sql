-- Unify shared contracts while retaining each client UI and platform-specific behavior.

-- Android uploads record a SHA-256 digest while Web continues using its existing etag field.
-- Nullable preserves all existing profile-photo rows and the current Web contract.
alter table public.profile_photo_assets
  add column if not exists sha256 text
  check (sha256 is null or (length(sha256) = 64 and sha256 !~ '[^a-f0-9]'));

-- A revoked approved request is historical, not an active accreditation; allow a fresh request.
drop index if exists public.specialty_requests_one_active_per_user_specialty;
create unique index specialty_requests_one_active_per_user_specialty
  on public.specialty_requests(user_id, specialty_id)
  where (status = 'pending' or (status = 'approved' and revoked_at is null));

create or replace function public.is_community_admin()
returns boolean language sql stable security invoker set search_path=''
as $$ select private.is_session_authorized_for_app() and private.has_app_permission('CHAT','MANAGE'); $$;

create or replace function public.is_profile_photo_admin()
returns boolean language sql stable security invoker set search_path=''
as $$ select private.is_session_authorized_for_app() and private.has_app_permission('USERS','MANAGE'); $$;

create or replace function private.handle_profile_photo_asset_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_user_id uuid;
  v_existing_etag text;
  v_new_etag text;
  v_changed_at timestamptz;
  v_is_admin boolean;
begin
  if new.bucket_id <> 'profile-photos'
     or new.name !~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}[.](jpg|png|webp)
returns void language plpgsql security invoker set search_path=''
as $$
begin
  perform public.review_user_access_v2(p_user_id,p_status,null,null);
end $$;

CREATE OR REPLACE FUNCTION public.community_send_message(p_body text, p_reply_to_id bigint DEFAULT NULL::bigint, p_is_announcement boolean DEFAULT false)
 RETURNS community_messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_username text;
  v_message public.community_messages;
  v_muted_until timestamptz;
begin
  if v_uid is null or not private.is_session_authorized_for_app() then raise exception 'Debes iniciar sesión con una sesión autorizada.' using errcode='42501'; end if;
  if p_body is null or char_length(trim(p_body)) < 1 or char_length(trim(p_body)) > 2000 then
    raise exception 'El mensaje debe tener entre 1 y 2000 caracteres.';
  end if;
  if p_is_announcement and not private.has_app_permission('COMMUNICATIONS','MANAGE') then
    raise exception 'No tienes permiso para publicar comunicados.';
  end if;

  select ua.username into v_username
  from public.user_access ua
  where ua.user_id = v_uid and ua.status = 'approved';

  if v_username is null or trim(v_username) = '' then
    raise exception 'Tu cuenta no tiene acceso al chat o no tiene nombre de usuario.';
  end if;

  select cr.muted_until into v_muted_until
  from public.community_chat_restrictions cr
  where cr.user_id = v_uid;

  if exists (
    select 1 from public.community_chat_restrictions cr
    where cr.user_id = v_uid and cr.blocked_at is not null
  ) then
    raise exception 'Tu acceso al chat está bloqueado.';
  end if;
  if not public.is_community_admin() and v_muted_until is not null and v_muted_until > now() then
    raise exception 'Tu participación está silenciada temporalmente.';
  end if;

  if p_reply_to_id is not null and not exists (
    select 1 from public.community_messages m where m.id = p_reply_to_id and m.deleted_at is null
  ) then
    raise exception 'El mensaje al que intentas responder ya no está disponible.';
  end if;

  insert into public.community_messages
    (author_user_id, author_username, author_is_admin, body, reply_to_id, is_announcement)
  values
    (v_uid, v_username, public.is_community_admin(), trim(p_body), p_reply_to_id, coalesce(p_is_announcement, false))
  returning * into v_message;

  return v_message;
end;
$function$;


CREATE OR REPLACE FUNCTION public.community_pin_message(p_message_id bigint, p_pinned boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() or not private.has_app_permission('CHAT','MANAGE') then
    raise exception 'No autorizado.';
  end if;
  update public.community_messages
  set pinned_at = case when coalesce(p_pinned, false) then now() else null end
  where id = p_message_id and deleted_at is null;
  if not found then raise exception 'El mensaje no existe o fue eliminado.'; end if;
end;
$function$;


CREATE OR REPLACE FUNCTION public.community_set_user_restriction(p_user_id uuid, p_action text, p_muted_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() or not private.has_app_permission('CHAT','MANAGE') then
    raise exception 'No autorizado.';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'No puedes restringir esta cuenta.'; end if;
  if exists (
    select 1 from public.user_access ua
    where ua.user_id = p_user_id and ua.admin_role = 'PRIMARY_ADMIN'
  ) then raise exception 'No puedes restringir la cuenta administradora.'; end if;

  if p_action not in ('mute', 'unmute', 'block', 'unblock') then
    raise exception 'Acción no válida.';
  end if;
  if p_action = 'mute' and (p_muted_until is null or p_muted_until <= now()) then
    raise exception 'Selecciona una fecha futura para el silencio.';
  end if;

  insert into public.community_chat_restrictions
    (user_id, muted_until, blocked_at, reason, updated_by, updated_at)
  values (
    p_user_id,
    case when p_action = 'mute' then p_muted_until else null end,
    case when p_action = 'block' then now() else null end,
    nullif(left(trim(coalesce(p_reason, '')), 500), ''),
    auth.uid(),
    now()
  )
  on conflict (user_id) do update set
    muted_until = case
      when p_action in ('mute', 'unmute') then excluded.muted_until
      else public.community_chat_restrictions.muted_until
    end,
    blocked_at = case
      when p_action in ('block', 'unblock') then excluded.blocked_at
      else public.community_chat_restrictions.blocked_at
    end,
    reason = excluded.reason,
    updated_by = auth.uid(),
    updated_at = now();
end;
$function$;


create or replace function public.review_specialty_request(p_request_id bigint,p_status text,p_review_note text default null)
returns bigint language plpgsql security definer set search_path=''
as $$
declare v_request_id bigint;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('ACCREDITATIONS','MANAGE') then
    raise exception 'No autorizado para revisar solicitudes.' using errcode='42501';
  end if;
  if p_request_id is null or p_request_id<=0 or p_status not in ('approved','rejected') then
    raise exception 'Datos de revisión no válidos.' using errcode='22023';
  end if;
  update public.specialty_requests
  set status=p_status,reviewed_at=now(),reviewed_by=auth.uid(),
      review_note=nullif(left(trim(coalesce(p_review_note,'')),1000),'')
  where id=p_request_id and status='pending'
  returning id into v_request_id;
  if v_request_id is null then raise exception 'La solicitud no existe o ya fue revisada.' using errcode='P0002'; end if;
  return v_request_id;
end $$;

create or replace function public.submit_specialty_request(p_specialty_id bigint)
returns bigint language plpgsql security definer set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_is_primary_admin boolean:=lower(coalesce(auth.jwt()->>'email',''))='edavid021129@gmail.com';
  v_request_id bigint;
begin
  if v_user_id is null or not private.is_session_authorized_for_app() then
    raise exception 'Debes iniciar sesión con una sesión autorizada.' using errcode='42501';
  end if;
  if not exists(select 1 from public.user_access ua where ua.user_id=v_user_id and ua.status='approved') then
    raise exception 'Tu cuenta todavía no está aprobada.' using errcode='42501';
  end if;
  if not exists(select 1 from public.specialties s where s.id=p_specialty_id) then
    raise exception 'La especialidad seleccionada no existe.' using errcode='22023';
  end if;
  if exists(select 1 from public.specialty_requests sr
    where sr.user_id=v_user_id and sr.specialty_id=p_specialty_id
      and (sr.status='pending' or (sr.status='approved' and sr.revoked_at is null))) then
    raise exception 'Ya existe una solicitud pendiente o una acreditación activa para esta especialidad.' using errcode='23505';
  end if;
  if exists(
    select 1 from public.specialty_prerequisites required
    where required.specialty_id=p_specialty_id
      and not exists(
        select 1 from public.specialty_requests completed
        where completed.user_id=v_user_id
          and completed.specialty_id=required.prerequisite_specialty_id
          and completed.status='approved'
          and completed.revoked_at is null
      )
  ) then
    raise exception 'No puedes solicitar esta especialidad: primero debes tener acreditados todos sus requisitos previos.' using errcode='23514';
  end if;

  if v_is_primary_admin then
    insert into public.specialty_requests(user_id,specialty_id,status,reviewed_at,reviewed_by,review_note)
    values(v_user_id,p_specialty_id,'approved',now(),v_user_id,'Acreditación automática de la cuenta administradora')
    returning id into v_request_id;
  else
    insert into public.specialty_requests(user_id,specialty_id)
    values(v_user_id,p_specialty_id)
    returning id into v_request_id;
  end if;
  return v_request_id;
end $$;

create or replace function public.community_send_message(
  p_body text,p_reply_to_id bigint,p_is_announcement boolean,p_client_request_id uuid
)
returns public.community_messages
language plpgsql security invoker set search_path=''
as $$
declare v_user_id uuid:=auth.uid(); v_message public.community_messages;
begin
  if v_user_id is null or not private.is_session_authorized_for_app() then
    raise exception 'Debes iniciar sesión con una sesión autorizada.' using errcode='42501';
  end if;
  if p_client_request_id is null then
    return public.community_send_message(p_body,p_reply_to_id,p_is_announcement);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text||':'||p_client_request_id::text,0));
  select m.* into v_message
  from public.community_message_requests r
  join public.community_messages m on m.id=r.message_id
  where r.user_id=v_user_id and r.client_request_id=p_client_request_id;
  if found then return v_message; end if;
  v_message:=public.community_send_message(p_body,p_reply_to_id,p_is_announcement);
  insert into public.community_message_requests(user_id,client_request_id,message_id)
  values(v_user_id,p_client_request_id,v_message.id)
  on conflict(user_id,client_request_id) do nothing;
  return v_message;
end $$;

create or replace function public.community_set_message_flags(p_message_id bigint,p_pinned boolean,p_announcement boolean)
returns void language plpgsql security invoker set search_path=''
as $$
declare v_current_announcement boolean;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('CHAT','MANAGE') then
    raise exception 'No autorizado para modificar mensajes.' using errcode='42501';
  end if;
  select is_announcement into v_current_announcement
  from public.community_messages where id=p_message_id and deleted_at is null for update;
  if not found then raise exception 'El mensaje no existe o fue eliminado.' using errcode='P0002'; end if;
  if coalesce(p_announcement,false) is distinct from coalesce(v_current_announcement,false)
     and not private.has_app_permission('COMMUNICATIONS','MANAGE') then
    raise exception 'No autorizado para cambiar el estado de comunicado.' using errcode='42501';
  end if;
  update public.community_messages set is_announcement=coalesce(p_announcement,false)
  where id=p_message_id;
  perform public.community_pin_message(p_message_id,coalesce(p_pinned,false));
end $$;

create or replace function public.get_profile_photo_key(p_target_user_id uuid)
returns text language plpgsql stable security definer set search_path=''
as $$
declare v_key text;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() then
    raise exception 'No autorizado.' using errcode='42501';
  end if;
  if not exists(select 1 from public.user_access ua where ua.user_id=p_target_user_id and ua.status='approved')
     and not private.has_app_permission('USERS','VIEW') then
    raise exception 'No autorizado.' using errcode='42501';
  end if;
  select object_key into v_key from public.profile_photo_assets where user_id=p_target_user_id;
  return v_key;
end $$;

create or replace function public.set_profile_photo_key(p_target_user_id uuid,p_photo_key text,p_photo_sha256 text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_old_key text; v_old_changed_at timestamptz; v_old_hash text; v_now timestamptz:=now(); v_admin boolean;
begin
  if v_actor is null or not private.is_session_authorized_for_app() then
    raise exception 'No autorizado.' using errcode='42501';
  end if;
  v_admin:=private.has_app_permission('USERS','MANAGE');
  if p_target_user_id is null or (p_target_user_id<>v_actor and not v_admin) then
    raise exception 'No autorizado para modificar esta fotografía.' using errcode='42501';
  end if;
  select object_key,changed_at,sha256 into v_old_key,v_old_changed_at,v_old_hash
  from public.profile_photo_assets where user_id=p_target_user_id for update;

  if p_photo_key is null then
    if v_old_key is null then
      return jsonb_build_object('old_photo_key',null,'new_photo_key',null,'changed_at',v_old_changed_at,'unchanged',true);
    end if;
    if not v_admin and v_old_changed_at is not null and v_old_changed_at>v_now-interval '30 days' then
      raise exception 'PROFILE_PHOTO_COOLDOWN_ACTIVE' using errcode='P0001';
    end if;
    delete from public.profile_photo_assets where user_id=p_target_user_id;
    return jsonb_build_object('old_photo_key',v_old_key,'new_photo_key',null,'changed_at',v_now,'unchanged',false);
  end if;

  if p_photo_key !~ ('^'||p_target_user_id::text||'/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)$')
     or p_photo_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Ruta o hash de fotografía no válido.' using errcode='22023';
  end if;
  -- Storage has already authorized the upload and atomically switched the active object.
  -- This RPC only attaches the server-computed digest to that exact active object.
  if v_old_key is distinct from p_photo_key then
    raise exception 'La fotografía no fue registrada por el almacenamiento.' using errcode='42501';
  end if;
  if v_old_hash=p_photo_sha256 then
    return jsonb_build_object('old_photo_key',null,'new_photo_key',p_photo_key,'changed_at',v_old_changed_at,'unchanged',true);
  end if;
  update public.profile_photo_assets
  set sha256=p_photo_sha256,updated_at=v_now
  where user_id=p_target_user_id and object_key=p_photo_key;
  return jsonb_build_object('old_photo_key',null,'new_photo_key',p_photo_key,'changed_at',v_old_changed_at,'unchanged',false);
end $$;

revoke all on function public.is_community_admin() from public,anon;
revoke all on function public.is_profile_photo_admin() from public,anon;
revoke all on function public.review_user_access(uuid,text) from public,anon;
revoke all on function public.review_specialty_request(bigint,text,text) from public,anon;
revoke all on function public.submit_specialty_request(bigint) from public,anon;
revoke all on function public.community_send_message(text,bigint,boolean,uuid) from public,anon;
revoke all on function public.community_set_message_flags(bigint,boolean,boolean) from public,anon;
revoke all on function public.get_profile_photo_key(uuid) from public,anon;
revoke all on function public.set_profile_photo_key(uuid,text,text) from public,anon;

grant execute on function public.is_community_admin() to authenticated;
grant execute on function public.is_profile_photo_admin() to authenticated;
grant execute on function public.review_user_access(uuid,text) to authenticated;
grant execute on function public.review_specialty_request(bigint,text,text) to authenticated;
grant execute on function public.submit_specialty_request(bigint) to authenticated;
grant execute on function public.community_send_message(text,bigint,boolean,uuid) to authenticated;
grant execute on function public.community_set_message_flags(bigint,boolean,boolean) to authenticated;
grant execute on function public.get_profile_photo_key(uuid) to authenticated;
grant execute on function public.set_profile_photo_key(uuid,text,text) to authenticated;
 then
    return new;
  end if;

  v_user_id := split_part(new.name, '/', 1)::uuid;
  v_new_etag := nullif(trim(both '"' from coalesce(new.metadata ->> 'eTag', '')), '');
  v_is_admin := private.has_app_permission('USERS','MANAGE');

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 1));

  select m.changed_at, m.etag
    into v_changed_at, v_existing_etag
  from public.profile_photo_assets m
  where m.user_id = v_user_id
  for update;

  if not v_is_admin
     and v_changed_at is not null
     and v_changed_at > now() - interval '30 days'
     and v_existing_etag is distinct from v_new_etag then
    raise exception 'PROFILE_PHOTO_COOLDOWN'
      using errcode = '42501';
  end if;

  insert into public.profile_photo_assets (user_id, object_key, etag, changed_at, updated_at)
  values (v_user_id, new.name, v_new_etag, case when v_is_admin then null else now() end, now())
  on conflict (user_id) do update
  set object_key = excluded.object_key,
      etag = excluded.etag,
      changed_at = case
        when v_is_admin then profile_photo_assets.changed_at
        when profile_photo_assets.etag is distinct from excluded.etag then now()
        else profile_photo_assets.changed_at
      end,
      updated_at = now();

  return new;
end;
$fn$;
revoke all on function private.handle_profile_photo_asset_change() from public, anon, authenticated;

create or replace function public.review_user_access(p_user_id uuid,p_status text)
returns void language plpgsql security invoker set search_path=''
as $$
begin
  perform public.review_user_access_v2(p_user_id,p_status,null,null);
end $$;

CREATE OR REPLACE FUNCTION public.community_send_message(p_body text, p_reply_to_id bigint DEFAULT NULL::bigint, p_is_announcement boolean DEFAULT false)
 RETURNS community_messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_username text;
  v_message public.community_messages;
  v_muted_until timestamptz;
begin
  if v_uid is null or not private.is_session_authorized_for_app() then raise exception 'Debes iniciar sesión con una sesión autorizada.' using errcode='42501'; end if;
  if p_body is null or char_length(trim(p_body)) < 1 or char_length(trim(p_body)) > 2000 then
    raise exception 'El mensaje debe tener entre 1 y 2000 caracteres.';
  end if;
  if p_is_announcement and not private.has_app_permission('COMMUNICATIONS','MANAGE') then
    raise exception 'No tienes permiso para publicar comunicados.';
  end if;

  select ua.username into v_username
  from public.user_access ua
  where ua.user_id = v_uid and ua.status = 'approved';

  if v_username is null or trim(v_username) = '' then
    raise exception 'Tu cuenta no tiene acceso al chat o no tiene nombre de usuario.';
  end if;

  select cr.muted_until into v_muted_until
  from public.community_chat_restrictions cr
  where cr.user_id = v_uid;

  if exists (
    select 1 from public.community_chat_restrictions cr
    where cr.user_id = v_uid and cr.blocked_at is not null
  ) then
    raise exception 'Tu acceso al chat está bloqueado.';
  end if;
  if not public.is_community_admin() and v_muted_until is not null and v_muted_until > now() then
    raise exception 'Tu participación está silenciada temporalmente.';
  end if;

  if p_reply_to_id is not null and not exists (
    select 1 from public.community_messages m where m.id = p_reply_to_id and m.deleted_at is null
  ) then
    raise exception 'El mensaje al que intentas responder ya no está disponible.';
  end if;

  insert into public.community_messages
    (author_user_id, author_username, author_is_admin, body, reply_to_id, is_announcement)
  values
    (v_uid, v_username, public.is_community_admin(), trim(p_body), p_reply_to_id, coalesce(p_is_announcement, false))
  returning * into v_message;

  return v_message;
end;
$function$;


CREATE OR REPLACE FUNCTION public.community_pin_message(p_message_id bigint, p_pinned boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() or not private.has_app_permission('CHAT','MANAGE') then
    raise exception 'No autorizado.';
  end if;
  update public.community_messages
  set pinned_at = case when coalesce(p_pinned, false) then now() else null end
  where id = p_message_id and deleted_at is null;
  if not found then raise exception 'El mensaje no existe o fue eliminado.'; end if;
end;
$function$;


CREATE OR REPLACE FUNCTION public.community_set_user_restriction(p_user_id uuid, p_action text, p_muted_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() or not private.has_app_permission('CHAT','MANAGE') then
    raise exception 'No autorizado.';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'No puedes restringir esta cuenta.'; end if;
  if exists (
    select 1 from public.user_access ua
    where ua.user_id = p_user_id and ua.admin_role = 'PRIMARY_ADMIN'
  ) then raise exception 'No puedes restringir la cuenta administradora.'; end if;

  if p_action not in ('mute', 'unmute', 'block', 'unblock') then
    raise exception 'Acción no válida.';
  end if;
  if p_action = 'mute' and (p_muted_until is null or p_muted_until <= now()) then
    raise exception 'Selecciona una fecha futura para el silencio.';
  end if;

  insert into public.community_chat_restrictions
    (user_id, muted_until, blocked_at, reason, updated_by, updated_at)
  values (
    p_user_id,
    case when p_action = 'mute' then p_muted_until else null end,
    case when p_action = 'block' then now() else null end,
    nullif(left(trim(coalesce(p_reason, '')), 500), ''),
    auth.uid(),
    now()
  )
  on conflict (user_id) do update set
    muted_until = case
      when p_action in ('mute', 'unmute') then excluded.muted_until
      else public.community_chat_restrictions.muted_until
    end,
    blocked_at = case
      when p_action in ('block', 'unblock') then excluded.blocked_at
      else public.community_chat_restrictions.blocked_at
    end,
    reason = excluded.reason,
    updated_by = auth.uid(),
    updated_at = now();
end;
$function$;


create or replace function public.review_specialty_request(p_request_id bigint,p_status text,p_review_note text default null)
returns bigint language plpgsql security definer set search_path=''
as $$
declare v_request_id bigint;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('ACCREDITATIONS','MANAGE') then
    raise exception 'No autorizado para revisar solicitudes.' using errcode='42501';
  end if;
  if p_request_id is null or p_request_id<=0 or p_status not in ('approved','rejected') then
    raise exception 'Datos de revisión no válidos.' using errcode='22023';
  end if;
  update public.specialty_requests
  set status=p_status,reviewed_at=now(),reviewed_by=auth.uid(),
      review_note=nullif(left(trim(coalesce(p_review_note,'')),1000),'')
  where id=p_request_id and status='pending'
  returning id into v_request_id;
  if v_request_id is null then raise exception 'La solicitud no existe o ya fue revisada.' using errcode='P0002'; end if;
  return v_request_id;
end $$;

create or replace function public.submit_specialty_request(p_specialty_id bigint)
returns bigint language plpgsql security definer set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_is_primary_admin boolean:=lower(coalesce(auth.jwt()->>'email',''))='edavid021129@gmail.com';
  v_request_id bigint;
begin
  if v_user_id is null or not private.is_session_authorized_for_app() then
    raise exception 'Debes iniciar sesión con una sesión autorizada.' using errcode='42501';
  end if;
  if not exists(select 1 from public.user_access ua where ua.user_id=v_user_id and ua.status='approved') then
    raise exception 'Tu cuenta todavía no está aprobada.' using errcode='42501';
  end if;
  if not exists(select 1 from public.specialties s where s.id=p_specialty_id) then
    raise exception 'La especialidad seleccionada no existe.' using errcode='22023';
  end if;
  if exists(select 1 from public.specialty_requests sr
    where sr.user_id=v_user_id and sr.specialty_id=p_specialty_id
      and (sr.status='pending' or (sr.status='approved' and sr.revoked_at is null))) then
    raise exception 'Ya existe una solicitud pendiente o una acreditación activa para esta especialidad.' using errcode='23505';
  end if;
  if exists(
    select 1 from public.specialty_prerequisites required
    where required.specialty_id=p_specialty_id
      and not exists(
        select 1 from public.specialty_requests completed
        where completed.user_id=v_user_id
          and completed.specialty_id=required.prerequisite_specialty_id
          and completed.status='approved'
          and completed.revoked_at is null
      )
  ) then
    raise exception 'No puedes solicitar esta especialidad: primero debes tener acreditados todos sus requisitos previos.' using errcode='23514';
  end if;

  if v_is_primary_admin then
    insert into public.specialty_requests(user_id,specialty_id,status,reviewed_at,reviewed_by,review_note)
    values(v_user_id,p_specialty_id,'approved',now(),v_user_id,'Acreditación automática de la cuenta administradora')
    returning id into v_request_id;
  else
    insert into public.specialty_requests(user_id,specialty_id)
    values(v_user_id,p_specialty_id)
    returning id into v_request_id;
  end if;
  return v_request_id;
end $$;

create or replace function public.community_send_message(
  p_body text,p_reply_to_id bigint,p_is_announcement boolean,p_client_request_id uuid
)
returns public.community_messages
language plpgsql security invoker set search_path=''
as $$
declare v_user_id uuid:=auth.uid(); v_message public.community_messages;
begin
  if v_user_id is null or not private.is_session_authorized_for_app() then
    raise exception 'Debes iniciar sesión con una sesión autorizada.' using errcode='42501';
  end if;
  if p_client_request_id is null then
    return public.community_send_message(p_body,p_reply_to_id,p_is_announcement);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text||':'||p_client_request_id::text,0));
  select m.* into v_message
  from public.community_message_requests r
  join public.community_messages m on m.id=r.message_id
  where r.user_id=v_user_id and r.client_request_id=p_client_request_id;
  if found then return v_message; end if;
  v_message:=public.community_send_message(p_body,p_reply_to_id,p_is_announcement);
  insert into public.community_message_requests(user_id,client_request_id,message_id)
  values(v_user_id,p_client_request_id,v_message.id)
  on conflict(user_id,client_request_id) do nothing;
  return v_message;
end $$;

create or replace function public.community_set_message_flags(p_message_id bigint,p_pinned boolean,p_announcement boolean)
returns void language plpgsql security invoker set search_path=''
as $$
declare v_current_announcement boolean;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('CHAT','MANAGE') then
    raise exception 'No autorizado para modificar mensajes.' using errcode='42501';
  end if;
  select is_announcement into v_current_announcement
  from public.community_messages where id=p_message_id and deleted_at is null for update;
  if not found then raise exception 'El mensaje no existe o fue eliminado.' using errcode='P0002'; end if;
  if coalesce(p_announcement,false) is distinct from coalesce(v_current_announcement,false)
     and not private.has_app_permission('COMMUNICATIONS','MANAGE') then
    raise exception 'No autorizado para cambiar el estado de comunicado.' using errcode='42501';
  end if;
  update public.community_messages set is_announcement=coalesce(p_announcement,false)
  where id=p_message_id;
  perform public.community_pin_message(p_message_id,coalesce(p_pinned,false));
end $$;

create or replace function public.get_profile_photo_key(p_target_user_id uuid)
returns text language plpgsql stable security definer set search_path=''
as $$
declare v_key text;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() then
    raise exception 'No autorizado.' using errcode='42501';
  end if;
  if not exists(select 1 from public.user_access ua where ua.user_id=p_target_user_id and ua.status='approved')
     and not private.has_app_permission('USERS','VIEW') then
    raise exception 'No autorizado.' using errcode='42501';
  end if;
  select object_key into v_key from public.profile_photo_assets where user_id=p_target_user_id;
  return v_key;
end $$;

create or replace function public.set_profile_photo_key(p_target_user_id uuid,p_photo_key text,p_photo_sha256 text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_old_key text; v_old_changed_at timestamptz; v_old_hash text; v_now timestamptz:=now(); v_admin boolean;
begin
  if v_actor is null or not private.is_session_authorized_for_app() then
    raise exception 'No autorizado.' using errcode='42501';
  end if;
  v_admin:=private.has_app_permission('USERS','MANAGE');
  if p_target_user_id is null or (p_target_user_id<>v_actor and not v_admin) then
    raise exception 'No autorizado para modificar esta fotografía.' using errcode='42501';
  end if;
  select object_key,changed_at,sha256 into v_old_key,v_old_changed_at,v_old_hash
  from public.profile_photo_assets where user_id=p_target_user_id for update;

  if p_photo_key is null then
    if v_old_key is null then
      return jsonb_build_object('old_photo_key',null,'new_photo_key',null,'changed_at',v_old_changed_at,'unchanged',true);
    end if;
    if not v_admin and v_old_changed_at is not null and v_old_changed_at>v_now-interval '30 days' then
      raise exception 'PROFILE_PHOTO_COOLDOWN_ACTIVE' using errcode='P0001';
    end if;
    delete from public.profile_photo_assets where user_id=p_target_user_id;
    return jsonb_build_object('old_photo_key',v_old_key,'new_photo_key',null,'changed_at',v_now,'unchanged',false);
  end if;

  if p_photo_key !~ ('^'||p_target_user_id::text||'/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)$')
     or p_photo_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Ruta o hash de fotografía no válido.' using errcode='22023';
  end if;
  -- Storage has already authorized the upload and atomically switched the active object.
  -- This RPC only attaches the server-computed digest to that exact active object.
  if v_old_key is distinct from p_photo_key then
    raise exception 'La fotografía no fue registrada por el almacenamiento.' using errcode='42501';
  end if;
  if v_old_hash=p_photo_sha256 then
    return jsonb_build_object('old_photo_key',null,'new_photo_key',p_photo_key,'changed_at',v_old_changed_at,'unchanged',true);
  end if;
  update public.profile_photo_assets
  set sha256=p_photo_sha256,updated_at=v_now
  where user_id=p_target_user_id and object_key=p_photo_key;
  return jsonb_build_object('old_photo_key',null,'new_photo_key',p_photo_key,'changed_at',v_old_changed_at,'unchanged',false);
end $$;

revoke all on function public.is_community_admin() from public,anon;
revoke all on function public.is_profile_photo_admin() from public,anon;
revoke all on function public.review_user_access(uuid,text) from public,anon;
revoke all on function public.review_specialty_request(bigint,text,text) from public,anon;
revoke all on function public.submit_specialty_request(bigint) from public,anon;
revoke all on function public.community_send_message(text,bigint,boolean,uuid) from public,anon;
revoke all on function public.community_set_message_flags(bigint,boolean,boolean) from public,anon;
revoke all on function public.get_profile_photo_key(uuid) from public,anon;
revoke all on function public.set_profile_photo_key(uuid,text,text) from public,anon;

grant execute on function public.is_community_admin() to authenticated;
grant execute on function public.is_profile_photo_admin() to authenticated;
grant execute on function public.review_user_access(uuid,text) to authenticated;
grant execute on function public.review_specialty_request(bigint,text,text) to authenticated;
grant execute on function public.submit_specialty_request(bigint) to authenticated;
grant execute on function public.community_send_message(text,bigint,boolean,uuid) to authenticated;
grant execute on function public.community_set_message_flags(bigint,boolean,boolean) to authenticated;
grant execute on function public.get_profile_photo_key(uuid) to authenticated;
grant execute on function public.set_profile_photo_key(uuid,text,text) to authenticated;
