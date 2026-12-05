CREATE OR REPLACE FUNCTION public.community_delete_message(p_message_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean;
begin
  if v_uid is null or not private.is_session_authorized_for_app() then raise exception 'Debes iniciar sesión con una sesión autorizada.' using errcode='42501'; end if;
  v_is_admin := private.has_app_permission('CHAT','MANAGE');
  if not v_is_admin and (
    not exists (select 1 from public.user_access ua where ua.user_id = v_uid and ua.status = 'approved')
    or exists (select 1 from public.community_chat_restrictions cr where cr.user_id = v_uid and cr.blocked_at is not null)
  ) then
    raise exception 'No tienes acceso al chat.';
  end if;

  update public.community_messages
  set body = null, deleted_at = now(), deleted_by = v_uid, pinned_at = null, is_announcement = false
  where id = p_message_id
    and deleted_at is null
    and (author_user_id = v_uid or v_is_admin);

  if not found then raise exception 'No tienes permiso para eliminar este mensaje o ya fue eliminado.'; end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.community_edit_message(p_message_id bigint, p_body text)
 RETURNS community_messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_message public.community_messages;
begin
  if v_uid is null or not private.is_session_authorized_for_app() then raise exception 'Debes iniciar sesión con una sesión autorizada.' using errcode='42501'; end if;
  if not exists (select 1 from public.user_access ua where ua.user_id = v_uid and ua.status = 'approved')
     or exists (select 1 from public.community_chat_restrictions cr where cr.user_id = v_uid and cr.blocked_at is not null) then
    raise exception 'No tienes acceso para editar mensajes.';
  end if;
  if lower(coalesce(auth.jwt() ->> 'email', '')) <> 'edavid021129@gmail.com'
     and exists (select 1 from public.community_chat_restrictions cr where cr.user_id = v_uid and cr.muted_until > now()) then
    raise exception 'Tu participación está silenciada temporalmente.';
  end if;
  if p_body is null or char_length(trim(p_body)) < 1 or char_length(trim(p_body)) > 2000 then
    raise exception 'El mensaje debe tener entre 1 y 2000 caracteres.';
  end if;

  update public.community_messages
  set body = trim(p_body), edited_at = now()
  where id = p_message_id
    and author_user_id = v_uid
    and deleted_at is null
  returning * into v_message;

  if v_message.id is null then
    raise exception 'Solo puedes editar tus propios mensajes activos.';
  end if;
  return v_message;
end;
$function$;

CREATE OR REPLACE FUNCTION public.community_get_members()
 RETURNS TABLE(user_id uuid, username text, muted_until timestamp with time zone, blocked_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() or not private.has_app_permission('CHAT','MANAGE') then
    raise exception 'No autorizado.';
  end if;

  return query
  select ua.user_id, ua.username, cr.muted_until, cr.blocked_at
  from public.user_access ua
  left join public.community_chat_restrictions cr on cr.user_id = ua.user_id
  where ua.status = 'approved'
    and ua.username is not null
    and lower(coalesce(ua.email, '')) <> 'edavid021129@gmail.com'
  order by lower(ua.username);
end;
$function$;

CREATE OR REPLACE FUNCTION public.community_get_unread_count()
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select count(*)
  from public.community_messages m
  where m.deleted_at is null
    and (select private.is_session_authorized_for_app())
    and m.created_at > coalesce(
      (select r.last_read_at from public.community_chat_reads r where r.user_id = auth.uid()),
      'epoch'::timestamptz
    )
    and m.author_user_id <> auth.uid()
    and exists (select 1 from public.user_access ua where ua.user_id = auth.uid() and ua.status = 'approved')
    and not exists (select 1 from public.community_chat_restrictions cr where cr.user_id = auth.uid() and cr.blocked_at is not null);
$function$;

CREATE OR REPLACE FUNCTION public.community_mark_chat_read()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null
     or not private.is_session_authorized_for_app()
     or not exists (select 1 from public.user_access ua where ua.user_id = auth.uid() and ua.status = 'approved')
     or exists (select 1 from public.community_chat_restrictions cr where cr.user_id = auth.uid() and cr.blocked_at is not null) then
    raise exception 'No tienes acceso al chat.';
  end if;
  insert into public.community_chat_reads (user_id, last_read_at)
  values (auth.uid(), now())
  on conflict (user_id) do update set last_read_at = excluded.last_read_at;
end;
$function$;

CREATE OR REPLACE FUNCTION public.community_toggle_reaction(p_message_id bigint, p_emoji text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not private.is_session_authorized_for_app() then raise exception 'Debes iniciar sesión con una sesión autorizada.' using errcode='42501'; end if;
  if p_emoji not in ('👍','❤️','😂','👏','🔥','🎉','🤔','🙏','😮') then
    raise exception 'Reacción no válida.';
  end if;
  if not exists (select 1 from public.community_messages m where m.id = p_message_id and m.deleted_at is null) then
    raise exception 'El mensaje ya no está disponible.';
  end if;
  if not exists (select 1 from public.user_access ua where ua.user_id = v_uid and ua.status = 'approved')
     or exists (select 1 from public.community_chat_restrictions cr where cr.user_id = v_uid and cr.blocked_at is not null) then
    raise exception 'No tienes acceso al chat.';
  end if;
  if lower(coalesce(auth.jwt() ->> 'email', '')) <> 'edavid021129@gmail.com'
     and exists (select 1 from public.community_chat_restrictions cr where cr.user_id = v_uid and cr.muted_until > now()) then
    raise exception 'Tu participación está silenciada temporalmente.';
  end if;

  if exists (
    select 1 from public.community_message_reactions r
    where r.message_id = p_message_id and r.user_id = v_uid and r.emoji = p_emoji
  ) then
    delete from public.community_message_reactions
    where message_id = p_message_id and user_id = v_uid and emoji = p_emoji;
    return false;
  end if;

  insert into public.community_message_reactions (message_id, user_id, emoji)
  values (p_message_id, v_uid, p_emoji);
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_device_session(p_session_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_auth_session_id uuid;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() then raise exception 'Debes iniciar sesión con una sesión autorizada.' using errcode='42501'; end if;
  update public.app_device_sessions ds
  set revoked_at=now()
  where ds.session_id=p_session_id and ds.user_id=auth.uid() and ds.revoked_at is null
  returning ds.auth_session_id into v_auth_session_id;
  if v_auth_session_id is null then return false; end if;
  insert into private.revoked_app_auth_sessions(auth_session_id,user_id,reason)
  values(v_auth_session_id,auth.uid(),'USER_REVOKED_DEVICE_SESSION')
  on conflict(auth_session_id) do nothing;
  delete from public.app_push_tokens where app_device_session_id=p_session_id;
  return true;
end;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_public_profile_name(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_public_profile_name(text) TO authenticated;
