-- Remove inherited/direct anonymous execution from self-service SECURITY DEFINER RPCs.
-- These RPCs require an authenticated user and must not be callable by anon.
revoke all on function public.set_my_username(text) from public, anon;
grant execute on function public.set_my_username(text) to authenticated;

revoke all on function public.set_my_public_name(text) from public, anon;
grant execute on function public.set_my_public_name(text) to authenticated;

-- Evaluate JWT helpers once per statement in RLS predicates.
drop policy if exists "Users and admin can read specialty requests" on public.specialty_requests;
create policy "Users and admin can read specialty requests"
  on public.specialty_requests
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or lower(coalesce((select auth.jwt()) ->> 'email', '')) = 'edavid021129@gmail.com'
  );

drop policy if exists "Users and admin can read access records" on public.user_access;
create policy "Users and admin can read access records"
  on public.user_access
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or lower(coalesce((select auth.jwt()) ->> 'email', '')) = 'edavid021129@gmail.com'
  );
