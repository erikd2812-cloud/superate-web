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


export type BulkSpecialtyRequestResult = {
  specialtyId: number;
  status: "sent" | "already_exists" | "prerequisite_missing" | "failed";
  message: string;
};

export async function submitMultipleSpecialtyRequests(
  specialtyIds: number[],
): Promise<{ results: BulkSpecialtyRequestResult[] }> {
  const invalidInput =
    !Array.isArray(specialtyIds) ||
    specialtyIds.length < 1 ||
    specialtyIds.length > 20 ||
    specialtyIds.some((id) => !Number.isSafeInteger(id) || id <= 0);

  if (invalidInput) {
    return {
      results: (Array.isArray(specialtyIds) ? specialtyIds : []).map((specialtyId) => ({
        specialtyId,
        status: "failed" as const,
        message: "La selección no es válida. El máximo permitido es de 20 especialidades.",
      })),
    };
  }

  const ids = [...new Set(specialtyIds)];
  if (ids.length !== specialtyIds.length) {
    return {
      results: ids.map((specialtyId) => ({
        specialtyId,
        status: "failed" as const,
        message: "La selección contiene especialidades repetidas. Revísala e inténtalo de nuevo.",
      })),
    };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  const userId = authData?.claims?.sub;

  if (authError || typeof userId !== "string") redirect("/login");
  const isAdmin =
    typeof authData?.claims?.email === "string" &&
    authData.claims.email.toLowerCase() === "edavid021129@gmail.com";

  const { data: accessData, error: accessError } = await supabase
    .from("user_access")
    .select("status")
    .eq("user_id", userId)
    .maybeSingle();

  if (accessError || accessData?.status !== "approved") redirect("/pending");

  const [specialtiesResult, prerequisitesResult, existingResult] = await Promise.all([
    supabase.from("specialties").select("id").in("id", ids),
    supabase
      .from("specialty_prerequisites")
      .select("specialty_id, prerequisite_specialty_id")
      .in("specialty_id", ids),
    supabase
      .from("specialty_requests")
      .select("specialty_id, status")
      .eq("user_id", userId)
      .in("specialty_id", ids)
      .in("status", ["pending", "approved"])
      .is("revoked_at", null),
  ]);

  if (specialtiesResult.error || prerequisitesResult.error || existingResult.error) {
    return {
      results: ids.map((specialtyId) => ({
        specialtyId,
        status: "failed" as const,
        message: "No se pudo verificar el catálogo y tus solicitudes. No se envió esta especialidad.",
      })),
    };
  }

  const validIds = new Set((specialtiesResult.data ?? []).map((item) => item.id));
  const accreditedIds = new Set(
    (existingResult.data ?? [])
      .filter((item) => item.status === "approved")
      .map((item) => item.specialty_id),
  );
  const existingStatuses = new Map(
    (existingResult.data ?? []).map((item) => [item.specialty_id, item.status]),
  );
  const prerequisitesBySpecialty = new Map<number, number[]>();

  for (const relation of prerequisitesResult.data ?? []) {
    const current = prerequisitesBySpecialty.get(relation.specialty_id) ?? [];
    current.push(relation.prerequisite_specialty_id);
    prerequisitesBySpecialty.set(relation.specialty_id, current);
  }

  const results: BulkSpecialtyRequestResult[] = [];

  for (const specialtyId of ids) {
    if (!validIds.has(specialtyId)) {
      results.push({ specialtyId, status: "failed", message: "La especialidad ya no está disponible en el catálogo." });
      continue;
    }

    const existingStatus = existingStatuses.get(specialtyId);
    if (existingStatus) {
      results.push({
        specialtyId,
        status: "already_exists",
        message: existingStatus === "approved" ? "Ya estaba acreditada; no se creó otra solicitud." : "Ya tenía una solicitud pendiente; no se duplicó.",
      });
      continue;
    }

    const missingPrerequisites = (prerequisitesBySpecialty.get(specialtyId) ?? [])
      .filter((prerequisiteId) => !accreditedIds.has(prerequisiteId));

    if (missingPrerequisites.length > 0) {
      results.push({
        specialtyId,
        status: "prerequisite_missing",
        message: "No se envió: debes tener acreditado su requisito previo antes de iniciar este envío.",
      });
      continue;
    }

    const { error } = await supabase.rpc("submit_specialty_request", {
      p_specialty_id: specialtyId,
    });

    if (error) {
      const message = error.message.toLocaleLowerCase("es");
      if (message.includes("ya existe")) {
        results.push({ specialtyId, status: "already_exists", message: "Ya existe una solicitud o acreditación; no se duplicó." });
      } else if (message.includes("requisito previo") || message.includes("requisitos previos")) {
        results.push({ specialtyId, status: "prerequisite_missing", message: "No se envió porque falta acreditar un requisito previo." });
      } else {
        results.push({ specialtyId, status: "failed", message: "No se pudo enviar. Puedes reintentarlo." });
      }
      continue;
    }

    results.push({ specialtyId, status: "sent", message: isAdmin ? "Especialidad marcada como completada y acreditada automáticamente." : "Solicitud individual enviada y pendiente de revisión." });
  }

  if (results.some((item) => item.status === "sent")) {
    revalidatePath("/app");
    revalidatePath("/app/solicitudes");
    revalidatePath("/admin/solicitudes");
    revalidatePath("/app/completadas");
  }

  return { results };
}
