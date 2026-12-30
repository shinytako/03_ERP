# Spike Hito 1 — resultados

Fecha: 22 de diciembre de 2026.
Entorno: Windows, Node.js 26.15.1 (el stack congela Node 24 LTS), pnpm 10.34.10.
Paquetes del spike: Next.js 16.5.3, React 19.3.1, Mantine 9.9.1, read-excel-file 9.3.32.

Este directorio es desechable. No es el ERP.

## CSP + Mantine 9 + proxy.ts

- `next build` con Turbopack terminó bien.
- Hubo que apagar `cacheComponents` (viene activo en Next 16.5.3). El nonce exige renderizado dinámico.
- Login, modal, menú, tooltip y selector abrieron bajo CSP con nonce.
- `getStyleNonce` de Mantine no basta: al abrir el modal, `react-remove-scroll` inyecta un `<style>` sin nonce y el navegador lo bloquea (`style-src-elem`).
- El cierre es `setNonce` de `get-nonce` 1.0.1, dependencia transitiva de Mantine. Después de eso: 0 violaciones CSP.
- `style-src-attr 'unsafe-inline'` sigue haciendo falta: Mantine usa atributos `style`.
- El matcher de `proxy.ts` debe incluir `/login` y `/api`, y excluir `/_next/static`, `/_next/image` y estáticos.

## Worker + Excel

Después de `next build` y `next start`, `POST /api/import` cargó el worker y leyó `fixtures/sample.xlsx` con `parseNumber: (texto) => texto`:

| Columna | Resultado |
| --- | --- |
| cantidad texto `"10.50"` | string `"10.50"` |
| cantidad numérica `10.123456` | string `"10.123456"` (no pasó por `number`) |
| fecha con formato `yyyy-mm-dd` | `Date` `2026-12-22T00:00:00.000Z` |
| fecha serial sin formato (`46378`) | string `"46378"` |

Una fecha de Excel con formato de fecha no llega como serial. Una fecha guardada como número general sí llega como serial y Zod debe rechazarla o exigir texto ISO.

Turbopack rastrea `new Worker(ruta)` si la ruta es estática. El worker debe compilarse aparte y la ruta de carga no debe quedar como un literal que el bundler reescriba, o hay que aceptar el worker empaquetado solo después de probar `next build`.

## Lo que este spike no cubrió

- Node 24 LTS (esta máquina tiene Node 26).
- Caddy con TLS local.
- Docker, PostgreSQL y Valkey (Docker no está instalado).
- Android.
