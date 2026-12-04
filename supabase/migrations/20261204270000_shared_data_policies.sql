-- Explicit grants and RLS for the shared application tables.

alter table public.app_device_sessions enable row level security;
drop policy if exists app_device_sessions_select_shared_admin on public.app_device_sessions;
create policy app_device_sessions_select_shared_admin on public.app_device_sessions
  for select to authenticated
  using (user_id=auth.uid() or private.has_app_permission('SESSIONS','VIEW'));

alter table public.admin_feedback enable row level security;
drop policy if exists admin_feedback_select_shared on public.admin_feedback;
create policy admin_feedback_select_shared on public.admin_feedback
  for select to authenticated
  using (user_id=auth.uid() or private.has_app_permission('FEEDBACK','VIEW'));
drop policy if exists admin_feedback_insert_own on public.admin_feedback;
create policy admin_feedback_insert_own on public.admin_feedback
  for insert to authenticated
  with check (user_id=auth.uid() and private.is_session_authorized_for_app());
drop policy if exists admin_feedback_update_shared on public.admin_feedback;
create policy admin_feedback_update_shared on public.admin_feedback
  for update to authenticated
  using (private.has_app_permission('FEEDBACK','MANAGE'))
  with check (private.has_app_permission('FEEDBACK','MANAGE'));

alter table public.app_badge_manifest enable row level security;
drop policy if exists app_badge_manifest_select_admin on public.app_badge_manifest;
create policy app_badge_manifest_select_admin on public.app_badge_manifest
  for select to authenticated
  using (private.has_app_permission('RESOURCES','VIEW'));

alter table public.specialty_requests enable row level security;
drop policy if exists specialty_requests_update_admin on public.specialty_requests;
create policy specialty_requests_update_admin on public.specialty_requests
  for update to authenticated
  using (private.has_app_permission('ACCREDITATIONS','MANAGE'))
  with check (private.has_app_permission('ACCREDITATIONS','MANAGE'));

alter table public.app_notifications enable row level security;
drop policy if exists app_notifications_select_own on public.app_notifications;
create policy app_notifications_select_own on public.app_notifications
  for select to authenticated
  using (recipient_user_id=auth.uid());
drop policy if exists app_notifications_update_own on public.app_notifications;
create policy app_notifications_update_own on public.app_notifications
  for update to authenticated
  using (recipient_user_id=auth.uid())
  with check (recipient_user_id=auth.uid());

alter table public.profile_photo_assets enable row level security;
drop policy if exists profile_photo_assets_insert_owner_admin on public.profile_photo_assets;
create policy profile_photo_assets_insert_owner_admin on public.profile_photo_assets
  for insert to authenticated
  with check ((user_id=auth.uid() or private.has_app_permission('USERS','MANAGE')) and private.is_session_authorized_for_app());
drop policy if exists profile_photo_assets_update_owner_admin on public.profile_photo_assets;
create policy profile_photo_assets_update_owner_admin on public.profile_photo_assets
  for update to authenticated
  using (user_id=auth.uid() or private.has_app_permission('USERS','MANAGE'))
  with check ((user_id=auth.uid() or private.has_app_permission('USERS','MANAGE')) and private.is_session_authorized_for_app());
drop policy if exists profile_photo_assets_delete_owner_admin on public.profile_photo_assets;
create policy profile_photo_assets_delete_owner_admin on public.profile_photo_assets
  for delete to authenticated
  using (user_id=auth.uid() or private.has_app_permission('USERS','MANAGE'));

alter table public.community_messages enable row level security;
drop policy if exists community_messages_select_chat_admin on public.community_messages;
create policy community_messages_select_chat_admin on public.community_messages
  for select to authenticated
  using (private.has_app_permission('CHAT','VIEW'));
drop policy if exists community_messages_update_chat_admin on public.community_messages;
create policy community_messages_update_chat_admin on public.community_messages
  for update to authenticated
  using (private.has_app_permission('CHAT','MANAGE'))
  with check (private.has_app_permission('CHAT','MANAGE'));

alter table public.community_message_requests enable row level security;
drop policy if exists community_message_requests_select_own on public.community_message_requests;
create policy community_message_requests_select_own on public.community_message_requests
  for select to authenticated
  using (user_id=auth.uid());
drop policy if exists community_message_requests_insert_own on public.community_message_requests;
create policy community_message_requests_insert_own on public.community_message_requests
  for insert to authenticated
  with check (user_id=auth.uid() and private.is_session_authorized_for_app());

grant select on public.app_device_sessions to authenticated;
grant select,insert,update on public.admin_feedback to authenticated;
grant select on public.app_badge_manifest to authenticated;
grant select,update on public.specialty_requests to authenticated;
grant select,update(read_at) on public.app_notifications to authenticated;
grant select,insert,update,delete on public.profile_photo_assets to authenticated;
grant select,insert,update on public.community_messages to authenticated;
grant select,insert on public.community_message_requests to authenticated;


-- Android role and session tables: reads are scoped; writes stay behind SECURITY DEFINER RPCs.
alter table public.admin_role_permissions enable row level security;
drop policy if exists admin_role_permissions_select_authenticated on public.admin_role_permissions;
create policy admin_role_permissions_select_authenticated
on public.admin_role_permissions for select to authenticated
using (auth.uid() is not null);
drop policy if exists app_require_active_device_session on public.admin_role_permissions;
create policy app_require_active_device_session
on public.admin_role_permissions for all to authenticated
using (private.has_active_device_session())
with check (private.has_active_device_session());

alter table public.admin_permission_overrides enable row level security;
drop policy if exists admin_permission_overrides_select_own_or_admin on public.admin_permission_overrides;
create policy admin_permission_overrides_select_own_or_admin
on public.admin_permission_overrides for select to authenticated
using (user_id=auth.uid() or private.has_app_permission('USERS','MANAGE'));
drop policy if exists app_require_active_device_session on public.admin_permission_overrides;
create policy app_require_active_device_session
on public.admin_permission_overrides for all to authenticated
using (private.has_active_device_session())
with check (private.has_active_device_session());

alter table public.app_device_sessions enable row level security;
drop policy if exists app_device_sessions_select_own_or_admin on public.app_device_sessions;
create policy app_device_sessions_select_own_or_admin
on public.app_device_sessions for select to authenticated
using (
  (user_id=auth.uid() and private.has_readable_device_session())
  or private.has_app_permission('SESSIONS','VIEW')
);
drop policy if exists app_require_active_device_session on public.app_device_sessions;
create policy app_require_active_device_session
on public.app_device_sessions for all to authenticated
using (private.has_active_device_session())
with check (private.has_active_device_session());

grant select on public.admin_role_permissions,public.admin_permission_overrides,public.app_device_sessions to authenticated;
