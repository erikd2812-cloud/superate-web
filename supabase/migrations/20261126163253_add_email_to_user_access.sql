alter table public.user_access add column if not exists email text;
update public.user_access ua set email = u.email from auth.users u where ua.user_id = u.id and ua.email is null;
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_access (user_id, email, status, display_name)
  values (
    new.id,
    lower(new.email),
    case when lower(coalesce(new.email,'')) = 'edavid021129@gmail.com' then 'approved' else 'pending' end,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'name','')), '')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;
