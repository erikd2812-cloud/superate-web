create table if not exists public.user_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  display_name text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id)
);

alter table public.user_access enable row level security;
revoke all on public.user_access from anon;
grant select on public.user_access to authenticated;

drop policy if exists "Users can read own access status" on public.user_access;
create policy "Users can read own access status"
  on public.user_access for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Admin can read all access requests" on public.user_access;
create policy "Admin can read all access requests"
  on public.user_access for select to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email','')) = 'edavid021129@gmail.com');

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_access (user_id, status, display_name)
  values (
    new.id,
    case when lower(coalesce(new.email,'')) = 'edavid021129@gmail.com' then 'approved' else 'pending' end,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'name','')), '')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_user_access on auth.users;
create trigger on_auth_user_created_user_access
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

insert into public.user_access (user_id, status)
select id, 'approved' from auth.users
where lower(email) = 'edavid021129@gmail.com'
on conflict (user_id) do update set status = 'approved';

create or replace function public.review_user_access(p_user_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if lower(coalesce(auth.jwt() ->> 'email','')) <> 'edavid021129@gmail.com' then
    raise exception 'No autorizado';
  end if;
  if p_status not in ('approved','rejected') then
    raise exception 'Estado no válido';
  end if;
  update public.user_access
  set status = p_status, reviewed_at = now(), reviewed_by = auth.uid()
  where user_id = p_user_id and status = 'pending';
  if not found then
    raise exception 'La solicitud ya no está pendiente';
  end if;
end;
$$;

revoke all on function public.review_user_access(uuid,text) from public, anon;
grant execute on function public.review_user_access(uuid,text) to authenticated;
