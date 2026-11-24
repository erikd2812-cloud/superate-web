# Base de requisitos confirmados — Supérate Web

Este documento separa las decisiones confirmadas de los aspectos que aún no tienen una especificación recuperable.

## 1. Alcance y separación
- Supérate Web será una aplicación web online con infraestructura, autenticación, base de datos y almacenamiento propios.
- Repositorio: `erikd2812-cloud/superate-web`.
- Proyecto Supabase: `superate-web`, en la organización independiente Supérate Web.
- No dependerá operativamente de Floot.
- No se modificarán Floot, «Propuesta para Aimet» ni otros proyectos anteriores.

## 2. Identidad visual
- La imagen entregada por el usuario el 24 de noviembre de 2026 es el logotipo principal.
- Las insignias de especialidades son recursos separados; cada especialidad conserva su insignia correspondiente.
- El logotipo principal no sustituye las insignias individuales.

## 3. Catálogo inicial de especialidades
La versión inicial se limita a:
- Nombre completo de la especialidad en español, incluyendo el nivel cuando corresponda.
- Insignia original correspondiente.
- Categoría.

Filtros: búsqueda por nombre y filtros por categoría y nivel.

Fuera del alcance inicial: descripciones, preguntas, actividades, prerrequisitos y otros contenidos educativos.

No se deben inventar registros ni activar especialidades automáticamente. La fuente oficial y el archivo maestro deben validarse antes de importar datos.

## 4. Copias de seguridad
- Supérate Web no tendrá una función, pantalla, botón ni módulo propio para crear, descargar, listar o restaurar copias de seguridad.
- Si el administrador necesita una copia, la gestionará manualmente desde el panel de Supabase, fuera de la aplicación.
- No se implementarán automatizaciones ni tareas programadas de copias de seguridad dentro de Supérate Web.

## 5. Capacidades objetivo pendientes de especificación detallada
El objetivo es conservar las capacidades funcionales de Supérate, incluyendo gestión de usuarios, roles y permisos, administración, especialidades y procesos. Antes de implementar cada módulo deben concretarse pantallas, estados, validaciones, reglas y permisos.

## 6. Decisiones todavía no recuperadas con suficiente precisión
No crear reglas definitivas para estos puntos hasta disponer de especificación:
- Métodos de identificación e inicio de sesión.
- Registro, aprobación, recuperación y desactivación de cuentas.
- Nombres de roles, permisos y alcance de cada rol.
- Campos y reglas del perfil.
- Flujo, estados y autorizaciones de solicitudes.
- Reglas de favoritos y especialidades completadas.
- Registro y revocación de dispositivos y sesiones.
- Eventos y retención de auditoría.
- Tipos de notificaciones y destinatarios.
- Informes, filtros y formatos de exportación.

## 7. Estado inicial verificado del backend
En la revisión del 24 de noviembre de 2026:
- El proyecto Supabase `stzziwphennkzqhsenlo` estaba activo y saludable.
- La base de datos `public` no contenía tablas de aplicación.
- No había migraciones registradas.

No hay un esquema previo que debamos preservar o asumir. La estructura se diseñará a partir de requisitos confirmados y se protegerá con RLS y permisos explícitos antes de habilitar acceso.

## 8. Regla de implementación
Cuando una regla no esté documentada, se registra como pendiente en vez de sustituirla por una suposición. Toda migración debe estar versionada en GitHub, revisada y probada antes de aplicarse al proyecto de producción.
