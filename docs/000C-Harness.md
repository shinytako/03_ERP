# 000C — Reglas de Trabajo y Frenos para la IA (ERP Modular)

**Estado:** autorizado por el dueño el 21 de diciembre de 2026. Séptima corrección del 22 de diciembre de 2026.  
**Archivo:** `docs/000C-Harness.md`

## 1. Propósito
Frenos para desarrollar con IA bajo un dueño de negocio. Si el chat pide romper `000A`, `000B`, `000C`, `000D` o el SPEC del módulo, **ganan los documentos**: detenerse y preguntar. Si un SPEC contradice `000A` o `000B`, se corrige el SPEC solo con autorización del dueño.

**Fuente única de verdad:** este archivo no copia fórmulas, topes, firmas ni parámetros. Cita la sección.

## 2. Alcance
v1 = núcleo + Terceros + Catálogo + Almacén + Servicio técnico + Reparaciones + Fabricaciones. Lo demás no se construye. Fronteras: `000A` sección 8. Hitos: `000A` sección 4.

## 3. Frenos
1. Una tarea por iteración. No editar `000A`/`000B`/`000C`/`000D`/otros SPEC salvo que la tarea lo pida.
2. Parar y pedir OK antes de tocar: núcleo, auth, CSRF, RLS, folios, existencias, dinero, idempotencia, storage, cabeceras, migraciones destructivas, o cualquier pendiente de `000A` §12 / `000B` §8.
3. Diagnosticar la causa antes de parchear. Diff mínimo. Cambios revisables.
4. Cero `pnpm add` sin OK. Solo `pnpm`. Leer firmas en `node_modules` antes de usar Zod, Next, Mantine, Drizzle, `read-excel-file` o `yauzl`.
5. No construir un módulo sin SPEC aprobado (`000D`). No inventar decisiones abiertas.

## 4. Evidencia mínima
Una tarea no está terminada sin comandos y resultado real:
1. `pnpm exec tsc --noEmit`
2. `pnpm exec eslint .`
3. `pnpm exec depcruise src`
4. `pnpm exec vitest run` del flujo tocado
5. Pruebas negativas: sin permiso; Empresa A contra B en PostgreSQL real (`000B` §4.7); pestaña con otra empresa; sucursal o almacén ajenos cuando aplique
6. Si toca auth, folios, idempotencia, dinero, archivos o migraciones: las pruebas de aceptación del SPEC del núcleo o del módulo

El mismo agente puede escribir código y tests. El dueño no aprueba por el resumen: aprueba por evidencia de comandos y por el diff.

## 5. Respuesta obligatoria
Al cerrar cada tarea, exactamente estos 4 puntos, en español:
1. Qué archivos se tocaron.
2. Qué cambió en lenguaje de negocio.
3. Cómo se probó y cuál fue el resultado real.
4. Qué quedó pendiente o fuera de alcance.
