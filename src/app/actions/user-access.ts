"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const ADMIN_EMAIL = "edavid021129@gmail.com";

export async function reviewUserAccess(formData: FormData) {
  const userId = String(formData.get("user_id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !["approved", "rejected"].includes(status)) {
    redirect("/admin/usuarios?result=invalid");
  }
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  const email = typeof authData?.claims?.email === "string" ? authData.claims.email.toLowerCase() : "";
  if (authError || !authData?.claims?.sub || email !== ADMIN_EMAIL) redirect("/app");
  const { error } = await supabase.rpc("review_user_access", { p_user_id: userId, p_status: status });
  if (error) redirect("/admin/usuarios?result=conflict");
  revalidatePath("/admin/usuarios");
  redirect("/admin/usuarios?result=reviewed");
}
