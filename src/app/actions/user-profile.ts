"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function saveUsername(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) redirect("/app/cuenta?result=invalid");
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  if (authError || !auth?.claims?.sub) redirect("/login");
  const { error } = await supabase.rpc("set_my_username", { p_username: username });
  if (error) {
    const message = error.message.toLowerCase();
    redirect(message.includes("ya está en uso") || error.code === "23505" ? "/app/cuenta?result=taken" : "/app/cuenta?result=error");
  }
  revalidatePath("/app/cuenta");
  redirect("/app/cuenta?result=saved");
}


const PUBLIC_NAME_PATTERN = /^[\\p{L}\\p{M}\\p{N}][\\p{L}\\p{M}\\p{N} ._'’-]{1,39}$/u;

export async function savePublicName(formData: FormData) {
  const publicName = String(formData.get("public_name") ?? "").trim().replace(/\\s+/g, " ");
  if (!PUBLIC_NAME_PATTERN.test(publicName)) redirect("/app/cuenta?result=public_name_invalid");
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  if (authError || !auth?.claims?.sub) redirect("/login");
  const { error } = await supabase.rpc("set_my_public_name", { p_public_name: publicName });
  if (error) redirect("/app/cuenta?result=public_name_error");
  revalidatePath("/app/cuenta");
  redirect("/app/cuenta?result=public_name_saved");
}
