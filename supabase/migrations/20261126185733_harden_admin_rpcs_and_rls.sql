-- Harden SECURITY DEFINER admin RPCs against search_path object shadowing.
create or replace function public.review_specialty_request(
  p_request_id bigint,
  p_status text,
  p_review_note text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid;
  v_request_id bigint;
begin
  v_admin_id := auth.uid();

  if v_admin_id is null
     or lower(coalesce(auth.jwt() ->> 'email', '')) <> 'edavid021129@gmail.com' then
    raise exception 'No autorizado para revisar solicitudes';
  end if;

  if p_request_id is null or p_request_id <= 0
     or p_status not in ('approved', 'rejected') then
    raise exception 'Datos de revisión no válidos';
  end if;

  update public.specialty_requests
  set status = p_status,
      reviewed_at = now(),
      reviewed_by = v_admin_id,
      review_note = nullif(left(trim(coalesce(p_review_note, '')), 1000), '')
  where id = p_request_id
    and status = 'pending'
  returning id into v_request_id;

  if v_request_id is null then
    raise exception 'La solicitud no existe o ya fue revisada';
  end if;

  return v_request_id;
end;
$function$;

create or replace function public.review_user_access(p_user_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if lower(coalesce(auth.jwt() ->> 'email', '')) <> 'edavid021129@gmail.com' then
    raise exception 'No autorizado';
  end if;
  if p_status not in ('approved', 'rejected') then
    raise exception 'Estado no válido';
  end if;
  update public.user_access
  set status = p_status, reviewed_at = now(), reviewed_by = auth.uid()
  where user_id = p_user_id and status = 'pending';
  if not found then
    raise exception 'La solicitud ya no está pendiente';
  end if;
end;
$function$;

revoke all on function public.review_specialty_request(bigint, text, text) from public, anon;
grant execute on function public.review_specialty_request(bigint, text, text) to authenticated;
revoke all on function public.review_user_access(uuid, text) from public, anon;
grant execute on function public.review_user_access(uuid, text) to authenticated;

-- Keep each per-user/admin SELECT check in one policy and evaluate JWT helpers once per query.
drop policy if exists "Users can read their own specialty requests" on public.specialty_requests;
drop policy if exists "Single admin can read all specialty requests" on public.specialty_requests;
create policy "Users and admin can read specialty requests"
  on public.specialty_requests
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'edavid021129@gmail.com'
  );

drop policy if exists "Users can read own access status" on public.user_access;
drop policy if exists "Admin can read all access requests" on public.user_access;
create policy "Users and admin can read access records"
  on public.user_access
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'edavid021129@gmail.com'
  );

create index if not exists specialty_requests_reviewed_by_idx
  on public.specialty_requests (reviewed_by)
  where reviewed_by is not null;
create index if not exists user_access_reviewed_by_idx
  on public.user_access (reviewed_by)
  where reviewed_by is not null;

-- The import staging table is not part of the public application API.
do $revoke$
begin
  if to_regclass('public.specialties_import') is not null then
    execute 'revoke all on table public.specialties_import from anon, authenticated';
  end if;
end;
$revoke$;
