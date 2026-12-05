import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";
import { redirect } from "next/navigation";

export const metadata = { title: "Cuenta pendiente" };

export default async function PendingPage() {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getClaims();
  if (!authData?.claims?.sub) redirect("/login");
  const { data } = await supabase.from("user_access").select("status").maybeSingle();
  if (data?.status === "approved") redirect("/app");
  return (
    <main className="auth-shell">
      <Link className="auth-brand" href="/">supérate</Link>
      <section className="auth-card">
        <p className="eyebrow">SOLICITUD RECIBIDA</p>
        <h1>Acceso pendiente.</h1>
        <p className="auth-intro">Tu correo ya fue confirmado. La administración debe aprobar tu cuenta antes de que puedas entrar al espacio de aprendizaje. Puedes cerrar esta página; tu solicitud seguirá registrada.</p>
        <form action={signOut}><button className="login-submit" type="submit">Cerrar sesión</button></form>
      </section>
    </main>
  );
}
