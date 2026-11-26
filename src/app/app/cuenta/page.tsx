import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Mi cuenta" };

export default async function AccountPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) redirect("/login");
  const { data: access } = await supabase.from("user_access").select("status,email,display_name").eq("user_id", data.claims.sub).maybeSingle();
  if (access?.status !== "approved") redirect("/pending");
  const email = typeof data.claims.email === "string" ? data.claims.email : "—";
  return (
    <main className="shell">
      <section className="workspace catalog-workspace">
        <p className="eyebrow">PERFIL</p>
        <h1>Mi cuenta.</h1>
        <p className="intro">Información de tu cuenta de Supérate.</p>
        <div className="workspace-panel account-details">
          <p><span>Nombre</span><strong>{access.display_name || "No especificado"}</strong></p>
          <p><span>Correo electrónico</span><strong>{access.email || email}</strong></p>
          <p><span>Estado de la cuenta</span><strong>Activa</strong></p>
        </div>
      </section>
    </main>
  );
}
