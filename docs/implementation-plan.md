# Plan de implementación de Supérate Web

## Principios no negociables

1. Esta aplicación tendrá infraestructura, autenticación, base de datos y almacenamiento propios.
2. No dependerá de Floot ni hará llamadas a la aplicación original para funcionar.
3. Los proyectos y repositorios anteriores no se modificarán.
4. No se migrarán datos ni se crearán tablas basándose en inventarios aproximados.
5. La seguridad se diseñará antes de exponer datos: RLS en cada tabla expuesta, permisos explícitos y pruebas por rol.

## Inventario funcional preliminar

La meta del producto es reproducir las capacidades de la plataforma Supérate existente, no solamente su apariencia. El inventario que aparece aquí es una guía de auditoría, no una especificación cerrada:

- Registro, acceso, cierre de sesión y gestión de cuentas.
- Perfiles, roles y aprobación administrativa de cuentas.
- Catálogo de especialidades, búsqueda, filtros y favoritos.
- Solicitudes relacionadas con especialidades y su seguimiento.
- Administración de usuarios, dispositivos y sesiones.
- Notificaciones internas y registro de auditoría.
- Gestión de especialidades completadas.
- Informes y exportación de datos.
- Copias de seguridad y restauración manual segura.
- Comportamiento adaptable para móvil y escritorio.

Antes de implementar cada módulo se verificará su flujo real, reglas de negocio, permisos, validaciones y estados. No se asumirán tablas ni campos por el nombre de una función.

## Fases

### Fase 0 — Fundamentos (en curso)
- [x] Repositorio independiente.
- [x] Next.js App Router y TypeScript.
- [x] Clientes Supabase para navegador y servidor.
- [x] Renovación de sesión SSR mediante proxy.
- [x] Variables de entorno documentadas sin secretos.
- [x] Página inicial adaptable.
- [x] Pantalla de inicio de sesión con correo y contraseña.
- [x] Ruta privada inicial y cierre de sesión.
- [x] CI configurado para lint, TypeScript y build (pendiente de primera ejecución verificada).
- [ ] Instalación y validación automatizada de dependencias.
- [ ] Acceso de la integración de Supabase al proyecto de la organización nueva.

### Fase 1 — Auditoría funcional y diseño
- Auditar la aplicación de referencia en modo de solo lectura.
- Documentar pantallas, roles, flujos, reglas y estados.
- Definir modelo relacional y matriz de permisos.
- Revisar la fuente oficial del catálogo antes de importar especialidades.

### Fase 2 — Backend seguro
- Crear migraciones versionadas.
- Definir RLS y grants explícitos.
- Configurar Auth, perfiles y políticas de Storage.
- Probar acceso permitido y denegado para cada rol.

### Fase 3 — Módulos de producto
- Implementar catálogo, favoritos y solicitudes.
- Implementar administración, auditoría y notificaciones.
- Implementar informes y operaciones manuales de respaldo/restauración.

### Fase 4 — Validación y publicación
- Pruebas de integración, seguridad y experiencia móvil.
- Configurar hosting y variables de entorno de producción.
- Desplegar primero a un entorno de prueba; producción solo tras validación.

## Estado técnico

La página de inicio actual es provisional. No representa aún los módulos funcionales ni implica que la autenticación o la base de datos estén configuradas. El proyecto Supabase debe quedar accesible a la integración de desarrollo antes de crear y verificar las migraciones.
