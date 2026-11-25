import Link from "next/link";
import { updatePassword } from "@/app/actions/auth";

export const metadata = { title: "Crear nueva contraseña" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const params = await searchParams;
  return (
    <main className="auth-shell">
      <Link className="auth-brand" href="/">supérate</Link>
      <section className="auth-card">
        <p className="eyebrow">SEGURIDAD DE LA CUENTA</p>
        <h1>Nueva contraseña.</h1>
        <p className="auth-intro">Elige una contraseña de al menos 8 caracteres.</p>
        {params.result === "weak" ? <p className="form-error" role="alert">La contraseña debe tener al menos 8 caracteres.</p> : null}
        {params.result === "mismatch" ? <p className="form-error" role="alert">Las contraseñas no coinciden.</p> : null}
        {params.result === "error" ? <p className="form-error" role="alert">No se pudo actualizar la contraseña. Solicita un nuevo enlace.</p> : null}
        <form action={updatePassword} className="login-form">
          <label htmlFor="password">Nueva contraseña</label>
          <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          <label htmlFor="confirm_password">Confirmar contraseña</label>
          <input id="confirm_password" name="confirm_password" type="password" autoComplete="new-password" minLength={8} required />
          <button className="login-submit" type="submit">Guardar contraseña</button>
        </form>
      </section>
    </main>
  );
}
