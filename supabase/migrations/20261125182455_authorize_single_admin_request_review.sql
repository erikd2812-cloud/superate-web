drop policy if exists "Single admin can read all specialty requests" on public.specialty_requests;
create policy "Single admin can read all specialty requests"
on public.specialty_requests
for select
to authenticated
using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'edavid021129@gmail.com');

drop policy if exists "Single admin can review pending specialty requests" on public.specialty_requests;
create policy "Single admin can review pending specialty requests"
on public.specialty_requests
for update
to authenticated
using (
  lower(coalesce(auth.jwt() ->> 'email', '')) = 'edavid021129@gmail.com'
  and status = 'pending'
)
with check (
  lower(coalesce(auth.jwt() ->> 'email', '')) = 'edavid021129@gmail.com'
  and status in ('approved', 'rejected')
  and reviewed_by = (select auth.uid())
);

grant select, update on public.specialty_requests to authenticated;
