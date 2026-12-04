import { createClient } from "@/lib/supabase/server";
import SidebarNav from "@/components/sidebar-nav";
import { getProfilePhoto } from "@/lib/profile-photos";

export default async function AppSidebar() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
  let hasAdminAccess = false;
  let completedCount = 0;
  let chatUnreadCount = 0;
  let notificationUnreadCount = 0;
  let avatarUrl: string | null = null;
  let avatarObjectKey: string | null = null;
  if (userId) {
    const permissionChecks = await Promise.all([
      supabase.rpc("has_app_permission", { p_area: "USERS", p_level: "VIEW" }),
      supabase.rpc("has_app_permission", { p_area: "REGISTRATIONS", p_level: "VIEW" }),
      supabase.rpc("has_app_permission", { p_area: "ACCREDITATIONS", p_level: "VIEW" }),
      supabase.rpc("has_app_permission", { p_area: "CHAT", p_level: "VIEW" }),
      supabase.rpc("has_app_permission", { p_area: "REPORTS", p_level: "VIEW" }),
      supabase.rpc("has_app_permission", { p_area: "FEEDBACK", p_level: "VIEW" }),
    ]);
    hasAdminAccess = permissionChecks.some(result => result.data === true);
    const [{ count }, { data: unreadCount }, { data: notificationCount }] = await Promise.all([
      supabase.from("specialty_requests").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "approved").is("revoked_at", null),
      supabase.rpc("community_get_unread_count"),
      supabase.rpc("count_my_unread_notifications"),
    ]);
    completedCount = count ?? 0;
    chatUnreadCount = Number(unreadCount ?? 0);
    notificationUnreadCount = Number(notificationCount ?? 0);
    const profilePhoto = await getProfilePhoto(supabase, userId);
    avatarUrl = profilePhoto.url;
    avatarObjectKey = profilePhoto.objectKey;
  }
  return <SidebarNav isAdmin={hasAdminAccess} completedCount={completedCount} chatUnreadCount={chatUnreadCount} notificationUnreadCount={notificationUnreadCount} avatarUrl={avatarUrl} avatarObjectKey={avatarObjectKey} />;
}
