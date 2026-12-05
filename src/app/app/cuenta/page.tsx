import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSiteOrigin } from "@/lib/site-origin";
import { getProfilePhoto } from "@/lib/profile-photos";
import { ProfilePhotoManager } from "@/components/profile-photo-manager";

export const metadata = { title: "Mi cuenta" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ photo?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) redirect("/login");
  const { data: access } = await supabase.from("user_access")
    .select("status,email,display_name,public_name,username,birth_date,country_code,phone_number")
    .eq("user_id", data.claims.sub).maybeSingle();
  if (access?.status !== "approved") redirect("/pending");
  const profilePhoto = await getProfilePhoto(supabase, data.claims.sub);
  const { data: canManageUsers } = await supabase.rpc("has_app_permission", { p_area: "USERS", p_level: "MANAGE" });
  const isAdmin = canManageUsers === true;
  const siteOrigin = await getSiteOrigin();
  const publicUrl = access.username ? `${siteOrigin}/u/${access.username}` : null;

  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PERFIL PRIVADO</p>
        <h1>Mi cuenta.</h1>
        <p className="intro">Consulta tus datos privados. Tu nombre completo, correo, fecha de nacimiento y teléfono solo son visibles para ti y la administración.</p>
        <ProfilePhotoManager userId={data.claims.sub} currentUrl={profilePhoto.url} currentObjectKey={profilePhoto.objectKey} cooldownUntil={profilePhoto.cooldownUntil} isAdmin={isAdmin} photoResult={params.photo ?? ""} />
        <div className="workspace-panel account-details">
          <p><span>Nombre completo</span><strong>{access.display_name || "No especificado"}</strong></p>
          <p><span>Correo electrónico</span><strong>{access.email || "—"}</strong></p>
          <p><span>Fecha de nacimiento</span><strong>{access.birth_date || "—"}</strong></p>
          <p><span>Teléfono móvil</span><strong>{access.country_code || ""} {access.phone_number || "—"}</strong></p>
          <p><span>Estado de la cuenta</span><strong>Activa</strong></p>
        </div>
        <div className="workspace-panel">
          <h2>Identidad pública</h2>
          <p>Tu nombre público y tu username son administrados exclusivamente por el administrador.</p>
          <p><strong>Nombre público:</strong> {access.public_name || "Sin configurar"}</p>
          <p><strong>Username:</strong> {access.username ? `@${access.username}` : "Sin configurar"}</p>
          {publicUrl ? <p className="form-note">Tu dirección pública: <Link href={publicUrl} target="_blank" rel="noreferrer">{publicUrl}</Link></p> : <p className="form-note">Tu perfil público aún no tiene una dirección configurada.</p>}
        </div>
      </section>
    </main>
  );
}
