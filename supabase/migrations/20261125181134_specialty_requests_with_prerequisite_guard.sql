create table if not exists public.specialty_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  specialty_id bigint not null references public.specialties(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text,
  constraint specialty_requests_review_state_check check (
    (status in ('approved', 'rejected') and reviewed_at is not null)
    or (status in ('pending', 'cancelled') and reviewed_at is null)
  )
);

create index if not exists specialty_requests_user_status_idx
  on public.specialty_requests (user_id, status);
create index if not exists specialty_requests_specialty_status_idx
  on public.specialty_requests (specialty_id, status);
create unique index if not exists specialty_requests_one_active_per_user_specialty
  on public.specialty_requests (user_id, specialty_id)
  where status in ('pending', 'approved');

alter table public.specialty_requests enable row level security;

drop policy if exists "Users can read their own specialty requests" on public.specialty_requests;
create policy "Users can read their own specialty requests"
  on public.specialty_requests
  for select
  to authenticated
  using (auth.uid() = user_id);

create or replace function public.submit_specialty_request(p_specialty_id bigint)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_request_id bigint;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión para solicitar una especialidad.' using errcode = '28000';
  end if;

  if not exists (select 1 from public.specialties where id = p_specialty_id) then
    raise exception 'La especialidad seleccionada no existe.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.specialty_requests
    where user_id = v_user_id
      and specialty_id = p_specialty_id
      and status in ('pending', 'approved')
  ) then
    raise exception 'Ya existe una solicitud pendiente o una acreditación para esta especialidad.' using errcode = '23505';
  end if;

  if exists (
    select 1 from public.specialty_prerequisites
    where specialty_id = p_specialty_id
  ) and not exists (
    select 1
    from public.specialty_prerequisites required
    join public.specialty_requests completed
      on completed.specialty_id = required.prerequisite_specialty_id
    where required.specialty_id = p_specialty_id
      and completed.user_id = v_user_id
      and completed.status = 'approved'
  ) then
    raise exception 'No puedes solicitar esta especialidad: primero debes tener acreditado su requisito previo.' using errcode = '23514';
  end if;

  insert into public.specialty_requests (user_id, specialty_id)
  values (v_user_id, p_specialty_id)
  returning id into v_request_id;

  return v_request_id;
end;
$$;

revoke all on function public.submit_specialty_request(bigint) from public;
revoke all on function public.submit_specialty_request(bigint) from anon;
grant execute on function public.submit_specialty_request(bigint) to authenticated;

grant select on public.specialty_requests to authenticated;
