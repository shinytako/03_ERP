# SPEC-FABRICACIONES — Fabricaciones

- **Módulo:** Fabricaciones (`manufacturing`)
- **Archivo:** `docs/SPEC-FABRICACIONES.md`
- **Estado:** aprobado por Luis el 29 de diciembre de 2026
- **Fecha:** 29 de diciembre de 2026
- **Depende de:** `docs/SPEC-NUCLEO.md`, `docs/SPEC-CATALOGO.md` y `docs/SPEC-ALMACEN.md`, por sus servicios públicos. `docs/SPEC-REPARACIONES.md` es el SPEC anterior en el orden de `000A` §4; este módulo no lo consume. Los cuatro están aprobados.
- **Decisiones abiertas de `000A` o `000B` que este SPEC necesita cerradas:** ninguna. Las de `000A` §12 y los pendientes de `000B` §8 no bloquean este módulo, que opera en línea y no guarda archivos.

Este SPEC cita `000A`, `000B`, `000D` y los SPEC aprobados. No reescribe la regla de cantidades ni el detalle de RLS. Es la versión mínima del módulo: pocos campos y pantallas, con los contratos completos. Lo que se deja para después está en §3.15. Luis lo aprobó el 29 de diciembre de 2026 y autorizó construirlo.

**Un solo nombre.** El módulo, sus permisos, sus rutas y el tipo de origen de un movimiento de almacén usan `manufacturing` (`SPEC-NUCLEO` §4.12, `SPEC-ALMACEN` §3.4 y §3.10).

## 3.1 Propósito
Dar a cada empresa el control de lo que fabrica o arma: qué producto se pidió y en qué cantidad, qué insumos se previeron, cuánto se produjo, qué insumos se usaron y si la orden ya terminó. Los insumos usados y el producto terminado se cruzan contra los movimientos manuales de Almacén en la conciliación semanal (`000A` §8.3, §8.6 y §13).

## 3.2 Qué no hace
- No descuenta ni aumenta existencia, y no crea movimientos de almacén. Insumos y producto terminado se mueven con movimientos manuales de Almacén que llevan el folio de la orden (`000A` §8.3, §8.6 y §9).
- No aparta insumos ni comprueba si hay existencia para fabricar.
- No registra atención en campo ni repara equipos de clientes. Eso es Servicio técnico y Reparaciones (`000A` §8.4, §8.5 y §8.6).
- No da de alta productos. Los consulta por el servicio público de Catálogo (`000A` §8.2).
- No usa clientes, proveedores ni maquiladores (`000A` §8.6).
- No guarda recetas. Los insumos se capturan en cada orden.
- No calcula, guarda ni muestra costo, precio o importe. El costo unitario de la entrada del producto terminado lo captura quien la registra en Almacén (`SPEC-ALMACEN` §3.6).
- No registra lotes. El lote se captura en el movimiento de Almacén (`SPEC-ALMACEN` §3.4).
- No guarda fotos ni otros archivos, y no importa archivos.
- No opera sin conexión (`000A` §9, `000B` §6.1).
- No lista movimientos de almacén cuyo folio no corresponda a una orden confirmada, y no muestra la conciliación de otros módulos.

## 3.3 Actores y permisos
Formato cerrado del núcleo: `<modulo>.<recurso>.<accion>` (`000A` §5 punto 2, `SPEC-NUCLEO` §3.3). No crea otro modelo de permisos.

| Permiso | Acción |
| --- | --- |
| `manufacturing.orders.read` | Consultar las órdenes de las sucursales asignadas, con sus insumos previstos, su avance y sus totales |
| `manufacturing.orders.draft` | Crear y editar un borrador de orden |
| `manufacturing.orders.confirm` | Confirmar una orden |
| `manufacturing.orders.discard` | Descartar un borrador de orden |
| `manufacturing.orders.void` | Anular una orden confirmada, con motivo |
| `manufacturing.reports.read` | Consultar los reportes de producción de las sucursales asignadas |
| `manufacturing.reports.draft` | Crear y editar un borrador de reporte |
| `manufacturing.reports.confirm` | Confirmar un reporte, parcial o final |
| `manufacturing.reports.discard` | Descartar un borrador de reporte |
| `manufacturing.reports.void` | Anular un reporte confirmado, con motivo |
| `manufacturing.reconciliation.read` | Consultar la conciliación de órdenes contra Almacén |

### Asignación inicial sobre los roles semilla
Los roles siguen siendo los de `000A` §6.2. Este módulo agrega permisos; no crea roles.

| Rol semilla | Permisos iniciales de Fabricaciones |
| --- | --- |
| Administración de la empresa | Todos los de la tabla anterior |
| Captura | `manufacturing.orders.read`, `manufacturing.orders.draft`, `manufacturing.reports.read`, `manufacturing.reports.draft` |
| Almacén | Ninguno. Administración puede otorgarlos |
| Técnico de campo | Ninguno. No opera órdenes de otros módulos (`000A` §6.2) |
| Solo lectura | `manufacturing.orders.read`, `manufacturing.reports.read`, `manufacturing.reconciliation.read` |

- Captura prepara borradores de orden y de reporte. Administración los confirma, descarta y anula.
- Un borrador no pertenece a quien lo creó: lo edita cualquier cuenta con el permiso y la sucursal.
- Si la empresa quiere que su personal de producción capture o confirme, Administración crea un rol en la pantalla de Roles (`SPEC-NUCLEO` §3.8). Ese rol necesita también `catalog.items.read` para elegir productos, y `manufacturing.orders.read` para llegar a los reportes, que se ven dentro de la ficha de la orden.
- Un bloqueo de cuenta o de empresa prevalece sobre el rol (`000A` §5 punto 2).
- **Sucursal:** cada rol opera solo en las sucursales asignadas a su cuenta (`000A` §5 punto 1).
- **Almacén:** este módulo no usa almacenes ni autoriza a operarlos.

El módulo nace `inactivo`. Administración lo activa con `core.modules.manage` cuando este SPEC esté aprobado y su código exista (`SPEC-NUCLEO` §4.12). Con el módulo inactivo, sus rutas no operan.

## 3.4 Entidades y estados
Todas las entidades son por empresa. La orden y el reporte usan sucursal para el folio. Ninguna es por almacén.

| Entidad | Tabla | Estados |
| --- | --- | --- |
| Orden de fabricación | `manufacturing_orders` | `borrador`, `confirmado`, `anulado`, `descartado` |
| Insumo previsto | `manufacturing_order_lines` | — |
| Reporte de producción | `manufacturing_reports` | `borrador`, `confirmado`, `anulado`, `descartado` |
| Insumo usado | `manufacturing_report_lines` | — |

Solo se usan los cuatro estados de `000A` §5 punto 5. El **avance** y los totales de una orden confirmada se deducen de sus reportes confirmados y no se guardan:

| Avance | Cuándo |
| --- | --- |
| Sin reporte | No tiene reportes confirmados |
| En proceso | Solo tiene reportes `parcial` confirmados |
| Terminada | Tiene un reporte `final` confirmado |

### Orden de fabricación

| Dato | Obligatorio | Notas |
| --- | --- | --- |
| Producto | Sí | Un solo producto confirmado del catálogo de esa empresa |
| Cantidad pedida | Sí | Mayor que cero, en la unidad del producto |
| Insumos previstos | Para confirmar | Al menos uno. Cada uno lleva producto y la cantidad total prevista para toda la orden |
| Notas | No | Texto |

### Reporte de producción
Una orden confirmada admite varios reportes `parcial` y como máximo un reporte `final` confirmado.

| Dato | Obligatorio | Notas |
| --- | --- | --- |
| Orden | Sí | No cambia después de crear el reporte. El producto es el de la orden |
| Tipo | Para confirmar | `parcial` o `final`. `final` significa que la orden ya no tendrá más producción |
| Cantidad producida | Para confirmar | Solo producto bueno. Puede ser cero en los casos de la regla 10 |
| Insumos usados | No | Producto y cantidad. La cantidad incluye el insumo desperdiciado |
| Notas | No | Texto |

### Tablas físicas
Todas llevan `tenant_id`, `created_by`, `created_at`, `updated_by` y `updated_at`, y usan `ENABLE` y `FORCE ROW LEVEL SECURITY` (`000B` §4.2). El rol de aplicación no borra filas: un insumo de un borrador se retira con `removed_at`, como en Almacén (`docs/CHANGELOG.md`, 29 de diciembre de 2026).

- `manufacturing_orders`: `id`, `branch_id`, `product_id`, `sku`, `product_name`, `unit_code`, `requested_quantity`, `requested_quantity_scale`, `notes`, `status`, `folio`, `confirmed_at`. Unicidad de (`tenant_id`, `folio`) cuando `folio` no es nulo.
- `manufacturing_order_lines`: `id`, `order_id`, `product_id`, `sku`, `product_name`, `unit_code`, `quantity`, `quantity_scale`, `removed_at`. Unicidad de (`tenant_id`, `order_id`, `product_id`) cuando `removed_at` es nulo.
- `manufacturing_reports`: `id`, `branch_id`, `order_id`, `report_type`, `produced_quantity`, `produced_quantity_scale`, `notes`, `status`, `folio`, `confirmed_at`. Un solo reporte `final` en estado `confirmado` por orden, con índice único parcial.
- `manufacturing_report_lines`: `id`, `report_id`, `product_id`, `sku`, `product_name`, `unit_code`, `quantity`, `quantity_scale`, `removed_at`. Unicidad de (`tenant_id`, `report_id`, `product_id`) cuando `removed_at` es nulo.

`folio` y `confirmed_at` son nulos en `borrador` y `descartado`. `product_id` no lleva llave foránea hacia Catálogo. Al confirmar se copian SKU, nombre y unidad, para que el histórico siga legible aunque el producto se corrija o se anule en Catálogo. No se copia el tipo de artículo, porque solo se admiten productos y ese tipo no cambia en un artículo confirmado (`SPEC-CATALOGO` §3.12 regla 4).

Un trigger `BEFORE UPDATE` impide reescribir una orden o un reporte `confirmado`, `anulado` o `descartado`, salvo el paso `confirmado` → `anulado` con motivo (`000B` §4.2). Los insumos solo cambian mientras su orden o su reporte es `borrador`.

## 3.5 Folios
El folio lo emite el núcleo por empresa, sucursal y tipo de documento (`000A` §5 punto 5, `SPEC-NUCLEO` §3.5 y §4.18).

| Documento | `document_type` |
| --- | --- |
| Orden de fabricación | `manufacturing_order` |
| Reporte de producción | `manufacturing_report` |

- Administración da de alta las series con `core.folios.manage`. Sin serie `activa` en la sucursal, la confirmación se rechaza.
- El reporte se folia en la sucursal de su orden.
- Un borrador no tiene folio. Un descarte o una anulación no emiten folio.
- El folio de la orden es único en toda la empresa, porque Almacén guarda el folio de origen sin sucursal (`SPEC-ALMACEN` §3.4 y §3.10). Si dos sucursales comparten prefijo y el folio ya existe, la confirmación se revierte completa, la serie no avanza y el mensaje pide usar otro prefijo.
- El movimiento de almacén lleva origen `manufacturing` y el folio de la **orden**, no el del reporte. Conviene dar a órdenes y reportes prefijos distintos para no confundirlos.

## 3.6 Dinero, costos y cantidades
Este módulo no maneja dinero. Maneja cantidades: la pedida, la prevista, la producida, la usada, y los totales y diferencias que se calculan con ellas. Siguen `000A` §5.1 y `000B` §4.3, con su escala escrita. Se validan, suman, restan y comparan solo con `MoneyService` (`SPEC-NUCLEO` §3.10) y viajan como texto decimal.

- **Producido total:** suma de la cantidad producida en los reportes confirmados. **Diferencia de producción:** producido total menos cantidad pedida.
- **Usado total** de un insumo: suma de sus cantidades en los reportes confirmados. **Diferencia de consumo:** usado total menos previsto.
- Una diferencia o un neto puede ser negativo (`000A` §5.1 punto 11). Hoy `MoneyService` puede devolver un valor entre −1 y 0, como `"-0.5"`, pero no lo acepta de vuelta como operando. Por eso cada lado se suma por separado, la comparación se hace con sumas no negativas y la resta es el último paso, solo para mostrar. Así lo resuelve `src/modules/repairs/services/reconciliation.ts`.

El costo unitario de la entrada del producto terminado se captura en Almacén (`SPEC-ALMACEN` §3.6). El cálculo de cierre de fabricación que menciona `000A` §5.1 queda para después (§3.15). La conciliación no muestra costos ni importes, aunque la consulta de Almacén los devuelva.

## 3.7 Operaciones y bitácora
Los eventos mínimos son los de `000A` §6.3.1. Las operaciones marcadas con "Sí" usan el `client_operation_id` del núcleo (`000A` §5 punto 11, `000B` §4.5), solo por `runIdempotentTenantTx`.

| Operación | Efecto | Bitácora | `client_operation_id` |
| --- | --- | --- | --- |
| Crear o editar borrador de orden | Queda `borrador`, con sus insumos previstos | Alta o cambio | No |
| Confirmar orden | Valida, copia los datos de los productos, emite folio al final y sella la fecha del servidor | Cambio de estado | Sí |
| Descartar borrador de orden | Pasa a `descartado` | Descarte | Sí |
| Anular orden | Comprueba reportes y, solo si `inventory` está activo, movimientos. Pasa a `anulado` | Anulación con motivo | Sí |
| Crear o editar borrador de reporte | Queda `borrador`, con sus insumos usados | Alta o cambio | No |
| Confirmar reporte | Valida, copia los datos de los insumos, emite folio al final y sella la fecha del servidor. Si es `final`, la orden queda **terminada** | Cambio de estado, con el tipo de reporte | Sí |
| Descartar borrador de reporte | Pasa a `descartado` | Descarte | Sí |
| Anular reporte | Pasa a `anulado`. Sus cantidades dejan de contar. Si era `final`, la orden deja de estar **terminada** | Anulación con motivo | Sí |

### Orden de bloqueo
Después de reservar la idempotencia, toda operación bloquea sus filas en este orden:

1. La fila de la orden. También la bloquean crear, editar, confirmar, descartar y anular un reporte.
2. La fila del reporte, si aplica.
3. La serie de folios, al final y solo al confirmar (`000A` §5 punto 5).

Los insumos se escriben con la fila de su documento ya bloqueada. Así no queda un reporte confirmado sobre una orden que se anula o se termina al mismo tiempo, ni dos reportes finales en la misma orden. Este módulo no bloquea existencias. La consulta a Almacén es de solo lectura.

## 3.8 Pantallas
Forma compartida del núcleo (`000A` §5 punto 9, `000B` §3.1). Textos en español.

1. **Lista de órdenes.** Ruta `/t/{tenantId}/manufacturing/orders`. Folio, producto, cantidad pedida, producido total, unidad, sucursal, fecha, estado y avance.
2. **Ficha de orden.** Ruta `/t/{tenantId}/manufacturing/orders/{id}`. Datos de la orden; cantidad pedida, producido total y diferencia de producción; por cada insumo, previsto, usado total y diferencia de consumo; y los reportes. Los reportes se capturan en un diálogo de esta misma ficha, que ofrece agregar los insumos previstos con la cantidad vacía. Cada botón aparece solo con su permiso y cuando la operación procede. Un confirmado no se edita.
3. **Conciliación.** Ruta `/t/{tenantId}/manufacturing/reconciliation`. Filtros: rango de fechas de confirmación, sucursal y resultado (**conciliada**, **con diferencia** o **por revisar**). Cada orden muestra su avance y dos bloques: **producto terminado** (producido, neto que entró a almacén y diferencia) e **insumos** (usado, neto que salió de almacén y diferencia), más los folios de los movimientos. En una orden por revisar se muestran también los folios de sus ajustes vigentes, con la nota de que no están sumados.

`/t/{tenantId}/manufacturing` abre la primera de estas pantallas que la cuenta puede consultar.

Rutas HTTP bajo `/api/t/{tenantId}/manufacturing`, con el contrato de `SPEC-NUCLEO` §4.17:

| Método | Ruta | Permiso |
| --- | --- | --- |
| GET | `/orders`, `/orders/{id}` | `manufacturing.orders.read` |
| POST | `/orders` | `manufacturing.orders.draft` |
| PATCH | `/orders/{id}` | `manufacturing.orders.draft` |
| POST | `/orders/{id}/confirm` | `manufacturing.orders.confirm` |
| POST | `/orders/{id}/discard` | `manufacturing.orders.discard` |
| POST | `/orders/{id}/void` | `manufacturing.orders.void` |
| GET | `/orders/{id}/reports`, `/reports/{id}` | `manufacturing.reports.read` |
| POST | `/orders/{id}/reports` | `manufacturing.reports.draft` |
| PATCH | `/reports/{id}` | `manufacturing.reports.draft` |
| POST | `/reports/{id}/confirm` | `manufacturing.reports.confirm` |
| POST | `/reports/{id}/discard` | `manufacturing.reports.discard` |
| POST | `/reports/{id}/void` | `manufacturing.reports.void` |
| GET | `/reconciliation` | `manufacturing.reconciliation.read` |

El avance, los totales y las diferencias viajan dentro de las consultas de órdenes, ya calculados por el servidor. Toda mutación exige `X-Branch-Id`; sobre un documento existente, debe ser la sucursal de ese documento. Un campo no previsto en el cuerpo, como una fecha o un costo, se rechaza.

La navegación muestra Fabricaciones solo si el módulo está activo y la cuenta tiene `manufacturing.orders.read` o `manufacturing.reconciliation.read`.

## 3.9 Importación
Este módulo no importa archivos.

## 3.10 Servicio público
Expone solo sus órdenes confirmadas con lo producido y los insumos usados (`000A` §8.3 y §13). Su propia conciliación parte de esta consulta. Nadie lee sus tablas.

```
ConfirmedManufacturingOrderRef {
  orderId, folio, branchId, confirmedAt, finished,
  product: { productId, sku, productName, unitCode, requestedQuantity, producedQuantity },
  usedInputs: { productId, sku, productName, unitCode, quantity }[]
}
ManufacturingService.listConfirmedOrders(tx, context, {
  confirmedFrom, confirmedTo, limit, cursor?
}) → { items: ConfirmedManufacturingOrderRef[], next_cursor }
```

- **Entrada:** `tx` de `runInTenantTx`, contexto de la empresa de la sesión, rango de fechas de confirmación de la orden, ambas incluidas y en la zona de `000A` §5 punto 9, y paginación de `SPEC-NUCLEO` §4.17.
- **Salida:** órdenes en estado `confirmado`, en cualquier avance, de las sucursales asignadas a la cuenta. `finished` es verdadero si la orden está **terminada**. `producedQuantity` y `usedInputs` suman los reportes confirmados. Sin reportes, `producedQuantity` es `"0"` y `usedInputs` va vacía. Las cantidades viajan como texto decimal. El nombre y la unidad de un insumo usado son los copiados en la orden si estaba previsto; si no, los del reporte más reciente.
- **Permiso:** no exige uno de este módulo. Basta el del llamador, ya comprobado al abrir la `tx`.
- **Errores:** `manufacturing` inactivo, rechazo. Rango, límite o cursor inválido, rechazo. Otra empresa, sin filas por el aislamiento del núcleo (`000B` §4.7).
- **No expone:** insumos previstos, notas, autores, reportes individuales ni operaciones de escritura.

Almacén no llama este servicio (`000A` §8.3).

## 3.11 Servicios que consume
- `runInTenantTx`, `runIdempotentTenantTx`, `FolioService.issue`, `MoneyService`, `AuditService.record` y `ModuleRegistryService.isActive` (`SPEC-NUCLEO` §3.10). `isActive` se usa también para `inventory`, al anular una orden y al abrir la conciliación.
- `getUser`, de `src/core/master/users.ts`, para conocer las sucursales asignadas a la cuenta y mostrar quién capturó. Reparaciones ya la usa. No figura entre las firmas de `SPEC-NUCLEO` §3.10.
- `CatalogService.getActiveItem` (`SPEC-CATALOGO` §3.10), para el producto y los insumos. La pantalla llena el selector con la consulta de Catálogo de `SPEC-CATALOGO` §3.8.
- `InventoryService.listMovementsByOrigin` (`SPEC-ALMACEN` §3.10), con origen `manufacturing` y el folio de la orden. No usa `productHasOnHand`.
- Sesión, CSRF, permisos, RLS y cabeceras del núcleo (`000A` §5 punto 13).

Un módulo importa de otro solo su archivo `public.ts` (`000B` §3.2 y §3.3). No consume Terceros, Servicio técnico ni Reparaciones: su conciliación se escribe en `src/modules/manufacturing/`.

### Piezas que habrá que tocar al construir
Tocar el núcleo exige el OK de Luis en la tarea de construcción (`000C` §3, `000B` §7).

| Pieza del núcleo | Cambio |
| --- | --- |
| `src/core/master/modules.ts` | Agregar `manufacturing` a los módulos construidos y consultar esa lista como se explica abajo |
| `src/core/master/built-modules.ts` (nuevo) | Guardar la lista de módulos construidos y exponer su consulta |
| `src/core/bootstrap/seed.ts` | Agregar los permisos de §3.3 a los roles de una empresa nueva |
| `src/core/shell/nav.ts` | Agregar la entrada Fabricaciones |
| `src/core/test/rls.test.ts` | Agregar las cuatro tablas nuevas a la comprobación de RLS y subir el total de 40 a 44 |
| `src/core/test/master.test.ts` | Conservar la prueba de módulo no construido como se explica abajo |

Fuera del núcleo, `src/test/inventory.test.ts` también espera que `manufacturing` no se pueda activar. El código nuevo vive en `src/modules/manufacturing/`, con rutas en `src/app/t/[tenantId]/manufacturing/` y `src/app/api/t/[tenantId]/manufacturing/`, y pruebas en `src/test/manufacturing.test.ts`. La migración `src/modules/manufacturing/sql/0011_manufacturing.sql` crea sus tablas y da los permisos a los roles semilla de las empresas que ya existen.

No cambian Almacén, que ya acepta el origen `manufacturing`; Catálogo; el esquema del núcleo y la lista de módulos declarados, que ya incluyen `manufacturing`; la pantalla de Módulos, que ya muestra su nombre; el emisor de folios; el cargador de migraciones ni la regla de fronteras entre módulos.

### Pruebas de módulo no construido
Hoy `src/core/test/master.test.ts` y `src/test/inventory.test.ts` intentan activar `manufacturing` y esperan `409`. Al construirlo, los siete módulos declarados estarán construidos y no quedará un ejemplo real. Una llave inventada no sirve, porque el núcleo la rechaza antes con `400` por no estar declarada. Se propone conservar el rechazo y seguir probándolo por la misma ruta HTTP:

1. La lista `BUILT_MODULES` pasa de `modules.ts` a `built-modules.ts`, dentro de un objeto `BuiltModules` con un método `has(moduleKey)`. `updateModule` usa ese método. La ruta de módulos no cambia y no recibe ningún parámetro nuevo.
2. En cada una de las dos pruebas, un espía de Vitest hace que `BuiltModules.has` responda falso solo para `manufacturing`. La prueba llama la misma ruta y comprueba el `409`, el mensaje "Ese módulo todavía no está construido." y que el módulo sigue `inactivo`. Después restaura el espía, también si la prueba falla. `000B` §4.7 admite este tipo de simulación porque la prueba no afirma aislamiento entre empresas.
3. `master.test.ts` conserva sin cambios el rechazo de desactivar `core` y agrega una comprobación sin espía: `BuiltModules.has` es verdadero para cada llave de `MODULE_KEYS` y falso para una llave desconocida.

Así el rechazo sigue vigente para cualquier módulo que se declare en el futuro antes de construirse, y ninguna prueba pierde cobertura.

## 3.12 Reglas de negocio
1. **Empresa.** Caso normal: cada orden, reporte e insumo pertenece a la empresa declarada en la ruta. Rechazo: empresa distinta de la sesión (`000A` §5 punto 1).
2. **Sucursal.** Caso normal: la orden nace en la sucursal de `X-Branch-Id` y no cambia; sus reportes usan esa misma. Rechazo: sucursal ausente, no asignada o distinta de la del documento. Consultar una orden o un reporte de una sucursal no asignada responde como inexistente.
3. **Solo productos.** Caso normal: el producto de la orden y cada insumo son productos confirmados de la empresa, comprobados al guardar y al confirmar. Rechazo: servicio, artículo no confirmado o de otra empresa, o `catalog` inactivo.
4. **Mínimos de la orden.** Caso normal: con un producto y una cantidad pedida mayor que cero se guarda el borrador. Rechazo: falta uno de los dos, o la cantidad es cero, negativa o no cumple `000A` §5.1.
5. **Insumos.** Caso normal: cada insumo, previsto o usado, lleva una cantidad mayor que cero y aparece una sola vez en su documento. Rechazo: insumo repetido en el mismo documento, o cantidad cero, negativa o que no cumpla `000A` §5.1.
6. **Insumo distinto del producto.** Caso normal: ningún insumo es el mismo producto que fabrica la orden. Un producto fabricado en una orden sí puede ser insumo de otra. Rechazo: usar como insumo, previsto o usado, el producto de la misma orden. Si se aceptara, una devolución de insumo y una entrada de producto terminado serían indistinguibles en Almacén.
7. **Confirmar orden.** Caso normal: un `borrador` válido, con al menos un insumo previsto, pasa a `confirmado`, con folio y fecha del servidor. Rechazo: sin insumos previstos, sin permiso, sin serie `activa` o folio ya usado por otra orden de la empresa.
8. **Orden confirmada.** Caso normal: sus datos e insumos previstos quedan fijos. Rechazo: editarla. Se corrige anulando y dando de alta otra (`000A` §5 punto 6).
9. **Capturar reporte.** Caso normal: se crea o edita un borrador sobre una orden `confirmado` que no está **terminada**. Rechazo: orden en otro estado o **terminada**.
10. **Cantidad producida.** Caso normal: un reporte `parcial` lleva una cantidad mayor que cero, o cero si trae al menos un insumo usado. Un reporte `final` admite cero aunque no traiga insumos, para cerrar una orden sin más producción. Rechazo: confirmar un `parcial` con cero y sin insumos, o guardar una cantidad negativa o que no cumpla `000A` §5.1.
11. **Previsto y usado.** Caso normal: lo usado puede diferir de lo previsto en producto y en cantidad, y la conciliación usa solo lo usado. Rechazo: no aplica; una diferencia no impide confirmar el reporte.
12. **Merma.** Caso normal: el insumo desperdiciado se incluye en la cantidad usada y solo se reporta producto bueno. Rechazo: enviar un campo de merma o de producto defectuoso.
13. **Confirmar reporte.** Caso normal: un `borrador` con tipo y cantidad producida pasa a `confirmado`, con folio y fecha del servidor. Rechazo: falta un dato, la orden no está `confirmado` o ya está **terminada**, sin permiso o sin serie `activa`. Si se rechaza, sigue en `borrador`.
14. **Más o menos de lo pedido.** Caso normal: el producido total puede quedar por debajo o por encima de la cantidad pedida, sin tope, y la ficha muestra la diferencia. Alcanzar lo pedido no termina la orden. Rechazo: no aplica por diferencia contra lo pedido.
15. **Terminar la orden.** Caso normal: confirmar un reporte `final` deja la orden **terminada**, sin cambiar su estado. Rechazo: la orden tiene otro borrador de reporte. Ese borrador se confirma o se descarta antes, para que ninguna cantidad quede sin contar.
16. **Descartar.** Caso normal: un `borrador` de orden o de reporte pasa a `descartado`. El borrador de reporte de una orden anulada también se puede descartar. Rechazo: descartar un confirmado o reabrir un descartado (`000A` §5 punto 6).
17. **Anular reporte.** Caso normal: un `confirmado` pasa a `anulado` con motivo, sus cantidades dejan de contar y Almacén no cambia. Anular el reporte `final` reabre la orden para capturar reportes. Rechazo: sin motivo, sin permiso, o anular un `parcial` de una orden **terminada**; primero se anula el `final`.
18. **Anular orden.** Caso normal: se anula con motivo una orden sin reportes confirmados y sin movimientos de almacén vigentes. Vigente es un movimiento `confirmado` que no sea contra-movimiento. Con `inventory` inactivo se anula sin consultar movimientos; los reportes se comprueban siempre. Rechazo: sin motivo, sin permiso o si existe alguno de los dos. El mensaje muestra los folios que hay que anular antes.
19. **Sin efecto en almacén.** Caso normal: ninguna operación de este módulo mueve existencia ni consulta si la hay. Rechazo: cualquier intento de crear un movimiento desde aquí (`000A` §8.6).
20. **Conciliación en dos sentidos.** Caso normal: por cada orden `confirmado` se toman sus movimientos vigentes con origen `manufacturing` y su folio, de todos los almacenes y lotes, y se agrupan por producto. El producto de la orden va en **producto terminado**: producido total contra entradas menos salidas. Cualquier otro producto va en **insumos**: usado total contra salidas menos entradas. La diferencia es lo reportado menos el neto de almacén. Rechazo: `inventory` inactivo.
21. **Devoluciones.** Caso normal: una entrada de un insumo es una devolución y resta de lo que salió. Una salida del producto terminado con el mismo folio resta de lo que entró. Rechazo: no aplica; si se devuelve más de lo movido, el neto sale negativo y la orden queda **con diferencia**.
22. **Productos no reportados.** Caso normal: un producto distinto del de la orden que se movió en Almacén y no está en ningún reporte confirmado aparece como insumo con uso cero. Un insumo solo previsto y sin movimientos no aparece. Rechazo: no aplica; el resultado sigue la regla 25.
23. **Movimientos anulados.** Caso normal: un movimiento `anulado` y su contra-movimiento se ignoran los dos, de modo que no alteran ningún neto. Rechazo: no aplica; contar solo uno de los dos sería un error.
24. **Ajustes.** Caso normal: los ajustes vigentes no se suman ni se restan, porque la consulta pública de Almacén no dice si aumentan o disminuyen. Dejan la orden **por revisar**, aunque las cantidades coincidan. Rechazo: no aplica; al anular el ajuste en Almacén, la orden vuelve a evaluarse por sus cantidades.
25. **Resultado.** Caso normal: sin ajustes vigentes, si todas las cantidades de los dos bloques son iguales la orden queda **conciliada**; si no, **con diferencia**. Una orden sin cantidades reportadas ni movimientos queda conciliada. No hay tolerancia (`000A` §12). Rechazo: no aplica; el resultado no bloquea ninguna operación.
26. **Solo confirmadas.** Caso normal: la conciliación muestra solo órdenes en estado `confirmado`, en cualquier avance. Rechazo: una orden anulada no aparece, aunque después se registre un movimiento con su folio.
27. **Solo consulta.** Caso normal: la conciliación se calcula al abrirla y no guarda nada. Funciona con `catalog` inactivo; un producto no reportado que Catálogo no devuelva se muestra sin nombre. Rechazo: corregir desde ella una orden, un reporte o un movimiento.

## 3.13 Seguridad y datos sensibles
- **Datos personales:** este módulo no pide datos personales. Podrían aparecer en las notas. La ficha muestra el nombre de la cuenta que capturó, que guarda el núcleo.
- **Datos de operación:** productos, insumos, cantidades, folios y fechas. Lo que una empresa fabrica y con qué insumos puede ser información reservada.
- **Permisos:** cada acción exige el suyo (§3.3), comprobado en el servidor dentro de la transacción. Ocultar un botón no sustituye esa comprobación.
- **Mínimo acceso:** el servicio público no entrega notas ni autores. La conciliación no muestra costos.
- **Aislamiento:** cada petición declara la empresa (`000A` §5 punto 1). Rige `000B` §4.7: PostgreSQL real, RLS activo y rol de aplicación que no es dueño.
- **Privilegios:** `REVOKE DELETE, TRUNCATE` al rol de aplicación en las cuatro tablas.
- **Registros:** la bitácora guarda identificadores, folios, estados, tipo de reporte, número de insumos y motivos. Las notas no se escriben en la bitácora ni en los logs.
- **Archivos:** este módulo no guarda archivos.

## 3.14 Pruebas de aceptación
Además de `000C` §4 y `000B` §7, cuando exista código:

**Flujo principal**
1. Captura crea un borrador de orden de 10 unidades con dos insumos previstos. No puede confirmarlo.
2. Administración confirma la orden, que recibe folio y fecha del servidor. Su avance es **sin reporte**.
3. Almacén registra una salida manual de insumos con origen `manufacturing` y ese folio. Fabricaciones no movió existencia.
4. Captura prepara un reporte `parcial` de 6 unidades con insumos usados y Administración lo confirma. La orden queda **en proceso**, con diferencia de producción de −4.
5. Un reporte `final` de 5 unidades deja la orden **terminada**, con 11 producidas, diferencia de +1 y estado `confirmado`.
6. Almacén registra una entrada manual de 11 unidades con el mismo origen y folio, y captura el costo unitario.
7. La conciliación muestra la orden conciliada cuando las cantidades coinciden y con diferencia cuando no.
8. Descartar un borrador y anular un confirmado dejan bitácora y no borran la fila.

**Reglas y rechazos**
- Orden sin producto, sin cantidad o con cantidad cero: rechazo. Confirmar una orden sin insumos previstos: rechazo.
- Un servicio como producto o como insumo, un insumo repetido o el mismo producto de la orden como insumo: rechazo. El producto de una orden como insumo de otra: se acepta.
- Reporte sobre una orden en `borrador`, `anulado`, `descartado` o **terminada**: rechazo.
- Confirmar un reporte sin tipo o sin cantidad producida: rechazo, y sigue en `borrador`.
- `parcial` con cero y sin insumos: rechazo. `parcial` con cero y un insumo: se acepta. `final` con cero y sin insumos: se acepta.
- Un insumo usado que no estaba previsto: se acepta. Terminar con menos de lo pedido: se acepta.
- Confirmar un `final` con otro borrador de reporte en la orden: rechazo.
- Editar una orden o un reporte confirmado, o sus insumos: rechazo, también por SQL directo con el rol de aplicación.
- Enviar una fecha, un costo o un campo de merma: rechazo.
- Con la orden **terminada**, anular un `parcial`: rechazo. Después de anular el `final`, la orden vuelve a **en proceso** y admite reportes.
- Con `inventory` activo, anular una orden con un reporte confirmado o un movimiento vigente: rechazo con sus folios. Después de anular ambos: se acepta.
- Con `inventory` inactivo, anular una orden sin reportes confirmados: se acepta y no se llama `InventoryService.listMovementsByOrigin`. Con un reporte confirmado: rechazo.
- Dos sucursales con el mismo prefijo: la orden que repetiría el folio no se confirma y su serie no avanza.
- Las cantidades cumplen `000A` §5.1. Una diferencia de `"-0.5"` se muestra sin error.

**Conciliación y servicio público**
- La conciliación llama `InventoryService.listMovementsByOrigin` con origen `manufacturing` y el folio de la orden.
- Una diferencia solo en insumos o solo en producto terminado deja la orden con diferencia.
- Una entrada de un insumo resta de lo que salió. Una salida del producto terminado resta de lo que entró. Devolver más de lo movido da un neto negativo.
- Movimientos del mismo producto en dos almacenes o dos lotes se suman.
- Un producto movido y no reportado aparece como insumo con uso cero. Un insumo solo previsto no genera diferencia.
- Un movimiento anulado y su contra-movimiento no alteran los netos.
- Una orden con un ajuste vigente queda por revisar aunque las cantidades coincidan. Al anular ese ajuste, vuelve a conciliada o con diferencia.
- Un reporte anulado deja de sumar. Un movimiento con el mismo folio y origen `repair` no cuenta.
- La respuesta no incluye costos ni importes.
- Una orden anulada no aparece, aunque después se registre un movimiento con su folio.
- Con `inventory` inactivo, la conciliación se rechaza con un mensaje claro. Con `catalog` inactivo, sigue funcionando.
- `listConfirmedOrders` devuelve solo órdenes confirmadas de la empresa y de las sucursales asignadas, sin notas ni insumos previstos.

**Aislamiento y permiso** (`000D` §3.14, `000B` §4.7)
- Usuario sin permiso: bloqueado en cada acción de §3.3. Técnico de campo y Almacén no entran con sus permisos iniciales.
- Usuario de otra empresa: bloqueado, contra PostgreSQL real, con RLS activo y rol de aplicación que no es dueño.
- Pestaña cuya ruta declara otra empresa: no opera.
- Usuario de la misma empresa en sucursal no asignada: bloqueado.
- `relforcerowsecurity = true` en las cuatro tablas. El rol de aplicación no puede `DELETE` ni `TRUNCATE`.
- La prueba de almacén no autorizado no aplica, porque este módulo no opera almacenes.

**Idempotencia, folios y simultaneidad**
- Reintento o doble envío de confirmar, descartar o anular, con el mismo `client_operation_id` y el mismo contenido: no hay segundo efecto ni segundo folio.
- Segundo envío con la primera operación en curso: `409` `idempotency_in_progress` con `Retry-After: 1`.
- Mismo identificador con contenido distinto o de otro usuario: `409` `idempotency_conflict`, sin devolver el resultado ajeno.
- Dos confirmaciones simultáneas no repiten folio.
- Dos reportes `final` de la misma orden confirmados al mismo tiempo: solo uno termina.
- Confirmar un reporte y anular su orden al mismo tiempo: solo una de las dos termina.

## 3.15 Fuera de este SPEC
Recetas por producto, cálculo del costo de fabricación, mano de obra y gastos indirectos, movimiento automático de almacén, archivos, importación, trabajo sin conexión y conciliación única para los tres módulos del Hito 4.

### Por refinar en la segunda vuelta
- Costo sugerido en Fabricaciones a partir del costo de los insumos, o costo calculado por Almacén. El segundo exige cambiar `SPEC-ALMACEN` §3.6.
- Merma de insumo y producto defectuoso en campos propios.
- Varios productos o subproductos en una orden.
- Reproceso del mismo producto en una orden. Exige una forma de distinguir en Almacén una devolución de una entrada de producción.
- Tope o tolerancia entre lo pedido y lo producido, y motivo obligatorio cuando difieren.
- Servicios como insumos, por ejemplo maquila.
- Lotes en la orden y rastreo entre lotes de insumo y de producto terminado.
- Comprobar o apartar existencia antes de confirmar.
- Responsable, fecha programada y etapas de producción.
- Rol inicial de producción. Exige cambiar `000A` §6.2 y el núcleo.
- Copiar los insumos de una orden anterior y orden impresa.
- Filtros y búsqueda en la lista de órdenes.
- Movimientos de almacén con folio de una orden inexistente o anulada.

## 3.16 Preguntas abiertas
Ninguna que bloquee la construcción.

### Decisiones de Luis del 29 de diciembre de 2026

| # | Decisión | Dónde quedó |
| --- | --- | --- |
| 1 | Los insumos se capturan en cada orden; las recetas quedan para después | §3.2, §3.4 y §3.15 |
| 2 | Una orden admite producción parcial en uno o varios reportes | §3.4 y regla 9 |
| 3 | Se registran insumos previstos en la orden y usados en el reporte; se concilia contra lo usado | §3.4 y reglas 11 y 20 |
| 4 | La merma no tiene campo aparte: el insumo desperdiciado va en lo usado y solo se reporta producto bueno | Regla 12 |
| 5 | Captura prepara borradores; Administración confirma, descarta y anula | §3.3 |
| 6 | La orden termina al confirmar un reporte marcado como final y después no admite más reportes | §3.4 y reglas 9 y 15 |
| 7 | Se puede producir más o menos de lo pedido, sin tope; la ficha muestra la diferencia | §3.8 y regla 14 |
| 8 | El costo unitario se captura a mano en Almacén, como hoy; el cálculo queda para después | §3.6 y §3.15 |

### Detalles aceptados con la aprobación
Se propusieron en el borrador. Luis los aceptó al aprobar este SPEC, el 29 de diciembre de 2026:
- Una orden fabrica un solo producto, según la lectura de `000A` §8.6.
- Solo se admiten productos, también como insumos. Los lotes se llevan únicamente en Almacén.
- Un insumo no puede ser el mismo producto que fabrica la orden.
- Confirmar una orden exige al menos un insumo previsto. Cada insumo aparece una vez por documento, con la cantidad total de ese documento.
- Lo usado puede incluir insumos no previstos.
- Un reporte `parcial` admite producción cero si trae insumos. Un reporte `final` admite cero aun sin insumos.
- No se confirma el reporte `final` mientras haya otro borrador de reporte. Para corregir una orden terminada se anula primero su reporte `final`.
- El reporte lleva folio propio y las notas son opcionales.
- Una orden con reportes confirmados o movimientos vigentes no se anula. Con `inventory` inactivo no se consultan movimientos.
- En la conciliación, las devoluciones restan, los movimientos anulados se ignoran, los ajustes dejan la orden por revisar y un producto no reportado cuenta como insumo con uso cero.
- Captura puede editar borradores de otra cuenta. El rol Almacén no recibe permisos de este módulo; Solo lectura consulta la conciliación.
- Las pruebas de módulo no construido se conservan con la pieza nueva del núcleo descrita en §3.11.

## Cierre
Luis aprobó este SPEC el 29 de diciembre de 2026 y autorizó construir el módulo. La aprobación no activa `manufacturing` en ninguna empresa y no declara operable el Hito 4: esa declaración es de Luis.
