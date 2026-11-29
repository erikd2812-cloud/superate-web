-- Supérate Web: distintivos de comunidad asignables por el administrador.
-- Los distintivos son etiquetas visuales; no conceden permisos ni roles.

create table if not exists public.community_badges (
  id bigint generated always as identity primary key,
  name text not null check (char_length(trim(name)) between 2 and 30),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists community_badges_name_lower_uidx
  on public.community_badges (lower(name));

create table if not exists public.community_user_badges (
  user_id uuid not null references auth.users(id) on delete cascade,
  badge_id bigint not null references public.community_badges(id) on delete cascade,
  assigned_by uuid not null references auth.users(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);
create index if not exists community_user_badges_badge_idx
  on public.community_user_badges (badge_id);

alter table public.community_badges enable row level security;
alter table public.community_user_badges enable row level security;
revoke all on public.community_badges, public.community_user_badges from anon, authenticated;
grant select (id, name, color) on public.community_badges to authenticated;
grant select (user_id, badge_id) on public.community_user_badges to authenticated;

drop policy if exists "Approved chat members can read community badges" on public.community_badges;
create policy "Approved chat members can read community badges"
  on public.community_badges for select to authenticated
  using (
    (select public.is_community_admin())
    or (
      exists (select 1 from public.user_access ua where ua.user_id = (select auth.uid()) and ua.status = 'approved')
      and not exists (select 1 from public.community_chat_restrictions cr where cr.user_id = (select auth.uid()) and cr.blocked_at is not null)
      and exists (select 1 from public.community_user_badges cub where cub.badge_id = community_badges.id)
    )
  );

drop policy if exists "Approved chat members can read assigned community badges" on public.community_user_badges;
create policy "Approved chat members can read assigned community badges"
  on public.community_user_badges for select to authenticated
  using (
    (select public.is_community_admin())
    or (
      exists (select 1 from public.user_access ua where ua.user_id = (select auth.uid()) and ua.status = 'approved')
      and not exists (select 1 from public.community_chat_restrictions cr where cr.user_id = (select auth.uid()) and cr.blocked_at is not null)
    )
  );

create or replace function public.community_create_badge(p_name text, p_color text)
returns public.community_badges
language plpgsql
security definer
set search_path = ''
as $$
declare v_badge public.community_badges;
begin
  if auth.uid() is null or not public.is_community_admin() then raise exception 'No autorizado.'; end if;
  if p_name is null or char_length(trim(p_name)) not between 2 and 30 then raise exception 'El nombre debe tener entre 2 y 30 caracteres.'; end if;
  if p_color is null or p_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Selecciona un color válido.'; end if;
  insert into public.community_badges(name, color, created_by)
  values (trim(p_name), upper(p_color), auth.uid())
  returning * into v_badge;
  return v_badge;
exception when unique_violation then
  raise exception 'Ya existe un distintivo con ese nombre.';
end;
$$;

create or replace function public.community_update_badge(p_badge_id bigint, p_name text, p_color text)
returns public.community_badges
language plpgsql
security definer
set search_path = ''
as $$
declare v_badge public.community_badges;
begin
  if auth.uid() is null or not public.is_community_admin() then raise exception 'No autorizado.'; end if;
  if p_name is null or char_length(trim(p_name)) not between 2 and 30 then raise exception 'El nombre debe tener entre 2 y 30 caracteres.'; end if;
  if p_color is null or p_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Selecciona un color válido.'; end if;
  update public.community_badges
  set name = trim(p_name), color = upper(p_color), updated_at = now()
  where id = p_badge_id
  returning * into v_badge;
  if v_badge.id is null then raise exception 'El distintivo no existe.'; end if;
  return v_badge;
exception when unique_violation then
  raise exception 'Ya existe un distintivo con ese nombre.';
end;
$$;

create or replace function public.community_delete_badge(p_badge_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_community_admin() then raise exception 'No autorizado.'; end if;
  delete from public.community_badges where id = p_badge_id;
  if not found then raise exception 'El distintivo no existe.'; end if;
end;
$$;

create or replace function public.community_assign_badge(p_user_id uuid, p_badge_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_community_admin() then raise exception 'No autorizado.'; end if;
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'No puedes asignar distintivos a la cuenta administradora.'; end if;
  if not exists (
    select 1 from public.user_access ua
    where ua.user_id = p_user_id and ua.status = 'approved'
      and lower(coalesce(ua.email, '')) <> 'edavid021129@gmail.com'
  ) then raise exception 'El usuario no es un participante aprobado válido.'; end if;
  if not exists (select 1 from public.community_badges b where b.id = p_badge_id) then raise exception 'El distintivo no existe.'; end if;
  insert into public.community_user_badges(user_id, badge_id, assigned_by)
  values (p_user_id, p_badge_id, auth.uid())
  on conflict (user_id, badge_id) do nothing;
end;
$$;

create or replace function public.community_unassign_badge(p_user_id uuid, p_badge_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_community_admin() then raise exception 'No autorizado.'; end if;
  delete from public.community_user_badges
  where user_id = p_user_id and badge_id = p_badge_id;
end;
$$;

revoke all on function public.community_create_badge(text, text) from public, anon;
revoke all on function public.community_update_badge(bigint, text, text) from public, anon;
revoke all on function public.community_delete_badge(bigint) from public, anon;
revoke all on function public.community_assign_badge(uuid, bigint) from public, anon;
revoke all on function public.community_unassign_badge(uuid, bigint) from public, anon;
grant execute on function public.community_create_badge(text, text) to authenticated;
grant execute on function public.community_update_badge(bigint, text, text) to authenticated;
grant execute on function public.community_delete_badge(bigint) to authenticated;
grant execute on function public.community_assign_badge(uuid, bigint) to authenticated;
grant execute on function public.community_unassign_badge(uuid, bigint) to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_badges') then
    alter publication supabase_realtime add table public.community_badges;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_user_badges') then
    alter publication supabase_realtime add table public.community_user_badges;
  end if;
end;
$$;
