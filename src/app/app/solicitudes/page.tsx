import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Mis solicitudes" };

type SpecialtyRequest = {
  id: number;
  status: "pending" | "approved" | "rejected" | "cancelled";
  submitted_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  specialties: { name: string }[];
};

const statusLabels: Record<SpecialtyRequest["status"], string> = {
  pending: "Pendiente de revisión",
  approved: "Aprobada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
};

export default async function MyRequestsPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims?.sub) redirect("/login");

  const { data: accessData } = await supabase.from("user_access").select("status").eq("user_id", authData.claims.sub).maybeSingle();
  if (accessData?.status !== "approved") redirect("/pending");

  const email = typeof authData.claims.email === "string" ? authData.claims.email.toLowerCase() : "";
  const isAdmin = email === "edavid021129@gmail.com";

  const { data, error } = await supabase
    .from("specialty_requests")
    .select("id, status, submitted_at, reviewed_at, review_note, specialties(name)")
    .eq("user_id", authData.claims.sub)
    .order("submitted_at", { ascending: false });

  const requests = (data ?? []) as SpecialtyRequest[];

  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/"><span>supérate</span></Link>
        <nav aria-label="Navegación principal">
          <Link className="catalog-reset" href="/app">Catálogo</Link>
        </nav>
      </header>
      <section className="workspace catalog-workspace">
        <p className="eyebrow">SEGUIMIENTO</p>
        <h1>{isAdmin ? "Mis especialidades." : "Mis solicitudes."}</h1>
        <p className="intro">{isAdmin ? "Aquí aparecen las especialidades que has marcado como completadas y que cumplen sus requisitos previos." : "Consulta el estado de las especialidades que has solicitado."}</p>
        {error ? (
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
            {requests.map((request) => (
              <article className="specialty-card" key={request.id}>
                <span className="specialty-level">{statusLabels[request.status]}</span>
                <h2>{request.specialties?.[0]?.name ?? "Especialidad"}</h2>
                <p>Enviada: {new Date(request.submitted_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</p>
                {request.reviewed_at ? <p>Revisada: {new Date(request.reviewed_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</p> : null}
                {request.review_note ? <p className="specialty-prerequisite">Nota: {request.review_note}</p> : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
