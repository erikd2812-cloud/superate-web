import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { reviewUserAccess, reviewUserAccessBatch } from "@/app/actions/shared-features";

export const metadata = { title: "Revisión de registros" };

type PendingUser = {
  user_id: string;
  username: string | null;
  display_name: string | null;
  public_name: string | null;
  email: string | null;
  birth_date: string | null;
  country_code: string | null;
  phone_number: string | null;
  created_at: string;
};

export default async function AdminRegistrationsPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = typeof auth?.claims?.sub === "string" ? auth.claims.sub : "";
  const email = String(auth?.claims?.email ?? "").toLowerCase();
  if (authError || !userId) redirect("/login");
  if (email !== "edavid021129@gmail.com") redirect("/app");
  const [{ data, error }, params] = await Promise.all([
    supabase.from("user_access").select("user_id,username,display_name,public_name,email,birth_date,country_code,phone_number,created_at").eq("status", "pending").order("created_at", { ascending: true }).limit(100),
    searchParams,
  ]);
  const pending = (data ?? []) as PendingUser[];

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PANEL DE ADMINISTRACIÓN · REGISTROS</p>
        <h1>Solicitudes de registro.</h1>
        <p className="intro">Revisa los datos de las cuentas pendientes. Puedes decidir individualmente o seleccionar varias para una revisión atómica en lote.</p>
        {params.result === "error" ? <p className="request-feedback request-error" role="alert">No se pudo completar la revisión. Ningún registro del lote se considera confirmado.</p> : null}
        {params.result === "invalid" ? <p className="request-feedback request-error" role="alert">La selección o los datos de revisión no son válidos.</p> : null}
        {error ? <div className="workspace-panel"><p>No se pudieron cargar los registros pendientes.</p></div> : pending.length === 0 ? <div className="workspace-panel"><h2>No hay registros pendientes</h2></div> : (
          <>
            <section className="workspace-panel">
              <h2>Revisión por lote</h2>
              <p>Selecciona hasta 100 cuentas y aplica una misma decisión y notas. La operación se ejecuta en una sola transacción: si una cuenta ya no está pendiente, el lote completo se revierte.</p>
              <form action={reviewUserAccessBatch} className="login-form">
                <div className="specialty-grid">
                  {pending.map(user => <label className="specialty-card" key={user.user_id} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <input type="checkbox" name="user_id" value={user.user_id}/>
                    <span><strong>{user.username ? `@${user.username}` : user.display_name || "Usuario"}</strong><br/>{user.email}</span>
                  </label>)}
                </div>
                <label>Decisión común<select name="status"><option value="approved">Aprobar seleccionados</option><option value="rejected">Rechazar seleccionados</option></select></label>
                <label>Motivo visible para el usuario<textarea name="review_note" rows={2} maxLength={500} placeholder="Obligatorio si se rechaza"/></label>
                <label>Nota privada administrativa<textarea name="private_note" rows={2} maxLength={1000} placeholder="Solo visible en el historial administrativo"/></label>
                <button className="login-submit" type="submit">Revisar seleccionados</button>
              </form>
            </section>
            <section className="catalog-section">
              <div className="catalog-heading"><div><p className="eyebrow">REVISIÓN INDIVIDUAL</p><h2>Datos de cada solicitante</h2></div><span className="catalog-count">{pending.length} pendientes</span></div>
              <div className="specialty-grid">
                {pending.map(user => <article className="specialty-card" key={user.user_id}>
                  <span className="specialty-level">Pendiente de aprobación</span>
                  <h3>{user.username ? `@${user.username}` : user.display_name || "Usuario"}</h3>
                  <p><strong>Nombre completo:</strong> {user.display_name || "—"}</p>
                  <p><strong>Nombre público:</strong> {user.public_name || "—"}</p>
                  <p><strong>Correo:</strong> {user.email || "—"}</p>
                  <p><strong>Nacimiento:</strong> {user.birth_date || "—"}</p>
                  <p><strong>Teléfono:</strong> {user.country_code || ""} {user.phone_number || "—"}</p>
                  <p>Registrado: {new Date(user.created_at).toLocaleString("es-ES")}</p>
                  <form action={reviewUserAccess} className="login-form">
                    <input type="hidden" name="user_id" value={user.user_id}/>
                    <label>Decisión<select name="status"><option value="approved">Aprobar</option><option value="rejected">Rechazar</option></select></label>
                    <label>Motivo visible<textarea name="review_note" rows={2} maxLength={500} placeholder="Obligatorio al rechazar"/></label>
                    <label>Nota privada<textarea name="private_note" rows={2} maxLength={1000}/></label>
                    <button className="specialty-request-button" type="submit">Guardar decisión</button>
                  </form>
                </article>)}
              </div>
            </section>
          </>
        )}
      </section>
    </main>
  );
}
