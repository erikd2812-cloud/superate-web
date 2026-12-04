# Supérate — contrato de integración con Android

Supérate Web sigue siendo una aplicación independiente. Android también seguirá siendo independiente. Ambas aplicaciones compartirán el proyecto Supabase oficial `stzziwphennkzqhsenlo` como única fuente de información compartida.

Este documento prepara el trabajo en una rama aislada. No modifica la aplicación Web en producción ni ejecuta cambios en Supabase.

## Principios

- Mantener el funcionamiento actual de Web.
- No eliminar funciones Android para forzar paridad visual.
- Añadir capacidades que actualmente existen solo en Android cuando puedan operar sobre datos compartidos.
- Conservar funciones exclusivas de Android (por ejemplo, sus temas personalizados) solo en Android.
- Mantener las firmas RPC existentes compatibles o migrar ambos clientes de forma coordinada.
- Las funciones exclusivas de Android pueden guardar su estado operativo en el mismo proyecto Supabase, aunque Web no necesite presentar la misma interfaz.

## Extensiones que se deben incorporar al backend compartido

La auditoría comparativa de Supabase oficial y DEV detectó capacidades de Android que no existen en el backend oficial actual:

- Sesiones de dispositivos y revocación segura.
- Estado de autorización versionado, suspensión/bloqueo/reactivación.
- Roles, grupos y permisos administrativos por área.
- Auditoría administrativa privada.
- Historial de revisión y notas privadas de registros, incluidas operaciones por lote.
- Bandeja de notificaciones y registro de tokens push Android.
- Feedback de usuarios y gestión administrativa.
- Manifiesto firmado de insignias y versión de catálogo.
- Idempotencia del envío de mensajes.
- Revocación de acreditaciones con historial preservado.
- Eliminación segura de la fotografía de perfil activa.
- Actualización posterior de banderas de mensaje (por ejemplo, comunicado), además de la acción actual de fijar.

Estas extensiones deben ser aditivas. El contrato actual de `user_access`, `specialty_requests`, `community_*` y `profile_photo_assets` no se debe romper.

## Acreditaciones

No se debe duplicar el registro canónico con una segunda tabla independiente de acreditaciones. Se ampliará `specialty_requests` con metadatos de revocación auditada. Una fila `approved` no revocada representa la acreditación activa. Web y Android deben consultar esa misma regla.

## Seguridad

- Ninguna clave `service_role` en navegador o APK.
- RLS habilitado en tablas expuestas.
- Permisos administrativos validados en servidor.
- Funciones privilegiadas con `search_path` fijo, autorización explícita y ejecución revocada a `PUBLIC/anon` cuando corresponda.
- Los tokens FCM solo se almacenan para sesiones Android activas y se revocan al cerrar/revocar sesión.
- Las credenciales de producción se inyectan en el build; nunca se confunden con DEV.

## Restricción de despliegue

Este trabajo se desarrolla en una rama separada. No se aplican migraciones, cambios de RLS, funciones, buckets ni configuración al proyecto oficial hasta contar con autorización expresa y haber validado las migraciones en un entorno aislado.


## Estado técnico de la rama de integración

- Las migraciones preparan las extensiones Android de forma aditiva; no se han aplicado al proyecto Supabase oficial.
- El manifiesto de insignias incluye 519 entradas. La comprobación comparativa confirmó que códigos, hashes y versión coinciden con DEV y cubren exactamente los 519 códigos actuales del catálogo oficial.
- `app_catalog_state` se inicializa desde la versión real del manifiesto, para que la Edge Function de manifiesto firmado no rechace el catálogo por discrepancia de versión.
- `profile_photo_assets` conserva su contrato Web y añade un campo SHA-256 nullable para que las cargas Android puedan verificar integridad sin invalidar filas existentes.
- Las cargas Web y Android pasan por el mismo trigger de Storage; Android añade SHA-256 mediante un RPC SECURITY DEFINER. Las escrituras directas a la tabla de metadatos están revocadas.
- El historial privado de cooldown de fotografías persiste aunque se elimine la foto activa, evitando que borrar y volver a subir permita saltarse el límite de 30 días.
- Las consultas Web que determinan solicitudes/acreditaciones activas excluyen filas con `revoked_at` informado. La acreditación activa sigue siendo una solicitud aprobada no revocada.
- Las funciones de manifiesto y autorización offline usan pares de claves cuya parte pública coincide exactamente con la fijada en Android.
- La auditoría estática de contratos cubre las 43 llamadas RPC del cliente Android: todas corresponden a funciones ya existentes en el backend oficial o definidas por las migraciones preparadas.
- Los seis endpoints Edge Function llamados directamente por Android existen en la rama; el despacho push se ejecuta mediante el backend y también está preparado.
- El índice único de solicitudes activas se ajusta para permitir una nueva solicitud cuando una acreditación anterior fue revocada, sin permitir duplicados pendientes o activos.

### Configuración pendiente para el despliegue autorizado

- `APK_CATALOG_PRIVATE_KEY`
- `OFFLINE_LEASE_PRIVATE_KEY`
- `FCM_SERVICE_ACCOUNT_JSON`

Estas credenciales se configuran como secretos de Supabase; no se guardan en este repositorio. Las variables estándar `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` las proporciona Supabase al runtime de Edge Functions.

La integración solo se considera lista para pasar a pruebas después de validar las migraciones y las compilaciones. El despliegue productivo, el cambio de tráfico y la eliminación de DEV son operaciones posteriores, no acciones de esta rama.

## Auditoría adicional de integración — 4 de diciembre de 2026

Durante la revisión estática de las políticas compartidas se corrigieron tres problemas antes de cualquier despliegue:

- La política de lectura de `community_messages` ahora permite a usuarios con sesión autorizada leer el chat, siempre que no estén bloqueados, y conserva el acceso administrativo por permiso. La versión anterior solo permitía el acceso a administradores.
- Se retiró una política permisiva duplicada de lectura de `app_device_sessions` que, al combinarse con la política restrictiva mediante OR de políticas permisivas, habría ampliado el acceso a sesiones propias revocadas.
- Las políticas de notificaciones, feedback, permisos, fotos y solicitudes idempotentes ahora requieren autorización de sesión activa para las lecturas/escrituras propias correspondientes.
- La migración inicial asigna explícitamente el rol `PRIMARY_ADMIN` a la cuenta administradora aprobada existente antes de crear el índice único y las funciones que dependen de ese rol. Sin esa asignación, las funciones de permisos administrativos habrían denegado el acceso.

Estas correcciones están únicamente en la rama de integración; no han sido aplicadas a Supabase oficial. La validación final de SQL en una base aislada y las pruebas de comportamiento siguen pendientes.


## Etapa 1: cierre dividido en dos subetapas

### 1A. Integración de contratos y conservación de funciones

Implementación preparada en las ramas de integración:
- Android consulta los contratos compartidos de Web para usuarios, perfiles, especialidades, solicitudes, acreditaciones y chat.
- Las capacidades exclusivas de Android se conservan mediante extensiones backend aditivas.
- Las 43 llamadas RPC revisadas del cliente Android tienen correspondencia en el esquema oficial existente o en las migraciones preparadas.
- Se conserva el catálogo de 519 insignias y su manifiesto verificado.
- No se fusiona el PR ni se despliegan cambios productivos en esta subetapa.

Estado: implementación terminada; validación final en la subetapa 1B.

### 1B. Endurecimiento y validación técnica

Para cerrar la Etapa 1 deben quedar satisfactorios:
- Reproducción local de todas las migraciones desde una base vacía.
- Chequeo Deno de las Edge Functions.
- Lint, typecheck y build de Supérate Web en esta rama.
- CI Android de la última revisión de código.
- Revisión de RLS, permisos, firmas, configuración de variantes y ausencia de dependencias de DEV en producción.

Estado: en ejecución. No se pasa a la Etapa 2 hasta que todas estas comprobaciones estén cerradas.

**Límite de seguridad:** esta rama Web no se fusionará íntegramente con producción. En la consolidación se trasladarán solo las migraciones, funciones backend y cambios mínimos de contrato necesarios; se preservará la interfaz y el comportamiento actual de Web.
