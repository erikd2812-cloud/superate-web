import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminPermission } from "@/lib/admin-access";
import { reviewSpecialtyRequest } from "@/app/actions/admin";

export const metadata = { title: "Administración de solicitudes" };

type RequestRow = {
  id: number;
  user_id: string;
  specialty_id: number;
  status: "pending" | "approved" | "rejected" | "cancelled";
  submitted_at: string;
  revoked_at: string | null;
  revocation_reason: string | null;
};
type Applicant = { user_id: string; username: string | null; display_name: string | null };

export default async function AdminRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string; page?: string }>;
}) {
  const { supabase } = await requireAdminPermission("ACCREDITATIONS", "VIEW");

  const params = await searchParams;
  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  const pageSize = 50;
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const { data, error, count } = await supabase
    .from("specialty_requests")
    .select("id, user_id, specialty_id, status, submitted_at, revoked_at, revocation_reason", { count: "exact" })
    .order("submitted_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  const requests = (data ?? []) as RequestRow[];
  const specialtyIds = [...new Set(requests.map((request) => request.specialty_id))];
  const { data: specialtyNamesData } = specialtyIds.length
    ? await supabase.from("specialties").select("id,name").in("id", specialtyIds)
    : { data: [] as { id: number; name: string }[] };
  const specialtyNames = new Map(((specialtyNamesData ?? []) as { id: number; name: string }[]).map((item) => [item.id, item.name]));
  const applicantIds = [...new Set(requests.map((request) => request.user_id))];
  const { data: applicantsData } = applicantIds.length
    ? await supabase.from("user_access").select("user_id,username,display_name").in("user_id", applicantIds)
    : { data: [] as Applicant[] };
  const applicants = new Map(((applicantsData ?? []) as Applicant[]).map((item) => [item.user_id, item]));
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
  if (page > totalPages) redirect(`/admin/solicitudes?page=${totalPages}`);

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PANEL DE ADMINISTRACIÓN</p>
        <h1>Revisión de solicitudes.</h1>
        <p className="intro">Solo la cuenta administrativa autorizada puede aprobar o rechazar solicitudes.</p>
        {params.result === "reviewed" ? <p className="request-feedback request-success" role="status">La solicitud fue revisada.</p> : null}
        {params.result === "conflict" ? <p className="request-feedback request-error" role="alert">La solicitud ya no está pendiente o no pudo actualizarse.</p> : null}
        {params.result === "invalid" ? <p className="request-feedback request-error" role="alert">Los datos enviados no son válidos.</p> : null}
        {error ? (
          <div className="workspace-panel"><h2>No se pudieron cargar las solicitudes</h2><p>Comprueba la conexión con Supabase.</p></div>
        ) : requests.length === 0 ? (
          <div className="workspace-panel"><h2>No hay solicitudes</h2><p>Las nuevas solicitudes aparecerán aquí.</p></div>
        ) : (
          <div className="specialty-grid">
            {requests.map((request) => {
              const applicant = applicants.get(request.user_id);
              const applicantLabel = applicant?.username ? `@${applicant.username}` : applicant?.display_name || "Usuario sin nombre";
              return (
                <article className="specialty-card" key={request.id}>
                  <span className="specialty-level">{request.revoked_at ? "Acreditación retirada" : request.status === "pending" ? "Pendiente" : request.status === "approved" ? "Aprobada" : request.status === "rejected" ? "Rechazada" : "Cancelada"}</span>
                  <h2>{specialtyNames.get(request.specialty_id) ?? `Especialidad #${request.specialty_id}`}</h2>
                  <p>Solicitante: <strong>{applicantLabel}</strong></p>
                  <p>Solicitud #{request.id} · {new Date(request.submitted_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</p>
                  {request.revoked_at ? <p className="specialty-prerequisite request-rejection-note">Motivo de retirada: {request.revocation_reason || "Sin observaciones adicionales."}</p> : null}
                  {request.revoked_at ? <p>Retirada el {new Date(request.revoked_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</p> : null}
                  {request.status === "pending" ? (
                    <form action={reviewSpecialtyRequest} className="login-form">
                      <input type="hidden" name="request_id" value={request.id} />
                      <label htmlFor={`note-${request.id}`}>Observación (opcional)</label>
                      <textarea id={`note-${request.id}`} name="review_note" rows={2} maxLength={1000} placeholder="Escribe una observación para el solicitante..." />
                      <div className="catalog-filter-actions">
                        <button className="specialty-request-button" type="submit" name="status" value="approved">Aprobar</button>
                        <button className="logout-button" type="submit" name="status" value="rejected">Rechazar</button>
                      </div>
                    </form>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
        {totalPages > 1 ? (
          <nav className="catalog-filter-actions" aria-label="Paginación de solicitudes">
            {page > 1 ? <Link className="logout-button" href={`/admin/solicitudes?page=${page - 1}`}>Anterior</Link> : null}
            <span>Página {page} de {totalPages} · {count ?? 0} solicitudes</span>
            {page < totalPages ? <Link className="specialty-request-button" href={`/admin/solicitudes?page=${page + 1}`}>Siguiente</Link> : null}
          </nav>
        ) : <p className="intro">{count ?? 0} solicitudes registradas.</p>}
      </section>
    </main>
  );
}
