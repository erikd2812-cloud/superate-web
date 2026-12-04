import { createClient } from "@/lib/supabase/server";
import SidebarNav from "@/components/sidebar-nav";
import { getProfilePhoto } from "@/lib/profile-photos";

export default async function AppSidebar() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
  const email = typeof data?.claims?.email === "string" ? data.claims.email.toLowerCase() : "";
  let completedCount = 0;
  let chatUnreadCount = 0;
  let notificationUnreadCount = 0;
  let avatarUrl: string | null = null;
  let avatarObjectKey: string | null = null;
  if (userId) {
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
  return <SidebarNav isAdmin={email === "edavid021129@gmail.com"} completedCount={completedCount} chatUnreadCount={chatUnreadCount} notificationUnreadCount={notificationUnreadCount} avatarUrl={avatarUrl} avatarObjectKey={avatarObjectKey} />;
}
