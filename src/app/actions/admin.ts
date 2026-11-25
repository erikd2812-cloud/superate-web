"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const ADMIN_EMAIL = "edavid021129@gmail.com";

export async function reviewSpecialtyRequest(formData: FormData) {
  const requestId = Number(formData.get("request_id"));
  const status = String(formData.get("status") ?? "");
  const reviewNote = String(formData.get("review_note") ?? "").trim().slice(0, 1000);

  if (!Number.isSafeInteger(requestId) || requestId <= 0 || !["approved", "rejected"].includes(status)) {
    redirect("/admin/solicitudes?result=invalid");
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  const email = typeof authData?.claims?.email === "string" ? authData.claims.email.toLowerCase() : "";

  if (authError || !authData?.claims?.sub || email !== ADMIN_EMAIL) redirect("/app");

  const { data, error } = await supabase
    .from("specialty_requests")
    .update({
      status,
      reviewed_at: new Date().toISOString(),
      reviewed_by: authData.claims.sub,
      review_note: reviewNote || null,
    })
    .eq("id", requestId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error || !data) redirect("/admin/solicitudes?result=conflict");

  revalidatePath("/admin/solicitudes");
  revalidatePath("/app/solicitudes");
  revalidatePath("/app");
  redirect("/admin/solicitudes?result=reviewed");
}
