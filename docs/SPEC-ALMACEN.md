# SPEC-ALMACEN — Almacén

- **Módulo:** Almacén (`inventory`)
- **Archivo:** `docs/SPEC-ALMACEN.md`
- **Estado:** aprobado por el dueño
- **Fecha:** 23 de diciembre de 2026
- **Depende de:** `docs/SPEC-NUCLEO.md`, `docs/SPEC-TERCEROS.md` y `docs/SPEC-CATALOGO.md`, los tres aprobados. El orden de construcción es el de `000A` §4. Este módulo no lee tablas de `partners` ni de `catalog`.
- **Decisiones abiertas de `000A` o `000B` que este SPEC necesita cerradas:** ninguna de `000A` §12. La política de costeo, costo promedio, y la regla de anulación de entrada sin lote quedaron cerradas el 22 de diciembre de 2026 y viven en `000A` §3, §5 y §8.3. El 23 de diciembre de 2026 Luis cerró las preguntas de este SPEC: razones de movimiento, lote, ajuste, folio del contra-movimiento, alta y autorización de almacenes, lectura de Técnico de campo, tercero opcional, anulación de producto con existencia y traslado entre almacenes. Los pendientes de `000B` §8 no bloquean este módulo.

Este SPEC cita `000A`, `000B`, `000D`, `SPEC-NUCLEO`, `SPEC-TERCEROS` y `SPEC-CATALOGO`. No reescribe la fórmula del Anexo 20, los topes de importación, el texto de `parseNumber` ni el detalle de RLS. El arranque local vive en `000E`. Luis lo aprobó el 23 de diciembre de 2026. Esta aprobación no construye código por sí sola, no activa `inventory` y no declara el Hito 3 operable. Autoriza construir Almacén cuando una tarea posterior lo pida, según `000A` §4.

## 3.1 Propósito
Dar a cada empresa sus almacenes, las existencias por almacén y lote, el costo promedio, el kardex y los movimientos manuales de entrada, salida, ajuste y contra-movimiento. Cada movimiento queda auditable. Si cubre una orden de Servicio técnico, Reparaciones o Fabricaciones, captura tipo y folio de origen para que un reporte posterior cruce esas órdenes sin que Almacén lea esos módulos (`000A` §3.2, §4, §8.3).

## 3.2 Qué no hace
- No define terceros ni productos o servicios. Los consulta por sus servicios públicos (`000A` §8.1, §8.2 y §8.3).
- No emite órdenes de servicio, de reparación ni de fabricación (`000A` §8.3).
- No consulta ni valida si existe una orden de Servicio técnico, Reparaciones o Fabricaciones (`000A` §8.3).
- No descuenta existencia por sí solo desde esos tres módulos. En v1 el movimiento de almacén es manual (`000A` §8.3 y §9).
- No construye el reporte de conciliación cruzada del Hito 4. En el Hito 3 solo deja Almacén conciliable: captura la referencia de origen y expone la consulta pública por esa referencia (`000A` §4 y §8.3).
- No hace un documento de traslado entre almacenes. Un traslado se registra como salida en el origen y entrada en el destino, cada una con su folio.
- No permite fecha retroactiva en movimientos ni en costos (`000A` §5 punto 5 y §9).
- No emite CFDI, no calcula impuestos ni opera multi-moneda (`000A` §7 y §9).
- No opera offline ni PWA (`000B` §6.1).
- No importa archivos.

## 3.3 Actores y permisos
Formato cerrado del núcleo: `<modulo>.<recurso>.<accion>` (`000A` §5 punto 2, `SPEC-NUCLEO` §3.3). El módulo es `inventory`. No crea otro modelo de permisos.

| Permiso | Acción |
| --- | --- |
| `inventory.warehouses.read` | Consultar almacenes de la empresa. Quien no tiene `inventory.warehouses.manage` solo ve los almacenes que tenga asignados |
| `inventory.warehouses.manage` | Alta, edición de nombre, inactivación y reactivación de almacenes, y asignación de almacenes a cuentas |
| `inventory.reasons.read` | Consultar el catálogo de razones de movimiento |
| `inventory.reasons.manage` | Alta, edición de nombre e inactivación de razones que no sean semilla |
| `inventory.movements.read` | Consultar movimientos de los almacenes asignados |
| `inventory.movements.draft` | Crear y editar un borrador de movimiento en un almacén asignado |
| `inventory.movements.confirm` | Confirmar un movimiento manual en un almacén asignado |
| `inventory.movements.discard` | Descartar un borrador que nunca fue confirmado |
| `inventory.movements.void` | Anular un movimiento confirmado, con motivo, generando su contra-movimiento en la misma transacción |
| `inventory.kardex.read` | Consultar existencias y kardex, en vista simple y detallada, de los almacenes asignados |

### Asignación inicial sobre los roles semilla
Los roles siguen siendo los de `000A` §6.2. Este módulo agrega permisos; no crea roles nuevos.

| Rol semilla | Permisos iniciales de Almacén |
| --- | --- |
| Administración de la empresa | Todos los de la tabla anterior |
| Almacén | `inventory.warehouses.read`, `inventory.reasons.read`, `inventory.movements.read`, `inventory.movements.draft`, `inventory.movements.confirm`, `inventory.movements.discard`, `inventory.movements.void`, `inventory.kardex.read` |
| Captura | `inventory.warehouses.read`, `inventory.reasons.read`, `inventory.movements.read`, `inventory.movements.draft` |
| Técnico de campo | `inventory.warehouses.read`, `inventory.kardex.read` |
| Solo lectura | `inventory.warehouses.read`, `inventory.reasons.read`, `inventory.movements.read`, `inventory.kardex.read` |

Captura no confirma, no anula, no descarta y no configura almacenes ni razones, salvo que Administración le otorgue ese permiso (`000A` §6.2). Técnico de campo consulta almacenes asignados y kardex; no crea, no confirma, no anula y no descarta movimientos (`000A` §6.2, decisión de Luis del 23 de diciembre de 2026). Un bloqueo de cuenta o de empresa prevalece sobre el rol (`000A` §5 punto 2).

Sucursal y almacén no se sustituyen (`000A` §5 punto 1, `000B` §3.1 y §4.2). El folio usa una sucursal asignada, declarada en `X-Branch-Id`. La existencia se mueve en un almacén. El almacén pertenece a la empresa; no pertenece a una sucursal. Cualquier sucursal asignada puede foliar un movimiento de cualquier almacén asignado de esa empresa. Todo usuario, incluida Administración, opera y consulta existencia solo de un almacén que tenga asignado en `user_warehouses`. `inventory.warehouses.manage` permite configurar almacenes de la empresa; no autoriza por sí solo a mover ni a consultar existencia de un almacén no asignado.

El módulo nace `inactivo` en la empresa. Administración lo activa con `core.modules.manage` cuando este SPEC esté aprobado y el código de este hito exista (`SPEC-NUCLEO` §4.12). Con el módulo inactivo, estas rutas no operan. La primera activación siembra las razones de la sección 3.4 si la empresa aún no las tiene. No siembra almacén.

## 3.4 Entidades y estados
Todas las tablas de este módulo llevan `tenant_id`, `ENABLE` y `FORCE ROW LEVEL SECURITY` (`000B` §4.2). El almacén es de la empresa. El movimiento usa sucursal para el folio y almacén para la existencia. Existencia, lote y kardex son por almacén.

| Entidad | Tabla | Alcance | Estados |
| --- | --- | --- | --- |
| Almacén | `warehouses` | Por empresa | `activo`, `inactivo` |
| Autorización de almacén | `user_warehouses` | Por empresa, usuario y almacén | — |
| Razón de movimiento | `movement_reasons` | Por empresa | `activa`, `inactiva` |
| Lote | `inventory_lots` | Por empresa, almacén y producto | — |
| Movimiento de almacén | `inventory_movements` | Por empresa, sucursal (folio) y almacén | `borrador`, `confirmado`, `anulado`, `descartado` |
| Partida de movimiento | `inventory_movement_lines` | Por empresa y movimiento | — |
| Existencia | `inventory_balances` | Por empresa, almacén, producto y lote | — |
| Kardex (solo agregado) | `inventory_kardex` | Por empresa, almacén, producto y lote | Inmutable (solo agregado) |

El movimiento usa los cuatro estados de `000A` §5 punto 5. El contra-movimiento nace `confirmado` en la misma transacción de la anulación. No pasa por borrador.

### Almacén
No hay tope de almacenes por empresa. No hay almacén semilla: Administración da de alta el primero. El alta pide:

| Dato | Obligatorio | Notas |
| --- | --- | --- |
| Código | Sí | Se normaliza `UPPER(TRIM(code))`. Único en la empresa. No se corrige después del alta |
| Nombre | Sí | Texto no vacío. Se puede editar |

El estado inicial es `activo`. Un almacén no se borra. Se inactiva solo si no queda existencia distinta de cero en ese almacén. Un almacén `inactivo` no recibe movimientos nuevos. El kardex histórico se consulta. Se puede reactivar.

### Razón de movimiento
Define por qué entra o sale el inventario. El tipo de movimiento sigue siendo entrada, salida, ajuste o contra-movimiento (`000A` §8.3).

| Dato | Obligatorio | Notas |
| --- | --- | --- |
| Código | Lo asigna el sistema | Numérico de 4 dígitos, `0001`, `0002`, …. Único en la empresa |
| Nombre | Sí | Texto no vacío. Se puede editar, también en una semilla |
| Semilla | Sí | Las cuatro iniciales no se borran ni se inactivan |
| `linked_module_key` | No | Nulo en v1. Queda reservado para un vínculo posterior, sin cambiar el catálogo |
| Estado | Sí | `activa` o `inactiva` |

Semilla al activar el módulo, por empresa:

- `0001` — `Venta`
- `0002` — `Compra`
- `0003` — `Consumo`
- `0004` — `Corrección de inventario`

Una razón usada en algún movimiento no se borra. Una razón propia se inactiva para impedir su uso en borradores nuevos.

### Lote
El lote nace en la primera entrada confirmada de ese código, producto y almacén. El código se normaliza `UPPER(TRIM(code))` y es único por producto y almacén. El mismo código puede existir en otro almacén como otro lote. Un producto sin lote no captura lote: su existencia usa lote nulo. Un producto con lote exige código de lote en cada partida. Salida, ajuste de disminución y ajuste de aumento usan un lote que ya exista en ese almacén. El aumento no crea lote: el lote nace solo en una entrada.

### Movimiento y partida
Un movimiento pertenece a un solo almacén. Puede tener varias partidas. Cada partida lleva producto, cantidad y, si el producto se controla por lote, código de lote.

| Dato del movimiento | Obligatorio | Notas |
| --- | --- | --- |
| Tipo | Sí | `entrada`, `salida` o `ajuste`. El `contra-movimiento` no se captura: lo genera la anulación |
| Sentido del ajuste | Sí, si el tipo es ajuste | `aumento` o `disminucion` |
| Razón | Sí | Razón `activa` de esa empresa |
| Almacén | Sí | Almacén `activo` asignado al usuario |
| Sucursal del folio | Sí, al confirmar | Sucursal asignada. Distinta del almacén |
| Tercero | No | Si se captura, tercero confirmado de esa empresa |
| Origen | Sí | `interno`, `field_service`, `repair` o `manufacturing` |
| Folio de origen | Sí, si el origen no es `interno` | Se normaliza y cumple `^[A-Z0-9]+-[0-9]+$` (`000A` §8.3) |

Tabla física `warehouses`: `id`, `tenant_id`, `code`, `name`, `status`, `created_by`, `created_at`, `updated_by`, `updated_at`. Unicidad (`tenant_id`, `code`).

Tabla física `user_warehouses`: `tenant_id`, `user_id`, `warehouse_id`, `created_by`, `created_at`. Unicidad (`user_id`, `warehouse_id`).

Tabla física `movement_reasons`: `id`, `tenant_id`, `code`, `name`, `is_seed`, `linked_module_key`, `status`, `created_by`, `created_at`, `updated_by`, `updated_at`. Unicidad (`tenant_id`, `code`).

Tabla física `inventory_lots`: `id`, `tenant_id`, `warehouse_id`, `product_id`, `code`, `created_by`, `created_at`. Unicidad (`tenant_id`, `warehouse_id`, `product_id`, `code`).

Tabla física `inventory_movements`: `id`, `tenant_id`, `branch_id`, `warehouse_id`, `movement_type`, `adjustment_direction`, `reason_id`, `party_id`, `origin_type`, `origin_folio`, `status`, `folio`, `confirmed_at`, `reversed_movement_id`, `created_by`, `created_at`, `updated_by`, `updated_at`. `party_id`, `origin_folio`, `folio`, `confirmed_at`, `adjustment_direction` y `reversed_movement_id` admiten nulo según el tipo y el estado. El rol de aplicación no borra filas. Un trigger `BEFORE UPDATE` impide reescribir un `confirmado`, `anulado` o `descartado`, salvo el paso `confirmado` → `anulado` con motivo (`000B` §4.2).

Tabla física `inventory_movement_lines`: `id`, `tenant_id`, `movement_id`, `product_id`, `lot_id`, `lot_code`, `quantity`, `quantity_scale`, `unit_cost`, `unit_cost_scale`, `line_amount`, `line_amount_scale`. Tipos de dinero y cantidad: `000B` §4.3. `lot_id` y `lot_code` nulos solo si el producto no se controla por lote.

Tabla física `inventory_balances`: `tenant_id`, `warehouse_id`, `product_id`, `lot_id`, `quantity`, `quantity_scale`, `unit_cost`, `unit_cost_scale`, `stock_value`, `stock_value_scale`, `updated_by`, `updated_at`. Un saldo de producto con lote es único por (`tenant_id`, `warehouse_id`, `product_id`, `lot_id`). Un saldo de producto sin lote es único por (`tenant_id`, `warehouse_id`, `product_id`) con `lot_id` nulo: PostgreSQL no trata dos nulos como el mismo valor en un `UNIQUE` simple, así que esa unicidad va en un índice único parcial `WHERE lot_id IS NULL`. El costo promedio y el valor de existencia viven aquí, por producto, almacén y lote.

Tabla física `inventory_kardex`: solo agregado. Incluye `tenant_id`, `warehouse_id`, `product_id`, `lot_id`, movimiento, folio, tipo, razón, origen, cantidad de entrada o salida, saldo resultante, costo unitario, importe, `created_by` y `created_at`. Sin columnas de modificación (`000B` §4.2).

## 3.5 Folios
El folio definitivo lo emite el núcleo por empresa, sucursal y tipo de documento, con formato `PREFIJO-000001` (`000A` §5 punto 5, `SPEC-NUCLEO` §3.5 y §4.18). Cada serie es por empresa, sucursal y `document_type`. Administración da de alta las series con `core.folios.manage`. Sin serie `activa` de ese tipo en la sucursal declarada, la confirmación o la anulación se rechazan. El núcleo no inventa la serie.

| Tipo de movimiento | `document_type` |
| --- | --- |
| Entrada | `inventory_in` |
| Salida | `inventory_out` |
| Ajuste | `inventory_adjustment` |
| Contra-movimiento | `inventory_reversal` |

El contra-movimiento es documento propio y emite folio `inventory_reversal` en la sucursal del movimiento anulado. El bloqueo de la serie se toma al final de la transacción, después de bloquear y validar existencias (`000A` §5 punto 5, `000B` §4.1 pasos 11 a 13). Un borrador no tiene folio. Un descarte no emite folio.

## 3.6 Dinero, costos y cantidades
Cantidad, costo unitario, importe de partida y valor de existencia siguen `000A` §5.1 y `000B` §4.3. Este SPEC no reescribe esa regla. El único cálculo es `MoneyService` (`SPEC-NUCLEO` §3.10 y §4.13). Viaje por API: texto decimal. Prohibido `number` de JavaScript.

La política de costeo es costo promedio (`000A` §3.1, §3.2 y §8.3). El promedio vive por producto, almacén y lote (`000A` §5.1).

- Entrada: cantidad y costo unitario capturados. El importe de partida sale de `MoneyService.multiplyCaptured`. El rango del Anexo 20 aplica solo cuando `000A` §5.1 lo exige. Tras la entrada, el costo promedio de ese producto, almacén y lote se recalcula con `MoneyService`.
- Salida, y ajuste de disminución: el usuario no captura costo. Si la cantidad es menor que la existencia restante, el costo de la salida lo calcula `MoneyService` con costo promedio. Si la cantidad es igual a la existencia restante, la salida toma el valor residual con `MoneyService.absorbResidual` (`000A` §5.1 punto 14). El costo promedio de lo que permanece no se captura de nuevo.
- Ajuste de aumento: exige costo unitario capturado, igual que una entrada, y recalcula el costo promedio.
- El contra-movimiento revierte cantidad y valor del movimiento original, con `MoneyService`. No recaptura costo.

Cuando la existencia de un producto, almacén y lote llega a cero, el valor de esa existencia queda en cero (`000A` §5.1).

## 3.7 Operaciones y bitácora
Los eventos mínimos son los de `000A` §6.3.1. Confirmar, anular, generar el contra-movimiento y descartar usan `client_operation_id` del núcleo (`000A` §5 punto 11, `000B` §4.5). El módulo no arma ese ciclo a mano: usa `runIdempotentTenantTx` (`SPEC-NUCLEO` §3.10). La anulación sigue `000A` §5 punto 6.

| Operación | Efecto | Bitácora | `client_operation_id` |
| --- | --- | --- | --- |
| Alta, edición, inactivación o reactivación de almacén | Actualiza el almacén | Alta o cambio | No |
| Asignar almacenes a una cuenta | Actualiza `user_warehouses` | Cambio | No |
| Alta, edición o inactivación de razón | Asigna el siguiente código; no borra semilla ni razón usada | Alta o cambio | No |
| Sembrar razones al activar el módulo | Quedan `0001` a `0004` | Alta | No |
| Crear o editar borrador | Queda `borrador` | Alta o cambio | No |
| Descartar borrador | Pasa a `descartado` si nunca fue confirmado | Descarte | Sí |
| Confirmar movimiento | Bloquea existencias, valida, actualiza saldos, inserta kardex, emite folio al final, sella fecha de servidor | Cambio de estado, y cambio de costo cuando el promedio cambia | Sí |
| Anular movimiento confirmado | Pasa a `anulado` con motivo y crea el contra-movimiento confirmado, con folio propio, en la misma transacción | Anulación con motivo | Sí |

Un `descartado` no se confirma ni se reabre. Un `anulado` no se borra. Un `confirmado` no vuelve a borrador (`000A` §5 punto 6). En `inventory_kardex` se revocan `UPDATE`, `DELETE` y `TRUNCATE` al rol de aplicación (`000B` §4.2).

## 3.8 Pantallas
Forma compartida del núcleo: tabla estándar, ficha estándar y botones en la ubicación común (`000A` §5 punto 9, `000B` §3.1). Textos en español. Fechas y números en `es-MX` y `America/Mexico_City`.

1. **Almacenes.** Ruta `/t/{tenantId}/inventory/warehouses`. Lista y ficha: código, nombre y estado. Alta y asignación de cuentas solo con `inventory.warehouses.manage`. Quien solo tiene `inventory.warehouses.read` ve los almacenes asignados.
2. **Razones.** Ruta `/t/{tenantId}/inventory/reasons`. Lista con código, nombre, semilla y estado. Alta con código asignado por el sistema. `linked_module_key` se muestra en solo lectura. Inactivar solo una razón propia `activa`.
3. **Movimientos.** Ruta `/t/{tenantId}/inventory/movements`. Lista de almacenes asignados. Ficha de borrador, confirmado, anulado o descartado. Captura tipo, sentido si es ajuste, razón, almacén, partidas, lote cuando aplique, costo unitario cuando la sección 3.6 lo exige, tercero opcional, origen y folio de origen cuando el origen no es interno. La sucursal del folio es la sucursal activa; no se elige como si fuera el almacén. Confirmar, descartar y anular aparecen solo con su permiso.
4. **Kardex.** Ruta `/t/{tenantId}/inventory/kardex`. Filtros: almacén asignado, producto, lote y rango de fechas. Selector obligatorio de vista:
   - **Simple:** existencia, costo promedio y valor de existencia por producto, almacén y lote según el filtro.
   - **Detallada:** movimiento por movimiento, con fecha de servidor, folio, tipo, razón, origen, entrada o salida, saldo resultante, costo unitario e importe.

Rutas HTTP, bajo el contrato de `SPEC-NUCLEO` §4.17: `GET` y `POST` `/api/t/{tenantId}/inventory/warehouses`; `GET` y `PATCH` `/api/t/{tenantId}/inventory/warehouses/{id}`; `PUT` `/api/t/{tenantId}/inventory/warehouses/{id}/users`; `GET` y `POST` `/api/t/{tenantId}/inventory/reasons`; `PATCH` `/api/t/{tenantId}/inventory/reasons/{id}`; `GET` y `POST` `/api/t/{tenantId}/inventory/movements`; `GET` y `PATCH` `/api/t/{tenantId}/inventory/movements/{id}`; `POST` `.../confirm`, `.../discard` y `.../void`; `GET` `/api/t/{tenantId}/inventory/kardex`. Mutaciones de empresa viven en `/api/t/{tenantId}/...` (`000B` §2). Confirmar, descartar y anular exigen `X-Branch-Id`.

La navegación del shell muestra Almacén solo si el módulo está activo y la cuenta tiene al menos un permiso de lectura de este módulo. No hay selector de empresa. El almacén activo, cuando la pantalla lo elija, no sustituye a la sucursal (`000B` §3.1).

## 3.9 Importación
Este módulo no importa archivos.

## 3.10 Servicio público
Otros módulos consultan movimientos por referencia de origen y si un producto tiene existencia. No leen tablas internas (`000A` §8.3).

```
OriginRefType = 'field_service' | 'repair' | 'manufacturing'
MovementByOriginRef {
  movementId, folio, movementType, reasonCode, reasonName,
  warehouseId, originType, originFolio, confirmedAt, status,
  lines: { productId, lotCode, quantity, unitCost, lineAmount }[]
}
InventoryService.listMovementsByOrigin(tx, context, { originType, originFolio }) → MovementByOriginRef[]
InventoryService.productHasOnHand(tx, context, productId) → boolean
```

`listMovementsByOrigin`:
- Entrada: `tx` de `runInTenantTx` o `runIdempotentTenantTx`, contexto de la empresa de la sesión, tipo de origen y folio de origen.
- Normaliza `originFolio` a mayúsculas, sin espacios, y exige `^[A-Z0-9]+-[0-9]+$` (`000A` §8.3). Folio inválido: rechazo.
- Salida: movimientos de esa empresa, de esa referencia, en estado `confirmado` o `anulado`. Incluye el contra-movimiento si su origen copiado coincide. `lotCode` es nulo si el producto no se controla por lote. Cantidad, costo e importe viajan como texto decimal.
- No exige un permiso de lectura de Almacén. Basta el permiso del módulo que consulta, ya comprobado al abrir la `tx`.
- No consulta Servicio técnico, Reparaciones ni Fabricaciones.
- No expone alta, confirmación, anulación ni movimiento automático.

`productHasOnHand`:
- Entrada: `tx`, contexto de la empresa y el identificador del producto.
- Salida: verdadero si en esa empresa existe algún saldo de ese producto, en cualquier almacén y lote, con cantidad distinta de cero.
- No exige `inventory.kardex.read`. Basta el permiso del llamador.
- Sirve para que Catálogo rechace anular un producto con existencia cuando `inventory` está activo (`SPEC-CATALOGO` §3.7, §3.11 y §3.12). Catálogo no lee tablas de Almacén: llama este servicio público (`000A` §5 punto 8 y §8.2). Si `inventory` está inactivo, Catálogo no usa esta consulta. Esta consulta ya queda expuesta.

Errores comunes: módulo `inventory` inactivo, rechazo. Otra empresa, rechazo por el aislamiento del núcleo (`000B` §4.7). Producto inexistente en `productHasOnHand`: falso, no error de otra empresa.

## 3.11 Servicios que consume
- `runInTenantTx`, `runIdempotentTenantTx`, `FolioService.issue`, `MoneyService`, `AuditService.record` y `ModuleRegistryService.isActive` (`SPEC-NUCLEO` §3.10).
- `CatalogService.getActiveItem` (`SPEC-CATALOGO` §3.10) para comprobar que el artículo es de esa empresa, está `confirmado` y es inventariable. Un servicio no mueve existencia. Este módulo no lee `catalog_items`.
- `PartnersService.getActiveParty` (`SPEC-TERCEROS` §3.10) cuando el movimiento captura tercero. Este módulo no lee `parties`.
- Sesión, CSRF, permisos, RLS y cabeceras del núcleo. Este módulo no abre otra vía de login ni de archivos (`000A` §5 punto 13).

No consume Servicio técnico, Reparaciones ni Fabricaciones (`000A` §8.3).

## 3.12 Reglas de negocio
Cada regla dice el caso normal y el rechazo. Cita el contrato; no lo reescribe.

1. **Empresa.** Cada almacén, razón, lote, movimiento, existencia y renglón de kardex pertenece a una sola empresa. La petición declara esa empresa. Si no coincide con la sesión, no opera (`000A` §5 punto 1).
2. **Almacén.** Caso normal: alta con código y nombre; nace `activo`. Rechazo: código vacío o repetido, nombre vacío, o borrar el almacén. El código no cambia después del alta. El nombre sí, con `inventory.warehouses.manage`.
3. **Tope y semilla.** Caso normal: la empresa puede tener varios almacenes, sin tope, y ninguno nace solo. Rechazo: inventar un almacén semilla o un máximo no escrito aquí (`000A` §8.3).
4. **Inactivar almacén.** Caso normal: sin existencia distinta de cero, pasa a `inactivo`. Rechazo: inactivar con existencia, u operar un movimiento nuevo sobre un almacén `inactivo`.
5. **Autorización.** Caso normal: el usuario mueve y consulta existencia de un almacén asignado. Rechazo: almacén no asignado, aunque el rol sea Administración (`000A` §5 punto 12, `000B` §4.1 paso 11).
6. **Sucursal y almacén.** Caso normal: el folio usa la sucursal de `X-Branch-Id`; la existencia usa el almacén del movimiento. Rechazo: falta de sucursal al foliar, sucursal no asignada, o tratar el almacén como sucursal (`000A` §5 punto 1, `000B` §3.1).
7. **Razones.** Caso normal: al activar el módulo nacen `0001` a `0004`; una razón nueva recibe el siguiente código. Rechazo: inactivar o borrar una semilla; borrar una razón usada; usar una razón `inactiva` en un borrador nuevo.
8. **Artículo.** Caso normal: cada partida usa un producto `confirmado` e inventariable. Rechazo: servicio, artículo no confirmado o de otra empresa (`000A` §6.1 y §8.2, `SPEC-CATALOGO` §3.10).
9. **Lote.** Caso normal: producto con lote exige código; la primera entrada confirmada de ese código en ese almacén crea el lote. Producto sin lote no lleva código. Salida, disminución y aumento usan un lote ya existente en ese almacén. Rechazo: lote vacío en producto con lote, lote capturado en producto sin lote, o salida, disminución o aumento sobre un lote que no existe en ese almacén.
10. **Origen.** Caso normal: si el movimiento cubre Servicio técnico, Reparaciones o Fabricaciones, captura tipo y folio; Almacén no consulta esa orden. Si no cubre esas órdenes, declara origen `interno` y no captura folio de origen. Rechazo: origen externo sin folio, folio que no cumpla `000A` §8.3, u origen interno con folio de esas órdenes.
11. **Tercero.** Caso normal: el tercero es opcional. Si se captura, es un tercero `confirmado` de esa empresa. Rechazo: tercero inexistente, no confirmado o de otra empresa.
12. **Confirmar.** Caso normal: un `borrador` válido, de almacén asignado y `activo`, con serie de folio `activa`, bloquea existencias en orden `warehouse_id`, `product_id`, `lot_id`, actualiza saldos y kardex, y emite folio al final. Rechazo: sin permiso `inventory.movements.confirm`, salida o disminución que dejaría existencia negativa, o serie inexistente (`000A` §5 puntos 5 y 12, `000B` §4.1 y §4.2).
13. **Costo promedio.** Caso normal: entrada y aumento recalculan el promedio; salida y disminución usan promedio o residual. Rechazo: costo capturado en una salida, o cálculo fuera de `MoneyService` (`000A` §5.1 y §8.3).
14. **Descartar.** Caso normal: solo un `borrador` pasa a `descartado`. Rechazo: descartar un confirmado, o reabrir un descartado (`000A` §5 punto 6).
15. **Anular.** Caso normal: un `confirmado` que no sea contra-movimiento pasa a `anulado` con motivo y genera el contra-movimiento en la misma transacción, con folio `inventory_reversal`. Rechazo: anulación sin motivo; contra-movimiento que dejaría existencia negativa; anular una entrada cuyo stock o lote ya fue consumido; anular una entrada de producto sin lote si existe una salida posterior de ese producto y almacén; anular un contra-movimiento (`000A` §5 punto 6 y §8.3).
16. **Fecha.** Caso normal: `confirmed_at` es la fecha y hora del servidor al confirmar. Rechazo: fecha capturada o retroactiva (`000A` §5 punto 5).
17. **Traslado.** Caso normal: salir de un almacén y entrar a otro, con dos movimientos. Rechazo: un documento único de traslado en v1.
18. **Producto con existencia.** Caso normal: `productHasOnHand` es verdadero si el producto tiene cantidad distinta de cero en cualquier almacén y lote de la empresa. Rechazo de esa consulta: no aplica un rechazo de negocio; un producto inexistente devuelve falso. Con `inventory` activo, anular en Catálogo un producto con existencia distinta de cero queda prohibido: Catálogo consulta `productHasOnHand` y, si es verdadero, el artículo sigue `confirmado` (`SPEC-CATALOGO` §3.12). Con `inventory` inactivo, Catálogo no usa esa consulta. Este archivo no edita `SPEC-CATALOGO.md`.
19. **Consulta pública.** Caso normal: `listMovementsByOrigin` devuelve los movimientos de esa referencia. Rechazo: folio de origen inválido, u origen interno en esa consulta.
20. **Kardex.** Caso normal: la pantalla exige elegir vista simple o detallada, y solo de almacenes asignados. Rechazo: consultar kardex de un almacén no asignado.

## 3.13 Seguridad y datos sensibles
No guarda datos personales de personas físicas. El tercero, si se captura, es solo el identificador de un padrón de Terceros. No guarda archivos S3. Guarda datos de operación: almacenes, razones, lotes, movimientos, costos, existencias y kardex.

- Cada acción de pantalla exige el permiso de la sección 3.3.
- Las consultas públicas no exigen el permiso de lectura de Almacén; exigen el permiso del llamador, empresa de la sesión y RLS.
- Cada petición declara la empresa. Folio y confirmación declaran sucursal. Existencia exige almacén asignado.
- El aislamiento es el de `000B` §4.7: PostgreSQL real, RLS activo, rol de aplicación que no es dueño.
- Privilegios: `REVOKE UPDATE, DELETE, TRUNCATE` sobre `inventory_kardex`; `REVOKE DELETE, TRUNCATE` sobre documentos y catálogos de este módulo.
- No muestra existencias de otra empresa ni acepta un identificador de almacén, lote, movimiento o producto de otra empresa.

## 3.14 Pruebas de aceptación
Además de `000C` §4, cuando exista código:

**Flujo principal**
1. Al activar Almacén, la empresa tiene las razones `0001` a `0004` y no tiene almacén semilla.
2. Administración da de alta un almacén con código y nombre, y lo asigna a una cuenta.
3. Captura crea un borrador de entrada de producto sin lote y otro de producto con lote. El de lote sin código se rechaza.
4. Almacén confirma la entrada. Nace el lote. El kardex detallado muestra folio, costo e importe. El promedio queda por producto, almacén y lote.
5. Una salida parcial usa costo promedio. La salida que agota existencia toma el residual. Una salida mayor se rechaza.
6. Un ajuste de aumento exige costo unitario y recalcula promedio. Un ajuste de disminución sale a promedio o residual.
7. Un movimiento con origen de Servicio técnico, Reparaciones o Fabricaciones captura tipo y folio normalizado. Almacén no consulta esos módulos. `listMovementsByOrigin` devuelve esos movimientos.
8. Un traslado queda como salida en un almacén y entrada en el otro.
9. El kardex simple muestra existencia, costo promedio y valor.
10. Descartar un borrador y anular un confirmado dejan bitácora y no borran la fila. La anulación crea contra-movimiento con folio `inventory_reversal`.
11. Logout invalida la sesión en el servidor.

**Aislamiento y permiso** (`000D` §3.14, `000B` §4.7)
- Usuario sin permiso: bloqueado, incluidos descarte, anulación y `inventory.warehouses.manage`.
- Técnico de campo: consulta almacén asignado y kardex; confirmar o anular queda bloqueado.
- Usuario de otra empresa: bloqueado. Corre contra PostgreSQL real, con RLS activo y rol de aplicación que no es dueño.
- Pestaña cuya ruta declara una empresa distinta de la sesión: no opera en esa otra empresa.
- Usuario de la misma empresa en sucursal no asignada: bloqueado.
- Usuario de la misma empresa en almacén no asignado: bloqueado, incluida Administración.
- `relforcerowsecurity = true` en las tablas de la sección 3.4.
- El rol de aplicación no puede `UPDATE`, `DELETE` ni `TRUNCATE` sobre `inventory_kardex`.

**Idempotencia**
- Reintento o doble envío de confirmar, anular o descartar, con el mismo `client_operation_id` y el mismo contenido: no hay segundo efecto ni segundo folio.
- Segundo envío mientras la primera operación sigue en curso: `409` con `code` `idempotency_in_progress` y `Retry-After: 1`, sin error interno.
- Mismo `client_operation_id` con contenido distinto: `409` con `code` `idempotency_conflict`.
- Mismo `client_operation_id` usado por otro usuario de la misma empresa: `409` con `code` `idempotency_conflict`, sin devolver el resultado ajeno.

**Folio, existencia y anulación**
- Dos confirmaciones simultáneas no repiten folio ni dejan existencia negativa. El folio se bloquea después de las existencias.
- Anular una entrada confirmada cuyo stock o lote ya fue consumido se rechaza.
- Anular una entrada de producto sin lote se rechaza si hay una salida posterior de ese producto y almacén, aunque todavía quede existencia.
- Anular una entrada disponible genera el contra-movimiento en la misma transacción.
- Inactivar un almacén con existencia se rechaza.
- Cumple `000A` §5.1, incluido costo interno calculado y residual.

## 3.15 Fuera de este SPEC
Movimientos automáticos desde Ventas, Compras, Servicio técnico, Reparaciones o Fabricaciones. Documento de traslado. Reporte de conciliación cruzada del Hito 4. Fechas retroactivas. Carga inicial de saldos por `.xlsx`. Documento en tránsito entre sucursales. CFDI e impuestos. Las demás decisiones abiertas de `000A` §12 y los pendientes de `000B` §8. El rechazo de anular un producto con existencia vive en `SPEC-CATALOGO.md`; este SPEC no reabre ese documento.

## 3.16 Preguntas abiertas
Ninguna de este SPEC. No hay pregunta de Almacén que bloquee su construcción. Costo promedio y anulación de entrada sin lote ya viven en `000A`. Las preguntas del 23 de diciembre de 2026 quedaron cerradas en este borrador. La anulación de un producto con existencia ya está cerrada en `SPEC-CATALOGO.md` §3.7, §3.11, §3.12 y §3.14. Este archivo no reabre ese SPEC.

## Cierre
Luis aprobó este SPEC el 23 de diciembre de 2026. El archivo vigente es `docs/SPEC-ALMACEN.md`. Esta aprobación no construye código por sí sola. Autoriza construir `src/modules/inventory/` cuando una tarea posterior lo pida. No activa `inventory`. No declara el Hito 3 operable. No autoriza activar `field_service`, `repairs` ni `manufacturing`.
