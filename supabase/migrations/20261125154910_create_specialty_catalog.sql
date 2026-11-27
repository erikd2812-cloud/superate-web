create table public.specialty_categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  sort_order integer not null default 0
);

create table public.specialty_levels (
  id bigint generated always as identity primary key,
  code text not null unique,
  sort_order integer not null unique
);

create table public.specialties (
  id bigint generated always as identity primary key,
  name text not null,
  category_id bigint not null references public.specialty_categories(id) on update cascade on delete restrict,
  level_id bigint not null references public.specialty_levels(id) on update cascade on delete restrict,
  badge_path text,
  source_file text not null default 'Lista-de-especialidadesESTE.xlsx',
  created_at timestamptz not null default now(),
  unique (name, category_id, level_id)
);

create index specialties_name_search_idx on public.specialties using gin (to_tsvector('simple', name));
create index specialties_category_idx on public.specialties(category_id);
create index specialties_level_idx on public.specialties(level_id);

alter table public.specialty_categories enable row level security;
alter table public.specialty_levels enable row level security;
alter table public.specialties enable row level security;

create policy "Public can read specialty categories"
on public.specialty_categories for select to anon, authenticated using (true);

create policy "Public can read specialty levels"
on public.specialty_levels for select to anon, authenticated using (true);

create policy "Public can read specialties"
on public.specialties for select to anon, authenticated using (true);

grant select on public.specialty_categories to anon, authenticated;
grant select on public.specialty_levels to anon, authenticated;
grant select on public.specialties to anon, authenticated;
