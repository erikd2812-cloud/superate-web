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
- Catálogo de especialidades, búsqueda, filtros y favoritos. La versión inicial del catálogo debe incluir nombre completo en español (incluido el nivel cuando corresponda), insignia original y categoría; filtros por nombre, categoría y nivel.
- Solicitudes relacionadas con especialidades y su seguimiento.
- Administración de usuarios, dispositivos y sesiones.
- Notificaciones internas y registro de auditoría.
- Gestión de especialidades completadas.
- Informes y exportación de datos.
- Copias de seguridad exclusivamente manuales: sin automatizaciones ni tareas programadas. El administrador podrá crear y restaurar copias desde el panel; se conservarán las últimas 12. La eliminación individual de copias permanece pendiente de decisión.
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
- [x] CI configurado para lint, TypeScript y build (ejecución todavía no confirmada por GitHub).
- [ ] Instalación y validación automatizada de dependencias.
- [x] Acceso de la integración de Supabase al proyecto de la organización nueva.

### Fase 1 — Auditoría funcional y diseño
- Reconstruir la especificación funcional a partir de las decisiones y configuraciones ya documentadas en conversaciones anteriores; no consultar ni depender de Floot.
- Separar los requisitos confirmados de los detalles que todavía no están documentados.
- Documentar pantallas, roles, flujos, reglas y estados utilizando las especificaciones recuperadas.
- Definir el modelo relacional y la matriz de permisos sin inventar estructuras no respaldadas.
- Revisar la fuente oficial del catálogo antes de importar especialidades. No activar especialidades automáticamente ni inventar datos. Descripciones, preguntas, actividades y prerrequisitos quedan fuera de la versión inicial del catálogo.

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


## Identidad visual

- Logotipo principal del proyecto: imagen proporcionada por el usuario el 24 de noviembre de 2026 (símbolo con llamas doradas/naranjas, cruz y formas azules).
- Este recurso identifica a Supérate Web en la portada, navegación y espacios institucionales.
- Las insignias de especialidades son recursos independientes: cada especialidad conserva su propia insignia en el catálogo y en sus vistas.
- No reutilizar el logotipo principal como insignia de especialidad ni reemplazar las insignias originales por él.
- [x] Logotipo incorporado como recurso público, conservando su composición y proporciones.
- [x] Logotipo aplicado a portada y navegación de acceso.
- [x] Icono del sitio configurado usando el mismo recurso visual.

## Estado técnico

La portada y la pantalla de acceso ya utilizan la identidad visual oficial suministrada. La imagen se mantiene separada de las insignias individuales de especialidades. El flujo de autenticación con correo y contraseña es una implementación técnica provisional: no se considera especificación final hasta verificar el método de acceso de la plataforma de referencia. Todavía requiere pruebas con credenciales reales y configuración de Auth.
