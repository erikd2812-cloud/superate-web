"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function ProfilePhoto({ src, objectKey = null, size = 88, alt = "Fotografía de perfil" }: {
  src: string | null;
  objectKey?: string | null;
  size?: number;
  alt?: string;
}) {
  const [displaySrc, setDisplaySrc] = useState(src);
  const refreshAttempted = useRef(false);

  useEffect(() => {
    setDisplaySrc(src);
    refreshAttempted.current = false;
  }, [src, objectKey]);

  async function refreshExpiredImage() {
    if (!objectKey || refreshAttempted.current) {
      setDisplaySrc(null);
      return;
    }
    refreshAttempted.current = true;
    try {
      const supabase = createClient();
      const { data, error } = await supabase.storage
        .from("profile-photos")
        .createSignedUrl(objectKey, 60 * 60);
      if (error || !data?.signedUrl) {
        setDisplaySrc(null);
        return;
      }
      setDisplaySrc(data.signedUrl);
    } catch {
      setDisplaySrc(null);
    }
  }

  return displaySrc ? (
    <img key={displaySrc} src={displaySrc} alt={alt} width={size} height={size}
      referrerPolicy="no-referrer" onError={() => void refreshExpiredImage()}
      style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", border: "2px solid rgba(240,165,43,.55)", background: "#1a2730" }} />
  ) : (
    <div aria-label="Sin fotografía de perfil" role="img"
      style={{ width: size, height: size, borderRadius: "50%", display: "grid", placeItems: "center", border: "1px solid rgba(226,226,215,.2)", background: "#1a2730", color: "#f0a52b", fontSize: Math.round(size * .42), fontWeight: 700 }}>
      ◉
    </div>
  );
}
