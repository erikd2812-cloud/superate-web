import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Especialidades completadas" };

type ApprovedSpecialty = {
  id: number;
  submitted_at: string;
  specialty_id: number;
};

export default async function CompletedSpecialtiesPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims?.sub) redirect("/login");

  const { data: accessData } = await supabase.from("user_access").select("status").eq("user_id", authData.claims.sub).maybeSingle();
  if (accessData?.status !== "approved") redirect("/pending");

  const { data, error, count } = await supabase
    .from("specialty_requests")
    .select("id,submitted_at,specialty_id", { count: "exact" })
    .eq("user_id", authData.claims.sub)
    .eq("status", "approved")
    .order("submitted_at", { ascending: false });
  const specialties = (data ?? []) as ApprovedSpecialty[];
  const specialtyIds = [...new Set(specialties.map((item) => item.specialty_id))];
  const { data: specialtyNamesData, error: specialtyNamesError } = specialtyIds.length
    ? await supabase.from("specialties").select("id,name").in("id", specialtyIds)
    : { data: [] as { id: number; name: string }[], error: null };
  const specialtyNames = new Map(((specialtyNamesData ?? []) as { id: number; name: string }[]).map((item) => [item.id, item.name]));

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">TU PROGRESO</p>
        <h1>Especialidades completadas.</h1>
        <p className="intro">Aquí aparecen únicamente las especialidades que han sido aprobadas y acreditadas en tu cuenta.</p>
        <div className="workspace-panel completion-summary">
          <span className="eyebrow">TOTAL ACREDITADO</span>
          <strong>{error || specialtyNamesError ? "—" : count ?? specialties.length}</strong>
          <span>especialidades completadas</span>
        </div>
        {error || specialtyNamesError ? (
          <div className="workspace-panel"><h2>No se pudo cargar tu progreso</h2><p>Comprueba la conexión con Supabase.</p></div>
        ) : specialties.length === 0 ? (
          <div className="workspace-panel"><h2>Aún no tienes especialidades acreditadas</h2><p>Cuando una solicitud sea aprobada, aparecerá automáticamente en este apartado.</p></div>
        ) : (
          <div className="specialty-grid">
            {specialties.map((item) => (
              <article className="specialty-card" key={item.id}>
                <span className="specialty-level">Aprobada</span>
                <h2>{specialtyNames.get(item.specialty_id) ?? `Especialidad #${item.specialty_id}`}</h2>
                <p>Acreditada el {new Date(item.submitted_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
