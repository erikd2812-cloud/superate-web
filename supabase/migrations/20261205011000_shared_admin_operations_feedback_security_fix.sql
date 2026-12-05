-- The feedback table intentionally has RLS enabled without direct row policies.
-- This authenticated RPC must therefore run as its owner after validating the caller.
create or replace function public.submit_app_feedback(
  p_category text,p_subject text,p_body text
) returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user uuid:=auth.uid();
  v_id uuid;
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
  values(v_user,p_category,trim(p_subject),trim(p_body))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.submit_app_feedback(text,text,text) from public,anon;
grant execute on function public.submit_app_feedback(text,text,text) to authenticated;
