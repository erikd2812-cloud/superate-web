import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { savePublicName, saveUsername } from "@/app/actions/user-profile";
import { getSiteOrigin } from "@/lib/site-origin";

export const metadata = { title: "Mi cuenta" };

const messages: Record<string, string> = {
  saved: "Tu nombre de usuario se guardó correctamente.",
  taken: "Ese nombre de usuario ya está ocupado. Elige otro.",
  invalid: "Usa entre 3 y 20 caracteres: letras sin acentos, números o guion bajo.",
  error: "No se pudo actualizar el nombre de usuario.",
  public_name_saved: "Tu nombre público se actualizó correctamente.",
  public_name_invalid: "El nombre público debe tener entre 2 y 40 caracteres.",
  public_name_error: "No se pudo actualizar el nombre público.",
};

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) redirect("/login");
  const [{ data: access }, params] = await Promise.all([
    supabase.from("user_access").select("status,email,display_name,public_name,username,birth_date,country_code,phone_number").eq("user_id", data.claims.sub).maybeSingle(),
    searchParams,
  ]);
  if (access?.status !== "approved") redirect("/pending");
  const siteOrigin = await getSiteOrigin();
  const publicUrl = access.username ? `${siteOrigin}/u/${access.username}` : null;
  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PERFIL PRIVADO</p>
        <h1>Mi cuenta.</h1>
        <p className="intro">Gestiona tu identidad pública y consulta tus datos privados. Tu nombre completo, correo, fecha de nacimiento y teléfono solo son visibles para ti y la administración.</p>
        
        <div className="workspace-panel account-details">
          <p><span>Nombre completo</span><strong>{access.display_name || "No especificado"}</strong></p>
          <p><span>Correo electrónico</span><strong>{access.email || "—"}</strong></p>
          <p><span>Fecha de nacimiento</span><strong>{access.birth_date || "—"}</strong></p>
          <p><span>Teléfono móvil</span><strong>{access.country_code || ""} {access.phone_number || "—"}</strong></p>
          <p><span>Estado de la cuenta</span><strong>Activa</strong></p>
        </div>
        <div className="workspace-panel">
          <h2>Nombre público</h2>
          <p>Este nombre aparece en tu perfil público. No tiene que coincidir con tu nombre legal.</p>
          <form action={savePublicName} className="login-form">
            <label htmlFor="public_name">Nombre público</label>
            <input id="public_name" name="public_name" type="text" minLength={2} maxLength={40} defaultValue={access.public_name || ""} required />
            <small className="form-note">Entre 2 y 40 caracteres. Puedes cambiarlo cuando quieras.</small>
            <button className="login-submit" type="submit">Guardar nombre público</button>
          </form>
        </div>
        <div className="workspace-panel">
          <h2>Nombre de usuario</h2>
          <p>Tu identificador es único y también forma parte de la dirección pública de tu perfil. La página pública muestra únicamente tu nombre público.</p>
          <form action={saveUsername} className="login-form">
            <label htmlFor="username">Nombre de usuario</label>
            <input id="username" name="username" type="text" autoComplete="username" minLength={3} maxLength={20} pattern="[A-Za-z0-9_]{3,20}" defaultValue={access.username || ""} placeholder="ej. erik_d" required />
            <small className="form-note">3–20 caracteres. Solo letras sin acentos, números y guion bajo. No puede repetirse.</small>
            <button className="login-submit" type="submit">Guardar nombre de usuario</button>
          </form>
          {publicUrl ? <p className="form-note">Tu dirección pública: <Link href={publicUrl} target="_blank" rel="noreferrer">{publicUrl}</Link></p> : <p className="form-note">Configura tu nombre de usuario para activar tu dirección pública.</p>}
        </div>
      </section>
    </main>
  );
}        <div className="workspace-panel">\n          <h2>Identidad pública</h2>\n          <p>Tu nombre público y tu username son administrados exclusivamente por el administrador. Puedes consultar aquí la dirección pública de tu perfil.</p>\n          <p><strong>Nombre público:</strong> {access.public_name || "Sin configurar"}</p>\n          <p><strong>Username:</strong> {access.username ? `@${access.username}` : "Sin configurar"}</p>\n          {publicUrl ? <p className="form-note">Tu dirección pública: <Link href={publicUrl} target="_blank" rel="noreferrer">{publicUrl}</Link></p> : <p className="form-note">Tu perfil público aún no tiene una dirección configurada.</p>}\n        </div>\n
