-- Optimize auth.uid() evaluation in policies touched by shared_data_policies.
-- This is behavior-preserving: each policy still checks the same user/session,
-- but auth.uid() is evaluated once per statement instead of once per candidate row.

alter policy admin_feedback_insert_own
on public.admin_feedback
with check (user_id = (select auth.uid()) and private.is_session_authorized_for_app());

alter policy admin_feedback_select_shared
on public.admin_feedback
using (
  (user_id = (select auth.uid()) and private.is_session_authorized_for_app())
  or private.has_app_permission('FEEDBACK','VIEW')
);

alter policy admin_permission_overrides_select_own_or_admin
on public.admin_permission_overrides
using (
  private.is_session_authorized_for_app()
  and (
    user_id = (select auth.uid())
    or private.has_app_permission('USERS','MANAGE')
  )
);

alter policy admin_role_permissions_select_authenticated
on public.admin_role_permissions
using (
  (select auth.uid()) is not null
  and private.is_session_authorized_for_app()
);

alter policy app_device_sessions_select_own_or_admin
on public.app_device_sessions
using (
  private.is_session_authorized_for_app()
  and (
    (user_id = (select auth.uid()) and private.has_readable_device_session())
    or private.has_app_permission('SESSIONS','VIEW')
  )
);

alter policy app_notifications_select_own
on public.app_notifications
using (
  recipient_user_id = (select auth.uid())
  and private.is_session_authorized_for_app()
);

alter policy app_notifications_update_own
on public.app_notifications
using (
  recipient_user_id = (select auth.uid())
  and private.is_session_authorized_for_app()
)
with check (
  recipient_user_id = (select auth.uid())
  and private.is_session_authorized_for_app()
);

alter policy community_message_requests_insert_own
on public.community_message_requests
with check (
  user_id = (select auth.uid())
  and private.is_session_authorized_for_app()
);

alter policy community_message_requests_select_own
on public.community_message_requests
using (
  user_id = (select auth.uid())
  and private.is_session_authorized_for_app()
);

alter policy community_messages_select_chat_admin
on public.community_messages
using (
  (
    private.is_session_authorized_for_app()
    and not exists (
      select 1
      from public.community_chat_restrictions cr
      where cr.user_id = (select auth.uid())
        and cr.blocked_at is not null
    )
  )
  or private.has_app_permission('CHAT','VIEW')
);

alter policy specialty_requests_select_admin_roles
on public.specialty_requests
using (
  (user_id = (select auth.uid()) and private.is_session_authorized_for_app())
  or private.has_app_permission('ACCREDITATIONS','VIEW')
);

-- This pre-existing policy shares the same init-plan issue and is included
-- to avoid leaving the project-wide RLS performance warning unresolved.
alter policy user_access_select_admin_roles
on public.user_access
using (
  user_id = (select auth.uid())
  or private.has_app_permission('USERS','VIEW')
  or private.has_app_permission('REGISTRATIONS','MANAGE')
);
