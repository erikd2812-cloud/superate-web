import { createClient } from "@/lib/supabase/server";
import SidebarNav from "@/components/sidebar-nav";

export default async function AppSidebar() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email.toLowerCase() : "";
  return <SidebarNav isAdmin={email === "edavid021129@gmail.com"} />;
}
