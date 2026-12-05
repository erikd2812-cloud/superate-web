import Image from "next/image";
import Link from "next/link";
import { LoginForm } from "./login-form";

export const metadata = {
  title: "Iniciar sesión",
};

export default function LoginPage() {
  return (
    <main className="auth-shell">
      <Link className="auth-brand" href="/">
        <Image src="/superate-logo.png" alt="Supérate" width={44} height={44} className="brand-logo" priority />
        <span>supérate</span>
      </Link>
      <section className="auth-card">
        <p className="eyebrow">TU ESPACIO DE APRENDIZAJE</p>
        <h1>Bienvenido.</h1>
        <p className="auth-intro">Inicia sesión para continuar en Supérate.</p>
        <LoginForm />
      </section>
      <p className="auth-footnote">Supérate Web · Plataforma independiente</p>
    </main>
  );
}
