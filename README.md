# ERP Modular

El contrato del proyecto vive en `docs/`. El código del ERP vive en `src/`.

| Carpeta o archivo | Contenido |
| --- | --- |
| `docs/` | Gobernanza: anteproyecto, stack, harness, plantilla, arranque local, SPEC y changelog. SPECs vigentes: `docs/SPEC-NUCLEO.md`, `docs/SPEC-TERCEROS.md` y `docs/SPEC-CATALOGO.md`, aprobados por Luis el 22 de diciembre de 2026, `docs/SPEC-ALMACEN.md`, aprobado por Luis el 23 de diciembre de 2026, `docs/SPEC-SERVICIO-TECNICO.md`, aprobado por Luis el 29 de diciembre de 2026 para el Hito 4, no para el Hito 5, `docs/SPEC-REPARACIONES.md`, aprobado por Luis el 29 de diciembre de 2026, y `docs/SPEC-FABRICACIONES.md`, aprobado por Luis el 29 de diciembre de 2026. El 23 de diciembre de 2026 Luis autorizó en `SPEC-CATALOGO.md` rechazar la anulación de un producto con existencia, y autorizó realinear `docs/SPEC-ALMACEN.md` con esa regla. |
| `spikes/hito1-stack/` | Spike desechable de CSP, Mantine 9, `proxy.ts`, worker y Excel. No sustituye el ERP. |
| `docker-compose.yml` | PostgreSQL 18, Valkey 8 y Caddy 2 para desarrollo. |
| `Caddyfile` | TLS local y enrutamiento hacia Next.js. |
| `src/` | Código de la aplicación. Hay núcleo operable, padrón de Terceros por empresa, padrón de Catálogo con unidades de medida, importación `.xlsx` de Terceros y Catálogo, el módulo de Almacén, la parte del Hito 4 de Servicio técnico, el módulo de Reparaciones y el módulo de Fabricaciones. El mapa de carpetas está en `docs/000B-Stack Tecnologico.md` §3.2. |

El Hito 1 está operable. El Hito 2 está operable. El Hito 3 está operable. La importación `.xlsx` de Terceros y Catálogo ya existe. El código de Almacén existe en `src/modules/inventory/` y Administración puede activar `inventory`, que nace inactivo. `docs/SPEC-ALMACEN.md` está aprobado y vigente, y cita la regla de Catálogo: un producto con existencia no se anula cuando `inventory` está activo; esa regla vive en `docs/SPEC-CATALOGO.md`.

El Hito 4 no está operable. El código de Servicio técnico para ese hito existe en `src/modules/field-service/` y Administración puede activar `field_service`, que nace inactivo. El código de Reparaciones existe en `src/modules/repairs/` y Administración puede activar `repairs`, que nace inactivo. El código de Fabricaciones existe en `src/modules/manufacturing/` y Administración puede activar `manufacturing`, que nace inactivo.

Empieza por `docs/000A-Anteproyecto.md`. El arranque local está en `docs/000E-Arranque-local.md`. El navegador entra por `https://localhost`.
