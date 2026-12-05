"use client";
import type { FormEvent } from "react";
type Props = { userId: string; requestId: number; username: string; specialtyName: string; action: (formData: FormData) => void | Promise<void> };
export function RevokeAccreditationForm({ userId, requestId, username, specialtyName, action }: Props) {
  function confirmSubmission(event: FormEvent<HTMLFormElement>) {
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (reason.length < 3 || reason.length > 500) return;
    const prompt = "Confirmar retirada de acreditación\n\nCuenta: " + username + "\nEspecialidad: " + specialtyName + "\n\nLa acreditación dejará de estar activa, pero el registro permanecerá en el historial. ¿Deseas continuar?";
    if (!window.confirm(prompt)) event.preventDefault();
  }
  return <form action={action} onSubmit={confirmSubmission} className="admin-user-edit-form">
    <input type="hidden" name="user_id" value={userId} />
    <input type="hidden" name="request_id" value={requestId} />
    <label>Motivo de retirada<textarea name="reason" required minLength={3} maxLength={500} rows={3} placeholder="Explica por qué debe retirarse esta acreditación." /></label>
    <button className="login-submit" type="submit">Retirar acreditación</button>
  </form>;
}