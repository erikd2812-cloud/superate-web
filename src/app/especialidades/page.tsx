import { redirect } from "next/navigation";

export const metadata = {
  title: "Especialidades",
};

// El catálogo oficial vive dentro del espacio autenticado.
// Esta ruta antigua se conserva como alias para evitar una segunda versión independiente.
export default function SpecialtiesPage() {
  redirect("/app");
}
