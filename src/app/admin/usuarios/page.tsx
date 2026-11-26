import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { reviewUserAccess } from "@/app/actions/user-access";

export const metadata = { title: "Administrar cuentas" };

type AccessRequest = {
  user_id: string;
  email: string | null;
  display_name: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  const email = typeof authData?.claims?.email === "string" ? authData.claims.email.toLowerCase() : "";
  if (authError || !authData?.claims?.sub) redirect("/login");
  if (email !== "edavid021129@gmail.com") redirect("/app");

  const [{ data, error }, params] = await Promise.all([
    supabase.from("user_access").select("user_id,email,display_name,status,created_at").order("created_at", { ascending: false }).limit(300),
    searchParams,
  ]);
  const requests = (data ?? []) as AccessRequest[];
  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/app"><span>supérate</span></Link>
        <nav aria-label="Administración">
          <Link className="catalog-reset" href="/app">Catálogo</Link>
          <Link className="catalog-reset" href="/admin/solicitudes">Solicitudes de especialidades</Link>
        </nav>
      </header>
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PANEL DE ADMINISTRACIÓN</p>
        <h1>Acceso de usuarios.</h1>
        <p className="intro">Aprueba o rechaza las cuentas nuevas. Solo las cuentas aprobadas pueden acceder al catálogo y a las funciones internas.</p>
        {params.result === "reviewed" ? <p className="request-feedback request-success" role="status">Estado de la cuenta actualizado.</p> : null}
        {params.result === "conflict" ? <p className="request-feedback request-error" role="alert">No se pudo actualizar. Es posible que la solicitud ya haya sido revisada.</p> : null}
        {params.result === "invalid" ? <p className="form-error" role="alert">La solicitud no es válida.</p> : null}
        {error ? <div className="workspace-panel"><h2>No se pudieron cargar las cuentas</h2><p>Comprueba la conexión con Supabase.</p></div> : requests.length === 0 ? <div className="workspace-panel"><h2>No hay cuentas</h2></div> : (
          <div className="specialty-grid">
            {requests.map((request) => (
              <article className="specialty-card" key={request.user_id}>
                <span className="specialty-level">{request.status === "pending" ? "Pendiente" : request.status === "approved" ? "Aprobada" : "Rechazada"}</span>
                <h2>{request.display_name || "Usuario"}</h2>
                <p>{request.email || request.user_id}</p>
                <p>Registro: {new Date(request.created_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</p>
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
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
