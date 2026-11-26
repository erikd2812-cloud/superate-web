# Pruebas de Supérate Web en Cloudflare Preview

## Entorno

- Rama: `feature/usernames`
- Preview: https://feature-usernames-superate-web.edavid021129.workers.dev
- Producción: https://superate-web.edavid021129.workers.dev
- Proyecto Supabase utilizado: `stzziwphennkzqhsenlo`

El Preview aísla el código y la configuración del Worker, pero no tiene una base Supabase separada. Cuando se habilite la conexión, utilizará el proyecto Supabase existente. Por tanto, las pruebas de registro y solicitudes escribirán datos en esa base compartida.

## Configuración de Preview

`cloudflare.config.ts` asigna al Preview únicamente:
- URL pública de Supabase.
- Clave publicable de Supabase.

No se configura ni se expone la clave `service_role` en el Worker Preview.

## URL de redirección de Auth

Antes de probar confirmación de correo o recuperación de contraseña, Supabase Auth debe aceptar esta URL en su lista de Redirect URLs:

`https://feature-usernames-superate-web.edavid021129.workers.dev/**`

La URL canónica del sitio de producción debe permanecer como Site URL.

## Estado al 26 de noviembre de 2026

- Las cinco migraciones de esta rama ya están aplicadas al proyecto Supabase `stzziwphennkzqhsenlo`.
- La Edge Function `username-login` está desplegada y activa (versión 1), con `verify_jwt=false` solo para este endpoint público.
- La función permite CORS únicamente desde el dominio de producción y el dominio Preview.
- Los grants de los RPC de edición de perfil fueron verificados: `anon` no puede ejecutarlos; `authenticated` sí.
- El perfil público conserva acceso anónimo intencional y devuelve únicamente el nombre público de cuentas aprobadas.

## Condiciones pendientes antes de pruebas funcionales

1. Añadir manualmente en Supabase Auth > URL Configuration esta Redirect URL: `https://feature-usernames-superate-web.edavid021129.workers.dev/**`. Mantener la Site URL de producción sin cambios.
2. Esperar a que la última validación de GitHub Actions y el build Preview de Cloudflare terminen correctamente.

Las pruebas usarán la base de datos real compartida del proyecto Supabase. Crear cuentas de prueba escribirá datos reales en esa base. Evitar datos personales reales. No fusionar el PR ni desplegar la web a producción sin autorización explícita.

## Lista de pruebas funcionales

- [ ] Registro con nombre legal, nombre público, usuario único, correo, fecha de nacimiento, teléfono y contraseña.
- [ ] Código de país predeterminado +53 y validación del número móvil cubano.
- [ ] Confirmación del correo y estado pendiente.
- [ ] Bloqueo del catálogo y de las funciones internas mientras la cuenta esté pendiente.
- [ ] Aprobación y rechazo desde la cuenta administradora.
- [ ] Inicio de sesión con correo y con nombre de usuario.
- [ ] Rechazo del acceso para cuentas no aprobadas.
- [ ] Datos privados visibles solo para el titular y la administración.
- [ ] Perfil público que muestre únicamente el nombre público.
- [ ] Solicitud de especialidad por un usuario normal y revisión administrativa.
- [ ] Acreditación automática de la cuenta administradora, respetando todos los prerrequisitos.
- [ ] Intento de llamar directamente a la RPC desde una cuenta pendiente; debe ser rechazado.
- [ ] Paginación del panel de usuarios y del panel de solicitudes administrativas.
