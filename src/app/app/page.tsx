import Image from "next/image";\nimport Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";

export const metadata = {
  title: "Mi espacio",
};

export default async function AppHomePage() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims) {
    redirect("/login");
  }

  const email = typeof data.claims.email === "string" ? data.claims.email : "Cuenta activa";

  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <Image src="/superate-logo.svg" alt="" width={30} height={54} className="brand-logo" priority />
          <span>supérate</span>
        </Link>
        <form action={signOut}>
          <button className="logout-button" type="submit">Cerrar sesión</button>
        </form>
      </header>
      <section className="workspace">
        <p className="eyebrow"><span className="status-dot" /> SESIÓN AUTENTICADA</p>
        <h1>Tu espacio<br /><span>Supérate.</span></h1>
        <p className="intro">Has iniciado sesión como {email}. Estamos preparando los módulos de la plataforma.</p>
        <div className="workspace-panel">
          <h2>Próximamente</h2>
          <p>El catálogo de especialidades y las herramientas de gestión se habilitarán cuando terminemos de definir sus datos y permisos.</p>
        </div>
      </section>
    </main>
  );
}
