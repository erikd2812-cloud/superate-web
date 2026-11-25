"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signIn, type AuthActionState } from "@/app/actions/auth";

const initialState: AuthActionState = {};

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, initialState);

  return (
    <form action={action} className="login-form">
      <label htmlFor="email">Correo electrónico</label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="nombre@ejemplo.com"
        required
      />

      <label htmlFor="password">Contraseña</label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="current-password"
        placeholder="Tu contraseña"
        required
      />

      {state.error ? <p className="form-error" role="alert">{state.error}</p> : null}

      <button className="login-submit" type="submit" disabled={pending}>
        {pending ? "Comprobando…" : "Iniciar sesión"}
      </button>
      <p className="form-note"><Link href="/forgot-password">¿Olvidaste tu contraseña?</Link></p>
      <p className="form-note">
        El acceso se habilitará para las cuentas autorizadas por la administración de Supérate.
      </p>
    </form>
  );
}
