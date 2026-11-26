drop policy if exists "Single admin can review pending specialty requests" on public.specialty_requests;
revoke update on table public.specialty_requests from authenticated;

create or replace function public.review_specialty_request(
  p_request_id bigint,
  p_status text,
  p_review_note text default null
)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin_id uuid;
  v_request_id bigint;
begin
  v_admin_id := auth.uid();

  if v_admin_id is null
     or lower(coalesce(auth.jwt() ->> 'email', '')) <> 'edavid021129@gmail.com' then
    raise exception 'No autorizado para revisar solicitudes';
  end if;

  if p_request_id is null or p_request_id <= 0
     or p_status not in ('approved', 'rejected') then
    raise exception 'Datos de revisión no válidos';
  end if;

  update public.specialty_requests
  set status = p_status,
      reviewed_at = now(),
      reviewed_by = v_admin_id,
      review_note = nullif(left(trim(coalesce(p_review_note, '')), 1000), '')
  where id = p_request_id
    and status = 'pending'
  returning id into v_request_id;

  if v_request_id is null then
    raise exception 'La solicitud no existe o ya fue revisada';
  end if;

  return v_request_id;
end;
$$;

revoke all on function public.review_specialty_request(bigint, text, text) from public, anon;
grant execute on function public.review_specialty_request(bigint, text, text) to authenticated;
