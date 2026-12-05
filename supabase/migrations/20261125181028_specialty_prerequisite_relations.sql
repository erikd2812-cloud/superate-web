-- The original catalog migration predates the prerequisite-name field.
alter table public.specialties add column if not exists prerequisite_name text;

create table if not exists public.specialty_prerequisites (
  specialty_id bigint not null references public.specialties(id) on delete cascade,
  prerequisite_specialty_id bigint not null references public.specialties(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint specialty_prerequisites_pkey primary key (specialty_id, prerequisite_specialty_id),
  constraint specialty_prerequisites_not_self check (specialty_id <> prerequisite_specialty_id)
);

create index if not exists specialty_prerequisites_prerequisite_idx
  on public.specialty_prerequisites (prerequisite_specialty_id);

insert into public.specialty_prerequisites (specialty_id, prerequisite_specialty_id)
select target.id, required.id
from public.specialties target
join public.specialties required
  on btrim(required.name) = btrim(target.prerequisite_name)
where nullif(btrim(target.prerequisite_name), '') is not null
on conflict do nothing;

alter table public.specialty_prerequisites enable row level security;

drop policy if exists "Public can read specialty prerequisites" on public.specialty_prerequisites;
create policy "Public can read specialty prerequisites"
  on public.specialty_prerequisites
  for select
  to anon, authenticated
  using (true);
