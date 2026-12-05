import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AdminArea =
  | "USERS" | "REGISTRATIONS" | "SPECIALTIES" | "ACCREDITATIONS"
  | "CHAT" | "COMMUNICATIONS" | "NOTIFICATIONS" | "SESSIONS"
  | "REPORTS" | "RESOURCES" | "AUDIT" | "FEEDBACK";
export type AdminLevel = "VIEW" | "MANAGE" | "ADMINISTER";

export async function requireAdminPermission(area: AdminArea, level: AdminLevel) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
  if (error || !userId) redirect("/login");
  const { data: allowed, error: permissionError } = await supabase.rpc("has_app_permission", {
    p_area: area, p_level: level,
  });
  if (permissionError || allowed !== true) redirect("/app");
  return { supabase, userId, email: String(data?.claims?.email ?? "").toLowerCase() };
}
