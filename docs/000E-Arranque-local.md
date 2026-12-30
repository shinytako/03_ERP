# 000E — Arranque local

**Estado:** séptima corrección del 22 de diciembre de 2026.  
**Archivo:** `docs/000E-Arranque-local.md`

Este documento cierra cómo se levanta el entorno de desarrollo. No redefine contratos de `000A` ni de `000B`.

## 1. Qué hay que tener instalado
- Node.js 24 LTS
- pnpm 10
- Docker Desktop, con Compose

En la máquina de trabajo del 22 de diciembre de 2026 había Node.js 26 y no había Docker. El Hito 1 no se declara operable en esa máquina hasta instalar Node 24 y Docker, o hasta que el dueño autorice otra línea de Node.

## 2. Servicios locales
`docker-compose.yml` en la raíz levanta:
- PostgreSQL 18
- Valkey 8
- Caddy 2 con TLS local

PgBouncer **no** forma parte del arranque local inicial. El cliente de PostgreSQL igual usa `prepare: false` y `set_config(..., true)` (`000B` §4.1 y §4.2). PgBouncer entra antes de desplegar.

S3-compatible entra cuando se construya el motor de importación o las evidencias, no en el primer arranque del núcleo.

## 3. Comandos previstos
Cuando exista el código del núcleo:

```
docker compose up -d
pnpm install
pnpm db:migrate
pnpm cli:bootstrap
pnpm dev
```

`pnpm db:migrate` corre con el rol de migración. `pnpm cli:bootstrap` crea la primera empresa y el primer administrador. `pnpm dev` sirve Next.js detrás de Caddy.

## 4. TLS local
Caddy termina TLS. Next.js no se publica en HTTP hacia el navegador. Queda prohibido quitar `__Host-` o `Secure` (`000B` §4.4).

Caddy entrega la IP del cliente en `X-Real-IP`. Next.js lee solo esa cabecera (`000B` §4.8).

## 5. Spike ya corrido
El spike de CSP, Mantine 9, `proxy.ts`, worker y Excel vive en `spikes/hito1-stack/`. El resultado está en `spikes/hito1-stack/RESULTS.md`. Ese spike no sustituye el código del ERP.
