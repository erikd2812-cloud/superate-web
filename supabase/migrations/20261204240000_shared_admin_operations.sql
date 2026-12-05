-- Accreditation revocation is historical; it does not erase the original approval.
alter table public.specialty_requests
  add column if not exists revoked_at timestamptz,
  add column if not exists revoked_by uuid,
  add column if not exists revocation_reason text;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.specialty_requests'::regclass and conname='specialty_requests_revoked_by_fkey') then
    alter table public.specialty_requests add constraint specialty_requests_revoked_by_fkey
      foreign key (revoked_by) references auth.users(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.specialty_requests'::regclass and conname='specialty_requests_revocation_state_check') then
    alter table public.specialty_requests add constraint specialty_requests_revocation_state_check
      check (
        (revoked_at is null and revoked_by is null and revocation_reason is null)
        or (status='approved' and revoked_at is not null and revoked_by is not null
            and char_length(trim(coalesce(revocation_reason,''))) between 3 and 500)
      );
  end if;
end $$;

-- Revoked approvals no longer block a new request; pending and active approvals remain unique.
drop index if exists public.specialty_requests_one_active_per_user_specialty;
create unique index specialty_requests_one_active_per_user_specialty
  on public.specialty_requests(user_id,specialty_id)
  where status='pending' or (status='approved' and revoked_at is null);
create index if not exists specialty_requests_revoked_by_idx
  on public.specialty_requests(revoked_by) where revoked_by is not null;

-- Keep the accepted feedback categories and the table constraint aligned.
alter table public.admin_feedback drop constraint if exists admin_feedback_category_check;
alter table public.admin_feedback add constraint admin_feedback_category_check
  check (category = any (array['bug','suggestion','question','other']::text[]));

-- Privileged admin RPCs use SECURITY DEFINER only after validating the caller's session and module permission.
create or replace function public.admin_list_specialty_requests(p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('ACCREDITATIONS','VIEW') then
    raise exception 'No autorizado para consultar solicitudes.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.submitted_at desc),'[]'::jsonb) into v_result
  from (
    select r.id request_id,r.user_id,coalesce(u.username,'') username,
      coalesce(nullif(u.public_name,''),u.username,'') display_name,
      r.specialty_id,s.name specialty_name,coalesce(c.name,'') category_name,
      r.status,r.submitted_at,r.reviewed_at,r.review_note,r.revoked_at,r.revocation_reason
    from public.specialty_requests r
    join public.user_access u on u.user_id=r.user_id
    join public.specialties s on s.id=r.specialty_id
    left join public.specialty_categories c on c.id=s.category_id
    order by r.submitted_at desc,r.id desc
    limit greatest(1,least(coalesce(p_limit,100),500))
  ) x;
  return v_result;
end $$;

create or replace function public.admin_list_device_sessions(p_limit integer default 200)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('SESSIONS','VIEW') then
    raise exception 'No autorizado para consultar sesiones.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.last_seen_at desc),'[]'::jsonb) into v_result
  from (
    select d.session_id,d.user_id,coalesce(u.username,'') username,
      coalesce(nullif(u.public_name,''),u.username,'') display_name,
      d.device_label,d.created_at,d.last_seen_at,d.revoked_at,d.authorization_version
    from public.app_device_sessions d join public.user_access u on u.user_id=d.user_id
    order by d.last_seen_at desc
    limit greatest(1,least(coalesce(p_limit,200),1000))
  ) x;
  return v_result;
end $$;

create or replace function public.admin_list_audit_events(p_limit integer default 200)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('AUDIT','VIEW') then
    raise exception 'No autorizado para consultar auditoría.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_result
  from (
    select a.id,a.actor_user_id,coalesce(actor.username,'') actor_username,
      a.target_user_id,coalesce(target.username,'') target_username,
      a.action,a.before_state,a.after_state,a.note,a.created_at
    from private.admin_audit_log a
    left join public.user_access actor on actor.user_id=a.actor_user_id
    left join public.user_access target on target.user_id=a.target_user_id
    order by a.created_at desc limit greatest(1,least(coalesce(p_limit,200),1000))
  ) x;
  return v_result;
end $$;

create or replace function public.admin_list_feedback(p_limit integer default 200)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('FEEDBACK','VIEW') then
    raise exception 'No autorizado para consultar reportes.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_result
  from (
    select f.id,f.user_id,coalesce(u.username,'') username,f.category,f.subject,f.body,
      f.status,f.admin_note,f.assigned_to,f.created_at,f.updated_at,f.resolved_at
    from public.admin_feedback f join public.user_access u on u.user_id=f.user_id
    order by f.created_at desc limit greatest(1,least(coalesce(p_limit,200),1000))
  ) x;
  return v_result;
end $$;

create or replace function public.admin_update_feedback(
  p_feedback_id uuid,p_status text,p_admin_note text default null
) returns void language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_user uuid; v_before jsonb;
begin
  if v_actor is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('FEEDBACK','MANAGE') then
    raise exception 'No autorizado para actualizar reportes.' using errcode='42501';
  end if;
  if p_status is null or p_status not in ('open','in_progress','resolved','closed') then
    raise exception 'Estado de reporte no válido.' using errcode='22023';
  end if;
  if p_feedback_id is null then raise exception 'Reporte no válido.' using errcode='22023'; end if;
  if char_length(coalesce(p_admin_note,'')) > 1000 then
    raise exception 'La nota administrativa no puede superar 1000 caracteres.' using errcode='22023';
  end if;
  select user_id,to_jsonb(f) into v_user,v_before from public.admin_feedback f
    where id=p_feedback_id for update;
  if not found then raise exception 'Reporte no encontrado.' using errcode='P0002'; end if;
  update public.admin_feedback set status=p_status,admin_note=nullif(trim(coalesce(p_admin_note,'')),'') ,
    assigned_to=case when p_status='in_progress' then v_actor else assigned_to end,
    resolved_at=case when p_status in ('resolved','closed') then coalesce(resolved_at,now()) else null end,
    updated_at=now() where id=p_feedback_id;
  perform private.write_admin_audit_event(v_actor,v_user,'FEEDBACK_'||upper(p_status),v_before,
    jsonb_build_object('feedback_id',p_feedback_id,'status',p_status),left(coalesce(p_admin_note,''),500));
end $$;

create or replace function public.admin_list_badge_resources(p_limit integer default 600)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('RESOURCES','VIEW') then
    raise exception 'No autorizado para consultar recursos.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.specialty_code),'[]'::jsonb) into v_result
  from (
    select m.specialty_code,m.sha256,m.catalog_version,m.updated_at,
      s.name specialty_name
    from public.app_badge_manifest m
    left join public.specialties s on s.code=m.specialty_code
    order by m.specialty_code limit greatest(1,least(coalesce(p_limit,600),1000))
  ) x;
  return v_result;
end $$;

create or replace function public.admin_list_chat_messages(p_limit integer default 200)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('CHAT','VIEW') then
    raise exception 'No autorizado para consultar el chat.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_result
  from (
    select id,author_user_id,author_username,body,is_announcement,pinned_at,created_at,edited_at,deleted_at
    from public.community_messages order by created_at desc
    limit greatest(1,least(coalesce(p_limit,200),500))
  ) x;
  return v_result;
end $$;

create or replace function public.admin_publish_announcement(p_body text)
returns bigint language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_message_id bigint; v_username text;
begin
  if v_actor is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('COMMUNICATIONS','MANAGE')
     or not private.has_app_permission('CHAT','MANAGE') then
    raise exception 'No autorizado para publicar comunicados.' using errcode='42501';
  end if;
  if char_length(trim(coalesce(p_body,''))) not between 1 and 4000 then
    raise exception 'El comunicado debe tener entre 1 y 4000 caracteres.' using errcode='22023';
  end if;
  select username into v_username from public.user_access where user_id=v_actor;
  insert into public.community_messages(author_user_id,author_username,author_is_admin,body,is_announcement)
  values(v_actor,coalesce(v_username,'admin'),true,trim(p_body),true)
  returning id into v_message_id;
  return v_message_id;
end $$;

create or replace function public.submit_app_feedback(p_category text,p_subject text,p_body text)
returns uuid language plpgsql security invoker set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_id uuid;
begin
  if v_user is null or not private.is_session_authorized_for_app() then
    raise exception 'Se requiere una sesión activa y autorizada.' using errcode='42501';
  end if;
  if p_category is null or p_category not in ('bug','suggestion','question','other')
     or char_length(trim(coalesce(p_subject,''))) not between 3 and 120
     or char_length(trim(coalesce(p_body,''))) not between 10 and 3000 then
    raise exception 'Los datos del reporte no cumplen los requisitos.' using errcode='22023';
  end if;
  insert into public.admin_feedback(user_id,category,subject,body)
  values(v_user,p_category,trim(p_subject),trim(p_body)) returning id into v_id;
  return v_id;
end $$;

create or replace function public.admin_list_accreditations(p_limit integer default 200)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('ACCREDITATIONS','VIEW') then
    raise exception 'No autorizado para consultar acreditaciones.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.accredited_at desc),'[]'::jsonb) into v_result
  from (
    select r.id,r.user_id,coalesce(u.username,'') username,
      coalesce(nullif(u.public_name,''),u.username,'') display_name,
      r.specialty_id,s.name specialty_name,coalesce(c.name,'') category_name,
      r.reviewed_at accredited_at,r.revoked_at,r.revocation_reason
    from public.specialty_requests r
    join public.user_access u on u.user_id=r.user_id
    join public.specialties s on s.id=r.specialty_id
    left join public.specialty_categories c on c.id=s.category_id
    where r.status='approved'
    order by r.reviewed_at desc,r.id desc
    limit greatest(1,least(coalesce(p_limit,200),1000))
  ) x;
  return v_result;
end $$;

create or replace function public.admin_revoke_specialty_accreditation(p_request_id bigint,p_reason text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_user uuid; v_specialty text; v_specialty_id bigint; v_before jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('ACCREDITATIONS','MANAGE') then
    raise exception 'No autorizado para retirar acreditaciones.' using errcode='42501';
  end if;
  if char_length(trim(coalesce(p_reason,''))) < 3 or char_length(trim(p_reason)) > 500 then
    raise exception 'El motivo debe tener entre 3 y 500 caracteres.' using errcode='22023';
  end if;
  select r.user_id,s.name,r.specialty_id,to_jsonb(r) into v_user,v_specialty,v_specialty_id,v_before
  from public.specialty_requests r join public.specialties s on s.id=r.specialty_id
  where r.id=p_request_id and r.status='approved' and r.revoked_at is null
  for update of r;
  if v_user is null then return false; end if;
  if exists (
    select 1
    from public.specialty_prerequisites prereq
    join public.specialty_requests dependent
      on dependent.specialty_id=prereq.specialty_id
     and dependent.user_id=v_user
    where prereq.prerequisite_specialty_id=v_specialty_id
      and (
        dependent.status='pending'
        or (dependent.status='approved' and dependent.revoked_at is null)
      )
  ) then
    raise exception 'No se puede retirar esta acreditación: existen especialidades dependientes pendientes o acreditadas. Retira o resuelve primero las dependientes.' using errcode='23514';
  end if;

  update public.specialty_requests
  set revoked_at=now(),revoked_by=auth.uid(),revocation_reason=trim(p_reason)
  where id=p_request_id;
  perform private.write_admin_audit_event(auth.uid(),v_user,'SPECIALTY_ACCREDITATION_REVOKED',v_before,
    jsonb_build_object('request_id',p_request_id,'specialty_name',v_specialty,'revocation_reason',trim(p_reason)),trim(p_reason));
  insert into public.app_notifications(recipient_user_id,notification_type,title,body,target_type,target_id,dedupe_key)
  values(v_user,'specialty_accreditation_revoked','Acreditación retirada',
    left('Tu acreditación de '||v_specialty||' fue retirada. Motivo: '||trim(p_reason),500),
    'specialty_request',p_request_id::text,'specialty-accreditation-revoked:'||p_request_id)
  on conflict(recipient_user_id,dedupe_key) do nothing;
  return true;
end $$;

create or replace function public.admin_get_user_profile_detail(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_user jsonb; v_accreditations jsonb; v_requests jsonb; v_sessions jsonb; v_last_activity timestamptz;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('USERS','VIEW') then
    raise exception 'No autorizado para consultar perfiles.' using errcode='42501';
  end if;
  select to_jsonb(ua) into v_user from public.user_access ua where ua.user_id=p_user_id;
  if v_user is null then raise exception 'No se encontró la cuenta.' using errcode='P0002'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'specialty_id',r.specialty_id,'specialty_name',s.name,
    'category_name',coalesce(c.name,''),'accredited_at',r.reviewed_at,
    'revoked_at',r.revoked_at,'revocation_reason',r.revocation_reason
  ) order by r.reviewed_at desc),'[]'::jsonb)
  into v_accreditations
  from public.specialty_requests r
  join public.specialties s on s.id=r.specialty_id
  left join public.specialty_categories c on c.id=s.category_id
  where r.user_id=p_user_id and r.status='approved';

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'specialty_id',r.specialty_id,'specialty_name',s.name,
    'category_name',coalesce(c.name,''),'status',r.status,'submitted_at',r.submitted_at,
    'review_note',r.review_note,'revoked_at',r.revoked_at,'revocation_reason',r.revocation_reason
  ) order by r.submitted_at desc),'[]'::jsonb)
  into v_requests
  from public.specialty_requests r
  join public.specialties s on s.id=r.specialty_id
  left join public.specialty_categories c on c.id=s.category_id
  where r.user_id=p_user_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'session_id',d.session_id,'device_label',d.device_label,'created_at',d.created_at,
    'last_seen_at',d.last_seen_at,'revoked_at',d.revoked_at
  ) order by d.last_seen_at desc),'[]'::jsonb),max(d.last_seen_at)
  into v_sessions,v_last_activity
  from public.app_device_sessions d where d.user_id=p_user_id;

  return jsonb_build_object('user',v_user,'accreditations',v_accreditations,
    'requests',v_requests,'sessions',v_sessions,'last_activity',v_last_activity);
end $$;

create or replace function public.admin_report_summary()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('REPORTS','VIEW') then
    raise exception 'No autorizado para consultar reportes.' using errcode='42501';
  end if;
  select jsonb_build_object(
    'users_total',(select count(*) from public.user_access),
    'users_approved',(select count(*) from public.user_access where status='approved'),
    'users_pending',(select count(*) from public.user_access where status='pending'),
    'users_suspended',(select count(*) from public.user_access where status='suspended'),
    'users_blocked',(select count(*) from public.user_access where status='blocked'),
    'specialties_total',(select count(*) from public.specialties),
    'requests_pending',(select count(*) from public.specialty_requests where status='pending'),
    'accreditations_active',(select count(*) from public.specialty_requests where status='approved' and revoked_at is null),
    'accreditations_revoked',(select count(*) from public.specialty_requests where status='approved' and revoked_at is not null),
    'chat_messages_total',(select count(*) from public.community_messages),
    'sessions_active',(select count(*) from public.app_device_sessions where revoked_at is null)
  ) into v_result;
  return v_result;
end $$;


-- Keep legacy RPC entry points compatible while applying current authorization and prerequisite rules.
create or replace function public.submit_specialty_request(p_specialty_id bigint)
returns bigint language plpgsql security definer set search_path=''
as $fn$
declare
  v_user_id uuid:=auth.uid();
  v_is_admin boolean:=lower(coalesce(auth.jwt()->>'email',''))='edavid021129@gmail.com';
  v_request_id bigint;
begin
  if v_user_id is null or not private.is_session_authorized_for_app() then
    raise exception 'Debes iniciar sesión con una cuenta autorizada.' using errcode='42501';
  end if;
  if not exists (select 1 from public.user_access ua where ua.user_id=v_user_id and ua.status='approved') then
    raise exception 'Tu cuenta todavía no está aprobada.' using errcode='42501';
  end if;
  if p_specialty_id is null or not exists (select 1 from public.specialties s where s.id=p_specialty_id) then
    raise exception 'La especialidad seleccionada no existe.' using errcode='22023';
  end if;
  if exists (
    select 1 from public.specialty_requests sr
    where sr.user_id=v_user_id and sr.specialty_id=p_specialty_id
      and (sr.status='pending' or (sr.status='approved' and sr.revoked_at is null))
  ) then
    raise exception 'Ya existe una solicitud pendiente o una acreditación activa para esta especialidad.' using errcode='23505';
  end if;
  if exists (
    select 1 from public.specialty_prerequisites required
    where required.specialty_id=p_specialty_id
      and not exists (
        select 1 from public.specialty_requests completed
        where completed.user_id=v_user_id
          and completed.specialty_id=required.prerequisite_specialty_id
          and completed.status='approved' and completed.revoked_at is null
      )
  ) then
    raise exception 'No puedes solicitar esta especialidad: primero debes tener acreditados todos sus requisitos previos.' using errcode='23514';
  end if;
  if v_is_admin then
    insert into public.specialty_requests(user_id,specialty_id,status,reviewed_at,reviewed_by,review_note)
    values(v_user_id,p_specialty_id,'approved',now(),null,'Acreditación automática de la cuenta administradora')
    returning id into v_request_id;
  else
    insert into public.specialty_requests(user_id,specialty_id)
    values(v_user_id,p_specialty_id) returning id into v_request_id;
  end if;
  return v_request_id;
end;
$fn$;

create or replace function public.review_specialty_request(
  p_request_id bigint,p_status text,p_review_note text default null
) returns bigint language plpgsql security definer set search_path=''
as $fn$
declare
  v_admin_id uuid:=auth.uid();
  v_user_id uuid;
  v_specialty_id bigint;
  v_request_id bigint;
begin
  if v_admin_id is null or not private.is_session_authorized_for_app()
     or not private.has_app_permission('ACCREDITATIONS','MANAGE') then
    raise exception 'No autorizado para revisar solicitudes.' using errcode='42501';
  end if;
  if p_request_id is null or p_request_id<=0 or p_status is null
     or p_status not in ('approved','rejected') then
    raise exception 'Datos de revisión no válidos.' using errcode='22023';
  end if;
  select user_id,specialty_id into v_user_id,v_specialty_id
  from public.specialty_requests where id=p_request_id and status='pending' for update;
  if not found then raise exception 'La solicitud no existe o ya fue revisada.' using errcode='P0002'; end if;

  if p_status='approved' and exists (
    select 1 from public.specialty_prerequisites required
    where required.specialty_id=v_specialty_id
      and not exists (
        select 1 from public.specialty_requests completed
        where completed.user_id=v_user_id
          and completed.specialty_id=required.prerequisite_specialty_id
          and completed.status='approved' and completed.revoked_at is null
      )
  ) then
    raise exception 'No se puede aprobar: faltan requisitos previos acreditados y vigentes.' using errcode='23514';
  end if;

  update public.specialty_requests
  set status=p_status,reviewed_at=now(),reviewed_by=v_admin_id,
      review_note=nullif(left(trim(coalesce(p_review_note,'')),1000),'')
  where id=p_request_id and status='pending'
  returning id into v_request_id;
  if v_request_id is null then raise exception 'La solicitud no existe o ya fue revisada.' using errcode='P0002'; end if;
  return v_request_id;
end;
$fn$;

revoke all on function public.submit_specialty_request(bigint) from public,anon;
revoke all on function public.review_specialty_request(bigint,text,text) from public,anon;
grant execute on function public.submit_specialty_request(bigint) to authenticated;
grant execute on function public.review_specialty_request(bigint,text,text) to authenticated;

revoke all on function public.submit_app_feedback(text,text,text) from public,anon;
revoke all on function public.admin_list_specialty_requests(integer) from public,anon;
revoke all on function public.admin_list_accreditations(integer) from public,anon;
revoke all on function public.admin_revoke_specialty_accreditation(bigint,text) from public,anon;
revoke all on function public.admin_list_device_sessions(integer) from public,anon;
revoke all on function public.admin_list_audit_events(integer) from public,anon;
revoke all on function public.admin_report_summary() from public,anon;
revoke all on function public.admin_list_feedback(integer) from public,anon;
revoke all on function public.admin_update_feedback(uuid,text,text) from public,anon;
revoke all on function public.admin_list_badge_resources(integer) from public,anon;
revoke all on function public.admin_list_chat_messages(integer) from public,anon;
revoke all on function public.admin_publish_announcement(text) from public,anon;
revoke all on function public.admin_get_user_profile_detail(uuid) from public,anon;

grant execute on function public.submit_app_feedback(text,text,text) to authenticated;
grant execute on function public.admin_list_specialty_requests(integer) to authenticated;
grant execute on function public.admin_list_accreditations(integer) to authenticated;
grant execute on function public.admin_revoke_specialty_accreditation(bigint,text) to authenticated;
grant execute on function public.admin_list_device_sessions(integer) to authenticated;
grant execute on function public.admin_list_audit_events(integer) to authenticated;
grant execute on function public.admin_report_summary() to authenticated;
grant execute on function public.admin_list_feedback(integer) to authenticated;
grant execute on function public.admin_update_feedback(uuid,text,text) to authenticated;
grant execute on function public.admin_list_badge_resources(integer) to authenticated;
grant execute on function public.admin_list_chat_messages(integer) to authenticated;
grant execute on function public.admin_publish_announcement(text) to authenticated;
grant execute on function public.admin_get_user_profile_detail(uuid) to authenticated;
