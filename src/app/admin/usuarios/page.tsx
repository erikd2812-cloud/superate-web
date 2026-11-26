import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { reviewUserAccess } from "@/app/actions/user-access";

export const metadata = { title: "Administrar cuentas" };

type AccessRequest = {
  user_id: string;
  email: string | null;
  display_name: string | null;
  public_name: string | null;
  username: string | null;
  birth_date: string | null;
  country_code: string | null;
  phone_number: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};
type Completion = { user_id: string; specialties: { name: string }[] | null };

function calculateAge(dateValue: string | null) {
  if (!dateValue) return "—";
  const birth = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return "—";
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age--;
  return age >= 0 ? `${age} años` : "—";
}

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ result?: string; page?: string }> }) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  const email = typeof authData?.claims?.email === "string" ? authData.claims.email.toLowerCase() : "";
  if (authError || !authData?.claims?.sub) redirect("/login");
  if (email !== "edavid021129@gmail.com") redirect("/app");

  const params = await searchParams;
  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  const pageSize = 50;
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const { data, error, count } = await supabase
    .from("user_access")
    .select("user_id,email,display_name,public_name,username,birth_date,country_code,phone_number,status,created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);
  const requests = (data ?? []) as AccessRequest[];
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
  if (page > totalPages) redirect(`/admin/usuarios?page=${totalPages}`);

  const completions: Completion[] = [];
  if (requests.length > 0) {
    const userIds = requests.map((request) => request.user_id);
    for (let offset = 0; ; offset += 1000) {
      const { data: batch, error: completionError } = await supabase
        .from("specialty_requests")
        .select("user_id,specialties(name)")
        .in("user_id", userIds)
        .eq("status", "approved")
        .order("id", { ascending: true })
        .range(offset, offset + 999);
      if (completionError) break;
      completions.push(...((batch ?? []) as Completion[]));
      if (!batch || batch.length < 1000) break;
    }
  }
  const completedByUser = new Map<string, string[]>();
  for (const item of completions) {
    const name = item.specialties?.[0]?.name;
    if (name) completedByUser.set(item.user_id, [...(completedByUser.get(item.user_id) ?? []), name]);
  }

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PANEL DE ADMINISTRACIÓN · PRIVADO</p>
        <h1>Acceso de usuarios.</h1>
        <p className="intro">Solo la administración puede consultar estos datos personales y el historial de especialidades acreditadas. Las contraseñas nunca son visibles.</p>
        {params.result === "reviewed" ? <p className="request-feedback request-success" role="status">Estado de la cuenta actualizado.</p> : null}
        {params.result === "conflict" ? <p className="request-feedback request-error" role="alert">No se pudo actualizar. Es posible que la solicitud ya haya sido revisada.</p> : null}
        {params.result === "invalid" ? <p className="form-error" role="alert">La solicitud no es válida.</p> : null}
        {error ? <div className="workspace-panel"><h2>No se pudieron cargar las cuentas</h2><p>Comprueba la conexión con Supabase.</p></div> : requests.length === 0 ? <div className="workspace-panel"><h2>No hay cuentas</h2></div> : (
          <div className="specialty-grid">
            {requests.map((request) => {
              const completedNames = completedByUser.get(request.user_id) ?? [];
              return (
                <article className="specialty-card" key={request.user_id}>
                  <span className="specialty-level">{request.status === "pending" ? "Pendiente" : request.status === "approved" ? "Aprobada" : "Rechazada"}</span>
                  <h2>{request.display_name || "Usuario"}</h2>
                  <p><strong>Nombre público:</strong> {request.public_name || "Sin configurar"}</p>
                  <p><strong>Usuario:</strong> @{request.username || "Sin configurar"}</p>
                  <p><strong>Correo:</strong> {request.email || "—"}</p>
                  <p><strong>Fecha de nacimiento:</strong> {request.birth_date || "—"} ({calculateAge(request.birth_date)})</p>
                  <p><strong>Teléfono:</strong> {request.country_code || ""} {request.phone_number || "—"}</p>
                  <p><strong>Registro:</strong> {new Date(request.created_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</p>
                  <div className="admin-completions">
                    <p><strong>Especialidades completadas y acreditadas:</strong></p>
                    {completedNames.length ? <ul>{completedNames.map((name) => <li key={name}>{name}</li>)}</ul> : <p>Ninguna por el momento.</p>}
                  </div>
                  {request.status === "pending" ? (
                    <form action={reviewUserAccess} className="login-form">
                      <input type="hidden" name="user_id" value={request.user_id} />
                      <div className="catalog-filter-actions">
                        <button className="specialty-request-button" type="submit" name="status" value="approved">Aprobar cuenta</button>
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
          <nav className="catalog-filter-actions" aria-label="Paginación de usuarios">
            {page > 1 ? <Link className="logout-button" href={`/admin/usuarios?page=${page - 1}`}>Anterior</Link> : null}
            <span>Página {page} de {totalPages} · {count ?? 0} cuentas</span>
            {page < totalPages ? <Link className="specialty-request-button" href={`/admin/usuarios?page=${page + 1}`}>Siguiente</Link> : null}
          </nav>
        ) : <p className="intro">{count ?? 0} cuentas registradas.</p>}
      </section>
    </main>
  );
}
