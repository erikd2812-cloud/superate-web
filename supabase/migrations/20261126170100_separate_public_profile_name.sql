alter table public.user_access add column if not exists public_name text;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_access
    (user_id, email, status, display_name, public_name, username, birth_date, country_code, phone_number)
  values (
    new.id,
    lower(new.email),
    case when lower(coalesce(new.email,'')) = 'edavid021129@gmail.com' then 'approved' else 'pending' end,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'name','')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'public_name','')), ''),
    nullif(lower(trim(coalesce(new.raw_user_meta_data ->> 'username',''))), ''),
    nullif(new.raw_user_meta_data ->> 'birth_date','')::date,
    nullif(new.raw_user_meta_data ->> 'country_code',''),
    nullif(new.raw_user_meta_data ->> 'phone_number','')
  )
  on conflict (user_id) do update set
    email = excluded.email,
    display_name = excluded.display_name,
    public_name = coalesce(public.user_access.public_name, excluded.public_name),
    username = coalesce(public.user_access.username, excluded.username),
    birth_date = excluded.birth_date,
    country_code = excluded.country_code,
    phone_number = excluded.phone_number;
  return new;
end;
$$;

create or replace function public.set_my_public_name(p_public_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(regexp_replace(coalesce(p_public_name, ''), '\s+', ' ', 'g'));
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión.' using errcode = '28000';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 40 then
    raise exception 'El nombre público debe tener entre 2 y 40 caracteres.' using errcode = '22023';
  end if;
  update public.user_access set public_name = v_name where user_id = auth.uid();
  if not found then raise exception 'No se encontró tu cuenta.'; end if;
end;
$$;

revoke all on function public.set_my_public_name(text) from public;
grant execute on function public.set_my_public_name(text) to authenticated;

create or replace function public.get_public_profile_name(p_username text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select ua.public_name
  from public.user_access ua
  where lower(ua.username) = lower(trim(p_username))
    and ua.status = 'approved'
    and ua.public_name is not null
    and length(trim(ua.public_name)) > 0
  limit 1;
$$;

revoke all on function public.get_public_profile_name(text) from public;
grant execute on function public.get_public_profile_name(text) to anon, authenticated;
