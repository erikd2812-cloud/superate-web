-- Add stable official specialty codes and prepare public badge storage.
-- Safe to apply to the existing catalog: keeps specialty IDs and all related rows.

alter table public.specialties
  add column if not exists code text;

alter table public.specialties
  alter column level_id drop not null;

alter table public.specialties
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists specialties_code_unique_idx
  on public.specialties (code)
  where code is not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'specialties_code_nonempty_check'
      and conrelid = 'public.specialties'::regclass
  ) then
    alter table public.specialties
      add constraint specialties_code_nonempty_check
      check (code is null or length(btrim(code)) > 0);
  end if;
end $$;

comment on column public.specialties.code is
  'Código identificativo oficial de la especialidad; único cuando está informado.';
comment on column public.specialties.badge_path is
  'Ruta del archivo de insignia oficial en Supabase Storage.';
comment on column public.specialties.level_id is
  'Nivel legado opcional; el catálogo maestro nuevo no proporciona niveles.';

insert into storage.buckets (id, name, public)
values ('specialty-badges', 'specialty-badges', true)
on conflict (id) do update set public = excluded.public;
