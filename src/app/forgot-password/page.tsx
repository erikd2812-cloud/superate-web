import Link from "next/link";
import { requestPasswordReset } from "@/app/actions/auth";

export const metadata = { title: "Recuperar contraseña" };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const params = await searchParams;
  return (
    <main className="auth-shell">
      <Link className="auth-brand" href="/login">supérate</Link>
      <section className="auth-card">
        <p className="eyebrow">RECUPERACIÓN DE ACCESO</p>
        <h1>Recupera tu cuenta.</h1>
        <p className="auth-intro">Introduce el correo asociado a tu cuenta. Si existe, recibirás un enlace para restablecer la contraseña.</p>
        {params.result === "sent" ? <p className="request-feedback request-success" role="status">Si el correo está registrado, recibirás instrucciones para recuperar el acceso.</p> : null}
        {params.result === "invalid" ? <p className="form-error" role="alert">Introduce un correo válido.</p> : null}
        {params.result === "error" ? <p className="form-error" role="alert">No se pudo iniciar la recuperación. Inténtalo más tarde.</p> : null}
        <form action={requestPasswordReset} className="login-form">
          <label htmlFor="email">Correo electrónico</label>
          <input id="email" name="email" type="email" autoComplete="email" required />
          <button className="login-submit" type="submit">Enviar enlace</button>
        </form>
      </section>
      <p className="auth-footnote"><Link href="/login">Volver al inicio de sesión</Link></p>
    </main>
  );
}
