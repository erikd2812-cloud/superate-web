-- Enforce account approval and every prerequisite inside the privileged RPC.
-- This closes the direct-RPC path; UI checks alone are not an authorization boundary.
create or replace function public.submit_specialty_request(p_specialty_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_is_admin boolean := lower(coalesce(auth.jwt() ->> 'email', '')) = 'edavid021129@gmail.com';
  v_request_id bigint;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión para continuar.' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.user_access ua
    where ua.user_id = v_user_id
      and ua.status = 'approved'
  ) then
    raise exception 'Tu cuenta todavía no está aprobada.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.specialties s where s.id = p_specialty_id
  ) then
    raise exception 'La especialidad seleccionada no existe.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.specialty_requests sr
    where sr.user_id = v_user_id
      and sr.specialty_id = p_specialty_id
      and sr.status in ('pending', 'approved')
  ) then
    raise exception 'Ya existe una solicitud pendiente o una acreditación para esta especialidad.' using errcode = '23505';
  end if;

  -- Every linked prerequisite must already be approved, for admins and users alike.
  if exists (
    select 1
    from public.specialty_prerequisites required
    where required.specialty_id = p_specialty_id
      and not exists (
        select 1
        from public.specialty_requests completed
        where completed.user_id = v_user_id
          and completed.specialty_id = required.prerequisite_specialty_id
          and completed.status = 'approved'
      )
  ) then
    raise exception 'No puedes solicitar esta especialidad: primero debes tener acreditados todos sus requisitos previos.' using errcode = '23514';
  end if;

  if v_is_admin then
    insert into public.specialty_requests
      (user_id, specialty_id, status, reviewed_at, reviewed_by, review_note)
    values
      (v_user_id, p_specialty_id, 'approved', now(), null, 'Acreditación automática de la cuenta administradora')
    returning id into v_request_id;
  else
    insert into public.specialty_requests (user_id, specialty_id)
    values (v_user_id, p_specialty_id)
    returning id into v_request_id;
  end if;

  return v_request_id;
end;
$function$;

revoke all on function public.submit_specialty_request(bigint) from public, anon;
grant execute on function public.submit_specialty_request(bigint) to authenticated;
