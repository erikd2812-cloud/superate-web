-- Keep privileged cross-user reads in the non-exposed private schema.
create or replace function private.admin_list_audit_events(p_limit integer default 200)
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

create or replace function private.admin_report_summary()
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

create or replace function private.admin_get_user_profile_detail(p_user_id uuid)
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

create or replace function public.admin_list_audit_events(p_limit integer default 200)
returns jsonb language sql security invoker set search_path=''
as $function$ select private.admin_list_audit_events($1) $function$;

create or replace function public.admin_report_summary()
returns jsonb language sql security invoker set search_path=''
as $function$ select private.admin_report_summary() $function$;

create or replace function public.admin_get_user_profile_detail(p_user_id uuid)
returns jsonb language sql security invoker set search_path=''
as $function$ select private.admin_get_user_profile_detail($1) $function$;

grant usage on schema private to authenticated;
revoke all on function private.admin_list_audit_events(integer) from public,anon;
revoke all on function private.admin_report_summary() from public,anon;
revoke all on function private.admin_get_user_profile_detail(uuid) from public,anon;
grant execute on function private.admin_list_audit_events(integer) to authenticated;
grant execute on function private.admin_report_summary() to authenticated;
grant execute on function private.admin_get_user_profile_detail(uuid) to authenticated;

revoke all on function public.admin_list_audit_events(integer) from public,anon;
revoke all on function public.admin_report_summary() from public,anon;
revoke all on function public.admin_get_user_profile_detail(uuid) from public,anon;
grant execute on function public.admin_list_audit_events(integer) to authenticated;
grant execute on function public.admin_report_summary() to authenticated;
grant execute on function public.admin_get_user_profile_detail(uuid) to authenticated;
