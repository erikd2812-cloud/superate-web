"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ProfilePhoto } from "@/components/profile-photo";

export function ProfilePhotoManager({ userId, currentUrl, currentObjectKey, cooldownUntil, isAdmin = false }: {
  userId: string;
  currentUrl: string | null;
  currentObjectKey: string | null;
  cooldownUntil: string | null;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [photoUrl, setPhotoUrl] = useState(currentUrl);
  const [activeObjectKey, setActiveObjectKey] = useState(currentObjectKey);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  async function upload(file?: File) {
    if (!file || busy) return;
    setMessage("");
    setError(false);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError(true);
      setMessage("Elige una imagen JPEG, PNG o WebP.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError(true);
      setMessage("La imagen no puede superar los 3 MB.");
      return;
    }

    const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
    const objectKey = `${userId}/${crypto.randomUUID()}.${extension}`;
    setBusy(true);

    try {
      const supabase = createClient();
      let uploadTimeout: ReturnType<typeof setTimeout> | undefined;
      const uploadRequest = supabase.storage.from("profile-photos").upload(
        objectKey,
        file,
        { upsert: false, contentType: file.type, cacheControl: "3600" },
      );
      const uploadDeadline = new Promise<never>((_, reject) => {
        uploadTimeout = setTimeout(() => reject(new Error("La carga superó los 45 segundos sin respuesta del servidor.")), 45_000);
      });
      let uploadResult: Awaited<typeof uploadRequest>;
      try {
        uploadResult = await Promise.race([uploadRequest, uploadDeadline]);
      } finally {
        if (uploadTimeout) clearTimeout(uploadTimeout);
      }
      const { error: uploadError } = uploadResult;

      if (uploadError) {
        const uploadMessage = uploadError.message.toUpperCase();
        setError(true);
        setMessage(uploadMessage.includes("PROFILE_PHOTO_COOLDOWN")
          ? "Solo puedes cambiar la fotografía una vez cada 30 días. Puedes volver a subir exactamente la misma imagen sin consumir otro cambio."
          : uploadMessage.includes("ROW-LEVEL SECURITY")
            ? "No tienes permiso para cambiar esta fotografía. Comprueba que la cuenta esté aprobada y que estés dentro del plazo permitido."
            : `No se pudo guardar la fotografía. ${uploadError.message}`);
        return;
      }

      // El trigger de Storage registra la nueva clave activa en profile_photo_assets.
      setActiveObjectKey(objectKey);
      const { data: signed, error: signedError } = await supabase.storage
        .from("profile-photos")
        .createSignedUrl(objectKey, 60 * 60);

      if (signedError || !signed?.signedUrl) {
        setError(true);
        setMessage(signedError
          ? `La imagen llegó al almacenamiento, pero no se pudo generar su vista: ${signedError.message}`
          : "La imagen llegó al almacenamiento, pero no se pudo generar su vista. Recarga la página.");
        router.refresh();
        return;
      }

      setPhotoUrl(signed.signedUrl);
      let cleanupFailed = false;
      if (activeObjectKey && activeObjectKey !== objectKey) {
        const { error: cleanupError } = await supabase.storage
          .from("profile-photos")
          .remove([activeObjectKey]);
        cleanupFailed = Boolean(cleanupError);
      }
      setError(cleanupFailed);
      setMessage(cleanupFailed
        ? "La fotografía se actualizó, pero no se pudo eliminar la anterior. La nueva ya está activa."
        : "Fotografía actualizada correctamente.");
      router.refresh();
    } catch (cause) {
      setError(true);
      const detail = cause instanceof Error && cause.message
        ? cause.message
        : "Error de conexión o respuesta inesperada del servicio.";
      setMessage(detail.includes("45 segundos")
        ? "La carga lleva más de 45 segundos sin respuesta. No selecciones otra imagen todavía: espera un minuto y recarga la página para comprobar si el servidor terminó de guardarla."
        : `No se pudo completar la carga: ${detail}. Comprueba tu conexión e inténtalo de nuevo.`);
    } finally {
      setBusy(false);
    }
  }

  const until = cooldownUntil ? new Date(cooldownUntil).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : null;
  return (
    <div className="workspace-panel" style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
      <ProfilePhoto src={photoUrl} size={104} />
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <h2 style={{ marginTop: 0 }}>Fotografía de perfil</h2>
        <p style={{ margin: "6px 0", color: "#b0b6b2", fontSize: 13, lineHeight: 1.6 }}>
          JPEG, PNG o WebP · Máximo 3 MB. {isAdmin ? "La administración puede cambiarla sin límite." : until ? `Podrás cambiarla libremente a partir del ${until}. Si vuelves a subir exactamente la misma imagen, no consume otro cambio.` : "Después de guardarla, podrás cambiarla una vez cada 30 días."}
        </p>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 8, padding: "10px 14px", borderRadius: 7, background: "#f0a52b", color: "#111820", fontSize: 12, fontWeight: 700, cursor: busy ? "wait" : "pointer", opacity: busy ? .65 : 1 }}>
          {busy ? "Guardando…" : "Elegir fotografía"}
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => { void upload(event.target.files?.[0]); event.currentTarget.value = ""; }} style={{ display: "none" }} />
        </label>
        {message ? <p role={error ? "alert" : "status"} style={{ color: error ? "#ffaaa4" : "#f0c47a", fontSize: 12, marginBottom: 0, overflowWrap: "anywhere" }}>{message}</p> : null}
      </div>
    </div>
  );
}
