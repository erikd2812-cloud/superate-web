import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Supérate | Plataforma web",
    template: "%s | Supérate",
  },
  description: "Plataforma web independiente para la gestión y el aprendizaje de especialidades.",
  applicationName: "Supérate",
  icons: { icon: "/superate-logo.svg", shortcut: "/superate-logo.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#111820",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
