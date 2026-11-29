-- Supérate Web: chat grupal único (solo texto).
-- Las tablas son independientes del catálogo, solicitudes y acreditaciones.

create or replace function public.is_community_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'edavid021129@gmail.com';
$$;

revoke all on function public.is_community_admin() from public, anon;
grant execute on function public.is_community_admin() to authenticated;

create table if not exists public.community_chat_restrictions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  muted_until timestamptz,
  blocked_at timestamptz,
  reason text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.community_messages (
  id bigint generated always as identity primary key,
  author_user_id uuid not null references auth.users(id) on delete cascade,
  author_username text not null,
  author_is_admin boolean not null default false,
  body text,
  reply_to_id bigint references public.community_messages(id) on delete set null,
  is_announcement boolean not null default false,
  pinned_at timestamptz,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id) on delete set null,
  constraint community_messages_body_length check (
    (deleted_at is not null and body is null)
    or (deleted_at is null and body is not null and char_length(trim(body)) between 1 and 2000)
  )
);

create index if not exists community_messages_created_at_idx
  on public.community_messages (created_at desc);
create index if not exists community_messages_author_idx
  on public.community_messages (author_user_id, created_at desc);
create index if not exists community_messages_reply_idx
  on public.community_messages (reply_to_id) where reply_to_id is not null;

create table if not exists public.community_message_reactions (
  message_id bigint not null references public.community_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍','❤️','😂','👏','🔥','🎉','🤔','🙏','😮')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create index if not exists community_message_reactions_message_idx
  on public.community_message_reactions (message_id);

alter table public.community_chat_restrictions enable row level security;
alter table public.community_messages enable row level security;
alter table public.community_message_reactions enable row level security;

drop policy if exists "Community admins can read chat restrictions" on public.community_chat_restrictions;
create policy "Community admins can read chat restrictions"
  on public.community_chat_restrictions for select to authenticated
  using ((select public.is_community_admin()));

drop policy if exists "Users can read own chat restrictions" on public.community_chat_restrictions;
create policy "Users can read own chat restrictions"
  on public.community_chat_restrictions for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Approved members can read community messages" on public.community_messages;
create policy "Approved members can read community messages"
  on public.community_messages for select to authenticated
  using (
    (select public.is_community_admin())
    or (
      exists (
        select 1 from public.user_access ua
        where ua.user_id = (select auth.uid()) and ua.status = 'approved'
      )
      and not exists (
        select 1 from public.community_chat_restrictions cr
        where cr.user_id = (select auth.uid()) and cr.blocked_at is not null
      )
    )
  );

drop policy if exists "Approved members can read community reactions" on public.community_message_reactions;
create policy "Approved members can read community reactions"
  on public.community_message_reactions for select to authenticated
  using (
    (select public.is_community_admin())
    or (
      exists (
        select 1 from public.user_access ua
        where ua.user_id = (select auth.uid()) and ua.status = 'approved'
      )
      and not exists (
        select 1 from public.community_chat_restrictions cr
        where cr.user_id = (select auth.uid()) and cr.blocked_at is not null
      )
    )
  );

revoke all on public.community_chat_restrictions, public.community_messages, public.community_message_reactions from anon, authenticated;
grant select on public.community_messages, public.community_message_reactions to authenticated;
grant select on public.community_chat_restrictions to authenticated;

create or replace function public.community_send_message(
  p_body text,
  p_reply_to_id bigint default null,
  p_is_announcement boolean default false
)
returns public.community_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_username text;
  v_message public.community_messages;
  v_muted_until timestamptz;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if p_body is null or char_length(trim(p_body)) < 1 or char_length(trim(p_body)) > 2000 then
    raise exception 'El mensaje debe tener entre 1 y 2000 caracteres.';
  end if;
  if p_is_announcement and v_email <> 'edavid021129@gmail.com' then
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
  if v_email <> 'edavid021129@gmail.com' and v_muted_until is not null and v_muted_until > now() then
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
    (v_uid, v_username, v_email = 'edavid021129@gmail.com', trim(p_body), p_reply_to_id, coalesce(p_is_announcement, false))
  returning * into v_message;

  return v_message;
end;
$$;

create or replace function public.community_edit_message(p_message_id bigint, p_body text)
returns public.community_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_message public.community_messages;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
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
$$;

create or replace function public.community_delete_message(p_message_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := lower(coalesce(auth.jwt() ->> 'email', '')) = 'edavid021129@gmail.com';
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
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
$$;

create or replace function public.community_toggle_reaction(p_message_id bigint, p_emoji text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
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
$$;

create or replace function public.community_pin_message(p_message_id bigint, p_pinned boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or lower(coalesce(auth.jwt() ->> 'email', '')) <> 'edavid021129@gmail.com' then
    raise exception 'No autorizado.';
  end if;
  update public.community_messages
  set pinned_at = case when coalesce(p_pinned, false) then now() else null end
  where id = p_message_id and deleted_at is null;
  if not found then raise exception 'El mensaje no existe o fue eliminado.'; end if;
end;
$$;

create or replace function public.community_set_user_restriction(
  p_user_id uuid,
  p_action text,
  p_muted_until timestamptz default null,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or lower(coalesce(auth.jwt() ->> 'email', '')) <> 'edavid021129@gmail.com' then
    raise exception 'No autorizado.';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'No puedes restringir esta cuenta.'; end if;
  if exists (
    select 1 from public.user_access ua
    where ua.user_id = p_user_id and lower(coalesce(ua.email, '')) = 'edavid021129@gmail.com'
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
$$;

create or replace function public.community_get_members()
returns table (
  user_id uuid,
  username text,
  muted_until timestamptz,
  blocked_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or lower(coalesce(auth.jwt() ->> 'email', '')) <> 'edavid021129@gmail.com' then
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
$$;

create table if not exists public.community_chat_reads (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now()
);
alter table public.community_chat_reads enable row level security;
revoke all on public.community_chat_reads from anon, authenticated;
grant select on public.community_chat_reads to authenticated;
drop policy if exists "Users can read own community chat read state" on public.community_chat_reads;
create policy "Users can read own community chat read state"
  on public.community_chat_reads for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.community_mark_chat_read()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or not exists (select 1 from public.user_access ua where ua.user_id = auth.uid() and ua.status = 'approved')
     or exists (select 1 from public.community_chat_restrictions cr where cr.user_id = auth.uid() and cr.blocked_at is not null) then
    raise exception 'No tienes acceso al chat.';
  end if;
  insert into public.community_chat_reads (user_id, last_read_at)
  values (auth.uid(), now())
  on conflict (user_id) do update set last_read_at = excluded.last_read_at;
end;
$$;

create or replace function public.community_get_unread_count()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)
  from public.community_messages m
  where m.deleted_at is null
    and m.created_at > coalesce(
      (select r.last_read_at from public.community_chat_reads r where r.user_id = auth.uid()),
      'epoch'::timestamptz
    )
    and m.author_user_id <> auth.uid()
    and exists (select 1 from public.user_access ua where ua.user_id = auth.uid() and ua.status = 'approved')
    and not exists (select 1 from public.community_chat_restrictions cr where cr.user_id = auth.uid() and cr.blocked_at is not null);
$$;

revoke all on function public.community_send_message(text, bigint, boolean) from public, anon;
revoke all on function public.community_edit_message(bigint, text) from public, anon;
revoke all on function public.community_delete_message(bigint) from public, anon;
revoke all on function public.community_toggle_reaction(bigint, text) from public, anon;
revoke all on function public.community_pin_message(bigint, boolean) from public, anon;
revoke all on function public.community_set_user_restriction(uuid, text, timestamptz, text) from public, anon;
revoke all on function public.community_get_members() from public, anon;
revoke all on function public.community_mark_chat_read() from public, anon;
revoke all on function public.community_get_unread_count() from public, anon;
grant execute on function public.community_send_message(text, bigint, boolean) to authenticated;
grant execute on function public.community_edit_message(bigint, text) to authenticated;
grant execute on function public.community_delete_message(bigint) to authenticated;
grant execute on function public.community_toggle_reaction(bigint, text) to authenticated;
grant execute on function public.community_pin_message(bigint, boolean) to authenticated;
grant execute on function public.community_set_user_restriction(uuid, text, timestamptz, text) to authenticated;
grant execute on function public.community_get_members() to authenticated;
grant execute on function public.community_mark_chat_read() to authenticated;
grant execute on function public.community_get_unread_count() to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'community_messages'
  ) then
    alter publication supabase_realtime add table public.community_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'community_message_reactions'
  ) then
    alter publication supabase_realtime add table public.community_message_reactions;
  end if;
end;
$$;
