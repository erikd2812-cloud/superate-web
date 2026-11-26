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

## Condiciones previas para pruebas funcionales

No iniciar pruebas de registro hasta que:
1. Las migraciones pendientes estén autorizadas y aplicadas al proyecto Supabase.
2. La Edge Function `username-login` esté desplegada con verificación JWT desactivada únicamente para este endpoint público, según `supabase/config.toml`.
3. La URL de redirección de Preview esté permitida en Supabase Auth.
4. El último build de Cloudflare Preview y la validación de GitHub Actions hayan terminado correctamente.

Las pruebas deben usar cuentas de prueba identificables y evitar datos personales reales. No se deben fusionar cambios ni desplegar a producción sin autorización explícita.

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
