import { createClient } from "@/lib/supabase/server";
import SidebarNav from "@/components/sidebar-nav";

export default async function AppSidebar() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
  const email = typeof data?.claims?.email === "string" ? data.claims.email.toLowerCase() : "";
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
  let completedCount = 0;
  if (userId) {
    const { count } = await supabase
      .from("specialty_requests")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "approved");
    completedCount = count ?? 0;
  }
  const { data: unreadCountData } = userId ? await supabase.rpc("community_get_unread_count") : { data: 0 };
  return <SidebarNav isAdmin={email === "edavid021129@gmail.com"} completedCount={completedCount} unreadCount={Number(unreadCountData ?? 0)} currentUserId={userId} />;
}
