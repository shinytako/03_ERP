# SPEC-SERVICIO-TECNICO — Servicio técnico

- **Módulo:** Servicio técnico (`field_service`)
- **Archivo:** `docs/SPEC-SERVICIO-TECNICO.md`
- **Estado:** aprobado por el dueño, Luis, el 29 de diciembre de 2026. La aprobación cubre el Hito 4, no el Hito 5
- **Fecha:** 29 de diciembre de 2026
- **Depende de:** `docs/SPEC-NUCLEO.md`, `docs/SPEC-TERCEROS.md`, `docs/SPEC-CATALOGO.md` y `docs/SPEC-ALMACEN.md`, los cuatro aprobados. El orden de construcción es el de `000A` §4. Este módulo no lee tablas de `partners`, `catalog` ni `inventory`.
- **Decisiones abiertas de `000A` o `000B` que este SPEC necesita cerradas:** para el Hito 4, ninguna de `000A` §12, porque el reporte en línea no lleva fotos ni cola, y ninguna de `000B` §8, porque sus pendientes de campo bloquean solo el reporte sin conexión. Para el Hito 5 siguen abiertas las de la sección 5 de este archivo: límites de fotos, tamaño de cola y regla de conflicto (`000A` §12); librería de PWA, derivación de la llave offline y llave ligada al dispositivo (`000B` §8).

Este SPEC cita `000A`, `000B`, `000D` y los SPEC aprobados. No reescribe la regla de dinero y cantidades, los topes, el detalle de RLS ni los parámetros de la cola. Luis lo aprobó el 29 de diciembre de 2026 para el Hito 4. Esta aprobación no construye código por sí sola, no activa `field_service` y no declara operable ningún hito. Autoriza construir la parte del Hito 4 cuando una tarea posterior lo pida, según `000A` §4. No autoriza construir el Hito 5.

**Dos entregas.** El Hito 4 cubre la orden de servicio, el reporte de campo en línea y sin fotos, los días disponibles por tercero y la conciliación. El Hito 5 cubre el reporte de campo sin conexión y las fotos (`000A` §4). Este SPEC detalla el Hito 4. La sección 5 lista lo que falta cerrar para el Hito 5.

## 3.1 Propósito
Dar a cada empresa el control de sus servicios en campo: qué cliente pidió qué trabajo, qué técnico responde por él, qué se hizo en cada visita, qué material se usó y cuántos días de servicio comprados le quedan. Hoy ese control no está cubierto (`000A` §1). El material usado se puede cruzar contra los movimientos manuales de Almacén en la conciliación semanal (`000A` §8.3 y §13).

## 3.2 Qué no hace
- No descuenta ni aumenta existencia, y no crea movimientos de almacén. Si hace falta mover material, se registra un movimiento manual en Almacén con el folio de la orden (`000A` §8.3, §8.4 y §9).
- No repara equipos en taller. Eso es Reparaciones (`000A` §8.4 y §8.5).
- No fabrica ni arma artículos. Eso es Fabricaciones (`000A` §8.4 y §8.6).
- No da de alta terceros ni artículos. Los consulta por sus servicios públicos (`000A` §8.1, §8.2 y §8.4).
- No registra la venta de los días de servicio. Solo carga cuántos días compró el tercero y hasta cuándo valen (`000A` §3.3).
- No maneja precio, costo, importe, total ni cobro. No emite CFDI ni calcula impuestos (`000A` §3.3, §7 y §9).
- No guarda fotos, firma dibujada ni otros archivos en el Hito 4.
- No opera sin conexión en el Hito 4 (`000A` §4).
- No lista movimientos de almacén cuyo folio de origen no corresponda a una orden confirmada. La conciliación va de la orden confirmada hacia sus movimientos.
- No muestra la conciliación de Reparaciones ni la de Fabricaciones. Cada módulo muestra la suya.
- No importa archivos.

## 3.3 Actores y permisos
Formato cerrado del núcleo: `<modulo>.<recurso>.<accion>` (`000A` §5 punto 2, `SPEC-NUCLEO` §3.3). El módulo es `field_service`. No crea otro modelo de permisos.

| Permiso | Acción |
| --- | --- |
| `field_service.orders.read` | Consultar las órdenes de las que la cuenta es técnico responsable |
| `field_service.orders.read_all` | Consultar todas las órdenes de las sucursales asignadas a la cuenta |
| `field_service.orders.draft` | Crear y editar un borrador de orden |
| `field_service.orders.confirm` | Confirmar una orden |
| `field_service.orders.discard` | Descartar un borrador de orden que nunca fue confirmado |
| `field_service.orders.void` | Anular una orden confirmada, con motivo |
| `field_service.orders.assign` | Asignar y reasignar al técnico responsable |
| `field_service.reports.read` | Consultar los reportes de las órdenes que la cuenta puede ver |
| `field_service.reports.draft` | Crear y editar un borrador de reporte propio |
| `field_service.reports.confirm` | Confirmar un reporte propio |
| `field_service.reports.discard` | Descartar un borrador de reporte |
| `field_service.reports.void` | Anular un reporte confirmado, con motivo |
| `field_service.days.read` | Consultar cargas, saldo e historial de días por tercero |
| `field_service.days.draft` | Crear y editar un borrador de carga de días |
| `field_service.days.confirm` | Confirmar una carga de días |
| `field_service.days.discard` | Descartar un borrador de carga que nunca fue confirmado |
| `field_service.days.void` | Anular una carga confirmada, con motivo |
| `field_service.days.review` | Recibir el aviso trimestral de saldos y marcarlo como revisado |
| `field_service.reconciliation.read` | Consultar la conciliación de órdenes contra Almacén |

### Asignación inicial sobre los roles semilla
Los roles siguen siendo los de `000A` §6.2. Este módulo agrega permisos; no crea roles nuevos.

| Rol semilla | Permisos iniciales de Servicio técnico |
| --- | --- |
| Administración de la empresa | Todos los de la tabla anterior |
| Captura | `field_service.orders.read_all`, `field_service.orders.draft`, `field_service.reports.read` |
| Almacén | Ninguno. Administración puede otorgarlos |
| Técnico de campo | `field_service.orders.read`, `field_service.reports.read`, `field_service.reports.draft`, `field_service.reports.confirm`, `field_service.reports.discard` |
| Solo lectura | `field_service.orders.read_all`, `field_service.reports.read`, `field_service.days.read`, `field_service.reconciliation.read` |

- Solo Administración carga, confirma, descarta y anula días (decisión de Luis del 29 de diciembre de 2026). El técnico no abre la pantalla de días: ve solo cuántos días disponibles tiene el cliente de su orden.
- Administración confirma y anula órdenes, asigna técnicos y anula reportes. Captura solo prepara borradores de orden. El técnico captura y confirma sus propios reportes (`000A` §6.2, decisión de Luis del 29 de diciembre de 2026).
- Tener `field_service.reports.draft` o `field_service.reports.confirm` no basta. El reporte lo captura y lo confirma el técnico responsable de esa orden. Esta regla aplica también a Administración. Quien deja de ser responsable ya no opera su borrador (regla 10 de la sección 3.12).
- Un bloqueo de cuenta o de empresa prevalece sobre el rol (`000A` §5 punto 2).
- **Sucursal:** cada rol opera solo en las sucursales asignadas a su cuenta (`000A` §5 punto 1).
- **Almacén:** este módulo no usa almacenes y no autoriza a operarlos.

El módulo nace `inactivo`. Administración lo activa con `core.modules.manage` cuando este SPEC esté aprobado y su código exista (`SPEC-NUCLEO` §4.12). Con el módulo inactivo, estas rutas no operan.

## 3.4 Entidades y estados
Todas las entidades son por empresa. La orden, el reporte y la carga de días usan sucursal para el folio. El saldo de días es del tercero en toda la empresa, no por sucursal. Ninguna entidad es por almacén.

| Entidad | Tabla | Estados |
| --- | --- | --- |
| Orden de servicio | `service_orders` | `borrador`, `confirmado`, `anulado`, `descartado` |
| Partida prevista | `service_order_lines` | — |
| Técnico responsable | `service_order_assignments` | — |
| Reporte de campo | `service_reports` | `borrador`, `confirmado`, `anulado`, `descartado` |
| Partida usada | `service_report_lines` | — |
| Carga de días | `service_day_loads` | `borrador`, `confirmado`, `anulado`, `descartado` |
| Saldo de días por carga | `service_day_balances` | — |
| Historial de días | `service_day_ledger` | Inmutable (solo agregado) |
| Revisión trimestral de saldos | `service_day_reviews` | Inmutable (solo agregado) |

Solo se usan los cuatro estados de `000A` §5 punto 5. No hay estado "en proceso" ni "terminada". El avance se deduce de los reportes confirmados y no se guarda: una orden confirmada aparece **sin visita**, **pendiente** o **resuelta**, según el resultado del reporte confirmado con `occurred_at` más reciente.

### Orden de servicio

| Dato | Obligatorio | Notas |
| --- | --- | --- |
| Cliente | Sí | Tercero confirmado de esa empresa |
| Descripción del servicio | Sí | Texto no vacío |
| Domicilio del servicio | No | Texto. Es el lugar de la visita, no el domicilio fiscal |
| Contacto en sitio | No | Texto |
| Fecha programada | No | Fecha informativa. No es la fecha operativa del documento. No cambia después de confirmar la orden (regla 8 de la sección 3.12) |
| Partidas previstas | No | Artículo y cantidad |
| Técnico responsable | No para confirmar; sí para capturar reportes | Uno vigente por orden |

### Reporte de campo
Una orden confirmada admite varios reportes, uno por visita.

| Dato | Obligatorio | Notas |
| --- | --- | --- |
| Orden | Sí | Orden confirmada. No cambia después de crear el reporte |
| Fecha y hora del hecho (`occurred_at`) | Sí | Regla 14 de la sección 3.12 |
| Trabajo realizado | Sí | Texto no vacío |
| Resultado | Sí | `resuelto` o `pendiente` |
| Observaciones | No | Texto |
| Nombre de quien recibe | No | Texto. No es una firma |
| Partidas usadas | No | Artículo y cantidad |

### Días disponibles por tercero
Un tercero puede tener varias cargas. Cada carga conserva su propio saldo y su vencimiento.

| Dato de la carga | Obligatorio | Notas |
| --- | --- | --- |
| Tercero | Sí | Tercero confirmado de esa empresa |
| Días comprados | Sí | Entero mayor que cero |
| Vencimiento | Sí | Último día en que se puede usar, inclusive |
| Referencia | No | Texto libre, por ejemplo el número de la venta en el sistema legado |

**Días disponibles** es la suma de los saldos de las cargas confirmadas que no han vencido. Los días de una carga vencida se muestran aparte, como **vencidos**, y no se usan.

### Tablas físicas
Todas llevan `tenant_id`, `created_by` y `created_at`. Las que se modifican llevan también `updated_by` y `updated_at`. Todas usan `ENABLE` y `FORCE ROW LEVEL SECURITY` (`000B` §4.2). El rol de aplicación no borra filas. Para retirar una asignación o una partida se usa una columna técnica de retiro, como en Almacén (`docs/CHANGELOG.md`, 29 de diciembre de 2026).

- `service_orders`: `id`, `branch_id`, `party_id`, `party_name`, `description`, `service_address`, `site_contact`, `scheduled_on`, `status`, `folio`, `confirmed_at`. Unicidad de (`tenant_id`, `folio`) cuando `folio` no es nulo.
- `service_order_lines`: `id`, `order_id`, `item_id`, `sku`, `item_name`, `unit_code`, `quantity`, `quantity_scale`, `removed_at`.
- `service_order_assignments`: `id`, `order_id`, `user_id`, `reason`, `revoked_at`. Una sola fila por orden con `revoked_at` nulo, con índice único parcial.
- `service_reports`: `id`, `branch_id`, `order_id`, `occurred_at`, `work_done`, `result`, `observations`, `received_by_name`, `status`, `folio`, `confirmed_at`.
- `service_report_lines`: `id`, `report_id`, `item_id`, `item_type` (`producto` o `servicio`), `sku`, `item_name`, `unit_code`, `quantity`, `quantity_scale`, `removed_at`.
- `service_day_loads`: `id`, `branch_id`, `party_id`, `party_name`, `days`, `days_scale`, `expires_on`, `reference`, `status`, `folio`, `confirmed_at`.
- `service_day_balances`: `load_id`, `party_id`, `expires_on`, `remaining`, `remaining_scale`. Una fila por carga confirmada. `remaining` no puede ser negativo ni mayor que los días de la carga.
- `service_day_ledger`: `id`, `party_id`, `load_id`, `report_id`, `entry_type` (`carga`, `consumo`, `devolucion` o `anulacion`), `days`, `days_scale`, `remaining_after`, `remaining_after_scale`. `report_id` es nulo en `carga` y `anulacion`.
- `service_day_reviews`: `id`, `reviewed_at`.

El saldo vive aparte de la carga porque una carga confirmada no se reescribe.

`folio` y `confirmed_at` son nulos en `borrador` y `descartado`. `party_id` e `item_id` no llevan llave foránea hacia otros módulos. `party_name`, `sku`, `item_name` y `unit_code` se copian al confirmar, porque los servicios públicos de Terceros y Catálogo solo devuelven registros confirmados y el histórico debe seguir legible si después se anulan. En la partida usada también se copia `item_type` al confirmar el reporte, para que la conciliación distinga un servicio aunque después se anule en Catálogo.

Un trigger `BEFORE UPDATE` impide reescribir una orden, un reporte o una carga de días `confirmado`, `anulado` o `descartado`, salvo el paso `confirmado` → `anulado` con motivo (`000B` §4.2). Las partidas solo cambian mientras su documento es `borrador`. La asignación vive en su propia tabla, así que reasignar no reescribe la orden.

## 3.5 Folios
El folio definitivo lo emite el núcleo por empresa, sucursal y tipo de documento (`000A` §5 punto 5, `SPEC-NUCLEO` §3.5 y §4.18).

| Documento | `document_type` |
| --- | --- |
| Orden de servicio | `field_service_order` |
| Reporte de campo | `field_service_report` |
| Carga de días | `field_service_day_load` |

- Administración da de alta las series con `core.folios.manage`. Sin serie `activa` en la sucursal, la confirmación se rechaza.
- El reporte se folia en la sucursal de su orden.
- Un borrador no tiene folio. Un descarte o una anulación no emiten folio.
- El folio de la orden es único en toda la empresa, no solo en su sucursal. Almacén guarda el folio de origen sin sucursal (`SPEC-ALMACEN` §3.4 y §3.10), y dos sucursales con el mismo prefijo harían ambigua la conciliación. Si el folio emitido ya existe en otra orden, la confirmación se revierte completa, la serie no avanza y el mensaje pide a Administración usar otro prefijo.
- El origen `field_service` de un movimiento de almacén lleva el folio de la **orden**, no el del reporte (`000A` §8.3).
- El folio temporal sin conexión pertenece al Hito 5 (`000B` §6.3).

## 3.6 Dinero, costos y cantidades
Este módulo no maneja dinero. Maneja cantidades: la prevista en la orden, la usada en el reporte, los días de servicio y las que compara la conciliación. Los días son enteros. Todas siguen `000A` §5.1 y `000B` §4.3, con su escala escrita. Se validan, suman, restan y comparan solo con `MoneyService` (`SPEC-NUCLEO` §3.10). Viajan como texto decimal.

La conciliación no muestra costos ni importes, aunque la consulta de Almacén los devuelva.

## 3.7 Operaciones y bitácora
Los eventos mínimos son los de `000A` §6.3.1. Confirmar, descartar y anular usan el `client_operation_id` del núcleo (`000A` §5 punto 11, `000B` §4.5), solo por `runIdempotentTenantTx`.

| Operación | Efecto | Bitácora | `client_operation_id` |
| --- | --- | --- | --- |
| Crear o editar borrador de orden | Queda `borrador` | Alta o cambio | No |
| Confirmar orden | Valida, copia nombres, emite folio al final y sella la fecha del servidor | Cambio de estado | Sí |
| Descartar borrador de orden | Pasa a `descartado` | Descarte | Sí |
| Anular orden | Comprueba que no haya reportes confirmados y, solo si `inventory` está activo, que no haya movimientos vigentes. Pasa a `anulado` | Anulación con motivo | Sí |
| Asignar técnico | Queda un responsable vigente | Cambio, con la cuenta asignada | No |
| Reasignar técnico | Se retira la asignación anterior y queda la nueva. El técnico anterior ya no opera su borrador de reporte, que sigue en `borrador` hasta que Administración lo descarta | Cambio, con motivo, cuenta anterior y nueva | No |
| Crear o editar borrador de reporte | Queda `borrador` | Alta o cambio | No |
| Confirmar reporte | Valida, descuenta 1 día del cliente, copia nombres, emite folio al final y sella `confirmed_at` | Cambio de estado, con `occurred_at`, `confirmed_at` y la carga descontada | Sí |
| Descartar borrador de reporte | Pasa a `descartado`. No mueve días | Descarte | Sí |
| Anular reporte | Pasa a `anulado` y devuelve el día a su carga | Anulación con motivo | Sí |
| Crear o editar borrador de carga de días | Queda `borrador`. No da días | Alta o cambio | No |
| Confirmar carga de días | Los días quedan disponibles; emite folio al final | Cambio de estado | Sí |
| Descartar borrador de carga | Pasa a `descartado` | Descarte | Sí |
| Anular carga de días | Pasa a `anulado` y su saldo queda en cero | Anulación con motivo | Sí |
| Marcar revisado el aviso trimestral | El aviso se quita y los siguientes 3 meses cuentan desde esa revisión | Alta | No |
| Sincronizar reporte sin conexión | Hito 5 | `000A` §6.3.1 | Sí |

Confirmar un reporte y anular su orden bloquean primero la fila de la orden. Así no queda un reporte confirmado sobre una orden que se anula al mismo tiempo. Después se bloquean los saldos de días del cliente, siempre por vencimiento y luego por carga, para que dos reportes no usen el mismo día. Anular una carga bloquea su saldo antes de comprobarlo. La serie de folios se bloquea al final (`000A` §5 punto 5).

## 3.8 Pantallas
Forma compartida del núcleo: tabla estándar, ficha estándar y botones en la ubicación común (`000A` §5 punto 9, `000B` §3.1). Textos en español. Fechas y números según `000A` §5 punto 9.

1. **Órdenes.** Ruta `/t/{tenantId}/field-service/orders`. Folio, cliente, sucursal, técnico responsable, fecha programada, estado y avance. El técnico ve solo las órdenes de las que es responsable. Con `field_service.orders.read_all` se ven las de las sucursales asignadas.
2. **Ficha de orden.** Ruta `/t/{tenantId}/field-service/orders/{id}`. Datos, partidas previstas, técnico y reportes de la orden. Confirmar, descartar, anular y asignar aparecen solo con su permiso. Un confirmado no se edita, tampoco su fecha programada.
3. **Ficha de reporte.** Ruta `/t/{tenantId}/field-service/reports/{id}`. Se crea desde la ficha de la orden. Un confirmado no se edita. Si la orden se reasignó, Administración ve el borrador del técnico anterior y puede descartarlo; el nuevo responsable crea el suyo.
4. **Conciliación.** Ruta `/t/{tenantId}/field-service/reconciliation`. Muestra solo órdenes confirmadas de Servicio técnico. Filtros: rango de fechas de confirmación, sucursal y resultado (**conciliada**, **con diferencia** o **por revisar**). Cada orden muestra sus productos, la cantidad usada, la cantidad neta que salió de almacén, la diferencia y los folios de los movimientos. En una orden por revisar se muestran también los folios de sus ajustes vigentes, con la nota de que no están sumados.
5. **Días disponibles.** Ruta `/t/{tenantId}/field-service/days`. Un renglón por tercero: días disponibles, próximo vencimiento y días vencidos. Al abrirlo muestra sus cargas y su historial: carga, consumo con folio del reporte, devolución y anulación. Aquí se registran las cargas.
6. **Aviso trimestral.** Cada 3 meses, al entrar a Servicio técnico, Administración ve la lista de terceros con sus días disponibles y su próximo vencimiento, para programar los servicios. El aviso vive solo dentro del sistema, exige `field_service.days.review` y se quita al marcarlo como revisado. El plazo se cuenta según la regla 27 de la sección 3.12.

La ficha de orden muestra los días disponibles del cliente. El botón de nuevo reporte se deshabilita si no queda ningún día utilizable para una fecha del hecho permitida por la regla 14. Si el técnico elige una fecha sin días vigentes, el reporte no se guarda. En ambos casos aparece el aviso: "Este cliente no tiene días de servicio disponibles. Pide a Administración que cargue días."

Rutas HTTP bajo `/api/t/{tenantId}/field-service`, con el contrato de `SPEC-NUCLEO` §4.17:

| Método | Ruta | Permiso |
| --- | --- | --- |
| GET | `/orders`, `/orders/{id}` | `field_service.orders.read` o `field_service.orders.read_all` |
| POST | `/orders` | `field_service.orders.draft` |
| PATCH | `/orders/{id}` | `field_service.orders.draft` |
| POST | `/orders/{id}/confirm` | `field_service.orders.confirm` |
| POST | `/orders/{id}/discard` | `field_service.orders.discard` |
| POST | `/orders/{id}/void` | `field_service.orders.void` |
| PUT | `/orders/{id}/technician` | `field_service.orders.assign` |
| GET | `/orders/{id}/reports`, `/reports/{id}` | `field_service.reports.read` |
| POST | `/orders/{id}/reports` | `field_service.reports.draft` |
| PATCH | `/reports/{id}` | `field_service.reports.draft` |
| POST | `/reports/{id}/confirm` | `field_service.reports.confirm` |
| POST | `/reports/{id}/discard` | `field_service.reports.discard` |
| POST | `/reports/{id}/void` | `field_service.reports.void` |
| GET | `/days`, `/days/{partyId}` | `field_service.days.read` |
| GET | `/day-loads/{id}` | `field_service.days.read` |
| POST | `/day-loads` | `field_service.days.draft` |
| PATCH | `/day-loads/{id}` | `field_service.days.draft` |
| POST | `/day-loads/{id}/confirm` | `field_service.days.confirm` |
| POST | `/day-loads/{id}/discard` | `field_service.days.discard` |
| POST | `/day-loads/{id}/void` | `field_service.days.void` |
| GET y POST | `/days-review` | `field_service.days.review` |
| GET | `/reconciliation` | `field_service.reconciliation.read` |

Toda mutación exige `X-Branch-Id`, salvo marcar revisado el aviso trimestral, que es de toda la empresa. Sobre un documento existente, debe ser la sucursal de ese documento.

La lista de cuentas para asignar técnico usa la ruta de cuentas del núcleo, que exige `core.users.manage` (`SPEC-NUCLEO` §4.17). Por eso en v1 asigna Administración, sin cambiar el núcleo.

La navegación muestra Servicio técnico solo si el módulo está activo y la cuenta tiene al menos un permiso de lectura de este módulo. No hay selector de empresa.

## 3.9 Importación
Este módulo no importa archivos.

## 3.10 Servicio público
El reporte de conciliación del Hito 4 usa los servicios públicos de los módulos de órdenes (`000A` §8.3 y §13). Cada módulo muestra su propia conciliación: la de Servicio técnico parte de esta misma consulta. Este módulo expone solo sus órdenes confirmadas con el material usado. Nadie lee sus tablas.

```
ConfirmedServiceOrderRef {
  orderId, folio, branchId, confirmedAt,
  usedItems: { itemId, itemType, sku, itemName, unitCode, quantity }[]
}
FieldServiceService.listConfirmedOrders(tx, context, {
  confirmedFrom, confirmedTo, limit, cursor?
}) → { items: ConfirmedServiceOrderRef[], next_cursor }
```

- **Entrada:** `tx` de `runInTenantTx`, contexto de la empresa de la sesión, rango de fechas de confirmación y paginación de `SPEC-NUCLEO` §4.17.
- **Salida:** órdenes en estado `confirmado` de las sucursales asignadas a la cuenta. `usedItems` suma, por artículo, las partidas de los reportes confirmados. `itemType` es `producto` o `servicio`, copiado al confirmar el reporte. Una orden sin material devuelve la lista vacía. La cantidad viaja como texto decimal.
- **Permiso:** no exige uno de este módulo. Basta el del llamador, ya comprobado al abrir la `tx`.
- **Errores:** `field_service` inactivo, rechazo. Rango inválido, rechazo. Otra empresa, sin filas por el aislamiento del núcleo (`000B` §4.7).
- **No expone:** datos del cliente, domicilio, contacto, texto del reporte ni ninguna operación de escritura.

Almacén no llama este servicio (`000A` §8.3).

## 3.11 Servicios que consume
- `runInTenantTx`, `runIdempotentTenantTx`, `FolioService.issue`, `MoneyService`, `AuditService.record` y `ModuleRegistryService.isActive` (`SPEC-NUCLEO` §3.10).
- La consulta de una cuenta del núcleo, para comprobar que el técnico existe, está activo y tiene asignada la sucursal de la orden. Almacén ya la usa para asignar almacenes. No figura entre las firmas de `SPEC-NUCLEO` §3.10.
- `PartnersService.getActiveParty` (`SPEC-TERCEROS` §3.10), para el cliente de la orden y el tercero de una carga de días.
- `CatalogService.getActiveItem` (`SPEC-CATALOGO` §3.10), para las partidas.
- `InventoryService.listMovementsByOrigin` (`SPEC-ALMACEN` §3.10), con origen `field_service` y el folio de la orden. Se usa en la conciliación y, solo cuando `inventory` está activo, al anular una orden.
- `ModuleRegistryService.isActive` también para `inventory`, al anular una orden y al abrir la conciliación.
- Sesión, CSRF, permisos, RLS y cabeceras del núcleo (`000A` §5 punto 13).

Un módulo importa de otro solo su archivo `public.ts`. No consume Reparaciones ni Fabricaciones.

## 3.12 Reglas de negocio
1. **Empresa.** Caso normal: cada orden y cada reporte pertenecen a la empresa declarada en la ruta. Rechazo: empresa distinta de la sesión (`000A` §5 punto 1).
2. **Sucursal.** Caso normal: la orden nace en la sucursal de `X-Branch-Id` y no cambia de sucursal; sus reportes usan esa misma. Rechazo: sucursal ausente, no asignada o distinta de la del documento.
3. **Cliente.** Caso normal: tercero confirmado de la empresa, comprobado al guardar y al confirmar. Rechazo: cliente ausente, no confirmado o de otra empresa.
4. **Mínimos de la orden.** Caso normal: con cliente y descripción se guarda y se confirma. Rechazo: falta uno de los dos.
5. **Partidas.** Caso normal: producto o servicio confirmado, con cantidad mayor que cero, comprobado al guardar y al confirmar. Una orden o un reporte sin partidas es válido. Rechazo: artículo no confirmado o de otra empresa, cantidad cero, negativa o que no cumpla `000A` §5.1.
6. **Previsto y usado.** Caso normal: lo usado puede diferir de lo previsto en artículo y cantidad; la conciliación usa solo lo usado. Rechazo: no aplica; una diferencia no impide confirmar el reporte.
7. **Confirmar orden.** Caso normal: un `borrador` válido pasa a `confirmado`, con folio y fecha del servidor. Rechazo: sin permiso, sin serie `activa`, o folio ya usado por otra orden de la empresa.
8. **Orden confirmada.** Caso normal: sus datos y partidas quedan fijos, incluida la fecha programada. Rechazo: editarla. Se corrige, también para cambiar la fecha programada, anulando y dando de alta otra (`000A` §5 punto 6).
9. **Asignar técnico.** Caso normal: una cuenta activa, de la empresa y con la sucursal de la orden asignada, queda como única responsable. Aplica en `borrador` y en `confirmado`. Rechazo: cuenta bloqueada, de otra empresa o sin esa sucursal; orden `anulado` o `descartado`.
10. **Reasignar.** Caso normal: exige motivo, retira la asignación anterior sin borrarla y deja bitácora. Los reportes ya confirmados no cambian de autor. Si el técnico anterior tenía un borrador de reporte, ya no lo opera: Administración lo descarta y el nuevo responsable captura el suyo. Rechazo: reasignar sin motivo; que el técnico anterior edite, confirme o descarte su borrador; que el nuevo responsable opere el borrador del anterior.
11. **Ver órdenes.** Caso normal: el técnico ve las órdenes de las que es responsable vigente. Rechazo: abrir una orden ajena sin `field_service.orders.read_all`; responde como inexistente.
12. **Capturar reporte.** Caso normal: el responsable vigente crea el reporte sobre una orden `confirmado` cuyo cliente tiene al menos un día vigente en la fecha del hecho (regla 24). Rechazo: otra cuenta, aunque tenga el permiso; orden en otro estado; cliente sin días para esa fecha, con el aviso de la sección 3.8.
13. **Confirmar reporte.** Caso normal: el autor, que sigue siendo responsable, confirma un `borrador` con fecha del hecho, trabajo realizado y resultado. Rechazo: falta un dato, el autor ya no es responsable, la orden ya no está `confirmado`, el cliente ya no tiene días para la fecha del hecho o no hay serie `activa`. Si se rechaza, el reporte sigue en `borrador` y no se descuenta nada.
14. **Fecha del hecho.** Caso normal: al confirmar, `occurred_at` no es posterior a `confirmed_at` ni anterior en más de **7 días** (`000A` §5 punto 5, decisión de Luis del 29 de diciembre de 2026). Rechazo: fecha fuera de esa ventana. `confirmed_at` siempre lo pone el servidor.
15. **Resultado.** Caso normal: `resuelto` o `pendiente`. Un reporte `resuelto` no cierra la orden ni impide otra visita. Rechazo: otro valor.
16. **Descartar.** Caso normal: solo un `borrador` pasa a `descartado`. El técnico descarta solo sus borradores de reporte, mientras sea responsable de la orden; Administración, cualquiera. Rechazo: descartar un borrador ajeno o de una orden que ya se reasignó, salvo Administración; descartar un confirmado o reabrir un descartado (`000A` §5 punto 6).
17. **Anular reporte.** Caso normal: Administración anula un `confirmado` con motivo. Su material deja de contar en la conciliación, Almacén no cambia y el día regresa a la carga de la que salió. Si esa carga ya venció, el día regresa como vencido. Rechazo: sin motivo o sin permiso.
18. **Anular orden.** Caso normal: Administración anula con motivo una orden sin reportes confirmados y sin movimientos de almacén vigentes. Vigente es un movimiento `confirmado` que no sea contra-movimiento. Con `inventory` inactivo, la anulación se permite sin consultar movimientos; los reportes confirmados se comprueban siempre. Rechazo: sin motivo o sin permiso; existe un reporte confirmado o, con `inventory` activo, un movimiento vigente; el mensaje muestra sus folios y pide anularlos antes.
19. **Sin efecto en almacén.** Caso normal: confirmar o anular en este módulo no mueve existencia. Rechazo: cualquier intento de crear un movimiento desde aquí (`000A` §8.4).
20. **Conciliación.** Caso normal: por cada orden `confirmado` y cada producto inventariable, compara la cantidad usada en reportes confirmados contra la cantidad neta de Almacén: salidas menos entradas vigentes de ese origen. Un movimiento `anulado` y su contra-movimiento no cuentan. Un servicio no se compara: se reconoce por el tipo de artículo copiado al confirmar el reporte, aunque después se anule en Catálogo. Los ajustes no se suman ni se restan, porque la consulta de Almacén no dice si aumentan o disminuyen. Una orden con al menos un ajuste vigente (regla 18) queda **por revisar**, aunque sus cantidades coincidan. Sin ajustes vigentes, si las cantidades son iguales en todos los productos, la orden queda **conciliada**; si no, **con diferencia**. Orden sin material y sin movimientos: conciliada. No hay tolerancia: los umbrales del corte siguen abiertos en `000A` §12. Una orden que no está `confirmado` no aparece, aunque se registre un movimiento con su folio después de anularla. Rechazo: `inventory` inactivo.
21. **Solo consulta.** Caso normal: la conciliación se calcula al abrirla y no guarda nada. Rechazo: corregir desde ella una orden, un reporte o un movimiento.
22. **Cargar días.** Caso normal: Administración captura tercero confirmado, días y vencimiento, y confirma. Los días quedan disponibles para toda la empresa. Rechazo: otro rol sin permiso, días que no sean un entero mayor que cero, vencimiento ausente o ya pasado, o sin serie `activa`.
23. **Descontar.** Caso normal: cada reporte confirmado descuenta 1 día del cliente de su orden, aunque haya varios reportes el mismo día. Rechazo: saldo insuficiente; ningún saldo queda negativo. Aplica a todos los clientes, sin excepción.
24. **Qué carga se usa.** Caso normal: se descuenta de la carga con saldo que vence primero; a igual vencimiento, de la confirmada antes. Cuenta como vigente la que no había vencido en la fecha del hecho (`occurred_at`). Rechazo: usar días de una carga vencida en esa fecha.
25. **Días y borradores.** Caso normal: un borrador de reporte no aparta el día. Con un solo día y dos borradores, el primero que se confirma lo usa. Rechazo: confirmar el segundo.
26. **Anular carga.** Caso normal: Administración anula con motivo una carga de la que no hay días usados, y su saldo queda en cero. Rechazo: carga con algún día usado y no devuelto; primero se anulan esos reportes.
27. **Aviso trimestral.** Caso normal: cada 3 meses, al entrar a Servicio técnico, Administración ve dentro del sistema los días disponibles de cada tercero para programar servicios. Los 3 meses cuentan desde la última revisión o, si no hay, desde la primera carga confirmada de la empresa. Sin revisión ni carga confirmada no hay aviso. El aviso no aparta ni modifica días y no crea órdenes. Rechazo: verlo o marcarlo como revisado sin `field_service.days.review`.

## 3.13 Seguridad y datos sensibles
- **Datos personales:** nombre del cliente, domicilio del servicio, contacto en sitio y nombre de quien recibe. También pueden aparecer en la descripción, el trabajo realizado y las observaciones.
- **Datos de operación:** técnico responsable, fechas, artículos, cantidades y días comprados, usados y vencidos por tercero.
- **Permisos:** cada acción exige el suyo (sección 3.3), comprobado en el servidor dentro de la transacción. Ocultar un botón no sustituye esa comprobación.
- **Mínimo acceso:** el técnico no ve órdenes ajenas. El servicio público no entrega datos personales. La conciliación no muestra costos.
- **Aislamiento:** cada petición declara la empresa. Rige `000B` §4.7: PostgreSQL real, RLS activo y rol de aplicación que no es dueño.
- **Privilegios:** `REVOKE DELETE, TRUNCATE` al rol de aplicación en todas las tablas del módulo. En `service_day_ledger` y `service_day_reviews` se revoca también `UPDATE`.
- **Registros:** los datos personales de este módulo no se escriben en los logs. La bitácora guarda identificadores, folios, estados, fechas y motivos.
- **Archivos:** en el Hito 4 no guarda archivos. Cuando el Hito 5 agregue fotos, rige `000B` §4.10.
- **Cámara:** sigue desactivada (`000B` §4.9). Este SPEC no la autoriza.

## 3.14 Pruebas de aceptación
Además de `000C` §4, cuando exista código:

**Flujo principal**
1. Captura crea un borrador de orden con cliente, descripción y partidas previstas. No puede confirmarlo.
2. Administración carga y confirma días para el cliente, asigna al técnico y confirma la orden. La orden recibe folio y fecha del servidor.
3. El técnico ve esa orden y no ve la de otro técnico.
4. El técnico crea un reporte con resultado `pendiente` y lo confirma. En una segunda visita confirma otro con resultado `resuelto`. Cada reporte tiene su folio y la orden pasa de **pendiente** a **resuelta** sin cambiar de estado.
5. Almacén registra una salida manual con origen `field_service` y el folio de la orden. Servicio técnico no movió existencia.
6. La conciliación muestra la orden como conciliada cuando las cantidades coinciden y con diferencia cuando no.
7. Administración reasigna con motivo. La bitácora conserva la cuenta anterior y la nueva.
8. Descartar un borrador y anular un confirmado dejan bitácora y no borran la fila.

**Reglas y rechazos**
- `occurred_at` futuro, o anterior a la ventana de la regla 14: rechazo. En el límite exacto: se acepta.
- Reporte sobre una orden en `borrador`, `anulado` o `descartado`: rechazo.
- Reporte capturado o confirmado por quien no es responsable, incluida Administración: rechazo.
- Tras reasignar, el técnico anterior no puede editar, confirmar ni descartar su borrador de reporte, y el nuevo responsable tampoco puede operarlo. Administración lo descarta y queda bitácora. El nuevo responsable crea y confirma el suyo.
- Con `inventory` activo, anular una orden con un reporte confirmado o con un movimiento vigente: rechazo. Después de anular ambos: se acepta.
- Con `inventory` inactivo, anular una orden sin reportes confirmados: se acepta y no se llama `InventoryService.listMovementsByOrigin`. Con un reporte confirmado: rechazo.
- Cambiar la fecha programada de una orden confirmada: rechazo. Anularla y dar de alta otra con la fecha nueva: se acepta.
- Dos sucursales con el mismo prefijo: la segunda orden que repetiría el folio no se confirma y su serie no avanza.
- Editar una orden o un reporte confirmado: rechazo, también por SQL directo con el rol de aplicación.
- Las cantidades cumplen `000A` §5.1.

**Días disponibles**
- Cada reporte confirmado baja 1 día. Un borrador o un descarte no bajan nada.
- Cliente sin días, o solo con días vencidos: crear el reporte se rechaza con el aviso, también al llamar la ruta sin pasar por la pantalla.
- Con dos cargas, se usa primero la que vence antes.
- Un reporte cuyo `occurred_at` cae en el último día de vigencia se acepta; al día siguiente, se rechaza si no hay otra carga.
- Dos confirmaciones simultáneas con un solo día: solo una termina y el saldo queda en cero.
- El reintento con el mismo `client_operation_id` no descuenta otro día.
- Anular un reporte devuelve el día a su carga. Anular una carga con días usados se rechaza.
- Captura, Técnico de campo y Solo lectura no pueden cargar días.
- Sin revisiones previas, el aviso aparece 3 meses después de la primera carga confirmada, al entrar Administración a Servicio técnico, con el saldo de cada tercero. Antes de ese plazo, o sin cargas confirmadas, no aparece.
- Al marcarlo como revisado desaparece y vuelve 3 meses después de esa revisión. Una cuenta sin `field_service.days.review` no lo ve ni lo marca.
- El historial de días no se puede editar ni borrar con el rol de aplicación.

**Conciliación y servicio público**
- Un movimiento anulado y su contra-movimiento no alteran la cantidad neta. Una entrada con el mismo origen resta de lo que salió.
- Una orden con un ajuste vigente queda por revisar aunque las cantidades coincidan, y el ajuste no cambia la cantidad neta. Al anular ese ajuste, la orden vuelve a conciliada o con diferencia.
- La conciliación muestra solo órdenes confirmadas de Servicio técnico. Una orden anulada no aparece, aunque después se registre un movimiento con su folio. Tampoco aparecen órdenes ni movimientos de Reparaciones o Fabricaciones.
- Un reporte anulado deja de sumar material usado.
- Un servicio usado en un reporte confirmado no genera diferencia, tampoco si después se anula en Catálogo. `listConfirmedOrders` lo devuelve con `itemType` `servicio`.
- La conciliación llama `InventoryService.listMovementsByOrigin` y no lee tablas de Almacén.
- Con `inventory` inactivo, la conciliación se rechaza con un mensaje claro.
- `listConfirmedOrders` devuelve solo órdenes confirmadas de la empresa y de las sucursales asignadas, sin datos personales.

**Aislamiento y permiso** (`000D` §3.14, `000B` §4.7)
- Usuario sin permiso: bloqueado en cada acción de la sección 3.3.
- Usuario de otra empresa: bloqueado, contra PostgreSQL real, con RLS activo y rol de aplicación que no es dueño.
- Pestaña cuya ruta declara otra empresa: no opera.
- Usuario de la misma empresa en sucursal no asignada: bloqueado.
- `relforcerowsecurity = true` en todas las tablas del módulo. El rol de aplicación no puede `DELETE` ni `TRUNCATE`.
- Este módulo no aplica la prueba de almacén no autorizado, porque no opera almacenes.

**Idempotencia y folios**
- Reintento o doble envío de confirmar, descartar o anular, con el mismo `client_operation_id` y el mismo contenido: no hay segundo efecto ni segundo folio.
- Segundo envío con la primera operación en curso: `409` `idempotency_in_progress` con `Retry-After: 1`.
- Mismo identificador con contenido distinto o de otro usuario: `409` `idempotency_conflict`, sin devolver el resultado ajeno.
- Dos confirmaciones simultáneas no repiten folio.
- Confirmar un reporte y anular su orden al mismo tiempo: solo una de las dos termina.

**Hito 5, no se ejecutan en el Hito 4:** cola offline, sincronización exitosa, sincronización rechazada por validación, reintento sin duplicar, borrado de la cola al cerrar sesión y descarga de fotos negada a otra empresa (`000D` §3.14).

## 3.15 Fuera de este SPEC
Precio, cobro, cotización y venta de los días de servicio. Fracciones de día. Transferir días entre terceros. Avisos por correo o mensaje. Técnicos de apoyo. Agenda y rutas. Ficha del equipo atendido. Firma dibujada. Estados adicionales de la orden. Movimiento automático de almacén. Listado de movimientos sin orden. Pantalla única de conciliación para los tres módulos del Hito 4. Notificaciones. Los SPEC de Reparaciones y Fabricaciones.

El reporte sin conexión y las fotos quedan para el Hito 5 y dependen de la sección 5.

## 3.16 Preguntas abiertas

Ninguna del Hito 4. Las del Hito 5 viven en la sección 5 y bloquean solo ese hito.

### Decisiones de Luis del 29 de diciembre de 2026

| # | Decisión | Dónde quedó |
| --- | --- | --- |
| 1 | Con `inventory` inactivo, una orden se anula sin consultar movimientos | Regla 18, secciones 3.7 y 3.11 |
| 2 | Los ajustes no se suman en la conciliación. Una orden con ajustes vigentes queda **por revisar**. `SPEC-ALMACEN` no cambia | Regla 20 y sección 3.8 |
| 3 | Al reasignar, el técnico anterior ya no opera su borrador de reporte, Administración lo descarta y el nuevo técnico captura el suyo | Reglas 10 y 16, secciones 3.3, 3.7 y 3.8 |
| 4 | Los pendientes offline bloquean el reporte de campo sin conexión, no el reporte en línea del Hito 4 | `000B` §2, §6.4 y §8 |
| 5 | El saldo de días de servicio por tercero, sin precio, nace en Servicio técnico | `000A` §8.4 |
| 6 | El aviso trimestral lo recibe Administración, dentro del sistema, al entrar a Servicio técnico. Los 3 meses cuentan desde la última revisión o, si no hay, desde la primera carga confirmada | Regla 27, secciones 3.7 y 3.8 |
| 7 | La fecha programada de una orden confirmada no se cambia: se anula y se da de alta otra | Regla 8, secciones 3.4 y 3.8 |
| 8 | Cada módulo muestra su propia conciliación | Secciones 3.2, 3.8, 3.10 y 3.15 |
| 9 | La conciliación muestra solo órdenes confirmadas | Regla 20, secciones 3.2 y 3.8 |

Las pruebas de estas decisiones están en la sección 3.14.

### Detalles aceptados por Luis
Luis los aceptó el 29 de diciembre de 2026, al aprobar este SPEC:
- La orden se puede confirmar sin técnico; sin técnico no hay reportes.
- El técnico puede descartar sus propios borradores de reporte, mientras sea responsable de la orden.
- El rol Almacén no recibe permisos de este módulo; Solo lectura consulta la conciliación.
- Las partidas son opcionales en la orden y en el reporte.
- El reporte se folia en la sucursal de la orden, con serie propia.
- Al confirmar se copian los nombres del cliente y de los artículos.
- Un reporte `resuelto` no impide registrar otra visita.
- El saldo de días vale en todas las sucursales de la empresa.
- La carga de días lleva folio propio y solo acepta días enteros.
- La vigencia se mide con la fecha del hecho, no con la fecha en que se confirma el reporte.
- Anular un reporte devuelve el día. Una carga con días usados no se anula.
- Una orden se puede confirmar aunque el cliente no tenga días; lo que se bloquea es el reporte.
- Solo lectura consulta los días; Captura no.

### Bloquean solo el Hito 5
Las de la sección 5, que sigue abierta.

## 5. Reporte de campo sin conexión (Hito 5)
Luis decidió el 29 de diciembre de 2026 dejar este flujo abierto. Mientras falte un punto, no se construye (`000D` §5, `000B` §6.3 y §6.4). El Hito 5 tampoco se abre antes de tener Almacén conciliable (`000A` §4).

| Punto de `000D` §5 | Estado | Qué falta o qué rige |
| --- | --- | --- |
| Qué se captura sin conexión | Abierto | Solo el reporte de campo (`000B` §6.1). Falta definir qué órdenes y artículos se descargan antes al dispositivo |
| Límite de fotos y de tamaño | Abierto | `000A` §12. Los formatos ya están en `000B` §4.10 |
| Límite de la cola local | Abierto | `000A` §12 |
| Aviso al llegar al límite | Abierto | Depende de los límites |
| Regla de conflicto si se tocó en dos lados | Abierto | `000A` §12 |
| Qué queda en borrador y qué se confirma al sincronizar | Abierto | El folio definitivo y `confirmed_at` nacen al sincronizar (`000A` §5 punto 5) |
| `occurred_at` y `confirmed_at` | Cerrado para confirmar | Regla 14. Falta confirmar la misma ventana para quien pase más tiempo sin conexión: hoy su reporte se rechazaría |
| `client_operation_id` y reintento | Contrato cerrado | `000A` §5 punto 11 y `000B` §4.5 y §6.3. Falta la antigüedad máxima de un elemento en la cola |
| Cifrado de cola y fotos | Contrato cerrado | `000B` §6.4 |
| Derivación de llave, intentos locales y desbloqueo | Abierto | `000B` §6.4 y §8. El camino por defecto es reingresar la contraseña |
| Llave ligada al dispositivo | Abierto | Exige demostrar soporte en el navegador de campo (`000B` §6.4) |
| Cámara | Abierto | `000B` §4.9 |
| Librería de PWA | Abierto | ADR y autorización de Luis (`000B` §2 y §8) |

Puntos del código y de los contratos que esa decisión debe considerar:
- **Reintentos muy tardíos.** El trabajo de limpieza borra las operaciones terminadas al cumplir el plazo de `000B` §4.5. Un reenvío posterior ya no se reconocería como repetido y podría duplicar el reporte. La antigüedad máxima de la cola debe ser menor que ese plazo.
- **Sesión vencida.** La sesión caduca según `000B` §4.4, y cerrar sesión borra la cola (`000B` §6.4). Falta decidir que un vencimiento, sin cierre explícito, conserve la cola cifrada hasta que el mismo usuario vuelva a entrar.
- **Días disponibles.** Sin conexión el técnico no puede comprobar el saldo real. Falta decidir qué pasa si captura la visita y, al sincronizar, el cliente ya no tiene días.
- **Mostrar fotos.** La política actual solo permite imágenes del mismo origen. Mostrar una foto desde el almacenamiento exige el ajuste previsto en `000B` §4.9, que es un cambio de núcleo y requiere autorización (`000C` §3).

## Cierre
Luis aprobó este SPEC el 29 de diciembre de 2026 para el Hito 4. El archivo vigente es `docs/SPEC-SERVICIO-TECNICO.md`. Esta aprobación no construye código por sí sola. Autoriza construir en `src/modules/field-service/` la parte del Hito 4 cuando una tarea posterior lo pida. No cubre el Hito 5: el reporte sin conexión y las fotos siguen bloqueados por la sección 5. No activa `field_service` y no declara operables el Hito 4 ni el Hito 5. No autoriza construir ni activar `repairs` ni `manufacturing`.
