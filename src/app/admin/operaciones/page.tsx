import { requireAdminPermission } from "@/lib/admin-access";
import {
  assignAdminPermissionGroup, assignAdminRole, clearAdminPermissionOverride,
  publishAdminAnnouncement, revokeAdminAccreditation, revokeAdminDeviceSession,
  setAdminPermissionOverride, setAdminUserStatus, updateAdminFeedback,
} from "@/app/actions/shared-features";

export const metadata = { title: "Operaciones administrativas" };

type Row = Record<string, string | number | boolean | null | undefined>;
function rows(value: unknown): Row[] { return Array.isArray(value) ? value as Row[] : []; }
function count(value: unknown): string { return Number(value ?? 0).toLocaleString("es-ES"); }
function date(value: unknown): string {
  if (typeof value !== "string" || !value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
}

const roles = ["USER","VIEWER","MODERATOR","COMMUNICATIONS","SPECIALTY_MANAGER","OPERATIONS_ADMIN"];
const areas = ["USERS","REGISTRATIONS","SPECIALTIES","ACCREDITATIONS","CHAT","COMMUNICATIONS","NOTIFICATIONS","SESSIONS","REPORTS","RESOURCES","AUDIT","FEEDBACK"];

export default async function AdminOperationsPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const { supabase, userId } = await requireAdminPermission("USERS", "ADMINISTER");

  const [summaryRes, sessionsRes, auditRes, feedbackRes, accreditationsRes, resourcesRes, chatRes, historyRes, groupsRes, usersRes, actorRes, params] = await Promise.all([
    supabase.rpc("admin_report_summary"),
    supabase.rpc("admin_list_device_sessions", { p_limit: 200 }),
    supabase.rpc("admin_list_audit_events", { p_limit: 200 }),
    supabase.rpc("admin_list_feedback", { p_limit: 200 }),
    supabase.rpc("admin_list_accreditations", { p_limit: 300 }),
    supabase.rpc("admin_list_badge_resources", { p_limit: 600 }),
    supabase.rpc("admin_list_chat_messages", { p_limit: 200 }),
    supabase.rpc("admin_list_registration_history", { p_limit: 200 }),
    supabase.rpc("list_admin_permission_groups"),
    supabase.from("user_access").select("user_id,username,display_name,public_name,status,admin_role,created_at").order("created_at", { ascending: false }).limit(200),
    supabase.from("user_access").select("admin_role").eq("user_id", userId).maybeSingle(),
    searchParams,
  ]);

  const summary = (summaryRes.data ?? {}) as Row;
  const sessions = rows(sessionsRes.data);
  const audits = rows(auditRes.data);
  const feedback = rows(feedbackRes.data);
  const accreditations = rows(accreditationsRes.data);
  const resources = rows(resourcesRes.data);
  const chat = rows(chatRes.data);
  const history = rows(historyRes.data);
  const groups = rows(groupsRes.data);
  const users = (usersRes.data ?? []) as Row[];
  const isPrimaryAdmin = actorRes.data?.admin_role === "PRIMARY_ADMIN";
  const hasErrors = [summaryRes, sessionsRes, auditRes, feedbackRes, accreditationsRes, resourcesRes, chatRes, historyRes, groupsRes, usersRes, actorRes].some(x => x.error);

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PANEL DE ADMINISTRACIÓN · OPERACIONES</p>
        <h1>Centro de operaciones.</h1>
        <p className="intro">Gestión administrativa compartida por Supérate Web y Android. Las acciones se validan en Supabase; esta página no sustituye las reglas de seguridad del servidor.</p>
        {params.result === "error" ? <p className="request-feedback request-error" role="alert">No se pudo completar la operación. Comprueba permisos y vuelve a intentarlo.</p> : null}
        {params.result === "invalid" ? <p className="request-feedback request-error" role="alert">Los datos enviados no son válidos.</p> : null}
        {hasErrors ? <p className="request-feedback request-error" role="alert">Algunos módulos no pudieron cargarse. Revisa la conexión y los permisos de las funciones administrativas.</p> : null}

        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">RESUMEN</p><h2>Estado de Supérate</h2></div></div>
          <div className="specialty-grid">
            {[
              ["Usuarios", summary.users_total], ["Aprobados", summary.users_approved],
              ["Pendientes", summary.users_pending], ["Suspendidos", summary.users_suspended],
              ["Bloqueados", summary.users_blocked], ["Especialidades", summary.specialties_total],
              ["Solicitudes pendientes", summary.requests_pending], ["Acreditaciones activas", summary.accreditations_active],
              ["Acreditaciones retiradas", summary.accreditations_revoked], ["Mensajes", summary.chat_messages_total],
              ["Sesiones activas", summary.sessions_active],
            ].map(([label, value]) => <article className="specialty-card" key={String(label)}><p>{label}</p><h2>{count(value)}</h2></article>)}
          </div>
        </section>

        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">CUENTAS</p><h2>Roles y estados</h2></div><span className="catalog-count">{users.length} cuentas</span></div>
          <div className="specialty-grid">
            {users.map((user) => (
              <article className="specialty-card" key={String(user.user_id ?? "")}>
                <span className="specialty-level">{user.status} · {user.admin_role ?? "USER"}</span>
                <h3>{user.username ? `@${user.username}` : user.display_name ?? "Usuario"}</h3>
                <form action={assignAdminRole} className="login-form">
                  <input type="hidden" name="user_id" value={String(user.user_id ?? "")}/>
                  <label>Rol<select name="role" defaultValue={String(user.admin_role ?? "USER")}>{roles.map(role => <option key={role} value={role}>{role}</option>)}</select></label>
                  <button className="specialty-request-button" type="submit">Guardar rol</button>
                </form>
                <form action={setAdminUserStatus} className="login-form">
                  <input type="hidden" name="user_id" value={String(user.user_id ?? "")}/>
                  <label>Estado<select name="status" defaultValue={typeof user.status === "string" && (user.status === "blocked" || user.status === "suspended") ? user.status : "approved"}><option value="approved">Aprobada / Reactivar</option><option value="suspended">Suspender</option><option value="blocked">Bloquear</option></select></label>
                  <label>Fin de suspensión (opcional)<input type="datetime-local" name="suspended_until"/></label>
                  <label>Motivo<input name="reason" minLength={3} maxLength={500} placeholder="Motivo del cambio"/></label>
                  <button className="logout-button" type="submit">Actualizar estado</button>
                </form>
                {groups.length ? <form action={assignAdminPermissionGroup} className="login-form">
                  <input type="hidden" name="user_id" value={String(user.user_id ?? "")}/>
                  <label>Grupo de permisos<select name="group_id" defaultValue=""><option value="">Seleccionar grupo…</option>{groups.map(group => <option key={String(group.id ?? "")} value={String(group.id ?? "")}>{group.display_name}</option>)}</select></label>
                  <button className="specialty-request-button" type="submit">Asignar grupo</button>
                </form> : null}
                <form action={setAdminPermissionOverride} className="login-form">
                  <input type="hidden" name="user_id" value={String(user.user_id ?? "")}/>
                  <label>Área<select name="area">{areas.map(area => <option key={area}>{area}</option>)}</select></label>
                  <label>Modo<select name="mode"><option value="LIMIT">Limitar</option><option value="DENY">Denegar</option></select></label>
                  <label>Nivel máximo<select name="maximum_level"><option value="NONE">Ninguno</option><option value="VIEW">Consultar</option><option value="MANAGE">Gestionar</option><option value="ADMINISTER">Administrar</option></select></label>
                  <button className="specialty-request-button" type="submit">Guardar restricción</button>
                </form>
                <form action={clearAdminPermissionOverride} className="login-form">
                  <input type="hidden" name="user_id" value={String(user.user_id ?? "")}/>
                  <label>Quitar restricción de área<select name="area">{areas.map(area => <option key={area}>{area}</option>)}</select></label>
                  <button className="logout-button" type="submit">Quitar override</button>
                </form>
              </article>
            ))}
          </div>
        </section>

        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">COMUNICACIONES</p><h2>Publicar comunicado</h2></div></div>
          <div className="workspace-panel">
            <form action={publishAdminAnnouncement} className="login-form">
              <label htmlFor="announcement-body">Mensaje para el chat comunitario</label>
              <textarea id="announcement-body" name="body" rows={4} maxLength={4000} required/>
              <button className="login-submit" type="submit">Publicar comunicado</button>
            </form>
          </div>
        </section>

        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">REPORTES</p><h2>Errores y sugerencias</h2></div><span className="catalog-count">{feedback.length} reportes</span></div>
          <div className="specialty-grid">
            {feedback.map(item => <article className="specialty-card" key={String(item.id ?? "")}>
              <span className="specialty-level">{item.status} · {item.category}</span><h3>{item.subject}</h3><p>{item.body}</p><p>Usuario: {item.username}</p>
              <form action={updateAdminFeedback} className="login-form">
                <input type="hidden" name="feedback_id" value={String(item.id ?? "")}/>
                <label>Estado<select name="status" defaultValue={String(item.status ?? "")}><option value="open">Recibido</option><option value="in_progress">En revisión</option><option value="resolved">Resuelto</option><option value="closed">Cerrado</option></select></label>
                <label>Nota administrativa<textarea name="admin_note" rows={2} maxLength={1000} defaultValue={String(item.admin_note ?? "")}/></label>
                <button className="specialty-request-button" type="submit">Actualizar reporte</button>
              </form>
            </article>)}
          </div>
        </section>

        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">ACREDITACIONES</p><h2>Historial de acreditaciones</h2></div><span className="catalog-count">{accreditations.length} registros</span></div>
          <div className="specialty-grid">
            {accreditations.map(item => <article className="specialty-card" key={String(item.id ?? "")}>
              <span className="specialty-level">{item.revoked_at ? "Retirada" : "Activa"}</span><h3>{item.specialty_name}</h3>
              <p>{item.username} · {item.category_name}</p><p>Acreditada: {date(item.accredited_at)}</p>
              {item.revoked_at ? <p>Retirada: {date(item.revoked_at)} · {item.revocation_reason}</p> : isPrimaryAdmin ? <form action={revokeAdminAccreditation} className="login-form">
                <input type="hidden" name="request_id" value={String(item.id ?? "")}/>
                <label>Motivo de retirada<input name="reason" minLength={3} maxLength={500} required/></label>
                <button className="logout-button" type="submit">Retirar acreditación</button>
              </form> : <p>La retirada de acreditaciones está reservada al administrador principal.</p>}
            </article>)}
          </div>
        </section>

        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">DISPOSITIVOS</p><h2>Sesiones registradas</h2></div><span className="catalog-count">{sessions.length} sesiones</span></div>
          <div className="specialty-grid">
            {sessions.map(item => <article className="specialty-card" key={String(item.session_id ?? "")}>
              <span className="specialty-level">{item.revoked_at ? "Revocada" : "Activa"}</span><h3>{item.device_label}</h3><p>{item.username} · Última actividad: {date(item.last_seen_at)}</p>
              {!item.revoked_at ? <form action={revokeAdminDeviceSession} className="login-form"><input type="hidden" name="session_id" value={String(item.session_id ?? "")}/><label>Motivo<input name="reason" minLength={3} maxLength={500} required/></label><button className="logout-button" type="submit">Revocar sesión</button></form> : null}
            </article>)}
          </div>
        </section>

        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">AUDITORÍA</p><h2>Actividad administrativa</h2></div><span className="catalog-count">{audits.length} eventos</span></div>
          <div className="specialty-grid">
            {audits.map(item => <article className="specialty-card" key={String(item.id ?? "")}><span className="specialty-level">{item.action}</span><h3>{item.actor_username || "Sistema"} → {item.target_username || "—"}</h3><p>{item.note || "Sin nota"}</p><p>{date(item.created_at)}</p></article>)}
          </div>
        </section>

        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">REGISTROS</p><h2>Historial de revisiones</h2></div><span className="catalog-count">{history.length} registros</span></div>
          <div className="specialty-grid">
            {history.map(item => <article className="specialty-card" key={String(item.review_id ?? "") || (String(item.user_id ?? "") + String(item.reviewed_at ?? ""))}><span className="specialty-level">{item.status}</span><h3>{item.username}</h3><p>Nota visible: {item.review_note || "—"}</p><p>Nota privada: {item.private_note || "—"}</p><p>{date(item.reviewed_at)}</p></article>)}
          </div>
        </section>

        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">RECURSOS</p><h2>Manifiesto de insignias</h2></div><span className="catalog-count">{resources.length} recursos</span></div>
          <div className="specialty-grid">
            {resources.map(item => <article className="specialty-card" key={String(item.specialty_code ?? "")}><span className="specialty-level">{item.specialty_code}</span><h3>{item.specialty_name}</h3><p>Catálogo v{item.catalog_version}</p><p>SHA-256: <code>{item.sha256}</code></p></article>)}
          </div>
        </section>

        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">CHAT</p><h2>Actividad comunitaria</h2></div><span className="catalog-count">{chat.length} mensajes</span></div>
          <div className="specialty-grid">
            {chat.map(item => <article className="specialty-card" key={String(item.id ?? "")}><span className="specialty-level">{item.is_announcement ? "Comunicado" : item.pinned_at ? "Fijado" : "Mensaje"}</span><h3>{item.author_username}</h3><p>{item.body}</p><p>{date(item.created_at)}</p></article>)}
          </div>
        </section>
      </section>
    </main>
  );
}
