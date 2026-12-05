"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { getSiteOrigin } from "@/lib/site-origin";

export type AuthActionState = { error?: string };

const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
const PUBLIC_NAME_PATTERN = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._'’-]{1,39}$/u;
const PHONE_RULES: Record<string, { lengths: number[]; prefix: RegExp }> = {
  "+1": { lengths: [10], prefix: /^[2-9]\d{2}[2-9]\d{6}$/ },
  "+34": { lengths: [9], prefix: /^[67]\d{8}$/ },
  "+52": { lengths: [10], prefix: /^[2-9]\d{9}$/ },
  "+53": { lengths: [8], prefix: /^5\d{7}$/ },
  "+54": { lengths: [10, 11], prefix: /^[1-9]\d{9,10}$/ },
  "+55": { lengths: [11], prefix: /^\d{2}9\d{8}$/ },
  "+56": { lengths: [9], prefix: /^9\d{8}$/ },
  "+57": { lengths: [10], prefix: /^3\d{9}$/ },
  "+58": { lengths: [10], prefix: /^4\d{9}$/ },
  "+591": { lengths: [8], prefix: /^[67]\d{7}$/ },
  "+593": { lengths: [9], prefix: /^9\d{8}$/ },
  "+502": { lengths: [8], prefix: /^[3-9]\d{7}$/ },
  "+503": { lengths: [8], prefix: /^[67]\d{7}$/ },
  "+504": { lengths: [8], prefix: /^[3789]\d{7}$/ },
  "+505": { lengths: [8], prefix: /^[578]\d{7}$/ },
  "+506": { lengths: [8], prefix: /^[678]\d{7}$/ },
  "+507": { lengths: [8], prefix: /^6\d{7}$/ },
  "+51": { lengths: [9], prefix: /^9\d{8}$/ },
  "+44": { lengths: [10], prefix: /^7\d{9}$/ },
};
function isValidMobilePhone(countryCode: string, phoneNumber: string) {
  const rule = PHONE_RULES[countryCode];
  return Boolean(rule && rule.lengths.includes(phoneNumber.length) && rule.prefix.test(phoneNumber));
}

export async function signIn(_previousState: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const identifier = String(formData.get("identifier") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!identifier || !password) return { error: "Introduce tu nombre de usuario o correo y tu contraseña." };

  const supabase = await createClient();
  let authError: { message: string } | null = null;

  if (identifier.includes("@")) {
    const result = await supabase.auth.signInWithPassword({ email: identifier.toLowerCase(), password });
    authError = result.error;
  } else {
    const username = identifier.toLowerCase();
    if (!USERNAME_PATTERN.test(username)) return { error: "No se pudo iniciar sesión. Comprueba tus datos." };
    const { url, publishableKey } = getSupabasePublicEnv();
    try {
      const response = await fetch(`${url}/functions/v1/username-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: publishableKey },
        body: JSON.stringify({ username, password }),
        cache: "no-store",
      });
      const tokens = await response.json();
      if (!response.ok || !tokens.access_token || !tokens.refresh_token) {
        return { error: "No se pudo iniciar sesión. Comprueba el nombre de usuario y la contraseña." };
      }
      const session = await supabase.auth.setSession({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
      });
      authError = session.error;
    } catch {
      return { error: "No se pudo verificar el acceso por nombre de usuario. Inténtalo de nuevo." };
    }
  }

  if (authError) return { error: "No se pudo iniciar sesión. Comprueba tus datos o utiliza «¿Olvidaste tu contraseña?»." };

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
  const name = String(formData.get("name") ?? "").trim().slice(0, 100);
  const publicName = String(formData.get("public_name") ?? "").trim().replace(/\s+/g, " ");
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const birthDate = String(formData.get("birth_date") ?? "");
  const countryCode = String(formData.get("country_code") ?? "+53");
  const phoneNumber = String(formData.get("phone_number") ?? "").replace(/[\s()-]/g, "");
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirm_password") ?? "");

  if (name.length < 5 || name.split(/\s+/).length < 2 || !PUBLIC_NAME_PATTERN.test(publicName) || !email || !/^\S+@\S+\.\S+$/.test(email) || !USERNAME_PATTERN.test(username)) redirect("/register?result=invalid");
  if (!isValidMobilePhone(countryCode, phoneNumber)) redirect("/register?result=phone");
  const date = new Date(`${birthDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== birthDate || date > new Date()) redirect("/register?result=birthdate");
  if (password.length < 8) redirect("/register?result=weak");
  if (password !== confirmation) redirect("/register?result=mismatch");

  const origin = await getSiteOrigin();
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { name, public_name: publicName, username, birth_date: birthDate, country_code: countryCode, phone_number: phoneNumber },
      emailRedirectTo: `${origin}/auth/callback?next=/pending`,
    },
  });

  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("user_access_username_unique") || message.includes("duplicate key") || message.includes("username")) redirect("/register?result=username_taken");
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
