-- Shared authorization, device sessions and administrative permission primitives.

create unique index if not exists user_access_single_primary_admin_idx
  on public.user_access(admin_role)
  where admin_role = 'PRIMARY_ADMIN';

create or replace function private.is_session_authorized_for_app()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_auth_session_id uuid := nullif(auth.jwt() ->> 'session_id','')::uuid;
begin
  if v_user_id is null or v_auth_session_id is null then return false; end if;
  if exists (select 1 from private.revoked_app_auth_sessions r where r.auth_session_id=v_auth_session_id) then
    return false;
  end if;

  if exists (select 1 from public.app_device_sessions ds where ds.auth_session_id=v_auth_session_id) then
    return exists (
      select 1
      from public.app_device_sessions ds
      join public.user_access ua on ua.user_id=ds.user_id
      where ds.user_id=v_user_id
        and ds.auth_session_id=v_auth_session_id
        and ds.revoked_at is null
        and ds.authorization_version=ua.authorization_version
        and ua.status='approved'
    );
  end if;

  return exists (
    select 1 from public.user_access ua
    where ua.user_id=v_user_id and ua.status='approved'
  );
end;
$function$;

create or replace function private.has_active_device_session()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.app_device_sessions ds
    join public.user_access ua on ua.user_id=ds.user_id
    where ds.user_id=auth.uid()
      and ds.auth_session_id=nullif(auth.jwt() ->> 'session_id','')::uuid
      and ds.revoked_at is null
      and ds.authorization_version=ua.authorization_version
      and ua.status='approved'
      and not exists (
        select 1 from private.revoked_app_auth_sessions r
        where r.auth_session_id=ds.auth_session_id
      )
  );
$function$;

create or replace function private.has_readable_device_session()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.app_device_sessions ds
    join public.user_access ua on ua.user_id=ds.user_id
    where ds.user_id=auth.uid()
      and ds.auth_session_id=nullif(auth.jwt() ->> 'session_id','')::uuid
      and ds.revoked_at is null
      and ds.authorization_version=ua.authorization_version
      and ua.status in ('approved','suspended')
      and not exists (
        select 1 from private.revoked_app_auth_sessions r
        where r.auth_session_id=ds.auth_session_id
      )
  );
$function$;

create or replace function private.is_primary_admin()
returns boolean language sql stable security definer set search_path=''
as $function$
  select auth.uid() is not null
    and lower(coalesce(auth.jwt() ->> 'email',''))='edavid021129@gmail.com'
    and exists(select 1 from public.user_access ua
      where ua.user_id=auth.uid() and ua.status='approved'
        and ua.admin_role='PRIMARY_ADMIN'
        and lower(coalesce(ua.email,''))='edavid021129@gmail.com');
$function$;

create or replace function private.has_app_permission(p_area text, p_level text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_base text := 'NONE';
  v_override_mode text;
  v_maximum text;
  v_required integer;
  v_actual integer;
begin
  if v_user_id is null or not private.is_session_authorized_for_app() then return false; end if;
  if p_area is null or p_level is null
     or p_area not in ('USERS','REGISTRATIONS','SPECIALTIES','ACCREDITATIONS','CHAT','COMMUNICATIONS','NOTIFICATIONS','SESSIONS','REPORTS','RESOURCES','AUDIT','FEEDBACK')
     or p_level not in ('VIEW','MANAGE','ADMINISTER') then return false; end if;

  select ua.admin_role into v_role
  from public.user_access ua
  where ua.user_id=v_user_id and ua.status='approved';
  if v_role is null then return false; end if;

  if v_role='PRIMARY_ADMIN' then
    return lower(coalesce(auth.jwt() ->> 'email',''))='edavid021129@gmail.com'
      and exists(select 1 from public.user_access ua
        where ua.user_id=v_user_id and ua.admin_role='PRIMARY_ADMIN'
          and lower(coalesce(ua.email,''))='edavid021129@gmail.com');
  end if;

  select coalesce(max(level_rank),0) into v_actual
  from (
    select case arp.permission_level when 'VIEW' then 1 when 'MANAGE' then 2 when 'ADMINISTER' then 3 else 0 end level_rank
    from public.admin_role_permissions arp where arp.role=v_role and arp.area=p_area
    union all
    select case gpa.permission_level when 'VIEW' then 1 when 'MANAGE' then 2 when 'ADMINISTER' then 3 else 0 end
    from private.admin_user_permission_groups ug
    join private.admin_permission_group_areas gpa on gpa.group_id=ug.group_id
    where ug.user_id=v_user_id and gpa.area=p_area
  ) grants;

  select o.mode,o.maximum_level into v_override_mode,v_maximum
  from public.admin_permission_overrides o
  where o.user_id=v_user_id and o.area=p_area;

  if v_override_mode='DENY' then return false; end if;
  if v_override_mode='LIMIT' then
    v_actual := least(v_actual, case v_maximum when 'VIEW' then 1 when 'MANAGE' then 2 when 'ADMINISTER' then 3 else 0 end);
  end if;

  v_required := case p_level when 'VIEW' then 1 when 'MANAGE' then 2 else 3 end;
  return v_actual >= v_required;
end;
$function$;

create or replace function public.get_my_admin_permission_level(p_area text)
returns integer language plpgsql stable security invoker set search_path=''
as $function$
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() then return 0; end if;
  if private.has_app_permission(p_area,'ADMINISTER') then return 3; end if;
  if private.has_app_permission(p_area,'MANAGE') then return 2; end if;
  if private.has_app_permission(p_area,'VIEW') then return 1; end if;
  return 0;
end;
$function$;

create or replace function private.write_admin_audit_event(
  p_actor_user_id uuid,
  p_target_user_id uuid,
  p_action text,
  p_before_state jsonb default '{}'::jsonb,
  p_after_state jsonb default '{}'::jsonb,
  p_note text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare v_id bigint;
begin
  insert into private.admin_audit_log(actor_user_id,target_user_id,action,before_state,after_state,note)
  values(p_actor_user_id,p_target_user_id,p_action,coalesce(p_before_state,'{}'::jsonb),coalesce(p_after_state,'{}'::jsonb),nullif(left(trim(coalesce(p_note,'')),1000),''))
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.has_app_permission(p_area text, p_level text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select private.has_app_permission($1,$2);
$function$;

create or replace function public.register_device_session(
  p_session_id uuid,
  p_device_id uuid,
  p_device_label text default 'Android',
  p_disconnect_session_id uuid default null
)
returns table(session_id uuid, authorization_version bigint)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_auth_session_id uuid := nullif(auth.jwt() ->> 'session_id','')::uuid;
  v_disconnected_auth_session_id uuid;
  v_version bigint;
begin
  if v_user_id is null or v_auth_session_id is null then raise exception 'Debes iniciar sesión.' using errcode='42501'; end if;
  select ua.authorization_version into v_version
  from public.user_access ua
  where ua.user_id=v_user_id and ua.status='approved'
  for update;
  if v_version is null then raise exception 'La cuenta no está autorizada.' using errcode='42501'; end if;
  if exists(select 1 from private.revoked_app_auth_sessions r where r.auth_session_id=v_auth_session_id) then
    raise exception 'La sesión de autenticación fue revocada.' using errcode='42501';
  end if;
  if p_session_id is null or p_device_id is null then raise exception 'Identificador de dispositivo no válido.' using errcode='22023'; end if;

  if p_disconnect_session_id is not null and p_disconnect_session_id<>p_session_id then
    update public.app_device_sessions ds
    set revoked_at=now()
    where ds.session_id=p_disconnect_session_id
      and ds.user_id=v_user_id
      and ds.revoked_at is null
    returning ds.auth_session_id into v_disconnected_auth_session_id;

    if v_disconnected_auth_session_id is not null then
      insert into private.revoked_app_auth_sessions(auth_session_id,user_id,reason)
      values(v_disconnected_auth_session_id,v_user_id,'DEVICE_SESSION_REPLACED')
      on conflict(auth_session_id) do nothing;
      delete from public.app_push_tokens
      where app_device_session_id=p_disconnect_session_id;
    end if;
  end if;

  insert into public.app_device_sessions(session_id,user_id,device_id,auth_session_id,device_label,authorization_version)
  values(p_session_id,v_user_id,p_device_id,left(coalesce(nullif(trim(p_device_label),''),'Android'),80),v_auth_session_id,v_version)
  on conflict(session_id) do update set
    user_id=excluded.user_id,device_id=excluded.device_id,auth_session_id=excluded.auth_session_id,
    device_label=excluded.device_label,last_seen_at=now(),revoked_at=null,
    authorization_version=excluded.authorization_version
  where public.app_device_sessions.user_id=excluded.user_id;

  if not found then
    raise exception 'El identificador de sesión ya está en uso.' using errcode='23505';
  end if;

  return query select p_session_id,v_version;
end;
$function$;

create or replace function public.list_device_sessions()
returns table(session_id uuid,device_id uuid,device_label text,created_at timestamptz,last_seen_at timestamptz,revoked_at timestamptz,authorization_version bigint)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.has_readable_device_session() then
    raise exception 'No autorizado para consultar dispositivos.' using errcode='42501';
  end if;
  return query
  select ds.session_id,ds.device_id,ds.device_label,ds.created_at,ds.last_seen_at,ds.revoked_at,ds.authorization_version
  from public.app_device_sessions ds
  where ds.user_id=auth.uid()
  order by ds.last_seen_at desc;
end;
$function$;

create or replace function public.touch_device_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_auth_session_id uuid := nullif(auth.jwt() ->> 'session_id','')::uuid;
begin
  if auth.uid() is null or v_auth_session_id is null then return false; end if;
  update public.app_device_sessions ds
  set last_seen_at=now()
  from public.user_access ua
  where ds.session_id=p_session_id
    and ds.user_id=auth.uid()
    and ds.auth_session_id=v_auth_session_id
    and ds.revoked_at is null
    and ds.authorization_version=ua.authorization_version
    and ua.user_id=ds.user_id
    and ua.status='approved'
    and not exists(select 1 from private.revoked_app_auth_sessions r where r.auth_session_id=ds.auth_session_id);
  return found;
end;
$function$;

create or replace function public.revoke_device_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_auth_session_id uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión.' using errcode='42501'; end if;
  update public.app_device_sessions ds
  set revoked_at=now()
  where ds.session_id=p_session_id and ds.user_id=auth.uid() and ds.revoked_at is null
  returning ds.auth_session_id into v_auth_session_id;
  if v_auth_session_id is null then return false; end if;
  insert into private.revoked_app_auth_sessions(auth_session_id,user_id,reason)
  values(v_auth_session_id,auth.uid(),'USER_REVOKED_DEVICE_SESSION')
  on conflict(auth_session_id) do nothing;
  delete from public.app_push_tokens where app_device_session_id=p_session_id;
  return true;
end;
$function$;

create or replace function public.refresh_expired_own_suspension()
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_before jsonb; v_after jsonb;
begin
  if auth.uid() is null then return false; end if;
  select jsonb_build_object('status',ua.status,'suspended_until',ua.suspended_until,'authorization_version',ua.authorization_version)
  into v_before
  from public.user_access ua
  where ua.user_id=auth.uid() and ua.status='suspended' and ua.suspended_until is not null and ua.suspended_until<=now()
  for update;
  if not found then return false; end if;
  update public.user_access
  set status='approved',suspended_until=null,status_reason=null,
      authorization_version=authorization_version+1,updated_at=now()
  where user_id=auth.uid();
  select jsonb_build_object('status',ua.status,'authorization_version',ua.authorization_version)
  into v_after from public.user_access ua where ua.user_id=auth.uid();
  perform private.write_admin_audit_event(null,auth.uid(),'ACCOUNT_SUSPENSION_EXPIRED',v_before,v_after,null);
  return true;
end;
$function$;

create or replace function public.admin_revoke_device_session(p_session_id uuid,p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_target uuid; v_auth_session_id uuid;
begin
  if auth.uid() is null or not private.has_app_permission('SESSIONS','MANAGE') then
    raise exception 'No autorizado para revocar dispositivos.' using errcode='42501';
  end if;
  update public.app_device_sessions ds
  set revoked_at=now()
  where ds.session_id=p_session_id and ds.revoked_at is null
  returning ds.user_id,ds.auth_session_id into v_target,v_auth_session_id;
  if v_target is null then return false; end if;
  insert into private.revoked_app_auth_sessions(auth_session_id,user_id,reason)
  values(v_auth_session_id,v_target,left(trim(coalesce(p_reason,'ADMIN_REVOKED')),500))
  on conflict(auth_session_id) do nothing;
  delete from public.app_push_tokens where app_device_session_id=p_session_id;
  perform private.write_admin_audit_event(auth.uid(),v_target,'DEVICE_SESSION_REVOKED','{}'::jsonb,
    jsonb_build_object('session_id',p_session_id),p_reason);
  return true;
end;
$function$;

create or replace function public.assign_admin_role(p_user_id uuid,p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare v_before jsonb; v_after jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() or not private.is_primary_admin() then
    raise exception 'No autorizado para asignar roles.' using errcode='42501';
  end if;
  if p_user_id is null or p_user_id=auth.uid() or p_role is null
     or p_role not in ('USER','VIEWER','MODERATOR','COMMUNICATIONS','SPECIALTY_MANAGER','OPERATIONS_ADMIN') then
    raise exception 'Rol o usuario no válido.' using errcode='22023';
  end if;
  select jsonb_build_object('admin_role',admin_role) into v_before
  from public.user_access where user_id=p_user_id and status='approved' for update;
  if not found then raise exception 'No se encontró la cuenta.'; end if;
  update public.user_access set admin_role=p_role,authorization_version=authorization_version+1,updated_at=now()
  where user_id=p_user_id;
  select jsonb_build_object('admin_role',admin_role) into v_after from public.user_access where user_id=p_user_id;
  perform private.write_admin_audit_event(auth.uid(),p_user_id,'ADMIN_ROLE_CHANGED',v_before,v_after,null);
end;
$function$;

create or replace function public.set_admin_permission_override(p_user_id uuid,p_area text,p_mode text,p_maximum_level text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() or not private.is_primary_admin() then
    raise exception 'No autorizado para modificar permisos.' using errcode='42501';
  end if;
  if p_area is null or p_mode is null or p_maximum_level is null
     or p_area not in ('USERS','REGISTRATIONS','SPECIALTIES','ACCREDITATIONS','CHAT','COMMUNICATIONS','NOTIFICATIONS','SESSIONS','REPORTS','RESOURCES','AUDIT','FEEDBACK')
     or p_mode not in ('DENY','LIMIT')
     or p_maximum_level not in ('NONE','VIEW','MANAGE','ADMINISTER')
     or (p_mode='DENY' and p_maximum_level<>'NONE') then
    raise exception 'Override no válido.' using errcode='22023';
  end if;
  insert into public.admin_permission_overrides(user_id,area,mode,maximum_level,updated_by,updated_at)
  values(p_user_id,p_area,p_mode,p_maximum_level,auth.uid(),now())
  on conflict(user_id,area) do update set mode=excluded.mode,maximum_level=excluded.maximum_level,updated_by=auth.uid(),updated_at=now();
  update public.user_access set authorization_version=authorization_version+1,updated_at=now() where user_id=p_user_id;
  perform private.write_admin_audit_event(auth.uid(),p_user_id,'ADMIN_PERMISSION_OVERRIDE_SET','{}'::jsonb,
    jsonb_build_object('area',p_area,'mode',p_mode,'maximum_level',p_maximum_level),null);
end;
$function$;

create or replace function public.clear_admin_permission_override(p_user_id uuid,p_area text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() or not private.is_primary_admin() then
    raise exception 'No autorizado para modificar permisos.' using errcode='42501';
  end if;
  delete from public.admin_permission_overrides where user_id=p_user_id and area=p_area;
  if found then
    update public.user_access set authorization_version=authorization_version+1,updated_at=now() where user_id=p_user_id;
    perform private.write_admin_audit_event(auth.uid(),p_user_id,'ADMIN_PERMISSION_OVERRIDE_CLEARED','{}'::jsonb,jsonb_build_object('area',p_area),null);
  end if;
  return found;
end;
$function$;

create or replace function public.list_admin_permission_groups()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() or not private.is_primary_admin() then
    raise exception 'No autorizado para consultar grupos.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',g.id,'group_key',g.group_key,'display_name',g.display_name,'description',g.description,
    'areas',(select coalesce(jsonb_agg(jsonb_build_object('area',a.area,'permission_level',a.permission_level) order by a.area),'[]'::jsonb)
      from private.admin_permission_group_areas a where a.group_id=g.id)
  ) order by g.display_name),'[]'::jsonb)
  into v_result from private.admin_permission_groups g;
  return v_result;
end;
$function$;

create or replace function public.assign_admin_permission_group(p_user_id uuid,p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.is_session_authorized_for_app() or not private.is_primary_admin() then
    raise exception 'No autorizado para asignar grupos.' using errcode='42501';
  end if;
  if not exists(select 1 from public.user_access where user_id=p_user_id and status='approved')
     or not exists(select 1 from private.admin_permission_groups where id=p_group_id) then
    raise exception 'Usuario o grupo no válido.' using errcode='22023';
  end if;
  insert into private.admin_user_permission_groups(user_id,group_id,assigned_by)
  values(p_user_id,p_group_id,auth.uid())
  on conflict(user_id) do update set group_id=excluded.group_id,assigned_by=auth.uid(),assigned_at=now();
  update public.user_access set authorization_version=authorization_version+1,updated_at=now() where user_id=p_user_id;
  perform private.write_admin_audit_event(auth.uid(),p_user_id,'ADMIN_PERMISSION_GROUP_ASSIGNED','{}'::jsonb,jsonb_build_object('group_id',p_group_id),null);
end;
$function$;

-- Registration managers may read pending access rows to review account requests.
drop policy if exists "Users and admin can read access records" on public.user_access;
drop policy if exists user_access_select_admin_roles on public.user_access;
create policy user_access_select_admin_roles on public.user_access
  for select to authenticated
  using (user_id=auth.uid() or private.has_app_permission('USERS','VIEW') or private.has_app_permission('REGISTRATIONS','MANAGE'));

drop policy if exists "Users and admin can read specialty requests" on public.specialty_requests;
drop policy if exists specialty_requests_select_admin_roles on public.specialty_requests;
create policy specialty_requests_select_admin_roles on public.specialty_requests
  for select to authenticated
  using (user_id=auth.uid() or private.has_app_permission('ACCREDITATIONS','VIEW'));

drop policy if exists "Users and admin can read current profile photo assets" on public.profile_photo_assets;
drop policy if exists profile_photo_assets_select_approved on public.profile_photo_assets;
create policy profile_photo_assets_select_approved on public.profile_photo_assets
  for select to authenticated
  using (
    user_id=auth.uid()
    or private.has_app_permission('USERS','VIEW')
    or exists(select 1 from public.user_access ua where ua.user_id=auth.uid() and ua.status='approved')
  );


-- Remove PostgreSQL's default PUBLIC execution from privileged RPCs.
revoke all on function public.register_device_session(uuid,uuid,text,uuid) from public,anon;
revoke all on function public.list_device_sessions() from public,anon;
revoke all on function public.touch_device_session(uuid) from public,anon;
revoke all on function public.revoke_device_session(uuid) from public,anon;
revoke all on function public.refresh_expired_own_suspension() from public,anon;
revoke all on function public.admin_revoke_device_session(uuid,text) from public,anon;
revoke all on function public.assign_admin_role(uuid,text) from public,anon;
revoke all on function public.set_admin_permission_override(uuid,text,text,text) from public,anon;
revoke all on function public.clear_admin_permission_override(uuid,text) from public,anon;
revoke all on function public.list_admin_permission_groups() from public,anon;
revoke all on function public.assign_admin_permission_group(uuid,uuid) from public,anon;

revoke all on function private.is_session_authorized_for_app() from public,anon,authenticated;
revoke all on function private.has_active_device_session() from public,anon,authenticated;
revoke all on function private.has_readable_device_session() from public,anon,authenticated;
revoke all on function private.has_app_permission(text,text) from public,anon,authenticated;
revoke all on function private.is_primary_admin() from public,anon,authenticated;
revoke all on function private.write_admin_audit_event(uuid,uuid,text,jsonb,jsonb,text) from public,anon,authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_session_authorized_for_app() to authenticated;
grant execute on function private.has_active_device_session() to authenticated;
grant execute on function private.has_readable_device_session() to authenticated;
grant execute on function private.has_app_permission(text,text) to authenticated;
grant execute on function private.is_primary_admin() to authenticated;
-- Audit writes are internal-only; callers must reach them through authorized SECURITY DEFINER workflows.
revoke all on function private.write_admin_audit_event(uuid,uuid,text,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.has_app_permission(text,text) to authenticated;
grant execute on function public.get_my_admin_permission_level(text) to authenticated;
grant execute on function public.register_device_session(uuid,uuid,text,uuid) to authenticated;
grant execute on function public.list_device_sessions() to authenticated;
grant execute on function public.touch_device_session(uuid) to authenticated;
grant execute on function public.revoke_device_session(uuid) to authenticated;
grant execute on function public.refresh_expired_own_suspension() to authenticated;
grant execute on function public.admin_revoke_device_session(uuid,text) to authenticated;
grant execute on function public.assign_admin_role(uuid,text) to authenticated;
grant execute on function public.set_admin_permission_override(uuid,text,text,text) to authenticated;
grant execute on function public.clear_admin_permission_override(uuid,text) to authenticated;
grant execute on function public.list_admin_permission_groups() to authenticated;
grant execute on function public.assign_admin_permission_group(uuid,uuid) to authenticated;


-- Service-role-only persistent rate limiting for native recovery and offline leases.
create or replace function public.consume_auth_rate_limit(
  p_scope text,
  p_key_hash text,
  p_max_attempts integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_allowed boolean;
  v_now timestamptz := clock_timestamp();
  v_rate_key text;
begin
  if p_scope not in ('username-login-ip','username-login-user','username-recovery-ip','username-recovery-identifier')
     or p_key_hash !~ '^[a-f0-9]{64}$'
     or p_max_attempts < 1 or p_max_attempts > 100
     or p_window_seconds < 1 or p_window_seconds > 3600 then
    raise exception 'Invalid rate-limit parameters.' using errcode='22023';
  end if;

  v_rate_key := p_scope || ':' || p_key_hash;
  insert into private.auth_rate_limits as current_limit
    (rate_key,window_started_at,attempts,updated_at)
  values (v_rate_key,v_now,1,v_now)
  on conflict (rate_key) do update
    set window_started_at = case
          when current_limit.window_started_at <= v_now - make_interval(secs => p_window_seconds) then v_now
          else current_limit.window_started_at end,
        attempts = case
          when current_limit.window_started_at <= v_now - make_interval(secs => p_window_seconds) then 1
          else current_limit.attempts + 1 end,
        updated_at = v_now
  returning attempts <= p_max_attempts into v_allowed;

  delete from private.auth_rate_limits where updated_at < v_now - interval '2 days';
  return v_allowed;
end;
$function$;

revoke all on function public.consume_auth_rate_limit(text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.consume_auth_rate_limit(text,text,integer,integer) to service_role;
