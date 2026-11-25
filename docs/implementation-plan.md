# Plan de implementación de Supérate Web

## Principios no negociables
1. Esta aplicación tendrá infraestructura, autenticación, base de datos y almacenamiento propios.
2. No dependerá de Floot ni hará llamadas a la aplicación original para funcionar.
3. Los proyectos y repositorios anteriores no se modificarán.
4. No se migrarán datos ni se crearán tablas basándose en inventarios aproximados.
5. La seguridad se diseñará antes de exponer datos: RLS en cada tabla expuesta, permisos explícitos y pruebas por rol.

## Inventario funcional preliminar
La meta es reproducir las capacidades funcionales de Supérate, no solamente su apariencia. Este inventario es una guía de trabajo, no una especificación cerrada:
- Registro, acceso, cierre de sesión y gestión de cuentas.
- Perfiles, roles y aprobación administrativa de cuentas.
- Catálogo de especialidades, búsqueda, filtros y favoritos. La versión inicial incluye nombre completo en español (con nivel cuando corresponda), insignia original y categoría; filtros por nombre, categoría y nivel.
- Solicitudes relacionadas con especialidades y su seguimiento.
- Administración de usuarios, dispositivos y sesiones.
- Notificaciones internas y registro de auditoría.
- Gestión de especialidades completadas.
- Informes y exportación de datos.
- Diseño adaptable a móvil y escritorio.

**Copias de seguridad:** no forman parte de Supérate Web. Si se necesita una copia, el administrador la realizará directamente desde el panel de Supabase. No se desarrollará ninguna interfaz ni operación de backup/restore dentro de la aplicación.

Antes de implementar cada módulo se verificarán sus flujos, reglas, permisos, validaciones y estados. No se asumirán tablas ni campos por el nombre de una función.

## Fases

### Fase 0 — Fundamentos
- [x] Repositorio independiente.
- [x] Next.js App Router y TypeScript.
- [x] Clientes Supabase para navegador y servidor.
- [x] Renovación de sesión SSR mediante proxy.
- [x] Variables de entorno documentadas sin secretos.
- [x] Página inicial adaptable.
- [x] Pantalla de inicio de sesión provisional con correo y contraseña.
- [x] Ruta privada inicial y cierre de sesión.
- [x] CI configurado para lint, TypeScript y build (ejecución todavía no confirmada).
- [x] Acceso de la integración de Supabase al proyecto de la organización nueva.

### Fase 1 — Requisitos y diseño
- Reconstruir la especificación a partir de decisiones y configuraciones ya documentadas; no consultar ni depender de Floot.
- Separar requisitos confirmados de detalles pendientes.
- Documentar pantallas, roles, flujos, reglas y estados.
- Definir el modelo relacional y la matriz de permisos sin inventar estructuras.
- Validar la fuente oficial del catálogo antes de importar especialidades. No activar especialidades automáticamente ni inventar datos. Descripciones, preguntas, actividades y prerrequisitos quedan fuera del catálogo inicial.

### Fase 2 — Backend seguro
- Crear migraciones versionadas.
- Definir RLS y grants explícitos.
- Configurar Auth, perfiles y políticas de Storage.
- Probar accesos permitidos y denegados para cada rol.

### Fase 3 — Módulos de producto
- Implementar catálogo, favoritos y solicitudes.
- Implementar administración, auditoría y notificaciones.
- Implementar informes y exportación según requisitos confirmados.
- No desarrollar módulo de copias de seguridad.

### Fase 4 — Validación y publicación
- Pruebas de integración, seguridad y experiencia móvil.
- Configurar hosting y variables de entorno de producción.
- Desplegar primero a un entorno de prueba; producción solo tras validación.

## Identidad visual
- Logotipo principal: imagen proporcionada por el usuario el 24 de noviembre de 2026.
- Se utiliza en portada, navegación y espacios institucionales.
- Las insignias de especialidades son recursos independientes; cada especialidad conserva su insignia.
- No reutilizar el logotipo principal como insignia de especialidad.
- [x] Logotipo incorporado como recurso público.
- [x] Logotipo aplicado a portada y navegación.
- [x] Icono del sitio configurado con el mismo recurso.

## Estado técnico
La portada y las pantallas de acceso utilizan la identidad visual suministrada. La autenticación con correo y contraseña es provisional, no una especificación final. Aún requiere validación y configuración de Auth.


## Actualización funcional — 25 de noviembre de 2026
- [x] Separación entre correo de autenticación y nombre de usuario visible (metadatos de Supabase Auth).
- [x] Cuenta administradora única identificada por edavid021129@gmail.com.
- [x] La cuenta administradora no requiere aprobación para sus permisos o configuraciones.
- [x] La cuenta administradora debe cumplir los requisitos previos igual que cualquier usuario.
- [x] La cuenta administradora acredita automáticamente una especialidad al marcarla como completada, siempre que cumpla los requisitos previos.
- [x] Las cuentas normales mantienen el flujo de solicitud pendiente y aprobación administrativa.
- [x] La regla se aplica en la función segura de Supabase; la interfaz refleja el estado.
- [ ] Confirmar la CI de los últimos cambios.
- [ ] Crear/invitar la cuenta administradora cuando el usuario lo autorice.
- [ ] Probar con una cuenta normal y la cuenta administradora real, incluidos casos con y sin requisitos previos.
