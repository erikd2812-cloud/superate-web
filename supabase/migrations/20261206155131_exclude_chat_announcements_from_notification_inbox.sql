create or replace function public.list_my_notifications(
  p_limit integer default 30,
  p_before timestamp with time zone default null
)
returns table(
  notification_id uuid,
  notification_type text,
  title text,
  body text,
  target_type text,
  target_id text,
  created_at timestamp with time zone,
  read_at timestamp with time zone
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit,30), 100));
begin
  if v_user_id is null
     or not private.is_session_authorized_for_app()
     or not exists (
       select 1 from public.user_access ua
       where ua.user_id = v_user_id and ua.status = 'approved'
     ) then
    raise exception 'No autorizado para consultar notificaciones.' using errcode = '42501';
  end if;

  return query
  select n.id, n.notification_type, n.title, n.body, n.target_type, n.target_id, n.created_at, n.read_at
  from public.app_notifications n
  where n.recipient_user_id = v_user_id
    and n.notification_type <> 'chat_announcement'
    and (p_before is null or n.created_at < p_before)
  order by n.created_at desc, n.id desc
  limit v_limit;
end;
$function$;

create or replace function public.count_my_unread_notifications()
returns integer
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
begin
  if v_user_id is null
     or not private.is_session_authorized_for_app()
     or not exists (
       select 1 from public.user_access ua
       where ua.user_id = v_user_id and ua.status = 'approved'
     ) then
    raise exception 'No autorizado para consultar notificaciones.' using errcode = '42501';
  end if;

  select count(*)::integer into v_count
  from public.app_notifications n
  where n.recipient_user_id = v_user_id
    and n.read_at is null
    and n.notification_type <> 'chat_announcement';
  return coalesce(v_count,0);
end;
$function$;
