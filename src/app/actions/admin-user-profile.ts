"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

export async function updateAdminUser(formData: FormData) {
  const userId = String(formData.get("user_id") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim().replace(/\s+/g, " ");
  const publicName = String(formData.get("public_name") ?? "").trim().replace(/\s+/g, " ");
  const birthDate = String(formData.get("birth_date") ?? "");
  const countryCode = String(formData.get("country_code") ?? "");
  const phoneNumber = String(formData.get("phone_number") ?? "").replace(/[\s()-]/g, "");
  const password = String(formData.get("new_password") ?? "");\n  const username = String(formData.get("username") ?? "").trim().toLowerCase();

  if (!/^[0-9a-f-]{36}$/i.test(userId)) redirect("/admin/usuarios?error=invalid");\n  if (!/^[a-z0-9_]{3,20}$/.test(username)) redirect(`/admin/usuarios/${userId}?error=username`);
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
    headers: {
      "Content-Type": "application/json",
      apikey: publishableKey,
      Authorization: `Bearer ${accessToken}`,
    },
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
