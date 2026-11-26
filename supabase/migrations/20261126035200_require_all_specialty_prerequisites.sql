-- Keep the prerequisite relation aligned with the exact prerequisite recorded for this specialty.
-- The imported prerequisite is "Aeromodelismo"; the extra relation to " Aeromodelismo"
-- was created from a leading-space name variant and is not declared by the CSV.
delete from public.specialty_prerequisites p
using public.specialties s, public.specialties required
where p.specialty_id = s.id
  and p.prerequisite_specialty_id = required.id
  and s.name = 'Aeromodelismo - Avanzado '
  and s.prerequisite_name = 'Aeromodelismo'
  and required.name = ' Aeromodelismo'
  and (select c.name from public.specialty_categories c where c.id = s.category_id) = 'Artes y oficios'
  and (select l.code from public.specialty_levels l where l.id = s.level_id) = 'II'
  and (select l.code from public.specialty_levels l where l.id = required.level_id) = 'I';

-- A specialty is available only when every explicitly linked prerequisite is approved.
create or replace function public.submit_specialty_request(p_specialty_id bigint)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_is_admin boolean := lower(coalesce(auth.jwt() ->> 'email', '')) = 'edavid021129@gmail.com';
  v_request_id bigint;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión para continuar.' using errcode = '28000';
  end if;

  if not exists (select 1 from public.specialties where id = p_specialty_id) then
    raise exception 'La especialidad seleccionada no existe.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.specialty_requests
    where user_id = v_user_id
      and specialty_id = p_specialty_id
      and status in ('pending', 'approved')
  ) then
    raise exception 'Ya existe una solicitud pendiente o una acreditación para esta especialidad.' using errcode = '23505';
  end if;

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
