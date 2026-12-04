import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { BulkSpecialtyRequests } from "@/components/bulk-specialty-requests";

export const metadata = { title: "Mis solicitudes" };

type SpecialtyRequest = {
  id: number;
  specialty_id: number;
  status: "pending" | "approved" | "rejected" | "cancelled";
  revoked_at: string | null;
  revocation_reason: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_note: string | null;
};
type SpecialtyInfo = {
  id: number;
  name: string;
  category_id: number | null;
  badge_path: string | null;
};
type Category = { id: number; name: string };

const statusLabels: Record<SpecialtyRequest["status"], string> = {
  pending: "Pendiente",
  approved: "Aprobada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
};

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

export default async function MyRequestsPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims?.sub) redirect("/login");

  const { data: accessData } = await supabase
    .from("user_access")
    .select("status")
    .eq("user_id", authData.claims.sub)
    .maybeSingle();
  if (accessData?.status !== "approved") redirect("/pending");

  const email = typeof authData.claims.email === "string" ? authData.claims.email.toLowerCase() : "";
  const isAdmin = accessData?.admin_role === "PRIMARY_ADMIN";

  const { data, error } = await supabase
    .from("specialty_requests")
    .select("id, specialty_id, status, submitted_at, reviewed_at, reviewed_by, review_note, revoked_at, revocation_reason")
    .eq("user_id", authData.claims.sub)
    .order("submitted_at", { ascending: false })
    .order("id", { ascending: false });

  const requests = (data ?? []) as SpecialtyRequest[];
  const specialtyIds = [...new Set(requests.map((item) => item.specialty_id))];
  const { data: specialtyData, error: specialtyError } = specialtyIds.length
    ? await supabase
        .from("specialties")
        .select("id, name, category_id, badge_path")
        .in("id", specialtyIds)
    : { data: [] as SpecialtyInfo[], error: null };
  const specialtyRows = (specialtyData ?? []) as SpecialtyInfo[];
  const categoryIds = [...new Set(specialtyRows.map((item) => item.category_id).filter((id): id is number => id !== null))];
  const { data: categoryData, error: categoryError } = categoryIds.length
    ? await supabase.from("specialty_categories").select("id, name").in("id", categoryIds)
    : { data: [] as Category[], error: null };

  const specialtyMap = new Map(specialtyRows.map((item) => [item.id, item]));
  const categoryMap = new Map(((categoryData ?? []) as Category[]).map((item) => [item.id, item]));
  const hasError = Boolean(error || specialtyError || categoryError);

  const [catalogResult, allCategoriesResult, prerequisiteResult] = await Promise.all([
    supabase.from("specialties").select("id, name, category_id, prerequisite_name").order("name").limit(1000),
    supabase.from("specialty_categories").select("id, name").order("sort_order"),
    supabase.from("specialty_prerequisites").select("specialty_id, prerequisite_specialty_id"),
  ]);
  const catalogRows = catalogResult.data ?? [];
  const catalogNameMap = new Map(catalogRows.map((item) => [item.id, item.name]));
  const catalogCategoryMap = new Map((allCategoriesResult.data ?? []).map((item) => [item.id, item.name]));
  const prerequisiteMap = new Map<number, number[]>();
  for (const relation of prerequisiteResult.data ?? []) {
    const current = prerequisiteMap.get(relation.specialty_id) ?? [];
    current.push(relation.prerequisite_specialty_id);
    prerequisiteMap.set(relation.specialty_id, current);
  }
  const requestStatusMap = new Map<number, "pending" | "approved">(requests.flatMap((item): [number, "pending" | "approved"][] => item.status === "pending" || (item.status === "approved" && item.revoked_at === null) ? [[item.specialty_id, item.status]] : []));
  const bulkSpecialties = catalogRows.map((item) => {
    const prerequisiteIds = prerequisiteMap.get(item.id) ?? [];
    const linkedNames = prerequisiteIds
      .map((id) => catalogNameMap.get(id))
      .filter((name): name is string => Boolean(name));
    const prerequisiteNames = linkedNames.length > 0
      ? linkedNames
      : item.prerequisite_name?.trim()
        ? [item.prerequisite_name.trim()]
        : [];
    return {
      id: item.id,
      name: item.name,
      categoryName: item.category_id == null
        ? "Categoría no asociada"
        : catalogCategoryMap.get(item.category_id) ?? "Categoría no asociada",
      prerequisiteNames,
      prerequisiteIds,
      status: requestStatusMap.get(item.id) ?? null,
    };
  });
  const bulkCatalogError = Boolean(catalogResult.error || allCategoriesResult.error || prerequisiteResult.error);

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">SEGUIMIENTO</p>
        <h1>{isAdmin ? "Mis especialidades." : "Mis solicitudes."}</h1>
        <p className="intro">{isAdmin ? "Aquí aparecen las especialidades que has marcado como completadas y que cumplen sus requisitos previos." : "Consulta el estado de las especialidades que has solicitado."}</p>
        {bulkCatalogError ? (
          <div className="workspace-panel">
            <h2>No se pudo cargar la lista para solicitudes múltiples</h2>
            <p>El seguimiento de tus solicitudes sigue disponible. Inténtalo de nuevo más tarde.</p>
          </div>
        ) : (
          <BulkSpecialtyRequests
            specialties={bulkSpecialties}
            accreditedIds={requests.filter((item) => item.status === "approved" && item.revoked_at === null).map((item) => item.specialty_id)}
          />
        )}
        {hasError ? (
          <div className="workspace-panel">
            <h2>No se pudieron cargar tus solicitudes</h2>
            <p>Vuelve a intentarlo más tarde.</p>
          </div>
        ) : requests.length === 0 ? (
          <div className="workspace-panel">
            <h2>Aún no tienes solicitudes</h2>
            <p>{isAdmin ? "Cuando marques una especialidad como completada y cumplas sus requisitos previos, aparecerá aquí acreditada." : "Cuando solicites una especialidad, podrás seguir aquí su revisión."}</p>
            <Link className="primary-action" href="/app">Explorar especialidades</Link>
          </div>
        ) : (
          <div className="specialty-grid">
            {requests.map((request) => {
              const specialty = specialtyMap.get(request.specialty_id);
              const category = specialty?.category_id == null ? null : categoryMap.get(specialty.category_id);
              const badgePath = specialty?.badge_path?.replace(/^\/+/, "").trim();
              const badgeUrl = badgePath
                ? supabase.storage.from("specialty-badges").getPublicUrl(badgePath).data.publicUrl
                : null;

              return (
                <article className="specialty-card" key={request.id}>
                  <div className="specialty-card-top">
                    <div className="specialty-badge">
                      {badgeUrl ? (
                        <img src={badgeUrl} alt={`Insignia de ${specialty?.name ?? "la especialidad"}`} width={76} height={76} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                      ) : <span aria-label="Insignia no disponible">✦</span>}
                    </div>
                    <span className="specialty-level">{request.revoked_at ? "Acreditación retirada" : statusLabels[request.status]}</span>
                  </div>
                  <h2>{specialty?.name ?? `Especialidad #${request.specialty_id}`}</h2>
                  <p>{category?.name ?? "Categoría no asociada"}</p>
                  <p className="request-detail">Solicitada el {formatDate(request.submitted_at)}</p>
                  {request.status === "approved" && request.reviewed_at ? (
                    <p className="request-detail">Aprobada el {formatDate(request.reviewed_at)}</p>
                  ) : null}
                  {request.revoked_at ? <p className="specialty-prerequisite request-rejection-note">Motivo de retirada: {request.revocation_reason || "Sin observaciones adicionales."}</p> : null}\n                  {request.status === "rejected" ? (
                    <>
                      {request.reviewed_at ? <p className="request-detail">Rechazada el {formatDate(request.reviewed_at)}</p> : null}
                      {request.review_note ? <p className="specialty-prerequisite request-rejection-note">Motivo del rechazo: {request.review_note}</p> : <p className="request-status-detail">La solicitud fue rechazada sin observaciones adicionales.</p>}
                    </>
                  ) : null}
                  {request.revoked_at && request.revoked_at ? <p className="request-detail">Retirada el {formatDate(request.revoked_at)}</p> : null}\n                  {request.status === "cancelled" ? (
                    <p className="request-status-detail">Solicitud cancelada.</p>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
