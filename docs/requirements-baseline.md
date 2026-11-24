# Base de requisitos confirmados — Supérate Web

Este documento separa las decisiones confirmadas de los aspectos que aún no tienen una especificación recuperable. No es una autorización para inventar reglas de negocio.

## 1. Alcance y separación

- Supérate Web será una aplicación web online con las capacidades funcionales de la plataforma Supérate.
- Tendrá repositorio, frontend, backend, base de datos, autenticación y almacenamiento propios.
- Repositorio: `erikd2812-cloud/superate-web`.
- Proyecto Supabase: `superate-web`, en la organización independiente Supérate Web.
- No dependerá operativamente de Floot.
- No se modificarán Floot, «Propuesta para Aimet» ni otros proyectos anteriores.

## 2. Identidad visual

- La imagen entregada por el usuario el 24 de noviembre de 2026 es el logotipo principal de Supérate Web.
- Las insignias de especialidades son recursos separados; cada especialidad conserva su insignia correspondiente.
- El logotipo principal no sustituye las insignias individuales.

## 3. Catálogo inicial de especialidades

La versión inicial del catálogo debe limitarse a:
- Nombre completo de la especialidad en español, incluyendo el nivel cuando corresponda.
- Insignia original correspondiente.
- Categoría.

Filtros requeridos:
- Búsqueda por nombre.
- Filtro por categoría.
- Filtro por nivel.

Fuera del alcance inicial del catálogo:
- Descripciones.
- Preguntas.
- Actividades.
- Prerrequisitos.
- Otros contenidos educativos.

No se deben inventar registros ni activar especialidades automáticamente. La fuente oficial y el archivo maestro deben validarse antes de importar datos.

## 4. Copias de seguridad

- Las copias de seguridad de la aplicación serán manuales.
- No se implementarán copias automáticas ni tareas programadas.
- Debe existir una función administrativa para crear copias y restaurarlas.
- La regla para eliminar copias individuales aún no está definida.

## 5. Capacidades que forman parte del objetivo, pendientes de especificación detallada

El usuario ha pedido conservar las capacidades de Supérate, incluyendo la gestión de usuarios, roles y permisos, administración, especialidades y procesos. Antes de implementar cada módulo deben concretarse sus pantallas, estados, validaciones, reglas y permisos.

## 6. Decisiones todavía no recuperadas con suficiente precisión

No crear tablas ni reglas definitivas para estos puntos hasta disponer de especificación:
- Métodos de identificación e inicio de sesión (correo, teléfono o nombre de usuario).
- Registro, aprobación, recuperación y desactivación de cuentas.
- Nombres de roles, permisos y alcance de cada rol.
- Campos y reglas del perfil.
- Flujo, estados y autorizaciones de solicitudes.
- Reglas de favoritos y especialidades completadas.
- Registro y revocación de dispositivos y sesiones.
- Eventos y retención de auditoría.
- Tipos de notificaciones y sus destinatarios.
- Informes, filtros y formatos de exportación.
- Alcance, formato, retención y restauración de las copias de seguridad.

## 7. Estado inicial verificado del backend

En la revisión del 24 de noviembre de 2026:
- El proyecto Supabase `stzziwphennkzqhsenlo` estaba activo y saludable.
- La base de datos `public` no contenía tablas de aplicación.
- No había migraciones registradas.

Por tanto, no hay un esquema previo que debamos preservar o asumir. La estructura se diseñará a partir de requisitos confirmados y se protegerá con RLS y permisos explícitos antes de habilitar acceso.

## 8. Regla de implementación

Cuando una regla no esté documentada, se registra como pendiente en vez de sustituirla por una suposición. Toda migración debe estar versionada en GitHub, revisada y probada antes de aplicarse al proyecto de producción.
