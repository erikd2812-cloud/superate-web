export function ProfilePhoto({ src, size = 88, alt = "Fotografía de perfil" }: {
  src: string | null;
  size?: number;
  alt?: string;
}) {
  return src ? (
    <img src={src} alt={alt} width={size} height={size} referrerPolicy="no-referrer"
      style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", border: "2px solid rgba(240,165,43,.55)", background: "#1a2730" }} />
  ) : (
    <div aria-label="Sin fotografía de perfil" role="img"
      style={{ width: size, height: size, borderRadius: "50%", display: "grid", placeItems: "center", border: "1px solid rgba(226,226,215,.2)", background: "#1a2730", color: "#f0a52b", fontSize: Math.round(size * .42), fontWeight: 700 }}>
      ◉
    </div>
  );
}
