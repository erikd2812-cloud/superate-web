import Link from "next/link";
import { registerAccount } from "@/app/actions/auth";

export const metadata = { title: "Crear cuenta" };

const messages: Record<string, string> = {
  invalid: "Comprueba tu nombre y correo electrónico.",
  weak: "La contraseña debe tener al menos 8 caracteres.",
  mismatch: "Las contraseñas no coinciden.",
  exists: "Ya existe una cuenta con ese correo. Inicia sesión o recupera tu contraseña.",
  error: "No se pudo crear la cuenta. Inténtalo de nuevo más tarde.",
};

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const params = await searchParams;
  return (
    <main className="auth-shell">
      <Link className="auth-brand" href="/">supérate</Link>
      <section className="auth-card">
        <p className="eyebrow">ÚNETE A SUPÉRATE</p>
        <h1>Crear cuenta.</h1>
        <p className="auth-intro">Regístrate para solicitar acceso a la plataforma. La administración revisará tu solicitud antes de habilitar tu cuenta.</p>
        {params.result === "sent" ? (
          <div className="request-feedback request-success" role="status">
            Registro recibido. Revisa tu correo y confirma la dirección. Después, tu cuenta quedará pendiente de aprobación administrativa.
          </div>
        ) : null}
        {params.result && messages[params.result] ? <p className="form-error" role="alert">{messages[params.result]}</p> : null}
        {params.result !== "sent" ? (
          <form action={registerAccount} className="login-form">
            <label htmlFor="name">Nombre completo</label>
            <input id="name" name="name" type="text" autoComplete="name" maxLength={80} required />
            <label htmlFor="email">Correo electrónico</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
            <label htmlFor="password">Contraseña</label>
            <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
            <label htmlFor="confirm_password">Confirmar contraseña</label>
            <input id="confirm_password" name="confirm_password" type="password" autoComplete="new-password" minLength={8} required />
            <button className="login-submit" type="submit">Solicitar cuenta</button>
          </form>
        ) : null}
      </section>
      <p className="auth-footnote"><Link href="/login">Ya tengo una cuenta · Iniciar sesión</Link></p>
    </main>
  );
}
