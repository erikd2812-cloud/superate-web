-- Least-privilege grants and row-level policies for shared application tables.
-- All client writes that require business validation remain behind audited RPCs.

-- Remove legacy/default table grants first. RLS is not a substitute for SQL privileges:
-- in particular, TRUNCATE bypasses RLS.
revoke all on table
  public.app_device_sessions,
  public.admin_feedback,
  public.app_badge_manifest,
  public.specialty_requests,
  public.app_notifications,
  public.profile_photo_assets,
  public.community_messages,
  public.community_message_requests,
  public.admin_role_permissions,
  public.admin_permission_overrides
from public, anon, authenticated;

-- Sessions: read only, scoped by the policy below. Session writes use RPCs.
alter table public.app_device_sessions enable row level security;
drop policy if exists app_device_sessions_select_own_or_admin on public.app_device_sessions;
create policy app_device_sessions_select_own_or_admin
on public.app_device_sessions for select to authenticated
using (
  private.is_session_authorized_for_app()
  and (
    (user_id=auth.uid() and private.has_readable_device_session())
    or private.has_app_permission('SESSIONS','VIEW')
  )
);

-- Feedback: users can create/read their own feedback; authorized staff can read it.
-- Status/assignment changes remain in admin_update_feedback RPC.
alter table public.admin_feedback enable row level security;
drop policy if exists admin_feedback_select_shared on public.admin_feedback;
create policy admin_feedback_select_shared on public.admin_feedback
  for select to authenticated
  using (
    (user_id=auth.uid() and private.is_session_authorized_for_app())
    or private.has_app_permission('FEEDBACK','VIEW')
  );
drop policy if exists admin_feedback_insert_own on public.admin_feedback;
create policy admin_feedback_insert_own on public.admin_feedback
  for insert to authenticated
  with check (user_id=auth.uid() and private.is_session_authorized_for_app());
drop policy if exists admin_feedback_update_shared on public.admin_feedback;

-- Badge manifest is a privileged administration resource; ordinary app users
-- receive catalog/badge data through the intended application resource flow.
alter table public.app_badge_manifest enable row level security;
drop policy if exists app_badge_manifest_select_admin on public.app_badge_manifest;
create policy app_badge_manifest_select_admin on public.app_badge_manifest
  for select to authenticated
  using (private.has_app_permission('RESOURCES','VIEW'));

-- Specialty requests are readable by their owner or authorized accreditation staff.
-- Reviews and revocations must use the guarded RPCs, never direct table updates.
alter table public.specialty_requests enable row level security;
drop policy if exists specialty_requests_select_admin_roles on public.specialty_requests;
create policy specialty_requests_select_admin_roles on public.specialty_requests
  for select to authenticated
  using (
    (user_id=auth.uid() and private.is_session_authorized_for_app())
    or private.has_app_permission('ACCREDITATIONS','VIEW')
  );
drop policy if exists specialty_requests_update_admin on public.specialty_requests;

-- Notifications: users read their own notifications and can only change read_at.
alter table public.app_notifications enable row level security;
drop policy if exists app_notifications_select_own on public.app_notifications;
create policy app_notifications_select_own on public.app_notifications
  for select to authenticated
  using (recipient_user_id=auth.uid() and private.is_session_authorized_for_app());
drop policy if exists app_notifications_update_own on public.app_notifications;
create policy app_notifications_update_own on public.app_notifications
  for update to authenticated
  using (recipient_user_id=auth.uid() and private.is_session_authorized_for_app())
  with check (recipient_user_id=auth.uid() and private.is_session_authorized_for_app());

-- Photo metadata is written only by the SECURITY DEFINER Storage trigger and RPC.
-- Preserve visibility to approved members while requiring an authorized app session.
alter table public.profile_photo_assets enable row level security;
drop policy if exists profile_photo_assets_select_approved on public.profile_photo_assets;
drop policy if exists profile_photo_assets_insert_owner_admin on public.profile_photo_assets;
drop policy if exists profile_photo_assets_update_owner_admin on public.profile_photo_assets;
drop policy if exists profile_photo_assets_delete_owner_admin on public.profile_photo_assets;
create policy profile_photo_assets_select_approved on public.profile_photo_assets
  for select to authenticated
  using (private.is_session_authorized_for_app());
-- Direct table writes bypass cooldown and object-cleanup guarantees.

-- Community reads require an authorized session and no active chat block.
-- Moderation and message creation remain behind the community RPCs.
alter table public.community_messages enable row level security;
drop policy if exists "Approved members can read community messages" on public.community_messages;
drop policy if exists community_messages_select_chat_admin on public.community_messages;
create policy community_messages_select_chat_admin on public.community_messages
  for select to authenticated
  using (
    (private.is_session_authorized_for_app()
      and not exists (
        select 1 from public.community_chat_restrictions cr
        where cr.user_id=auth.uid() and cr.blocked_at is not null
      ))
    or private.has_app_permission('CHAT','VIEW')
  );
drop policy if exists community_messages_update_chat_admin on public.community_messages;

-- Idempotency records are private to their owner; insertion is session-bound.
alter table public.community_message_requests enable row level security;
drop policy if exists community_message_requests_select_own on public.community_message_requests;
create policy community_message_requests_select_own on public.community_message_requests
  for select to authenticated
  using (user_id=auth.uid() and private.is_session_authorized_for_app());
drop policy if exists community_message_requests_insert_own on public.community_message_requests;
create policy community_message_requests_insert_own on public.community_message_requests
  for insert to authenticated
  with check (user_id=auth.uid() and private.is_session_authorized_for_app());

-- Permission definitions and per-user overrides are read-only to clients.
alter table public.admin_role_permissions enable row level security;
drop policy if exists admin_role_permissions_select_authenticated on public.admin_role_permissions;
create policy admin_role_permissions_select_authenticated
on public.admin_role_permissions for select to authenticated
using (auth.uid() is not null and private.is_session_authorized_for_app());

alter table public.admin_permission_overrides enable row level security;
drop policy if exists admin_permission_overrides_select_own_or_admin on public.admin_permission_overrides;
create policy admin_permission_overrides_select_own_or_admin
on public.admin_permission_overrides for select to authenticated
using (
  private.is_session_authorized_for_app()
  and (user_id=auth.uid() or private.has_app_permission('USERS','MANAGE'))
);

-- Exact client privileges. No direct UPDATE/DELETE/TRUNCATE on privileged records.
grant select on public.app_device_sessions to authenticated;
grant select,insert on public.admin_feedback to authenticated;
grant select on public.app_badge_manifest to authenticated;
grant select on public.specialty_requests to authenticated;
grant select on public.app_notifications to authenticated;
grant update(read_at) on public.app_notifications to authenticated;
grant select on public.profile_photo_assets to authenticated;
grant select on public.community_messages to authenticated;
grant select,insert on public.community_message_requests to authenticated;
grant select on public.admin_role_permissions,public.admin_permission_overrides to authenticated;
