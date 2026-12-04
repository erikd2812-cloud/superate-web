import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Especialidades completadas" };

type ApprovedRequest = {
  id: number;
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_note: string | null;
  specialty_id: number;
};
type SpecialtyInfo = {
  id: number;
  name: string;
  category_id: number | null;
  badge_path: string | null;
};
type Category = { id: number; name: string };

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

export default async function CompletedSpecialtiesPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims?.sub) redirect("/login");

  const { data: accessData } = await supabase
    .from("user_access")
    .select("status")
    .eq("user_id", authData.claims.sub)
    .maybeSingle();
  if (accessData?.status !== "approved") redirect("/pending");

  const { data, error, count } = await supabase
    .from("specialty_requests")
    .select("id, submitted_at, reviewed_at, reviewed_by, review_note, specialty_id", { count: "exact" })
    .eq("user_id", authData.claims.sub)
    .eq("status", "approved")
    .is("revoked_at", null)
    .order("reviewed_at", { ascending: false, nullsFirst: false })
    .order("submitted_at", { ascending: false });

  const requests = (data ?? []) as ApprovedRequest[];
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

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">TU PROGRESO</p>
        <h1>Especialidades completadas.</h1>
        <p className="intro">Aquí aparecen únicamente las especialidades que han sido aprobadas y acreditadas en tu cuenta.</p>
        <div className="workspace-panel completion-summary">
          <span className="eyebrow">TOTAL ACREDITADO</span>
          <strong>{hasError ? "—" : count ?? requests.length}</strong>
          <span>especialidades completadas</span>
        </div>
        {hasError ? (
          <div className="workspace-panel"><h2>No se pudo cargar tu progreso</h2><p>Comprueba la conexión con Supabase y vuelve a intentarlo.</p></div>
        ) : requests.length === 0 ? (
          <div className="workspace-panel"><h2>Aún no tienes especialidades acreditadas</h2><p>Cuando una solicitud sea aprobada, aparecerá automáticamente en este apartado.</p></div>
        ) : (
          <div className="specialty-grid">
            {requests.map((item) => {
              const specialty = specialtyMap.get(item.specialty_id);
              const category = specialty?.category_id == null ? null : categoryMap.get(specialty.category_id);
              const badgePath = specialty?.badge_path?.replace(/^\/+/, "").trim();
              const badgeUrl = badgePath
                ? supabase.storage.from("specialty-badges").getPublicUrl(badgePath).data.publicUrl
                : null;
              const accreditationDate = item.reviewed_at ?? item.submitted_at;
              const reviewerLabel = item.reviewed_by
                ? "Administrador Supérate"
                : item.review_note?.toLowerCase().includes("acreditación automática")
                  ? "Acreditación automática de la cuenta administradora"
                  : "Administrador no identificado";

              return (
                <article className="specialty-card" key={item.id}>
                  <div className="specialty-card-top">
                    <div className="specialty-badge">
                      {badgeUrl ? (
                        <img src={badgeUrl} alt={`Insignia de ${specialty?.name ?? "la especialidad"}`} width={76} height={76} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                      ) : <span aria-label="Insignia no disponible">✦</span>}
                    </div>
                    <span className="specialty-level">Aprobada</span>
                  </div>
                  <h2>{specialty?.name ?? `Especialidad #${item.specialty_id}`}</h2>
                  <p>{category?.name ?? "Categoría no asociada"}</p>
                  <p className="request-detail">Acreditada el {formatDate(accreditationDate)}</p>
                  <p className="request-detail">Aprobada por: {reviewerLabel}</p>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
