import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Ficha de usuario" };

type UserRecord = {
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
type ApprovedSpecialty = {
  id: number;
  submitted_at: string;
  specialty_id: number;
};

function calculateAge(dateValue: string | null) {
  if (!dateValue) return "—";
  const birth = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return "—";
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age--;
  return age >= 0 ? `${age} años` : "—";
}

export default async function AdminUserDetailPage({ params }: { params: Promise<{ userId: string }> }) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  const email = typeof authData?.claims?.email === "string" ? authData.claims.email.toLowerCase() : "";
  if (authError || !authData?.claims?.sub) redirect("/login");
  if (email !== "edavid021129@gmail.com") redirect("/app");

  const { userId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(userId)) notFound();

  const [{ data: userData, error: userError }, { data: specialtyData, error: specialtyError }] = await Promise.all([
    supabase.from("user_access").select("user_id,email,display_name,public_name,username,birth_date,country_code,phone_number,status,created_at").eq("user_id", userId).maybeSingle(),
    supabase.from("specialty_requests").select("id,submitted_at,specialty_id").eq("user_id", userId).eq("status", "approved").order("submitted_at", { ascending: false }),
  ]);
  if (userError || !userData) notFound();

  const user = userData as UserRecord;
  const specialties = (specialtyData ?? []) as ApprovedSpecialty[];
  const specialtyIds = [...new Set(specialties.map((item) => item.specialty_id))];
  const { data: specialtyNamesData, error: specialtyNamesError } = specialtyIds.length
    ? await supabase.from("specialties").select("id,name").in("id", specialtyIds)
    : { data: [] as { id: number; name: string }[], error: null };
  const specialtyNames = new Map(((specialtyNamesData ?? []) as { id: number; name: string }[]).map((item) => [item.id, item.name]));

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PANEL DE ADMINISTRACIÓN · FICHA PRIVADA</p>
        <h1>{user.username ? `@${user.username}` : user.display_name || "Usuario"}</h1>
        <p className="intro">Información de registro y especialidades aprobadas. Las contraseñas no se almacenan en esta ficha ni pueden consultarse desde el panel.</p>
        <div className="catalog-filter-actions">
          <Link className="logout-button" href="/admin/usuarios">← Volver a usuarios</Link>
          <span className="specialty-level">{user.status === "pending" ? "Pendiente" : user.status === "approved" ? "Cuenta aprobada" : "Acceso rechazado"}</span>
        </div>

        <section className="workspace-panel account-details">
          <h2>Datos de la cuenta</h2>
          <p><span>Nombre real</span><strong>{user.display_name || "—"}</strong></p>
          <p><span>Nombre público</span><strong>{user.public_name || "Sin configurar"}</strong></p>
          <p><span>Nombre de usuario</span><strong>{user.username ? `@${user.username}` : "—"}</strong></p>
          <p><span>Correo electrónico</span><strong>{user.email || "—"}</strong></p>
          <p><span>Fecha de nacimiento</span><strong>{user.birth_date || "—"} · {calculateAge(user.birth_date)}</strong></p>
          <p><span>Teléfono</span><strong>{user.country_code || ""} {user.phone_number || "—"}</strong></p>
          <p><span>Fecha de registro</span><strong>{new Date(user.created_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</strong></p>
        </section>

        <section className="catalog-section">
          <div className="catalog-heading">
            <div><p className="eyebrow">ACREDITACIONES</p><h2>Especialidades completadas</h2></div>
            <span className="catalog-count">{specialtyError || specialtyNamesError ? "—" : specialties.length} completadas</span>
          </div>
          {specialtyError || specialtyNamesError ? (
            <div className="workspace-panel"><p>No se pudo cargar el historial de especialidades.</p></div>
          ) : specialties.length === 0 ? (
            <div className="workspace-panel"><p>Este usuario todavía no tiene especialidades aprobadas.</p></div>
          ) : (
            <div className="specialty-grid">
              {specialties.map((item) => (
                <article className="specialty-card" key={item.id}>
                  <span className="specialty-level">Aprobada</span>
                  <h3>{specialtyNames.get(item.specialty_id) ?? `Especialidad #${item.specialty_id}`}</h3>
                  <p>Acreditada el {new Date(item.submitted_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
