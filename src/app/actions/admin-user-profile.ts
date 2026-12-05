"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

const ADMIN_EMAIL = "edavid021129@gmail.com";

export async function updateAdminUser(formData: FormData) {
  const userId = String(formData.get("user_id") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim().replace(/\s+/g, " ");
  const publicName = String(formData.get("public_name") ?? "").trim().replace(/\s+/g, " ");
  const birthDate = String(formData.get("birth_date") ?? "");
  const countryCode = String(formData.get("country_code") ?? "");
  const phoneNumber = String(formData.get("phone_number") ?? "").replace(/[\s()-]/g, "");
  const password = String(formData.get("new_password") ?? "");
  const username = String(formData.get("username") ?? "").trim().toLowerCase();

  if (!/^[0-9a-f-]{36}$/i.test(userId)) redirect("/admin/usuarios?error=invalid");
  if (!/^[a-z0-9_]{3,20}$/.test(username)) redirect(`/admin/usuarios/${userId}?error=username`);
  if (displayName.length < 5 || displayName.split(/\s+/).length < 2 || displayName.length > 100) redirect(`/admin/usuarios/${userId}?error=name`);
  if (!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._'’-]{1,39}$/u.test(publicName)) redirect(`/admin/usuarios/${userId}?error=public_name`);
  const date = new Date(`${birthDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== birthDate || date > new Date()) redirect(`/admin/usuarios/${userId}?error=birth_date`);
  if (password && password.length < 8) redirect(`/admin/usuarios/${userId}?error=password`);

  const supabase = await createClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || !claims?.claims?.sub) redirect("/login");
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) redirect("/login");

  const { url, publishableKey } = getSupabasePublicEnv();
  const response = await fetch(`${url}/functions/v1/admin-update-user`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: publishableKey, Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ user_id: userId, display_name: displayName, public_name: publicName, birth_date: birthDate, country_code: countryCode, phone_number: phoneNumber, username, ...(password ? { new_password: password } : {}) }),
    cache: "no-store",
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    const error = typeof result.error === "string" ? result.error : "save";
    redirect(`/admin/usuarios/${userId}?error=${encodeURIComponent(error)}`);
  }
  redirect(`/admin/usuarios/${userId}?updated=1`);
}


export async function revokeSpecialtyAccreditation(formData: FormData) {
  const userId = String(formData.get("user_id") ?? "");
  const requestId = Number(formData.get("request_id"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !Number.isSafeInteger(requestId) || requestId <= 0 || reason.length < 3 || reason.length > 500) {
    redirect("/admin/usuarios?revoke_error=invalid");
  }
  const supabase = await createClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  const actorId = typeof claims?.claims?.sub === "string" ? claims.claims.sub : "";
  const actorEmail = typeof claims?.claims?.email === "string" ? claims.claims.email.toLowerCase() : "";
  if (claimsError || !actorId || actorEmail !== ADMIN_EMAIL) redirect("/app");
  const { data: actorAccess } = await supabase.from("user_access").select("admin_role,status").eq("user_id", actorId).maybeSingle();
  if (actorAccess?.admin_role !== "PRIMARY_ADMIN" || actorAccess.status !== "approved") redirect("/app");
  const { data: requestOwner } = await supabase.from("specialty_requests").select("user_id").eq("id", requestId).maybeSingle();
  if (!requestOwner || requestOwner.user_id !== userId) redirect("/admin/usuarios/" + userId + "?revoke_error=invalid");
  const { data: target } = await supabase.from("user_access").select("admin_role").eq("user_id", userId).maybeSingle();
  if (!target || (userId !== actorId && target.admin_role !== "USER" && target.admin_role !== null)) {
    redirect("/admin/usuarios/" + userId + "?revoke_error=forbidden");
  }
  const { data, error } = await supabase.rpc("admin_revoke_specialty_accreditation", { p_request_id: requestId, p_reason: reason });
  if (error || data !== true) {
    const code = error?.code === "23514" ? "dependent" : error?.code === "42501" ? "forbidden" : "failed";
    redirect("/admin/usuarios/" + userId + "?revoke_error=" + code);
  }
  revalidatePath("/admin/usuarios/" + userId);
  revalidatePath("/admin/operaciones");
  revalidatePath("/app/completadas");
  redirect("/admin/usuarios/" + userId + "?revoked=1");
}
