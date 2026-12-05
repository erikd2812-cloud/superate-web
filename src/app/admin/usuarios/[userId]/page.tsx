import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAdminPermission } from "@/lib/admin-access";
import { updateAdminUser } from "@/app/actions/admin-user-profile";
import { getProfilePhoto } from "@/lib/profile-photos";
import { ProfilePhotoManager } from "@/components/profile-photo-manager";
import { RevokeAccreditationForm } from "@/components/revoke-accreditation-form";
import { revokeSpecialtyAccreditation } from "@/app/actions/admin-user-profile";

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
  status: "pending" | "approved" | "rejected" | "suspended" | "blocked";
  admin_role: string | null;
  created_at: string;
};
type ApprovedSpecialty = { id: number; submitted_at: string; reviewed_at: string | null; specialty_id: number; revoked_at: string | null; revoked_by: string | null; revocation_reason: string | null };

const countries = [
  ["+53", "Cuba (+53)"], ["+1", "Estados Unidos / Canadá (+1)"], ["+34", "España (+34)"],
  ["+52", "México (+52)"], ["+54", "Argentina (+54)"], ["+55", "Brasil (+55)"],
  ["+56", "Chile (+56)"], ["+57", "Colombia (+57)"], ["+58", "Venezuela (+58)"],
  ["+591", "Bolivia (+591)"], ["+593", "Ecuador (+593)"], ["+502", "Guatemala (+502)"],
  ["+503", "El Salvador (+503)"], ["+504", "Honduras (+504)"], ["+505", "Nicaragua (+505)"],
  ["+506", "Costa Rica (+506)"], ["+507", "Panamá (+507)"], ["+51", "Perú (+51)"], ["+44", "Reino Unido (+44)"],
];

function calculateAge(dateValue: string | null) {
  if (!dateValue) return "—";
  const birth = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return "—";
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age--;
  return age >= 0 ? `${age} años` : "—";
}

const errorMessages: Record<string, string> = {
  name: "Revisa el nombre completo. Debe incluir al menos nombre y apellido.",
  public_name: "El nombre público no tiene un formato válido.",
  INVALID_USERNAME: "El username no tiene un formato válido.",
  USERNAME_TAKEN: "Ese username ya está en uso. Elige otro.",
  PASSWORD_UPDATE_FAILED_PROFILE_SAVED: "El perfil se guardó, pero no se pudo actualizar la contraseña.",
  birth_date: "Introduce una fecha de nacimiento válida.",
  password: "La contraseña nueva debe tener al menos 8 caracteres.",
  INVALID_PHONE: "El teléfono no coincide con el formato esperado para el país seleccionado.",
  INVALID_NAME: "Revisa el nombre completo.",
  INVALID_PUBLIC_NAME: "Revisa el nombre público.",
  INVALID_BIRTH_DATE: "La fecha de nacimiento no es válida.",
  INVALID_PASSWORD: "La contraseña debe tener al menos 8 caracteres.",
  FORBIDDEN: "No tienes autorización para realizar esta modificación.",
  USER_NOT_FOUND: "No se encontró la cuenta que intentas modificar.",
  PASSWORD_UPDATE_FAILED: "No se pudo actualizar la contraseña. Los datos del perfil no se modificaron.",
  PROFILE_UPDATE_FAILED: "No se pudieron guardar los datos del perfil.",
};

export default async function AdminUserDetailPage({ params, searchParams }: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ updated?: string; error?: string; photo?: string; revoked?: string; revoke_error?: string }>;
}) {
  const { supabase } = await requireAdminPermission("USERS", "VIEW");
  const { data: actorClaims } = await supabase.auth.getClaims();
  const actorId = typeof actorClaims?.claims?.sub === "string" ? actorClaims.claims.sub : "";
  const actorEmail = typeof actorClaims?.claims?.email === "string" ? actorClaims.claims.email.toLowerCase() : "";
  const { data: actorAccess } = actorId ? await supabase.from("user_access").select("admin_role,status").eq("user_id", actorId).maybeSingle() : { data: null };
  const isPrimaryAdmin = actorEmail === "edavid021129@gmail.com" && actorAccess?.admin_role === "PRIMARY_ADMIN" && actorAccess.status === "approved";
  const { data: canManageUsersData } = await supabase.rpc("has_app_permission", { p_area: "USERS", p_level: "MANAGE" });
  const canManageUsers = canManageUsersData === true;

  const { userId } = await params;
  const query = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(userId)) notFound();

  const [{ data: userData, error: userError }, { data: specialtyData, error: specialtyError }] = await Promise.all([
    supabase.from("user_access").select("user_id,email,display_name,public_name,username,birth_date,country_code,phone_number,status,admin_role,created_at").eq("user_id", userId).maybeSingle(),
    supabase.from("specialty_requests").select("id,submitted_at,reviewed_at,specialty_id,revoked_at,revoked_by,revocation_reason").eq("user_id", userId).eq("status", "approved").order("submitted_at", { ascending: false }),
  ]);
  if (userError || !userData) notFound();

  const user = userData as UserRecord;
  const profilePhoto = await getProfilePhoto(supabase, userId);
  const specialties = (specialtyData ?? []) as ApprovedSpecialty[];
  const activeSpecialties = specialties.filter((item) => !item.revoked_at);
  const specialtyIds = [...new Set(specialties.map((item) => item.specialty_id))];
  const { data: specialtyNamesData, error: specialtyNamesError } = specialtyIds.length
    ? await supabase.from("specialties").select("id,name").in("id", specialtyIds)
    : { data: [] as { id: number; name: string }[], error: null };
  const specialtyNames = new Map(((specialtyNamesData ?? []) as { id: number; name: string }[]).map((item) => [item.id, item.name]));
  const revokedByIds = [...new Set(specialties.map((item) => item.revoked_by).filter((value): value is string => Boolean(value)))];
  const { data: revokerData } = revokedByIds.length
    ? await supabase.from("user_access").select("user_id,username,public_name,display_name").in("user_id", revokedByIds)
    : { data: [] as { user_id: string; username: string | null; public_name: string | null; display_name: string | null }[] };
  const revokerNames = new Map(((revokerData ?? []) as { user_id: string; username: string | null; public_name: string | null; display_name: string | null }[])
    .map((item) => [item.user_id, item.username ? `@${item.username}` : item.public_name || item.display_name || "Administrador"]));
  const canRevokeAccreditations = isPrimaryAdmin && (user.user_id === actorId || user.admin_role === "USER" || user.admin_role === null);

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PANEL DE ADMINISTRACIÓN · FICHA PRIVADA</p>
        <h1>{user.username ? `@${user.username}` : user.display_name || "Usuario"}</h1>
        <p className="intro">Información privada y especialidades aprobadas. La contraseña nunca se muestra: puedes establecer una nueva desde el formulario administrativo.</p>
        <ProfilePhotoManager userId={user.user_id} currentUrl={profilePhoto.url} currentObjectKey={profilePhoto.objectKey} cooldownUntil={profilePhoto.cooldownUntil} isAdmin={canManageUsers} photoResult={query.photo ?? ""} />
        <div className="catalog-filter-actions">
          <Link className="logout-button" href="/admin/usuarios">← Volver a usuarios</Link>
          <span className="specialty-level">{user.status === "pending" ? "Pendiente" : user.status === "approved" ? "Cuenta aprobada" : user.status === "suspended" ? "Cuenta suspendida" : user.status === "blocked" ? "Cuenta bloqueada" : "Acceso rechazado"}</span>
        </div>

        {query.updated === "1" && <p className="request-feedback request-success">Los datos de la cuenta se actualizaron correctamente.</p>}
        {query.error && <p className="request-feedback request-error">{errorMessages[query.error] || "No se pudo guardar la información. Inténtalo de nuevo."}</p>}
        {query.revoked === "1" && <p className="request-feedback request-success">La acreditación se retiró y quedó registrada en el historial.</p>}
        {query.revoke_error && <p className="request-feedback request-error">{query.revoke_error === "forbidden" ? "No tienes autorización para retirar esta acreditación." : query.revoke_error === "dependent" ? "No se puede retirar: existen especialidades dependientes pendientes o acreditadas." : "No se pudo retirar la acreditación. Comprueba que siga activa y vuelve a intentarlo."}</p>}

        <section className="workspace-panel account-details">
          <h2>Datos de la cuenta</h2>
          <p><span>Nombre completo</span><strong>{user.display_name || "No especificado"}</strong></p>
          <p><span>Nombre público</span><strong>{user.public_name || "Sin configurar"}</strong></p>
          <p><span>Nombre de usuario</span><strong>{user.username ? `@${user.username}` : "—"}</strong></p>
          <p><span>Correo electrónico (no editable)</span><strong>{user.email || "—"}</strong></p>
          <p><span>Fecha de nacimiento</span><strong>{user.birth_date || "—"} · {calculateAge(user.birth_date)}</strong></p>
          <p><span>Teléfono</span><strong>{user.country_code || ""} {user.phone_number || "—"}</strong></p>
          <p><span>Fecha de registro</span><strong>{new Date(user.created_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</strong></p>
        </section>

        {canManageUsers ? <section className="workspace-panel admin-edit-panel">
          <p className="eyebrow">SOLO ADMINISTRACIÓN</p>
          <h2>Editar datos de la cuenta</h2>
          <p>Estos cambios también están disponibles para tu propia cuenta de administrador. El correo y el estado de aprobación no se modifican aquí. El username también es administrado exclusivamente por ti.</p>
          <form action={updateAdminUser} className="admin-user-edit-form">
            <input type="hidden" name="user_id" value={user.user_id} />
            <label>Nombre completo<input name="display_name" required minLength={5} maxLength={100} defaultValue={user.display_name ?? ""} autoComplete="name" /></label>
            <label>Nombre de usuario<input name="username" required minLength={3} maxLength={20} pattern="[a-z0-9_]{3,20}" defaultValue={user.username ?? ""} autoComplete="off" /><span className="admin-edit-hint">3–20 caracteres: letras minúsculas, números y guion bajo. Debe ser único.</span></label>
            <label>Nombre público<input name="public_name" required maxLength={40} defaultValue={user.public_name ?? ""} /></label>
            <label>Fecha de nacimiento<input name="birth_date" type="date" required max={new Date().toISOString().slice(0, 10)} defaultValue={user.birth_date ?? ""} /></label>
            <label>Código de país<select name="country_code" required defaultValue={user.country_code ?? "+53"}>{countries.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
            <label>Teléfono móvil<input name="phone_number" required inputMode="numeric" defaultValue={user.phone_number ?? ""} placeholder="Número sin código de país" /></label>
            <label>Nueva contraseña <span className="admin-edit-hint">(opcional; déjalo vacío para conservarla)</span><input name="new_password" type="password" minLength={8} autoComplete="new-password" placeholder="Mínimo 8 caracteres" /></label>
            <button className="login-submit" type="submit">Guardar cambios</button>
          </form>
        </section> : null}

        <section className="catalog-section">
          <div className="catalog-heading">
            <div><p className="eyebrow">ACREDITACIONES</p><h2>Especialidades completadas</h2></div>
            <span className="catalog-count">{specialtyError || specialtyNamesError ? "—" : activeSpecialties.length} activas · {specialties.length} históricas</span>
          </div>
          {specialtyError || specialtyNamesError ? (
            <div className="workspace-panel"><p>No se pudo cargar el historial de especialidades.</p></div>
          ) : specialties.length === 0 ? (
            <div className="workspace-panel"><p>Este usuario todavía no tiene especialidades aprobadas.</p></div>
          ) : (
            <div className="specialty-grid">
              {specialties.map((item) => {
                const revoked = Boolean(item.revoked_at);
                const specialtyName = specialtyNames.get(item.specialty_id) ?? `Especialidad #${item.specialty_id}`;
                return (
                  <article className="specialty-card" key={item.id}>
                    <span className="specialty-level">{revoked ? "Retirada" : "Acreditada"}</span>
                    <h3>{specialtyName}</h3>
                    <p>{revoked ? "Retirada el" : "Acreditada el"} {new Date(item.revoked_at ?? item.reviewed_at ?? item.submitted_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}</p>
                    {revoked ? (
                      <div className="request-feedback request-error">
                        <p><strong>Motivo:</strong> {item.revocation_reason || "No registrado"}</p>
                        <p><strong>Registrado por:</strong> {item.revoked_by ? revokerNames.get(item.revoked_by) ?? "Administrador" : "Administrador"}</p>
                      </div>
                    ) : canRevokeAccreditations ? (
                      <RevokeAccreditationForm
                        userId={user.user_id}
                        requestId={item.id}
                        username={user.username ? `@${user.username}` : user.display_name || "Usuario"}
                        specialtyName={specialtyName}
                        action={revokeSpecialtyAccreditation}
                      />
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
