# SPEC-REPARACIONES — Reparaciones

- **Módulo:** Reparaciones (`repairs`)
- **Archivo:** `docs/SPEC-REPARACIONES.md`
- **Estado:** aprobado por Luis el 29 de diciembre de 2026
- **Fecha:** 29 de diciembre de 2026
- **Depende de:** `docs/SPEC-NUCLEO.md`, `docs/SPEC-TERCEROS.md`, `docs/SPEC-CATALOGO.md` y `docs/SPEC-ALMACEN.md`, por sus servicios públicos. `docs/SPEC-SERVICIO-TECNICO.md` es el SPEC anterior en el orden de `000A` §4; este módulo no lo consume. Los cinco están aprobados.
- **Decisiones abiertas de `000A` o `000B` que este SPEC necesita cerradas:** ninguna. Las de `000A` §12 y los pendientes de `000B` §8 no bloquean este módulo, que opera en línea y no guarda archivos.

Este SPEC cita `000A`, `000B`, `000D` y los SPEC aprobados. No reescribe la regla de cantidades ni el detalle de RLS. Es la versión mínima del módulo: pocos campos y pantallas, con los contratos completos. Lo que se deja para después está en §3.15. Luis lo aprobó el 29 de diciembre de 2026 y autorizó construirlo.

**Dos nombres.** El módulo, sus permisos y sus rutas usan `repairs` (`SPEC-NUCLEO` §4.12). El tipo de origen de un movimiento de almacén es `repair` (`SPEC-ALMACEN` §3.4 y §3.10). No se unifican.

## 3.1 Propósito
Dar a cada empresa el control de su taller: qué equipo dejó cada cliente, qué falla reportó, qué trabajo se hizo, qué refacciones se usaron, si el trabajo ya terminó, y con qué factura, cuándo y por qué medio salió el equipo. Las refacciones usadas se cruzan contra los movimientos manuales de Almacén en la conciliación semanal (`000A` §8.3 y §13).

## 3.2 Qué no hace
- No descuenta ni aumenta existencia, y no crea movimientos de almacén. Las refacciones salen por un movimiento manual de Almacén con el folio de la orden (`000A` §8.3, §8.5 y §9).
- No registra visitas ni reportes de campo. Eso es Servicio técnico (`000A` §8.4 y §8.5).
- No fabrica ni arma artículos. Eso es Fabricaciones (`000A` §8.5 y §8.6).
- No da de alta terceros ni artículos. Los consulta por sus servicios públicos (`000A` §8.1 y §8.2).
- No lleva un catálogo de equipos. El equipo se describe en la orden.
- No maneja precio, costo, importe, cobro, cotización ni garantía (`000A` §3.3 y §9).
- No emite, consulta ni valida facturas. En la entrega solo guarda el número de la factura como texto (`000A` §7 y §9).
- No guarda fotos ni otros archivos, y no importa archivos.
- No opera sin conexión (`000A` §9, `000B` §6.1).
- No lista movimientos de almacén cuyo folio no corresponda a una orden confirmada, y no muestra la conciliación de otros módulos.

## 3.3 Actores y permisos
Formato cerrado del núcleo: `<modulo>.<recurso>.<accion>` (`000A` §5 punto 2, `SPEC-NUCLEO` §3.3). No crea otro modelo de permisos.

| Permiso | Acción |
| --- | --- |
| `repairs.orders.read` | Consultar las órdenes de las sucursales asignadas, con su entrega |
| `repairs.orders.draft` | Crear y editar un borrador de orden |
| `repairs.orders.confirm` | Confirmar una orden |
| `repairs.orders.discard` | Descartar un borrador de orden |
| `repairs.orders.void` | Anular una orden confirmada, con motivo |
| `repairs.reports.read` | Consultar los reportes de taller de las sucursales asignadas |
| `repairs.reports.draft` | Crear y editar un borrador de reporte |
| `repairs.reports.confirm` | Confirmar un reporte |
| `repairs.reports.discard` | Descartar un borrador de reporte |
| `repairs.reports.void` | Anular un reporte confirmado, con motivo |
| `repairs.deliveries.confirm` | Registrar la entrega del equipo |
| `repairs.deliveries.void` | Anular una entrega registrada, con motivo |
| `repairs.reconciliation.read` | Consultar la conciliación de órdenes contra Almacén |

### Asignación inicial sobre los roles semilla
Los roles siguen siendo los de `000A` §6.2. Este módulo agrega permisos; no crea roles.

| Rol semilla | Permisos iniciales de Reparaciones |
| --- | --- |
| Administración de la empresa | Todos los de la tabla anterior |
| Captura | `repairs.orders.read`, `repairs.orders.draft`, `repairs.reports.read`, `repairs.reports.draft` |
| Almacén | Ninguno. Administración puede otorgarlos |
| Técnico de campo | Ninguno. No opera órdenes de otros módulos (`000A` §6.2) |
| Solo lectura | `repairs.orders.read`, `repairs.reports.read`, `repairs.reconciliation.read` |

- Captura prepara borradores de orden y de reporte. Administración los confirma, descarta y anula, y registra las entregas.
- Un borrador no pertenece a quien lo creó: lo edita cualquier cuenta con el permiso y la sucursal.
- Si la empresa quiere que su personal de taller capture o confirme, Administración crea un rol en la pantalla de Roles (`SPEC-NUCLEO` §3.8). Ese rol necesita también `partners.parties.read` para elegir clientes y `catalog.items.read` para elegir refacciones.
- Un bloqueo de cuenta o de empresa prevalece sobre el rol (`000A` §5 punto 2).
- **Sucursal:** cada rol opera solo en las sucursales asignadas a su cuenta (`000A` §5 punto 1).
- **Almacén:** este módulo no usa almacenes ni autoriza a operarlos.

El módulo nace `inactivo`. Administración lo activa con `core.modules.manage` cuando este SPEC esté aprobado y su código exista (`SPEC-NUCLEO` §4.12). Con el módulo inactivo, sus rutas no operan.

## 3.4 Entidades y estados
Todas las entidades son por empresa. La orden y el reporte usan sucursal para el folio. Ninguna es por almacén.

| Entidad | Tabla | Estados |
| --- | --- | --- |
| Orden de reparación | `repair_orders` | `borrador`, `confirmado`, `anulado`, `descartado` |
| Reporte de taller | `repair_reports` | `borrador`, `confirmado`, `anulado`, `descartado` |
| Partida usada | `repair_report_lines` | — |
| Entrega del equipo | `repair_deliveries` | Vigente o anulada |

Solo se usan los cuatro estados de `000A` §5 punto 5. El **avance** de una orden confirmada se deduce y no se guarda:

| Avance | Cuándo |
| --- | --- |
| Sin reporte | No tiene reportes confirmados |
| Pendiente | Su reporte confirmado más reciente dice `pendiente` |
| Terminada | Su reporte confirmado más reciente dice `terminado` y no hay entrega vigente |
| Entregada | Tiene una entrega vigente |

El más reciente es el de mayor fecha de confirmación.

### Orden de reparación

| Dato | Obligatorio | Notas |
| --- | --- | --- |
| Cliente | Sí | Tercero confirmado de esa empresa |
| Descripción del equipo | Sí | Texto no vacío |
| Marca, modelo, número de serie | No | Texto. El número de serie puede repetirse en otras órdenes |
| Falla reportada | Sí | Texto no vacío |

### Reporte de taller
Una orden confirmada admite varios reportes.

| Dato | Obligatorio | Notas |
| --- | --- | --- |
| Orden | Sí | No cambia después de crear el reporte |
| Trabajo realizado | Para confirmar | Texto no vacío |
| Resultado | Para confirmar | `pendiente` o `terminado`. `terminado` significa que el taller ya no hará más trabajo; si el equipo no tuvo arreglo, se explica en el trabajo realizado |
| Partidas usadas | No | Artículo y cantidad |

### Entrega del equipo
Una orden tiene como máximo una entrega vigente. La entrega es un registro de la orden, no un documento con borrador ni folio. Vive en su propia tabla porque una orden confirmada no se reescribe.

| Dato | Obligatorio | Notas |
| --- | --- | --- |
| Factura | Sí | Texto con el número de la factura emitida fuera del ERP. Puede repetirse: una factura puede cubrir varias órdenes |
| Medio de entrega | Sí | Texto, por ejemplo "recoge el cliente", "paquetería" o "chofer" |
| Fecha de salida del taller | La pone el servidor | Fecha y hora al registrar la entrega (`000A` §5 punto 5) |

### Tablas físicas
Todas llevan `tenant_id`, `created_by`, `created_at`, `updated_by` y `updated_at`, y usan `ENABLE` y `FORCE ROW LEVEL SECURITY` (`000B` §4.2). El rol de aplicación no borra filas: una partida se retira con una columna técnica, como en Almacén (`docs/CHANGELOG.md`, 29 de diciembre de 2026).

- `repair_orders`: `id`, `branch_id`, `party_id`, `party_name`, `equipment_description`, `brand`, `model`, `serial_number`, `reported_issue`, `status`, `folio`, `confirmed_at`. Unicidad de (`tenant_id`, `folio`) cuando `folio` no es nulo.
- `repair_reports`: `id`, `branch_id`, `order_id`, `work_done`, `result`, `status`, `folio`, `confirmed_at`.
- `repair_report_lines`: `id`, `report_id`, `item_id`, `item_type` (`producto` o `servicio`), `sku`, `item_name`, `unit_code`, `quantity`, `quantity_scale`, `removed_at`.
- `repair_deliveries`: `id`, `order_id`, `invoice_ref`, `delivery_method`, `delivered_at`, `voided_at`. Una sola fila por orden con `voided_at` nulo, con índice único parcial.

`folio` y `confirmed_at` son nulos en `borrador` y `descartado`. `party_id` e `item_id` no llevan llave foránea hacia otros módulos. Al confirmar se copian el nombre del cliente, los datos del artículo y su tipo, para que el histórico siga legible y la conciliación reconozca un servicio aunque después se anulen en su módulo.

Un trigger `BEFORE UPDATE` impide reescribir una orden o un reporte `confirmado`, `anulado` o `descartado`, salvo el paso `confirmado` → `anulado` con motivo (`000B` §4.2). Las partidas solo cambian mientras su reporte es `borrador`. En una entrega solo puede cambiar `voided_at`, una vez y con motivo, junto con `updated_by` y `updated_at`.

## 3.5 Folios
El folio lo emite el núcleo por empresa, sucursal y tipo de documento (`000A` §5 punto 5, `SPEC-NUCLEO` §3.5 y §4.18).

| Documento | `document_type` |
| --- | --- |
| Orden de reparación | `repair_order` |
| Reporte de taller | `repair_report` |

- Administración da de alta las series con `core.folios.manage`. Sin serie `activa` en la sucursal, la confirmación se rechaza.
- El reporte se folia en la sucursal de su orden.
- Un borrador no tiene folio. Un descarte, una anulación o una entrega no emiten folio.
- El folio de la orden es único en toda la empresa, porque Almacén guarda el folio de origen sin sucursal (`SPEC-ALMACEN` §3.4 y §3.10). Si dos sucursales comparten prefijo y el folio ya existe, la confirmación se revierte completa, la serie no avanza y el mensaje pide usar otro prefijo.
- El movimiento de almacén lleva origen `repair` y el folio de la **orden**, no el del reporte.

## 3.6 Dinero, costos y cantidades
Este módulo no maneja dinero. Maneja dos cantidades: la usada en el reporte y las que compara la conciliación. Siguen `000A` §5.1 y `000B` §4.3, con su escala escrita. Se validan, suman, restan y comparan solo con `MoneyService` (`SPEC-NUCLEO` §3.10) y viajan como texto decimal.

La conciliación no muestra costos ni importes, aunque la consulta de Almacén los devuelva.

## 3.7 Operaciones y bitácora
Los eventos mínimos son los de `000A` §6.3.1. Las operaciones marcadas con "Sí" usan el `client_operation_id` del núcleo (`000A` §5 punto 11, `000B` §4.5), solo por `runIdempotentTenantTx`.

| Operación | Efecto | Bitácora | `client_operation_id` |
| --- | --- | --- | --- |
| Crear o editar borrador de orden | Queda `borrador` | Alta o cambio | No |
| Confirmar orden | Valida, copia el nombre del cliente, emite folio al final y sella la fecha del servidor | Cambio de estado | Sí |
| Descartar borrador de orden | Pasa a `descartado` | Descarte | Sí |
| Anular orden | Comprueba reportes, entrega y, solo si `inventory` está activo, movimientos. Pasa a `anulado` | Anulación con motivo | Sí |
| Crear o editar borrador de reporte | Queda `borrador` | Alta o cambio | No |
| Confirmar reporte | Valida, copia los datos de los artículos, emite folio al final y sella la fecha del servidor | Cambio de estado | Sí |
| Descartar borrador de reporte | Pasa a `descartado` | Descarte | Sí |
| Anular reporte | Pasa a `anulado`. Sus refacciones dejan de contar | Anulación con motivo | Sí |
| Registrar entrega | Queda una entrega vigente con la fecha del servidor | Alta, con la factura | Sí |
| Anular entrega | La entrega queda anulada y la orden vuelve a **terminada** | Anulación con motivo | Sí |

### Orden de bloqueo
Después de reservar la idempotencia, toda operación bloquea sus filas en este orden:

1. La fila de la orden. También la bloquean crear, editar, confirmar, descartar y anular un reporte, y registrar o anular una entrega.
2. La fila del reporte o de la entrega, si aplica.
3. La serie de folios, al final y solo al confirmar (`000A` §5 punto 5).

Así no queda un reporte confirmado ni una entrega sobre una orden que se anula al mismo tiempo. Este módulo no bloquea existencias. La consulta a Almacén es de solo lectura.

## 3.8 Pantallas
Forma compartida del núcleo (`000A` §5 punto 9, `000B` §3.1). Textos en español.

1. **Lista de órdenes.** Ruta `/t/{tenantId}/repairs/orders`. Folio, cliente, equipo, número de serie, sucursal, fecha, estado y avance.
2. **Ficha de orden.** Ruta `/t/{tenantId}/repairs/orders/{id}`. Datos del equipo, reportes con sus refacciones y entrega. Los reportes y la entrega se capturan en diálogos de esta misma ficha. Cada botón aparece solo con su permiso y cuando la operación procede. Un confirmado no se edita.
3. **Conciliación.** Ruta `/t/{tenantId}/repairs/reconciliation`. Filtros: rango de fechas de confirmación, sucursal y resultado (**conciliada**, **con diferencia** o **por revisar**). Cada orden muestra sus productos, la cantidad usada, la cantidad neta que salió de almacén, la diferencia y los folios de los movimientos. En una orden por revisar se muestran también los folios de sus ajustes vigentes, con la nota de que no están sumados.

`/t/{tenantId}/repairs` abre la primera de estas pantallas que la cuenta puede consultar.

Rutas HTTP bajo `/api/t/{tenantId}/repairs`, con el contrato de `SPEC-NUCLEO` §4.17:

| Método | Ruta | Permiso |
| --- | --- | --- |
| GET | `/orders`, `/orders/{id}` | `repairs.orders.read` |
| POST | `/orders` | `repairs.orders.draft` |
| PATCH | `/orders/{id}` | `repairs.orders.draft` |
| POST | `/orders/{id}/confirm` | `repairs.orders.confirm` |
| POST | `/orders/{id}/discard` | `repairs.orders.discard` |
| POST | `/orders/{id}/void` | `repairs.orders.void` |
| GET | `/orders/{id}/reports`, `/reports/{id}` | `repairs.reports.read` |
| POST | `/orders/{id}/reports` | `repairs.reports.draft` |
| PATCH | `/reports/{id}` | `repairs.reports.draft` |
| POST | `/reports/{id}/confirm` | `repairs.reports.confirm` |
| POST | `/reports/{id}/discard` | `repairs.reports.discard` |
| POST | `/reports/{id}/void` | `repairs.reports.void` |
| POST | `/orders/{id}/delivery` | `repairs.deliveries.confirm` |
| POST | `/orders/{id}/delivery/void` | `repairs.deliveries.void` |
| GET | `/reconciliation` | `repairs.reconciliation.read` |

La entrega vigente viaja dentro de `GET /orders/{id}`. Toda mutación exige `X-Branch-Id`; sobre un documento existente, debe ser la sucursal de ese documento.

La navegación muestra Reparaciones solo si el módulo está activo y la cuenta tiene al menos un permiso de lectura de este módulo.

## 3.9 Importación
Este módulo no importa archivos.

## 3.10 Servicio público
Expone solo sus órdenes confirmadas con las refacciones usadas (`000A` §8.3 y §13). Su propia conciliación parte de esta consulta. Nadie lee sus tablas.

```
ConfirmedRepairOrderRef {
  orderId, folio, branchId, confirmedAt,
  usedItems: { itemId, itemType, sku, itemName, unitCode, quantity }[]
}
RepairsService.listConfirmedOrders(tx, context, {
  confirmedFrom, confirmedTo, limit, cursor?
}) → { items: ConfirmedRepairOrderRef[], next_cursor }
```

- **Entrada:** `tx` de `runInTenantTx`, contexto de la empresa de la sesión, rango de fechas de confirmación y paginación de `SPEC-NUCLEO` §4.17.
- **Salida:** órdenes en estado `confirmado`, entregadas o no, de las sucursales asignadas a la cuenta. `usedItems` suma, por artículo, las partidas de los reportes confirmados. Sin partidas, la lista va vacía. La cantidad viaja como texto decimal.
- **Permiso:** no exige uno de este módulo. Basta el del llamador, ya comprobado al abrir la `tx`.
- **Errores:** `repairs` inactivo, rechazo. Rango inválido, rechazo. Otra empresa, sin filas por el aislamiento del núcleo (`000B` §4.7).
- **No expone:** cliente, equipo, textos, datos de la entrega ni operaciones de escritura.

Almacén no llama este servicio (`000A` §8.3).

## 3.11 Servicios que consume
- `runInTenantTx`, `runIdempotentTenantTx`, `FolioService.issue`, `MoneyService`, `AuditService.record` y `ModuleRegistryService.isActive` (`SPEC-NUCLEO` §3.10). `isActive` se usa también para `inventory`, al anular una orden y al abrir la conciliación.
- La consulta de una cuenta del núcleo, para conocer sus sucursales asignadas y mostrar quién capturó. Servicio técnico ya la usa. No figura entre las firmas de `SPEC-NUCLEO` §3.10.
- `PartnersService.getActiveParty` (`SPEC-TERCEROS` §3.10), para el cliente.
- `CatalogService.getActiveItem` (`SPEC-CATALOGO` §3.10), para las partidas usadas.
- `InventoryService.listMovementsByOrigin` (`SPEC-ALMACEN` §3.10), con origen `repair` y el folio de la orden.
- Sesión, CSRF, permisos, RLS y cabeceras del núcleo (`000A` §5 punto 13).

Un módulo importa de otro solo su archivo `public.ts`. No consume Servicio técnico ni Fabricaciones: su conciliación se escribe en `src/modules/repairs/`, aunque siga la misma regla que la de Servicio técnico.

### Piezas que habrá que tocar al construir
Tocar el núcleo exige el OK de Luis en la tarea de construcción (`000C` §3).

| Pieza del núcleo | Cambio |
| --- | --- |
| `src/core/master/modules.ts` | Agregar `repairs` a los módulos construidos, para poder activarlo |
| `src/core/bootstrap/seed.ts` | Agregar los permisos de §3.3 a los roles de una empresa nueva |
| `src/core/shell/nav.ts` | Agregar la entrada Reparaciones |
| `src/core/test/rls.test.ts` | Agregar las cuatro tablas nuevas a la comprobación de RLS |
| `src/core/test/master.test.ts` | Usa `repairs` como ejemplo de módulo no construido; pasa a usar `manufacturing` |

Fuera del núcleo, `src/test/inventory.test.ts` también espera que `repairs` no se pueda activar y debe conservar solo `manufacturing`. La migración del módulo, `src/modules/repairs/sql/0010_repairs.sql`, crea sus tablas y da los permisos a las empresas que ya existen.

No cambian Almacén, que ya acepta el origen `repair`; el esquema del núcleo, que ya declara `repairs`; el emisor de folios; el cargador de migraciones ni la regla de fronteras entre módulos.

## 3.12 Reglas de negocio
1. **Empresa.** Caso normal: cada orden, reporte y entrega pertenece a la empresa declarada en la ruta. Rechazo: empresa distinta de la sesión (`000A` §5 punto 1).
2. **Sucursal.** Caso normal: la orden nace en la sucursal de `X-Branch-Id` y no cambia; sus reportes y su entrega usan esa misma. Rechazo: sucursal ausente, no asignada o distinta de la del documento. Consultar una orden de una sucursal no asignada responde como inexistente.
3. **Cliente.** Caso normal: tercero confirmado de la empresa, comprobado al guardar y al confirmar. Rechazo: cliente ausente, no confirmado o de otra empresa.
4. **Mínimos de la orden.** Caso normal: con cliente, descripción del equipo y falla reportada se guarda y se confirma. Rechazo: falta uno de los tres.
5. **Confirmar orden.** Caso normal: un `borrador` válido pasa a `confirmado`, con folio y fecha del servidor. Rechazo: sin permiso, sin serie `activa` o folio ya usado por otra orden de la empresa.
6. **Orden confirmada.** Caso normal: sus datos quedan fijos. Rechazo: editarla. Se corrige anulando y dando de alta otra (`000A` §5 punto 6).
7. **Capturar reporte.** Caso normal: se crea o edita un borrador sobre una orden `confirmado` sin entrega vigente. Un reporte `terminado` no impide otro posterior. Rechazo: orden en otro estado o ya entregada.
8. **Partidas usadas.** Caso normal: producto o servicio confirmado, con cantidad mayor que cero, comprobado al guardar y al confirmar. Un reporte sin partidas es válido. Rechazo: artículo no confirmado o de otra empresa, o cantidad cero, negativa o que no cumpla `000A` §5.1.
9. **Confirmar reporte.** Caso normal: un `borrador` con trabajo realizado y resultado pasa a `confirmado`, con folio y fecha del servidor. Rechazo: falta un dato, la orden no está `confirmado` o ya se entregó, sin permiso o sin serie `activa`. Si se rechaza, sigue en `borrador`.
10. **Descartar.** Caso normal: un `borrador` de orden o de reporte pasa a `descartado`. El borrador de reporte de una orden anulada también se puede descartar. Rechazo: descartar un confirmado o reabrir un descartado (`000A` §5 punto 6).
11. **Anular reporte.** Caso normal: un `confirmado` pasa a `anulado` con motivo, sus partidas dejan de contar en la conciliación y Almacén no cambia. Rechazo: sin motivo, sin permiso o con entrega vigente; primero se anula la entrega.
12. **Registrar entrega.** Caso normal: una orden **terminada**, sin borradores de reporte, recibe factura, medio de entrega y la fecha del servidor, y pasa a **entregada**. Rechazo: falta la factura o el medio, la orden no está `confirmado`, su avance no es **terminada**, tiene un borrador de reporte o ya tiene entrega vigente. El borrador se confirma o se descarta antes, para que ninguna refacción quede sin contar.
13. **Fecha de salida.** Caso normal: es la fecha y hora del servidor al registrar la entrega, así que se registra cuando el equipo sale. Rechazo: una petición que envíe otra fecha (`000A` §5 punto 5).
14. **Corregir entrega.** Caso normal: se anula con motivo, la orden vuelve a **terminada** y se registra otra. La nueva lleva la fecha de su propio registro; la anulada conserva la fecha original. Rechazo: editar una entrega, anularla sin motivo o anularla dos veces.
15. **Anular orden.** Caso normal: se anula con motivo una orden sin reportes confirmados, sin entrega vigente y sin movimientos de almacén vigentes. Vigente es un movimiento `confirmado` que no sea contra-movimiento. Con `inventory` inactivo se anula sin consultar movimientos; los reportes y la entrega se comprueban siempre. Rechazo: sin motivo, sin permiso o si existe alguno de los tres. El mensaje muestra los folios que hay que anular antes y avisa si hay una entrega vigente.
16. **Sin efecto en almacén.** Caso normal: ninguna operación de este módulo mueve existencia. Rechazo: cualquier intento de crear un movimiento desde aquí (`000A` §8.5).
17. **Conciliación.** Caso normal: por cada orden `confirmado` y cada producto, compara la cantidad usada en reportes confirmados contra la cantidad neta de Almacén: salidas menos entradas vigentes con origen `repair` y ese folio. Un producto que salió de almacén y no está en ningún reporte cuenta con uso cero. Los servicios no se comparan; se reconocen por el tipo copiado al confirmar. Los ajustes vigentes no se suman ni se restan y dejan la orden **por revisar**, aunque las cantidades coincidan. Sin ajustes vigentes, si todas las cantidades son iguales la orden queda **conciliada**; si no, **con diferencia**. Una orden sin productos usados ni movimientos queda conciliada. No hay tolerancia (`000A` §12). Rechazo: `inventory` inactivo.
18. **Solo confirmadas.** Caso normal: la conciliación muestra solo órdenes en estado `confirmado`, entregadas o no. Rechazo: una orden anulada no aparece, aunque después se registre un movimiento con su folio.
19. **Solo consulta.** Caso normal: la conciliación se calcula al abrirla y no guarda nada. Rechazo: corregir desde ella una orden, un reporte o un movimiento.

## 3.13 Seguridad y datos sensibles
- **Datos personales:** nombre del cliente. También pueden aparecer en la descripción del equipo, la falla, el trabajo realizado y el medio de entrega.
- **Datos de operación:** equipo, número de serie, artículos, cantidades, factura y fechas.
- **Permisos:** cada acción exige el suyo (§3.3), comprobado en el servidor dentro de la transacción. Ocultar un botón no sustituye esa comprobación.
- **Mínimo acceso:** el servicio público no entrega datos personales. La conciliación no muestra costos.
- **Aislamiento:** cada petición declara la empresa (`000A` §5 punto 1). Rige `000B` §4.7: PostgreSQL real, RLS activo y rol de aplicación que no es dueño.
- **Privilegios:** `REVOKE DELETE, TRUNCATE` al rol de aplicación en las cuatro tablas.
- **Registros:** los datos personales de este módulo no se escriben en los logs. La bitácora guarda identificadores, folios, estados, fechas, motivos y el número de factura. No guarda el medio de entrega, que puede llevar el nombre de una persona.
- **Archivos:** este módulo no guarda archivos.

## 3.14 Pruebas de aceptación
Además de `000C` §4, cuando exista código:

**Flujo principal**
1. Captura crea un borrador de orden con cliente, equipo y falla. No puede confirmarlo.
2. Administración confirma la orden, que recibe folio y fecha del servidor. Su avance es **sin reporte**.
3. Almacén registra una salida manual con origen `repair` y ese folio. Reparaciones no movió existencia.
4. Captura prepara un reporte `pendiente` con refacciones y Administración lo confirma. Un segundo reporte `terminado` deja la orden **terminada**, sin cambiar su estado.
5. Administración registra la entrega con factura y medio. La orden queda **entregada**, con la fecha del servidor.
6. La conciliación muestra la orden conciliada cuando las cantidades coinciden y con diferencia cuando no.
7. Descartar un borrador y anular un confirmado o una entrega dejan bitácora y no borran la fila.

**Reglas y rechazos**
- Orden sin cliente, sin descripción del equipo o sin falla: rechazo. Sin marca, modelo ni serie: se acepta.
- Reporte sobre una orden en `borrador`, `anulado`, `descartado` o entregada: rechazo.
- Confirmar un reporte sin trabajo realizado o sin resultado: rechazo, y sigue en `borrador`.
- Editar una orden o un reporte confirmado, o los datos de una entrega: rechazo, también por SQL directo con el rol de aplicación.
- Entregar una orden sin reporte, **pendiente**, con un borrador de reporte o ya entregada: rechazo. Entregar sin factura, sin medio o enviando una fecha: rechazo.
- Dos órdenes con la misma factura: se acepta.
- Con entrega vigente, anular un reporte o la orden: rechazo. Después de anular la entrega, el reporte se puede anular.
- Con `inventory` activo, anular una orden con un reporte confirmado o un movimiento vigente: rechazo con sus folios. Después de anular ambos: se acepta.
- Con `inventory` inactivo, anular una orden sin reportes confirmados: se acepta y no se llama `InventoryService.listMovementsByOrigin`. Con un reporte confirmado: rechazo.
- Dos sucursales con el mismo prefijo: la orden que repetiría el folio no se confirma y su serie no avanza.
- Las cantidades cumplen `000A` §5.1.

**Conciliación y servicio público**
- Un movimiento anulado y su contra-movimiento no alteran la cantidad neta. Una entrada con el mismo origen resta de lo que salió.
- Una orden con un ajuste vigente queda por revisar aunque las cantidades coincidan. Al anular ese ajuste, vuelve a conciliada o con diferencia.
- Un reporte anulado deja de sumar. Un servicio no genera diferencia, tampoco si después se anula en Catálogo.
- Un movimiento con el mismo folio y origen `field_service` no cuenta.
- Una orden anulada no aparece, aunque después se registre un movimiento con su folio.
- Con `inventory` inactivo, la conciliación se rechaza con un mensaje claro.
- `listConfirmedOrders` devuelve solo órdenes confirmadas de la empresa y de las sucursales asignadas, sin datos personales ni de entrega.

**Aislamiento y permiso** (`000D` §3.14, `000B` §4.7)
- Usuario sin permiso: bloqueado en cada acción de §3.3. Técnico de campo y Almacén no entran con sus permisos iniciales.
- Usuario de otra empresa: bloqueado, contra PostgreSQL real, con RLS activo y rol de aplicación que no es dueño.
- Pestaña cuya ruta declara otra empresa: no opera.
- Usuario de la misma empresa en sucursal no asignada: bloqueado.
- `relforcerowsecurity = true` en las cuatro tablas. El rol de aplicación no puede `DELETE` ni `TRUNCATE`.
- La prueba de almacén no autorizado no aplica, porque este módulo no opera almacenes.

**Idempotencia, folios y simultaneidad**
- Reintento o doble envío de confirmar, descartar, anular o entregar, con el mismo `client_operation_id` y el mismo contenido: no hay segundo efecto ni segundo folio.
- Segundo envío con la primera operación en curso: `409` `idempotency_in_progress` con `Retry-After: 1`.
- Mismo identificador con contenido distinto o de otro usuario: `409` `idempotency_conflict`, sin devolver el resultado ajeno.
- Dos confirmaciones simultáneas no repiten folio.
- Dos entregas simultáneas de la misma orden, con identificadores distintos: solo una termina.
- Confirmar un reporte y anular su orden al mismo tiempo: solo una de las dos termina.

## 3.15 Fuera de este SPEC
Precio, cobro, cotización, garantía, emisión o validación de facturas, fotos, archivos, importación, trabajo sin conexión, movimiento automático de almacén y conciliación única para los tres módulos del Hito 4.

### Por refinar en la segunda vuelta
- Técnico responsable de la orden y quién hizo cada trabajo.
- Rol inicial de taller. Exige cambiar `000A` §6.2 y el núcleo.
- Catálogo de equipos por cliente, con historial, y aviso si un número de serie ya tiene una orden abierta.
- Accesorios y condición del equipo al recibirlo, y comprobante impreso para el cliente.
- Diagnóstico, refacciones previstas y fecha prometida.
- Resultado propio para un equipo sin arreglo o que el cliente retira sin reparar.
- Entrega sin factura, nombre de quien recibe, número de guía y lista cerrada de medios.
- Corregir una entrega conservando su fecha de salida, o capturar una fecha anterior. Exige una decisión escrita de Luis (`000A` §5 punto 5).
- Filtros y búsqueda en la lista de órdenes.
- Movimientos de almacén con folio de una orden inexistente o anulada.

## 3.16 Preguntas abiertas
Ninguna que bloquee la construcción.

### Decisiones de Luis del 29 de diciembre de 2026

| # | Decisión | Dónde quedó |
| --- | --- | --- |
| 1 | El trabajo y las refacciones se registran en un reporte de taller con folio propio, uno o varios por orden | §3.4, §3.5 y reglas 7 a 9 |
| 2 | El equipo se identifica con texto en la orden: descripción obligatoria; marca, modelo y número de serie opcionales | §3.4 y regla 4 |
| 3 | Captura prepara órdenes y reportes; Administración los confirma | §3.3 |
| 4 | Se registra la entrega: factura, fecha en que salió del taller y medio | §3.4 y reglas 12 a 14 |

### Detalles aceptados con la aprobación
Se propusieron en el borrador. Luis los aceptó al aprobar este SPEC, el 29 de diciembre de 2026:
- La fecha de salida es la del servidor al registrar la entrega. Si se registra al día siguiente, queda la del día siguiente.
- La factura y el medio de entrega son obligatorios. Sin factura no se registra la entrega.
- Solo Administración registra y anula entregas.
- Solo se entrega una orden **terminada** y sin borradores de reporte. Un equipo sin arreglo se cierra también como `terminado`, con la explicación en el reporte.
- Después de la entrega no se capturan reportes. Si el equipo regresa, se abre otra orden.
- La entrega no lleva folio.
- El cliente y la falla reportada son obligatorios en la orden.
- Captura puede editar borradores de otra cuenta, pero no descartarlos.
- El rol Almacén no recibe permisos de este módulo; Solo lectura consulta la conciliación.

## Cierre
Luis aprobó este SPEC el 29 de diciembre de 2026 y autorizó construir el módulo. La aprobación no activa `repairs` en ninguna empresa y no declara operable el Hito 4: esa declaración es de Luis.
