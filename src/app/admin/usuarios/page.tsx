import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfilePhotos } from "@/lib/profile-photos";
import { ProfilePhoto } from "@/components/profile-photo";

export const metadata = { title: "Administrar cuentas" };

type AccessRequest = {
  user_id: string;
  display_name: string | null;
  public_name: string | null;
  username: string | null;
  status: "pending" | "approved" | "rejected" | "suspended" | "blocked";
  created_at: string;
};
type Completion = { user_id: string };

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
    .select("user_id,display_name,public_name,username,status,created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);
  const users = (data ?? []) as AccessRequest[];
  const userIds = users.map((user) => user.user_id);
  const { data: completionsData } = userIds.length
    ? await supabase.from("specialty_requests").select("user_id").in("user_id", userIds).eq("status", "approved").is("revoked_at", null)
    : { data: [] as Completion[] };
  const completionCounts = new Map<string, number>();
  for (const completion of (completionsData ?? []) as Completion[]) {
    completionCounts.set(completion.user_id, (completionCounts.get(completion.user_id) ?? 0) + 1);
  }
  const profilePhotos = await getProfilePhotos(supabase, userIds);
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
  if (page > totalPages) redirect(`/admin/usuarios?page=${totalPages}`);

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PANEL DE ADMINISTRACIÓN · PRIVADO</p>
        <h1>Usuarios registrados.</h1>
        <p className="intro">Selecciona una cuenta para consultar sus datos privados y su historial de especialidades acreditadas. Las contraseñas nunca son visibles.</p>
        {params.result === "reviewed" ? <p className="request-feedback request-success" role="status">Estado de la cuenta actualizado.</p> : null}
        {params.result === "conflict" ? <p className="request-feedback request-error" role="alert">No se pudo actualizar. Es posible que la solicitud ya haya sido revisada.</p> : null}
        {params.result === "invalid" ? <p className="form-error" role="alert">La solicitud no es válida.</p> : null}
        {error ? <div className="workspace-panel"><h2>No se pudieron cargar las cuentas</h2><p>Comprueba la conexión con Supabase.</p></div> : users.length === 0 ? <div className="workspace-panel"><h2>No hay cuentas registradas</h2></div> : (
          <div className="specialty-grid">
            {users.map((user) => (
              <Link className="specialty-card admin-user-card" href={`/admin/usuarios/${user.user_id}`} key={user.user_id}>
                <ProfilePhoto src={profilePhotos.get(user.user_id)?.url ?? null} objectKey={profilePhotos.get(user.user_id)?.objectKey ?? null} size={64} />
                <span className="specialty-level">{user.status === "pending" ? "Pendiente de aprobación" : user.status === "approved" ? "Cuenta aprobada" : user.status === "suspended" ? "Cuenta suspendida" : user.status === "blocked" ? "Cuenta bloqueada" : "Acceso rechazado"}</span>
                <h2>{user.username ? `@${user.username}` : "Usuario sin username"}</h2>
                <p><strong>Nombre real:</strong> {user.display_name || "No disponible"}</p>
                <p><strong>Nombre público:</strong> {user.public_name || "Sin configurar"}</p>
                <p><strong>Especialidades acreditadas:</strong> {completionCounts.get(user.user_id) ?? 0}</p>
                <span className="admin-user-open">Ver ficha completa →</span>
              </Link>
            ))}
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
