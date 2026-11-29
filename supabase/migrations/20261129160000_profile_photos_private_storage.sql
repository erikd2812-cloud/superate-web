create schema if not exists private;

create or replace function public.is_profile_photo_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'edavid021129@gmail.com';
$$;
revoke all on function public.is_profile_photo_admin() from public, anon;
grant execute on function public.is_profile_photo_admin() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 3145728,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.profile_photo_metadata (
  user_id uuid primary key references auth.users(id) on delete cascade,
  object_key text not null,
  etag text,
  changed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint profile_photo_metadata_object_key_check
    check (object_key = user_id::text || '/avatar')
);

alter table public.profile_photo_metadata enable row level security;
revoke all on public.profile_photo_metadata from anon, authenticated;
grant select on public.profile_photo_metadata to authenticated;

drop policy if exists "Users and admin can read profile photo metadata" on public.profile_photo_metadata;
create policy "Users and admin can read profile photo metadata"
on public.profile_photo_metadata for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_profile_photo_admin()));

create or replace function private.sync_profile_photo_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_etag text;
  v_is_admin boolean;
begin
  if new.bucket_id <> 'profile-photos' then
    return new;
  end if;

  if new.name !~ '^[0-9a-fA-F-]{36}/avatar$' then
    return new;
  end if;

  v_user_id := split_part(new.name, '/', 1)::uuid;
  v_etag := nullif(trim(both '"' from coalesce(new.metadata ->> 'eTag', '')), '');
  v_is_admin := lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'edavid021129@gmail.com';

  insert into public.profile_photo_metadata (user_id, object_key, etag, changed_at, updated_at)
  values (v_user_id, new.name, v_etag, case when v_is_admin then null else now() end, now())
  on conflict (user_id) do update
  set object_key = excluded.object_key,
      etag = excluded.etag,
      changed_at = case
        when v_is_admin then public.profile_photo_metadata.changed_at
        when profile_photo_metadata.etag is distinct from excluded.etag then now()
        else public.profile_photo_metadata.changed_at
      end,
      updated_at = now();

  return new;
end;
$$;
revoke all on function private.sync_profile_photo_metadata() from public, anon, authenticated;

create or replace function private.enforce_profile_photo_cooldown()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
declare
  v_user_id uuid;
  v_existing_etag text;
  v_new_etag text;
  v_changed_at timestamptz;
  v_is_admin boolean;
begin
  if new.bucket_id <> 'profile-photos'
     or new.name !~ '^[0-9a-fA-F-]{36}/avatar
create trigger sync_profile_photo_metadata
after insert or update of metadata on storage.objects
for each row execute function private.sync_profile_photo_metadata();

drop policy if exists "Profile photos readable by owner or admin" on storage.objects;
create policy "Profile photos readable by owner or admin"
on storage.objects for select to authenticated
using (
  bucket_id = 'profile-photos'
  and (
    name = (select auth.uid())::text || '/avatar'
    or (select public.is_profile_photo_admin())
  )
);

drop policy if exists "Profile photos insertable by owner or admin" on storage.objects;
create policy "Profile photos insertable by owner or admin"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'profile-photos'
  and name ~ '^[0-9a-fA-F-]{36}/avatar$'
  and coalesce((metadata ->> 'size')::bigint, 0) <= 3145728
  and coalesce(metadata ->> 'mimetype', '') in ('image/jpeg','image/png','image/webp')
  and (
    (select public.is_profile_photo_admin())
    or (
      name = (select auth.uid())::text || '/avatar'
      and exists (
        select 1 from public.user_access ua
        where ua.user_id = (select auth.uid()) and ua.status = 'approved'
      )
      and not exists (
        select 1 from public.profile_photo_metadata m
        where m.user_id = (select auth.uid())
          and m.changed_at > now() - interval '30 days'
          and m.etag is distinct from nullif(trim(both '"' from coalesce(metadata ->> 'eTag','')), '')
      )
    )
  )
);

drop policy if exists "Profile photos replaceable by owner or admin" on storage.objects;
create policy "Profile photos replaceable by owner or admin"
on storage.objects for update to authenticated
using (
  bucket_id = 'profile-photos'
  and (
    name = (select auth.uid())::text || '/avatar'
    or (select public.is_profile_photo_admin())
  )
)
with check (
  bucket_id = 'profile-photos'
  and name ~ '^[0-9a-fA-F-]{36}/avatar$'
  and coalesce((metadata ->> 'size')::bigint, 0) <= 3145728
  and coalesce(metadata ->> 'mimetype', '') in ('image/jpeg','image/png','image/webp')
  and (
    (select public.is_profile_photo_admin())
    or (
      name = (select auth.uid())::text || '/avatar'
      and exists (
        select 1 from public.user_access ua
        where ua.user_id = (select auth.uid()) and ua.status = 'approved'
      )
      and not exists (
        select 1 from public.profile_photo_metadata m
        where m.user_id = (select auth.uid())
          and m.changed_at > now() - interval '30 days'
          and m.etag is distinct from nullif(trim(both '"' from coalesce(metadata ->> 'eTag','')), '')
      )
    )
  )
);

 then
    return new;
  end if;

  v_user_id := split_part(new.name, '/', 1)::uuid;
  v_new_etag := nullif(trim(both '"' from coalesce(new.metadata ->> 'eTag', '')), '');
  v_is_admin := lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'edavid021129@gmail.com';

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 1));

  select m.changed_at, m.etag
    into v_changed_at, v_existing_etag
  from public.profile_photo_metadata m
  where m.user_id = v_user_id
  for update;

  if not v_is_admin
     and v_changed_at is not null
     and v_changed_at > now() - interval '30 days'
     and v_existing_etag is distinct from v_new_etag then
    raise exception 'PROFILE_PHOTO_COOLDOWN'
      using errcode = '42501';
  end if;

  return new;
end;
$;
revoke all on function private.enforce_profile_photo_cooldown() from public, anon, authenticated;

drop trigger if exists enforce_profile_photo_cooldown on storage.objects;
create trigger enforce_profile_photo_cooldown
before insert or update of metadata on storage.objects
for each row execute function private.enforce_profile_photo_cooldown();

drop trigger if exists sync_profile_photo_metadata on storage.objects;
create trigger sync_profile_photo_metadata
after insert or update of metadata on storage.objects
for each row execute function private.sync_profile_photo_metadata();

drop policy if exists "Profile photos readable by owner or admin" on storage.objects;
create policy "Profile photos readable by owner or admin"
on storage.objects for select to authenticated
using (
  bucket_id = 'profile-photos'
  and (
    name = (select auth.uid())::text || '/avatar'
    or (select public.is_profile_photo_admin())
  )
);

drop policy if exists "Profile photos insertable by owner or admin" on storage.objects;
create policy "Profile photos insertable by owner or admin"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'profile-photos'
  and name ~ '^[0-9a-fA-F-]{36}/avatar$'
  and coalesce((metadata ->> 'size')::bigint, 0) <= 3145728
  and coalesce(metadata ->> 'mimetype', '') in ('image/jpeg','image/png','image/webp')
  and (
    (select public.is_profile_photo_admin())
    or (
      name = (select auth.uid())::text || '/avatar'
      and exists (
        select 1 from public.user_access ua
        where ua.user_id = (select auth.uid()) and ua.status = 'approved'
      )
      and not exists (
        select 1 from public.profile_photo_metadata m
        where m.user_id = (select auth.uid())
          and m.changed_at > now() - interval '30 days'
          and m.etag is distinct from nullif(trim(both '"' from coalesce(metadata ->> 'eTag','')), '')
      )
    )
  )
);

drop policy if exists "Profile photos replaceable by owner or admin" on storage.objects;
create policy "Profile photos replaceable by owner or admin"
on storage.objects for update to authenticated
using (
  bucket_id = 'profile-photos'
  and (
    name = (select auth.uid())::text || '/avatar'
    or (select public.is_profile_photo_admin())
  )
)
with check (
  bucket_id = 'profile-photos'
  and name ~ '^[0-9a-fA-F-]{36}/avatar$'
  and coalesce((metadata ->> 'size')::bigint, 0) <= 3145728
  and coalesce(metadata ->> 'mimetype', '') in ('image/jpeg','image/png','image/webp')
  and (
    (select public.is_profile_photo_admin())
    or (
      name = (select auth.uid())::text || '/avatar'
      and exists (
        select 1 from public.user_access ua
        where ua.user_id = (select auth.uid()) and ua.status = 'approved'
      )
      and not exists (
        select 1 from public.profile_photo_metadata m
        where m.user_id = (select auth.uid())
          and m.changed_at > now() - interval '30 days'
          and m.etag is distinct from nullif(trim(both '"' from coalesce(metadata ->> 'eTag','')), '')
      )
    )
  )
);

