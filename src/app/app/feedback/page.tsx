import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { submitAppFeedback } from "@/app/actions/shared-features";

export const metadata = { title: "Comentarios y sugerencias" };

type FeedbackRow = {
  id: string;
  category: string;
  subject: string;
  body: string;
  status: string;
  admin_note: string | null;
  created_at: string;
};

const statusLabels: Record<string, string> = {
  open: "Recibido",
  in_progress: "En revisión",
  resolved: "Resuelto",
  closed: "Cerrado",
};

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = typeof auth?.claims?.sub === "string" ? auth.claims.sub : "";
  if (authError || !userId) redirect("/login");
  const { data: access } = await supabase.from("user_access").select("status").eq("user_id", userId).maybeSingle();
  if (access?.status !== "approved") redirect("/pending");

  const [{ data, error }, params] = await Promise.all([
    supabase.from("admin_feedback").select("id,category,subject,body,status,admin_note,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
    searchParams,
  ]);
  const items = (data ?? []) as FeedbackRow[];

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">AYUDA Y MEJORA</p>
        <h1>Comentarios y sugerencias.</h1>
        <p className="intro">Envía un problema, una sugerencia o una pregunta. Tus reportes quedan registrados para seguimiento administrativo.</p>
        {params.result === "submitted" ? <p className="request-feedback request-success" role="status">Tu comentario fue enviado.</p> : null}
        {params.result === "invalid" ? <p className="request-feedback request-error" role="alert">Revisa la categoría, el asunto y el mensaje.</p> : null}
        {params.result === "error" ? <p className="request-feedback request-error" role="alert">No se pudo enviar el comentario. Inténtalo de nuevo.</p> : null}
        <section className="workspace-panel">
          <h2>Enviar comentario</h2>
          <form action={submitAppFeedback} className="login-form">
            <label htmlFor="feedback-category">Tipo de comentario</label>
            <select id="feedback-category" name="category" required defaultValue="suggestion">
              <option value="bug">Informar de un error</option>
              <option value="suggestion">Sugerencia</option>
              <option value="question">Pregunta</option>
              <option value="other">Otro</option>
            </select>
            <label htmlFor="feedback-subject">Asunto</label>
            <input id="feedback-subject" name="subject" minLength={4} maxLength={120} required/>
            <label htmlFor="feedback-body">Descripción</label>
            <textarea id="feedback-body" name="body" minLength={10} maxLength={5000} rows={5} required/>
            <button className="login-submit" type="submit">Enviar comentario</button>
          </form>
        </section>
        <section className="catalog-section">
          <div className="catalog-heading"><div><p className="eyebrow">SEGUIMIENTO</p><h2>Tus reportes</h2></div><span className="catalog-count">{items.length} registros</span></div>
          {error ? <div className="workspace-panel"><p>No se pudo cargar el historial de comentarios.</p></div> : items.length === 0 ? <div className="workspace-panel"><p>Aún no has enviado comentarios.</p></div> : (
            <div className="specialty-grid">
              {items.map((item) => (
                <article className="specialty-card" key={item.id}>
                  <span className="specialty-level">{statusLabels[item.status] ?? item.status}</span>
                  <h3>{item.subject}</h3>
                  <p>{item.body}</p>
                  {item.admin_note ? <p><strong>Respuesta administrativa:</strong> {item.admin_note}</p> : null}
                  <p>{new Date(item.created_at).toLocaleDateString("es-ES", { dateStyle: "medium" })}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
