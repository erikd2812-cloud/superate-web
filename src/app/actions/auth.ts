"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AuthActionState = { error?: string };

async function getSiteOrigin() {
  const headerStore = await headers();
  return process.env.NEXT_PUBLIC_SITE_URL
    || `${headerStore.get("x-forwarded-proto") ?? "https"}://${headerStore.get("x-forwarded-host") ?? headerStore.get("host") ?? ""}`;
}

export async function signIn(_previousState: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return { error: "Introduce un correo electrónico válido." };
  if (!password) return { error: "Introduce tu contraseña." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "No se pudo iniciar sesión. Comprueba el correo y la contraseña. Si no recuerdas la contraseña, utiliza «¿Olvidaste tu contraseña?»." };

  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || !claimsData?.claims?.sub) {
    await supabase.auth.signOut();
    return { error: "No se pudo verificar tu sesión. Inténtalo de nuevo." };
  }

  const { data: access, error: accessError } = await supabase
    .from("user_access")
    .select("status")
    .eq("user_id", claimsData.claims.sub)
    .maybeSingle();

  if (accessError || !access) {
    await supabase.auth.signOut();
    return { error: "No pudimos verificar el estado de tu cuenta. Contacta con la administración." };
  }
  if (access.status !== "approved") {
    await supabase.auth.signOut();
    return { error: access.status === "pending"
      ? "Tu correo está confirmado, pero tu cuenta todavía espera la aprobación de la administración."
      : "Esta cuenta no ha sido autorizada para acceder a Supérate." };
  }

  redirect("/app");
}

export async function registerAccount(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirm_password") ?? "");

  if (name.length < 2 || !email || !/^\S+@\S+\.\S+$/.test(email)) redirect("/register?result=invalid");
  if (password.length < 8) redirect("/register?result=weak");
  if (password !== confirmation) redirect("/register?result=mismatch");

  const origin = await getSiteOrigin();
  if (origin.endsWith("://")) redirect("/register?result=error");

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { name },
      emailRedirectTo: `${origin}/auth/callback?next=/pending`,
    },
  });

  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("already") || message.includes("registered")) redirect("/register?result=exists");
    redirect("/register?result=error");
  }
  redirect("/register?result=sent");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) redirect("/forgot-password?result=invalid");

  const origin = await getSiteOrigin();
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
