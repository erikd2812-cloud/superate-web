alter table public.user_access
  add column if not exists username text,
  add column if not exists birth_date date,
  add column if not exists country_code text,
  add column if not exists phone_number text;

create unique index if not exists user_access_username_unique
  on public.user_access (lower(username))
  where username is not null;

alter table public.user_access
  drop constraint if exists user_access_username_format,
  add constraint user_access_username_format
    check (username is null or username ~ '^[a-z0-9_]{3,20}$'),
  drop constraint if exists user_access_country_code_format,
  add constraint user_access_country_code_format
    check (country_code is null or country_code ~ '^\\+[1-9][0-9]{0,2}$'),
  drop constraint if exists user_access_phone_number_format,
  add constraint user_access_phone_number_format
    check (phone_number is null or phone_number ~ '^[0-9]{6,14}$');

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_access
    (user_id, email, status, display_name, username, birth_date, country_code, phone_number)
  values (
    new.id,
    lower(new.email),
    case when lower(coalesce(new.email,'')) = 'edavid021129@gmail.com' then 'approved' else 'pending' end,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'name','')), ''),
    nullif(lower(trim(coalesce(new.raw_user_meta_data ->> 'username',''))), ''),
    nullif(new.raw_user_meta_data ->> 'birth_date','')::date,
    nullif(new.raw_user_meta_data ->> 'country_code',''),
    nullif(new.raw_user_meta_data ->> 'phone_number','')
  )
  on conflict (user_id) do update set
    email = excluded.email,
    display_name = excluded.display_name,
    username = coalesce(public.user_access.username, excluded.username),
    birth_date = excluded.birth_date,
    country_code = excluded.country_code,
    phone_number = excluded.phone_number;
  return new;
end;
$$;

create or replace function public.set_my_username(p_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := lower(trim(coalesce(p_username, '')));
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión.' using errcode = '28000';
  end if;
  if v_username !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'El nombre de usuario debe tener entre 3 y 20 caracteres y usar solo letras sin acentos, números o guion bajo.' using errcode = '22023';
  end if;
  update public.user_access
    set username = v_username
    where user_id = auth.uid();
  if not found then
    raise exception 'No se encontró tu cuenta.';
  end if;
exception
  when unique_violation then
    raise exception 'Ese nombre de usuario ya está en uso.' using errcode = '23505';
end;
$$;

revoke all on function public.set_my_username(text) from public;
grant execute on function public.set_my_username(text) to authenticated;

create or replace function public.get_public_profile_name(p_username text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select ua.display_name
  from public.user_access ua
  where lower(ua.username) = lower(trim(p_username))
    and ua.status = 'approved'
  limit 1;
$$;

revoke all on function public.get_public_profile_name(text) from public;
grant execute on function public.get_public_profile_name(text) to anon, authenticated;
