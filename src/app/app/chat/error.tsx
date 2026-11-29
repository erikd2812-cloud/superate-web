"use client";

export default function ChatError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main style={{maxWidth:720,margin:"60px auto",padding:"24px",color:"var(--text, #fff)"}}>
      <p style={{color:"#e7b83f",fontWeight:800,letterSpacing:1}}>COMUNIDAD SUPÉRATE</p>
      <h1>No se pudo abrir el chat</h1>
      <p>La pantalla encontró un error al iniciarse. El detalle técnico aparece abajo para poder corregirlo sin adivinar.</p>
      <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",padding:16,borderRadius:10,background:"rgba(0,0,0,.25)",fontSize:12}}>{error.message || "Error de cliente sin mensaje."}{error.digest ? "\nCódigo: "+error.digest : ""}</pre>
      <button type="button" onClick={() => reset()} style={{marginTop:16,padding:"10px 16px",borderRadius:8}}>Volver a intentar</button>
    </main>
  );
}
