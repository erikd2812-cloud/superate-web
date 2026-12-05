create table if not exists public.profile_photo_assets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  object_key text not null,
  etag text,
  changed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint profile_photo_assets_object_key_check
    check (object_key ~ ('^' || user_id::text || '/[0-9a-fA-F-]{36}\.(jpg|png|webp)$'))
);

alter table public.profile_photo_assets enable row level security;
revoke all on public.profile_photo_assets from anon, authenticated;
grant select on public.profile_photo_assets to authenticated;

create policy "Users and admin can read current profile photo assets"
on public.profile_photo_assets for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_profile_photo_admin()));

create or replace function private.handle_profile_photo_asset_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_user_id uuid;
  v_existing_etag text;
  v_new_etag text;
  v_changed_at timestamptz;
  v_is_admin boolean;
begin
  if new.bucket_id <> 'profile-photos'
     or new.name !~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(jpg|png|webp)$' then
    return new;
  end if;

  v_user_id := split_part(new.name, '/', 1)::uuid;
  v_new_etag := nullif(trim(both '"' from coalesce(new.metadata ->> 'eTag', '')), '');
  v_is_admin := lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'edavid021129@gmail.com';

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 1));

  select m.changed_at, m.etag
    into v_changed_at, v_existing_etag
  from public.profile_photo_assets m
  where m.user_id = v_user_id
  for update;

  if not v_is_admin
     and v_changed_at is not null
     and v_changed_at > now() - interval '30 days'
     and v_existing_etag is distinct from v_new_etag then
    raise exception 'PROFILE_PHOTO_COOLDOWN'
      using errcode = '42501';
  end if;

  insert into public.profile_photo_assets (user_id, object_key, etag, changed_at, updated_at)
  values (v_user_id, new.name, v_new_etag, case when v_is_admin then null else now() end, now())
  on conflict (user_id) do update
  set object_key = excluded.object_key,
      etag = excluded.etag,
      changed_at = case
        when v_is_admin then profile_photo_assets.changed_at
        when profile_photo_assets.etag is distinct from excluded.etag then now()
        else profile_photo_assets.changed_at
      end,
      updated_at = now();

  return new;
end;
$fn$;
revoke all on function private.handle_profile_photo_asset_change() from public, anon, authenticated;

create trigger handle_profile_photo_asset_change
before insert or update of metadata on storage.objects
for each row execute function private.handle_profile_photo_asset_change();

create policy "Profile photo assets readable by owner or admin"
on storage.objects for select to authenticated
using (
  bucket_id = 'profile-photos'
  and exists (
    select 1
    from public.profile_photo_assets m
    where m.object_key = storage.objects.name
      and (m.user_id = (select auth.uid()) or (select public.is_profile_photo_admin()))
  )
);

create policy "Profile photo assets insertable by owner or admin"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'profile-photos'
  and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(jpg|png|webp)$'
  and coalesce((metadata ->> 'size')::bigint, 0) <= 3145728
  and (
    (metadata ->> 'mimetype' = 'image/jpeg' and name ~ '\.jpg$')
    or (metadata ->> 'mimetype' = 'image/png' and name ~ '\.png$')
    or (metadata ->> 'mimetype' = 'image/webp' and name ~ '\.webp$')
  )
  and (
    (select public.is_profile_photo_admin())
    or (
      split_part(name, '/', 1) = (select auth.uid())::text
      and exists (
        select 1 from public.user_access ua
        where ua.user_id = (select auth.uid()) and ua.status = 'approved'
      )
      and not exists (
        select 1 from public.profile_photo_assets m
        where m.user_id = (select auth.uid())
          and m.changed_at > now() - interval '30 days'
          and m.etag is distinct from nullif(trim(both '"' from coalesce(metadata ->> 'eTag','')), '')
      )
    )
  )
);

create policy "Profile photo owners can delete superseded assets"
on storage.objects for delete to authenticated
using (
  bucket_id = 'profile-photos'
  and (
    split_part(name, '/', 1) = (select auth.uid())::text
    or (select public.is_profile_photo_admin())
  )
  and not exists (
    select 1 from public.profile_photo_assets m
    where m.object_key = storage.objects.name
  )
);
