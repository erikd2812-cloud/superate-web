# Supérate Web

Versión web independiente de la plataforma Supérate.

## Arquitectura inicial

- **Frontend:** Next.js App Router + TypeScript.
- **Backend y datos:** proyecto Supabase exclusivo de Supérate Web.
- **Autenticación:** Supabase Auth con sesiones SSR basadas en cookies.
- **Archivos:** Supabase Storage, bucket público `specialty-badges` para mostrar insignias oficiales. La carga de archivos no está habilitada para clientes públicos.
- **Código fuente:** este repositorio de GitHub.

Esta aplicación no depende de Floot ni comparte su infraestructura. Los proyectos anteriores permanecen separados e intactos.

## Requisitos

- Node.js 22 o superior.
- npm 10 o superior.

## Configuración local

1. Instala las dependencias:

   ```bash
   npm install
   ```

2. Copia `.env.example` como `.env.local`.
3. Completa las variables desde el proyecto Supabase **superate-web**:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
   ```

4. Inicia el servidor:

   ```bash
   npm run dev
   ```

5. Abre http://localhost:3000.

## Seguridad

- Nunca guardar claves `service_role` o `sb_secret_...` en variables `NEXT_PUBLIC_...`.
- No subir archivos `.env.local` ni credenciales al repositorio.
- Todas las tablas expuestas deberán tener RLS y políticas específicas antes de habilitar acceso desde la aplicación.
- No se desplegarán migraciones automáticamente a producción durante esta fase inicial.

## Estado

**Fase 0 — Fundamentos:** estructura inicial de Next.js, clientes Supabase para navegador/servidor, renovación de sesión y página de inicio provisional.

El catálogo conserva sus tablas y relaciones existentes. La migración `supabase/migrations/20261127000000_add_specialty_codes_and_badge_storage.sql` añade el código oficial único, permite que el nivel legado quede vacío y prepara el bucket de insignias. La ruta `/especialidades` ya consulta el catálogo por código y permanece en estado de preparación hasta importar el catálogo maestro.
