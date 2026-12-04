import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { markAllNotificationsRead, markNotificationRead } from "@/app/actions/shared-features";

export const metadata = { title: "Notificaciones" };

type NotificationRow = {
  notification_id: string;
  notification_type: string;
  title: string;
  body: string;
  target_type: string | null;
  target_id: string | null;
  created_at: string;
  read_at: string | null;
};

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = typeof auth?.claims?.sub === "string" ? auth.claims.sub : "";
  if (authError || !userId) redirect("/login");
  const { data: access } = await supabase.from("user_access").select("status").eq("user_id", userId).maybeSingle();
  if (access?.status !== "approved") redirect("/pending");

  const [{ data, error }, { data: unread }] = await Promise.all([
    supabase.rpc("list_my_notifications", { p_limit: 100, p_before: null }),
    supabase.rpc("count_my_unread_notifications"),
  ]);
  const notifications = (Array.isArray(data) ? data : []) as NotificationRow[];
  const unreadCount = Number(unread ?? 0);
  const params = await searchParams;

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">TU ACTIVIDAD</p>
        <h1>Notificaciones.</h1>
        <p className="intro">Avisos de tu cuenta, solicitudes, acreditaciones y actividad de la comunidad.</p>
        {params.result === "read" ? <p className="request-feedback request-success" role="status">Notificación actualizada.</p> : null}
        <div className="catalog-filter-actions">
          <span className="catalog-count">{unreadCount} sin leer</span>
          {unreadCount > 0 ? <form action={markAllNotificationsRead}><button className="logout-button" type="submit">Marcar todas como leídas</button></form> : null}
        </div>
        {error ? (
          <div className="workspace-panel"><h2>No se pudieron cargar las notificaciones</h2><p>Comprueba tu conexión e inténtalo de nuevo.</p></div>
        ) : notifications.length === 0 ? (
          <div className="workspace-panel"><h2>No tienes notificaciones</h2><p>Los avisos nuevos aparecerán aquí.</p></div>
        ) : (
          <div className="specialty-grid">
            {notifications.map((item) => (
              <article className="specialty-card" key={item.notification_id} style={{ opacity: item.read_at ? .78 : 1 }}>
                <span className="specialty-level">{item.read_at ? "Leída" : "Nueva"} · {item.notification_type.replaceAll("_", " ")}</span>
                <h2>{item.title}</h2>
                <p>{item.body}</p>
                <p>{new Date(item.created_at).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" })}</p>
                {!item.read_at ? (
                  <form action={markNotificationRead}>
                    <input type="hidden" name="notification_id" value={item.notification_id}/>
                    <button className="specialty-request-button" type="submit">Marcar como leída</button>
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
