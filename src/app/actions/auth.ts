"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AuthActionState = { error?: string };

export async function signIn(_previousState: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return { error: "Introduce un correo electrónico válido." };
  if (!password) return { error: "Introduce tu contraseña." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "No se pudo iniciar sesión. Comprueba tus datos e inténtalo de nuevo." };
  redirect("/app");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) redirect("/forgot-password?result=invalid");

  const headerStore = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL
    || `${headerStore.get("x-forwarded-proto") ?? "https"}://${headerStore.get("x-forwarded-host") ?? headerStore.get("host") ?? ""}`;
  if (origin.endsWith("://")) redirect("/forgot-password?result=error");

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });
  redirect("/forgot-password?result=sent");
}

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirm_password") ?? "");
  if (password.length < 8) redirect("/reset-password?result=weak");
  if (password !== confirmation) redirect("/reset-password?result=mismatch");

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims?.sub) redirect("/login?error=session");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect("/reset-password?result=error");
  redirect("/login?password=updated");
}
