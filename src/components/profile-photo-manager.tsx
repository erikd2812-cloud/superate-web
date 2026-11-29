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
    if (!file) return;
    setMessage("");
    setError(false);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError(true); setMessage("Elige una imagen JPEG, PNG o WebP."); return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError(true); setMessage("La imagen no puede superar los 3 MB."); return;
    }
    const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
    const objectKey = `${userId}/${crypto.randomUUID()}.${extension}`;
    setBusy(true);
    const supabase = createClient();
    const { error: uploadError } = await supabase.storage.from("profile-photos").upload(
      objectKey, file, { upsert: false, contentType: file.type, cacheControl: "3600" },
    );
    if (uploadError) {
      setError(true);
      const uploadMessage = uploadError.message.toUpperCase();
      setMessage(uploadMessage.includes("PROFILE_PHOTO_COOLDOWN")
        ? "Solo puedes cambiar la fotografía una vez cada 30 días. Puedes volver a subir exactamente la misma imagen sin consumir otro cambio."
        : uploadMessage.includes("ROW-LEVEL SECURITY")
          ? "No tienes permiso para cambiar esta fotografía. Comprueba que la cuenta esté aprobada y que estés dentro del plazo permitido."
          : "No se pudo guardar la fotografía. Tu fotografía anterior permanece intacta.");
      setBusy(false);
      return;
    }

    setActiveObjectKey(objectKey);
    const { error: cleanupError } = activeObjectKey
      ? await supabase.storage.from("profile-photos").remove([activeObjectKey])
      : { error: null };
    const { data: signed, error: signedError } = await supabase.storage
      .from("profile-photos").createSignedUrl(objectKey, 60 * 60);

    if (signedError || !signed?.signedUrl) {
      setError(true);
      setMessage("La fotografía se guardó, pero no se pudo actualizar su vista. Recarga la página.");
    } else {
      setPhotoUrl(signed.signedUrl);
      setError(Boolean(cleanupError));
      setMessage(cleanupError
        ? "La fotografía se actualizó, pero no se pudo eliminar la anterior. Ya no es visible y se podrá limpiar después."
        : "Fotografía actualizada correctamente.");
    }
    setBusy(false);
    router.refresh();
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
        {message ? <p role={error ? "alert" : "status"} style={{ color: error ? "#ffaaa4" : "#f0c47a", fontSize: 12, marginBottom: 0 }}>{message}</p> : null}
      </div>
    </div>
  );
}
