"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function submitSpecialtyRequest(formData: FormData) {
  const rawId = String(formData.get("specialty_id") ?? "");
  const specialtyId = Number(rawId);

  if (!Number.isSafeInteger(specialtyId) || specialtyId <= 0) {
    redirect("/app?request=invalid");
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims) {
    redirect("/login");
  }

  const { data: accessData } = await supabase.from("user_access").select("status").eq("user_id", authData.claims.sub).maybeSingle();
  if (accessData?.status !== "approved") redirect("/pending");

  const email = typeof authData.claims.email === "string" ? authData.claims.email.toLowerCase() : "";
  const isAdmin = email === "edavid021129@gmail.com";

  const { error } = await supabase.rpc("submit_specialty_request", {
    p_specialty_id: specialtyId,
  });

  revalidatePath("/app");

  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("requisito previo")) {
      redirect("/app?request=prerequisite");
    }
    if (message.includes("ya existe")) {
      redirect("/app?request=duplicate");
    }
    redirect("/app?request=error");
  }

  redirect(isAdmin ? "/app?request=completed" : "/app?request=submitted");
}
