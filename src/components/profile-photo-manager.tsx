"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ProfilePhoto } from "@/components/profile-photo";
import { removeProfilePhoto } from "@/app/actions/user-profile";

type FilterName = "original" | "bw" | "warm" | "cool" | "vintage";
const filters: Record<FilterName, string> = {
  original: "none",
  bw: "grayscale(1)",
  warm: "sepia(.28) saturate(1.25)",
  cool: "saturate(.85) hue-rotate(12deg)",
  vintage: "sepia(.42) contrast(.92) saturate(.8)",
};

function drawCrop(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  size: number,
  zoom: number,
  panX: number,
  panY: number,
  filter: FilterName,
) {
  const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight) * zoom;
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const x = Math.max(size - width, Math.min(0, (size - width) / 2 + panX * size / 200));
  const y = Math.max(size - height, Math.min(0, (size - height) / 2 + panY * size / 200));
  context.clearRect(0, 0, size, size);
  context.save();
  context.filter = filters[filter];
  context.drawImage(image, x, y, width, height);
  context.restore();
}

export function ProfilePhotoManager({ userId, currentUrl, currentObjectKey, cooldownUntil, isAdmin = false, photoResult = "" }: {
  userId: string;
  currentUrl: string | null;
  currentObjectKey: string | null;
  cooldownUntil: string | null;
  isAdmin?: boolean;
  photoResult?: string;
}) {
  const router = useRouter();
  const previewRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [photoUrl, setPhotoUrl] = useState(currentUrl);
  const [activeObjectKey, setActiveObjectKey] = useState(currentObjectKey);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [filter, setFilter] = useState<FilterName>("original");

  useEffect(() => {
    if (!sourceUrl) return;
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      setImageReady(true);
    };
    image.onerror = () => {
      setError(true);
      setMessage("No se pudo abrir esta imagen para editarla. Prueba con otra fotografía.");
    };
    image.src = sourceUrl;
    return () => {
      imageRef.current = null;
      URL.revokeObjectURL(sourceUrl);
    };
  }, [sourceUrl]);

  useEffect(() => {
    const canvas = previewRef.current;
    const image = imageRef.current;
    if (!canvas || !image || !imageReady) return;
    const context = canvas.getContext("2d");
    if (context) drawCrop(context, image, 260, zoom, panX, panY, filter);
  }, [imageReady, zoom, panX, panY, filter]);

  async function upload(file: File) {
    if (busy) return;
    setMessage("");
    setError(false);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError(true);
      setMessage("Elige una imagen JPEG, PNG o WebP.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError(true);
      setMessage("La imagen editada no puede superar los 3 MB.");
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

  async function confirmEditedPhoto() {
    const image = imageRef.current;
    if (!image || !selectedFile || busy) return;
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 640;
    const context = canvas.getContext("2d");
    if (!context) {
      setError(true);
      setMessage("No se pudo preparar la imagen editada.");
      return;
    }
    drawCrop(context, image, 640, zoom, panX, panY, filter);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", .9));
    if (!blob) {
      setError(true);
      setMessage("No se pudo generar la imagen recortada.");
      return;
    }
    const editedFile = new File([blob], `profile-${Date.now()}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
    setSourceUrl(null);
    setSelectedFile(null);
    setImageReady(false);
    await upload(editedFile);
  }

  function cancelEditor() {
    setSourceUrl(null);
    setSelectedFile(null);
    setImageReady(false);
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setFilter("original");
  }

  const until = cooldownUntil ? new Date(cooldownUntil).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : null;
  return (
    <>
      <div className="workspace-panel" style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
        <ProfilePhoto src={photoUrl} objectKey={activeObjectKey} size={104} />
        <div style={{ flex: "1 1 220px", minWidth: 0 }}>
          <h2 style={{ marginTop: 0 }}>Fotografía de perfil</h2>
          <p style={{ margin: "6px 0", color: "#b0b6b2", fontSize: 13, lineHeight: 1.6 }}>
            JPEG, PNG o WebP · Máximo 3 MB. {isAdmin ? "La administración puede cambiarla sin límite." : until ? `Podrás cambiarla libremente a partir del ${until}. Si vuelves a subir exactamente la misma imagen, no consume otro cambio.` : "Después de guardarla, podrás cambiarla una vez cada 30 días."}
          </p>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><label style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 8, padding: "10px 14px", borderRadius: 7, background: "#f0a52b", color: "#111820", fontSize: 12, fontWeight: 700, cursor: busy ? "wait" : "pointer", opacity: busy ? .65 : 1 }}>
            Elegir fotografía
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                  setError(true);
                  setMessage("Elige una imagen JPEG, PNG o WebP.");
                  event.currentTarget.value = "";
                  return;
                }
                if (file.size > 3 * 1024 * 1024) {
                  setError(true);
                  setMessage("La imagen no puede superar los 3 MB.");
                  event.currentTarget.value = "";
                  return;
                }
                setMessage("");
                setError(false);
                setZoom(1);
                setPanX(0);
                setPanY(0);
                setFilter("original");
                setImageReady(false);
                setSelectedFile(file);
                setSourceUrl(URL.createObjectURL(file));
              }
              event.currentTarget.value = "";
            }} style={{ display: "none" }} />
          </label>
          {activeObjectKey ? <form action={removeProfilePhoto}><input type="hidden" name="user_id" value={userId}/><button type="submit" disabled={busy} style={{ marginTop: 8, padding: "10px 14px", borderRadius: 7, border: "1px solid rgba(255,255,255,.25)", background: "transparent", color: "#fff", fontSize: 12, fontWeight: 700, opacity: busy ? .65 : 1 }}>Eliminar fotografía</button></form> : null}
          </div>
          {photoResult ? <p role="status" style={{ color: photoResult === "removed" ? "#f0c47a" : "#ffaaa4", fontSize: 12 }}>{photoResult === "removed" ? "Fotografía eliminada." : photoResult === "cooldown" ? "Solo puedes cambiar o eliminar tu fotografía una vez cada 30 días." : photoResult === "cleanup" ? "La foto se retiró del perfil, pero el archivo anterior requiere limpieza." : "No se pudo eliminar la fotografía."}</p> : null}
          {message ? <p role={error ? "alert" : "status"} style={{ color: error ? "#ffaaa4" : "#f0c47a", fontSize: 12, marginBottom: 0, overflowWrap: "anywhere" }}>{message}</p> : null}
        </div>
      </div>

      {selectedFile && sourceUrl ? (
        <div role="dialog" aria-modal="true" aria-labelledby="profile-photo-editor-title" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.82)", display: "grid", placeItems: "center", padding: 16 }}>
          <section className="workspace-panel" style={{ width: "min(100%, 440px)", maxHeight: "92vh", overflowY: "auto", background: "#17232b", border: "1px solid rgba(240,165,43,.35)", borderRadius: 14, padding: 20 }}>
            <h2 id="profile-photo-editor-title" style={{ marginTop: 0 }}>Editar fotografía</h2>
            <p style={{ color: "#b0b6b2", fontSize: 13, lineHeight: 1.5 }}>Ajusta el recorte cuadrado y elige un filtro. Así se verá tu fotografía de perfil.</p>
            <div style={{ width: 260, height: 260, maxWidth: "100%", margin: "12px auto 18px", borderRadius: 12, overflow: "hidden", background: "#0d151b", border: "1px solid rgba(255,255,255,.15)" }}>
              <canvas ref={previewRef} width={260} height={260} style={{ width: "100%", height: "100%", display: "block" }} />
            </div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 12 }}>Filtro
              <select value={filter} onChange={(event) => setFilter(event.target.value as FilterName)} style={{ display: "block", width: "100%", marginTop: 6, padding: 10, borderRadius: 7 }}>
                <option value="original">Original</option>
                <option value="bw">Blanco y negro</option>
                <option value="warm">Cálido</option>
                <option value="cool">Frío</option>
                <option value="vintage">Vintage suave</option>
              </select>
            </label>
            <label style={{ display: "block", fontSize: 12, marginBottom: 10 }}>Zoom
              <input type="range" min="1" max="3" step=".05" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} style={{ display: "block", width: "100%" }} />
            </label>
            <label style={{ display: "block", fontSize: 12, marginBottom: 10 }}>Mover horizontalmente
              <input type="range" min="-100" max="100" step="1" value={panX} onChange={(event) => setPanX(Number(event.target.value))} style={{ display: "block", width: "100%" }} />
            </label>
            <label style={{ display: "block", fontSize: 12, marginBottom: 14 }}>Mover verticalmente
              <input type="range" min="-100" max="100" step="1" value={panY} onChange={(event) => setPanY(Number(event.target.value))} style={{ display: "block", width: "100%" }} />
            </label>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" disabled={busy} onClick={cancelEditor} style={{ padding: "10px 14px", borderRadius: 7, border: "1px solid rgba(255,255,255,.25)", background: "transparent", color: "#fff" }}>Cancelar</button>
              <button type="button" disabled={busy || !imageReady} onClick={() => void confirmEditedPhoto()} style={{ padding: "10px 14px", borderRadius: 7, border: 0, background: "#f0a52b", color: "#111820", fontWeight: 700, opacity: busy || !imageReady ? .6 : 1 }}>{busy ? "Guardando…" : "Usar esta foto"}</button>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
