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

  const { error } = await supabase.rpc("review_specialty_request", {
    p_request_id: requestId,
    p_status: status,
    p_review_note: reviewNote || null,
  });

  if (error) redirect("/admin/solicitudes?result=conflict");

  revalidatePath("/admin/solicitudes");
  revalidatePath("/app/solicitudes");
  revalidatePath("/app");
  redirect("/admin/solicitudes?result=reviewed");
}
