import Link from "next/link";
import { registerAccount } from "@/app/actions/auth";

export const metadata = { title: "Crear cuenta" };

const messages: Record<string, string> = {
  invalid: "Comprueba tu nombre completo, nombre público, nombre de usuario y correo electrónico.",
  username_taken: "Ese nombre de usuario ya está ocupado. Elige otro.",
  phone: "Comprueba el código de país y el número de teléfono.",
  birthdate: "Introduce una fecha de nacimiento válida.",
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
        <p className="auth-intro">Completa tus datos para solicitar acceso. La administración revisará tu solicitud antes de habilitar la cuenta.</p>
        {params.result === "sent" ? (
          <div className="request-feedback request-success" role="status">
            Registro recibido. Revisa tu correo y confirma la dirección. Después, tu cuenta quedará pendiente de aprobación administrativa.
          </div>
        ) : null}
        {params.result && messages[params.result] ? <p className="form-error" role="alert">{messages[params.result]}</p> : null}
        {params.result !== "sent" ? (
          <form action={registerAccount} className="login-form">
            <label htmlFor="name">Nombre completo (privado)</label>
            <input id="name" name="name" type="text" autoComplete="name" maxLength={100} required />
            <small className="form-note">Tu nombre real. Solo tú y la administración podrán verlo.</small>
            <label htmlFor="public_name">Nombre público</label>
            <input id="public_name" name="public_name" type="text" autoComplete="nickname" minLength={2} maxLength={40} placeholder="Cómo quieres aparecer en Supérate" required />
            <small className="form-note">Este nombre aparecerá en tu perfil público. No tiene que ser tu nombre legal.</small>
            <label htmlFor="username">Nombre de usuario único</label>
            <input id="username" name="username" type="text" autoComplete="username" minLength={3} maxLength={20} pattern="[A-Za-z0-9_]{3,20}" placeholder="ej. erik_d" required />
            <small className="form-note">3–20 caracteres. Solo letras sin acentos, números y guion bajo. No puede repetirse.</small>
            <label htmlFor="email">Correo electrónico</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
            <label htmlFor="birth_date">Fecha de nacimiento</label>
            <input id="birth_date" name="birth_date" type="date" autoComplete="bday" required />
            <label htmlFor="country_code">Código de país</label>
            <select id="country_code" name="country_code" defaultValue="+53" required>
              <option value="+53">Cuba (+53)</option>
              <option value="+1">Estados Unidos / Canadá (+1)</option>
              <option value="+34">España (+34)</option>
              <option value="+52">México (+52)</option>
              <option value="+54">Argentina (+54)</option>
              <option value="+55">Brasil (+55)</option>
              <option value="+56">Chile (+56)</option>
              <option value="+57">Colombia (+57)</option>
              <option value="+58">Venezuela (+58)</option>
              <option value="+591">Bolivia (+591)</option>
              <option value="+593">Ecuador (+593)</option>
              <option value="+502">Guatemala (+502)</option>
              <option value="+503">El Salvador (+503)</option>
              <option value="+504">Honduras (+504)</option>
              <option value="+505">Nicaragua (+505)</option>
              <option value="+506">Costa Rica (+506)</option>
              <option value="+507">Panamá (+507)</option>
              <option value="+51">Perú (+51)</option>
              <option value="+44">Reino Unido (+44)</option>
            </select>
            <label htmlFor="phone_number">Número de teléfono móvil</label>
            <input id="phone_number" name="phone_number" type="tel" inputMode="numeric" autoComplete="tel-national" minLength={6} maxLength={14} pattern="[0-9 ]{6,14}" placeholder="Sin el código de país" required />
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
