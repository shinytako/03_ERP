# SPEC-CATALOGO — Catálogo de productos y servicios

- **Módulo:** Catálogo de productos y servicios
- **Archivo:** `docs/SPEC-CATALOGO.md`
- **Estado:** aprobado por el dueño
- **Fecha:** 22 de diciembre de 2026
- **Depende de:** `docs/SPEC-NUCLEO.md` y `docs/SPEC-TERCEROS.md`, ambos aprobados. El orden de construcción es el de `000A` §4. Este módulo no lee tablas de `partners`.
- **Decisiones abiertas de `000A` o `000B` que este SPEC necesita cerradas:** ninguna de `000A` §12. La política de costeo y la regla de anulación de entradas bloquean `SPEC-ALMACEN.md`, no Catálogo. Luis cerró el 22 de diciembre de 2026 las preguntas de este SPEC: sin costo de compra, SKU único, unidades de medida, edición de un confirmado, semilla de unidades e importación. El 23 de diciembre de 2026 Luis cerró: si un producto tiene existencia, no se puede anular. El mismo día cerró el caso de `inventory` inactivo: Catálogo consulta `InventoryService.productHasOnHand` solo cuando `inventory` está activo; si `inventory` está inactivo, la anulación no usa esa consulta. Los pendientes de `000B` §8 no bloquean este módulo.

Este SPEC cita `000A`, `000B`, `SPEC-NUCLEO`, `SPEC-TERCEROS` y, para la consulta de existencia, `SPEC-ALMACEN` §3.10. No reescribe la fórmula del Anexo 20, los topes de importación, el texto de `parseNumber` ni el detalle de RLS. El arranque local vive en `000E`. Luis lo aprobó el 22 de diciembre de 2026. Autoriza la construcción de Catálogo según `000A` §4. La corrección del 23 de diciembre de 2026 no reabre el resto de este SPEC. La primera rebanada cubre el padrón por empresa y las unidades de medida, sin motor de importación. Esta aprobación no construye código por sí sola. No aprueba `SPEC-ALMACEN.md` ni autoriza construir Almacén.

## 3.1 Propósito
Dar a cada empresa su padrón de productos y servicios, con SKU, unidad de medida y la indicación de si el producto se controla por lote. Almacén, Servicio técnico, Reparaciones y Fabricaciones lo referencian por el servicio público, sin leer las tablas de este módulo (`000A` §5 punto 4, punto 8, §6.1 y §8.2).

## 3.2 Qué no hace
- No registra movimientos de existencia, kardex, lotes físicos ni existencias por almacén (`000A` §8.2).
- No lee ni escribe tablas de Almacén. Si necesita saber si hay existencia, llama el servicio público de Almacén (`000A` §5 punto 8 y §8.2).
- No guarda costo de compra, costo operativo, política de costeo ni valor residual. El costo nace en Almacén (`000A` §8.2 y §12).
- No emite órdenes de servicio, reparaciones, fabricaciones, ventas ni compras (`000A` §3.3 y §8.2).
- No emite CFDI ni calcula impuestos (`000A` §7 y §9).
- No opera multi-moneda (`000A` §5 punto 1 y §7).
- No cambia el RFC de la empresa ni suspende la empresa (`000A` §5 puntos 1 y 14).
- No ofrece registro público, 2FA, SSO ni selector de empresa (`000A` §7 y §9).
- No construye Almacén, Servicio técnico, Reparaciones ni Fabricaciones.
- No elige SeaweedFS o MinIO. Si guarda el archivo de importación, usa el acceso S3 del núcleo (`000B` §4.10). La elección de producto sigue abierta en `000A` §12 y `000B` §8 y no bloquea este SPEC.
- La primera rebanada no construye el motor `.xlsx`, ni la ruta de importación, ni la pantalla de carga. Esas piezas esperan OK explícito de Luis.

## 3.3 Actores y permisos
Formato cerrado del núcleo: `<modulo>.<recurso>.<accion>` (`000A` §5 punto 2, `SPEC-NUCLEO` §3.3). El módulo es `catalog`. No crea otro modelo de permisos.

| Permiso | Acción |
| --- | --- |
| `catalog.items.read` | Consultar la lista y la ficha de artículos, y el catálogo de unidades de esa empresa |
| `catalog.items.draft` | Crear y editar un borrador de artículo |
| `catalog.items.edit` | Corregir el nombre o la unidad de un artículo confirmado |
| `catalog.items.confirm` | Confirmar un borrador |
| `catalog.items.discard` | Descartar un borrador que nunca fue confirmado |
| `catalog.items.void` | Anular un artículo confirmado, con motivo |
| `catalog.items.import` | Importar el catálogo desde `.xlsx` |
| `catalog.units.manage` | Alta, edición de nombre y activación o inactivación de unidades de medida |

### Asignación inicial sobre los roles semilla
Los roles siguen siendo los de `000A` §6.2. Este módulo agrega permisos; no crea roles nuevos.

| Rol semilla | Permisos iniciales de Catálogo |
| --- | --- |
| Administración de la empresa | Todos los de la tabla anterior |
| Captura | `catalog.items.read` y `catalog.items.draft` |
| Almacén | `catalog.items.read` |
| Técnico de campo | `catalog.items.read` |
| Solo lectura | `catalog.items.read` |

Captura no confirma, no anula, no descarta, no importa, no corrige un confirmado y no administra unidades, salvo que Administración le otorgue ese permiso (`000A` §6.2). Un bloqueo de cuenta o de empresa prevalece sobre el rol (`000A` §5 punto 2). El usuario solo opera la empresa de su cuenta (`000A` §5 punto 1). Este módulo no usa sucursal ni almacén: no emite folios y no mueve existencia.

El módulo nace `inactivo` en la empresa. Administración lo activa con `core.modules.manage` cuando este SPEC esté aprobado y el código de este hito exista (`SPEC-NUCLEO` §4.12). Con el módulo inactivo, estas rutas no operan. La primera activación siembra las unidades de la sección 3.4 si la empresa aún no las tiene.

## 3.4 Entidades y estados
El artículo y la unidad de medida son registros maestros de la empresa, no documentos con folio. El artículo usa los cuatro estados de `000A` §5 punto 5. `000A` §8.2 llama activo al artículo que otros módulos pueden referenciar: en este SPEC ese estado es `confirmado`.

| Entidad | Por empresa | Estados |
| --- | --- | --- |
| Artículo | Sí | `borrador`, `confirmado`, `anulado`, `descartado` |
| Unidad de medida | Sí | `activa`, `inactiva` |

Datos del artículo:

| Dato | Obligatorio en v1 | Notas |
| --- | --- | --- |
| SKU | Sí | Se normaliza `UPPER(TRIM(sku))`. Único en la empresa, también si el artículo está anulado o descartado |
| Nombre | Sí | Texto no vacío |
| Tipo | Sí | `producto` o `servicio`. Todo producto es inventariable. Un servicio no lo es (`000A` §6.1) |
| Unidad de medida | Sí | Unidad `activa` de esa empresa |
| Control por lote | Sí | Un producto puede llevar lote o no. Un servicio no lleva lote (`000A` §8.2) |

Datos de la unidad:

| Dato | Obligatorio en v1 | Notas |
| --- | --- | --- |
| Código | Sí | Se normaliza `UPPER(TRIM(code))`. Único en la empresa. No se corrige después del alta |
| Nombre | Sí | Texto no vacío. Se puede editar |

Unidades semilla al activar el módulo, por empresa: `PZA` Pieza, `KG` Kilogramo, `LT` Litro y `SERV` Servicio. Administración puede agregar más. Un servicio puede usar cualquier unidad activa; `SERV` no es obligatoria para un servicio.

Tabla física `catalog_items`: `id`, `tenant_id`, `sku`, `name`, `item_type`, `unit_id`, `lot_tracked`, `status`, `created_by`, `created_at`, `updated_by`, `updated_at`. Unicidad `catalog_items_sku_uidx` (`tenant_id`, `sku`). `ENABLE` y `FORCE ROW LEVEL SECURITY` (`000B` §4.2). El rol de aplicación no borra filas.

Tabla física `catalog_units`: `id`, `tenant_id`, `code`, `name`, `status`, `created_by`, `created_at`, `updated_by`, `updated_at`. Unicidad `catalog_units_code_uidx` (`tenant_id`, `code`). `ENABLE` y `FORCE ROW LEVEL SECURITY` (`000B` §4.2). El rol de aplicación no borra filas.

## 3.5 Folios
Este módulo no emite folios.

## 3.6 Dinero, costos y cantidades
Este módulo no maneja dinero ni cantidades.

## 3.7 Operaciones y bitácora
Los eventos mínimos son los de `000A` §6.3.1. Confirmar, anular, descartar e importar usan `client_operation_id` del núcleo (`000A` §5 punto 11, `000B` §4.5). El módulo no arma ese ciclo a mano: usa `runIdempotentTenantTx` (`SPEC-NUCLEO` §3.10).

| Operación | Efecto | Bitácora | `client_operation_id` |
| --- | --- | --- | --- |
| Crear borrador | Queda `borrador` | Alta | No |
| Editar borrador | Sigue `borrador` | Cambio | No |
| Confirmar | Pasa a `confirmado` | Cambio de estado | Sí |
| Descartar | Pasa a `descartado` si nunca fue confirmado | Descarte | Sí |
| Anular | Si `inventory` está activo y `InventoryService.productHasOnHand` es verdadero, se rechaza y el artículo sigue `confirmado`. Si `inventory` está inactivo, o la consulta es falsa, pasa a `anulado`, con motivo | Anulación con motivo, cuando no se rechaza | Sí |
| Corregir nombre o unidad de un confirmado | Esos datos cambian; el estado sigue `confirmado` | Cambio, con valor anterior y nuevo | No |
| Alta de unidad | Queda `activa` | Alta | No |
| Editar nombre de unidad | El nombre cambia | Cambio | No |
| Activar o inactivar unidad | Cambia el estado de la unidad | Cambio de estado | No |
| Sembrar unidades al activar el módulo | Quedan las cuatro unidades semilla | Alta | No |
| Importar | Alta de filas válidas como `confirmado`, todo o nada | Importación, con archivo, huella, usuario, empresa, fecha y conteo | Sí |

Un `descartado` no se confirma ni se reabre. Un `anulado` no se borra. Un `confirmado` no vuelve a borrador (`000A` §5 punto 6). En un `confirmado`, el trigger de ciclo de vida solo permite el paso a `anulado` con motivo, o la corrección de nombre y unidad junto con `updated_by` y `updated_at`. El resto de la fila no se reescribe (`000B` §4.2, excepción autorizada por Luis el 22 de diciembre de 2026). SKU, tipo y control por lote de un confirmado no cambian.

## 3.8 Pantallas
Forma compartida del núcleo: tabla estándar, ficha estándar y botones en la ubicación común (`000A` §5 punto 9, `000B` §3.1). Textos en español. Fechas y números en `es-MX` y `America/Mexico_City`.

1. **Lista.** Ruta `/t/{tenantId}/catalog`. Tabla de artículos de la empresa: SKU, nombre, tipo, unidad, lote y estado. Acción de abrir ficha. Alta solo con `catalog.items.draft`.
2. **Ficha.** Ruta `/t/{tenantId}/catalog/{id}`. SKU, nombre, tipo, unidad y control por lote. Confirmar, descartar, anular y corregir aparecen solo con su permiso. En un confirmado, SKU, tipo y lote no se editan. Nombre y unidad se corrigen solo con `catalog.items.edit`.
3. **Unidades.** Ruta `/t/{tenantId}/catalog/units`. Lista de unidades de la empresa. Alta, edición de nombre y activación o inactivación solo con `catalog.units.manage`. El código no se edita.
4. **Importación.** Pantalla de carga `.xlsx` con permiso `catalog.items.import`. Si el archivo trae errores, no inserta filas y muestra el reporte por fila del núcleo (`SPEC-NUCLEO` §3.9). Esa pantalla y su ruta no se publican en la primera rebanada.

Rutas HTTP de la primera rebanada, bajo el contrato de `SPEC-NUCLEO` §4.17: `GET` y `POST` `/api/t/{tenantId}/catalog`; `GET` y `PATCH` `/api/t/{tenantId}/catalog/{id}`; `POST` `.../confirm`, `.../discard` y `.../void`; `GET` y `POST` `/api/t/{tenantId}/catalog/units`; `PATCH` `/api/t/{tenantId}/catalog/units/{id}`. Mutaciones de empresa viven en `/api/t/{tenantId}/...` (`000B` §2). La importación, cuando se construya, usa `/api/t/{tenantId}/imports` del núcleo, no una ruta propia de Catálogo.

La navegación del shell muestra Catálogo solo si el módulo está activo y la cuenta tiene `catalog.items.read`. No hay selector de empresa.

## 3.9 Importación
Este módulo carga el padrón con el motor `.xlsx` del núcleo. El motor se construye en el Hito 2 y este módulo lo usa; no lo reimplementa (`000A` §4 y §5 punto 7, `000B` §5, `SPEC-NUCLEO` §3.9 y §4.14). La primera rebanada no construye ese motor.

Columnas de la plantilla:

| Columna | Obligatorio en archivo | Regla |
| --- | --- | --- |
| SKU | Sí | Se normaliza igual que en pantalla. Vacío, o repetido en el archivo o ya existente en la empresa, rechaza el archivo completo |
| Nombre | Sí | Texto no vacío |
| Tipo | Sí | `Producto` o `Servicio` |
| Código de unidad | Sí | Debe existir y estar `activa` en esa empresa. Si falta o está inactiva, rechaza el archivo. No crea unidades al vuelo |
| Lote | Sí | `Sí` o `No`. Un servicio solo acepta `No` |

Un archivo limpio deja cada artículo `confirmado`. El reintento con el mismo archivo y el mismo `client_operation_id` no duplica el padrón (`000A` §5 punto 11). Los topes, la inspección ZIP, el worker y el todo o nada se citan en `000B` §5; no se copian aquí. Este padrón no trae columnas de dinero.

## 3.10 Servicio público
Otros módulos consultan un artículo confirmado. No leen tablas internas.

```
CatalogItemRef {
  id, sku, name, itemType, inventoriable, lotTracked, unitId, unitCode
}
CatalogService.getActiveItem(tx, context, itemId) → CatalogItemRef
```

- Entrada: `tx` de `runInTenantTx` o `runIdempotentTenantTx`, contexto de la empresa de la sesión, y el identificador del artículo.
- Salida: `CatalogItemRef` solo si el artículo es de esa empresa y está `confirmado`. `itemType` es `producto` o `servicio`. `inventoriable` es verdadero solo si el tipo es `producto`.
- Errores: no existe o no está confirmado, rechazo. Otra empresa, rechazo por el aislamiento del núcleo (`000B` §4.7). Módulo `catalog` inactivo, rechazo.
- No exige `catalog.items.read`. Basta el permiso del módulo que consulta, ya comprobado al abrir la `tx`. Catálogo comprueba empresa, RLS y que el artículo esté confirmado.
- No expone alta, confirmación, anulación, corrección, unidades ni importación a otros módulos.
- No entrega costo. El costo operativo lo lleva Almacén (`000A` §8.2).

## 3.11 Servicios que consume
- `runInTenantTx` y `runIdempotentTenantTx` (`SPEC-NUCLEO` §3.10).
- `AuditService.record` para la bitácora de empresa.
- `ModuleRegistryService.isActive` para no operar con `catalog` inactivo.
- Motor de importación del núcleo, cuando el Hito 2 lo construya (`SPEC-NUCLEO` §3.9). El worker entra como `prepare`, fuera de la transacción SQL (`000B` §4.1 paso 8).
- Sesión, CSRF, permisos, RLS y cabeceras del núcleo. Este módulo no abre otra vía de login ni de archivos (`000A` §5 punto 13).
- `ModuleRegistryService.isActive` también para `inventory`, al anular (`SPEC-NUCLEO` §3.10).
- `InventoryService.productHasOnHand` (`SPEC-ALMACEN` §3.10), solo cuando `inventory` está activo y se anula un artículo. Este módulo no lee tablas de Almacén (`000A` §5 punto 8).

No consume Terceros, Servicio técnico, Reparaciones ni Fabricaciones. Consume Almacén solo por `InventoryService.productHasOnHand`.

## 3.12 Reglas de negocio
1. **Empresa.** Cada artículo y cada unidad pertenecen a una sola empresa. La petición declara esa empresa en la ruta. Si no coincide con la sesión, no opera (`000A` §5 punto 1).
2. **Mínimos.** Sin SKU, nombre, tipo, unidad activa o control por lote, el guardado se rechaza. Un servicio con lote se rechaza.
3. **SKU.** Se normaliza al guardar. Un SKU repetido en la empresa se rechaza, aunque el artículo previo esté anulado o descartado. El SKU de un borrador se puede corregir. El de un confirmado no cambia.
4. **Tipo e inventario.** Todo producto es inventariable. Un servicio no lo es. El tipo de un confirmado no cambia.
5. **Lote.** Un producto declara si se controla por lote. Un servicio no. El control por lote de un confirmado no cambia. Cambiar tipo o lote de un confirmado exige anular y dar de alta otro artículo.
6. **Unidad.** El alta y la confirmación exigen una unidad activa de esa empresa. Unidad inexistente o inactiva: rechazo. Un servicio puede usar cualquier unidad activa.
7. **Semilla.** La primera activación de `catalog` siembra `PZA`, `KG`, `LT` y `SERV` si aún no existen. Reactivar no duplica esas unidades.
8. **Código de unidad.** Se normaliza al crear. No se corrige después. Nombre sí se edita, con `catalog.units.manage`.
9. **Inactivar unidad.** Si un artículo `confirmado` la usa, la inactivación se rechaza. Un borrador no bloquea. Una unidad inactiva no se elige en altas nuevas.
10. **Confirmar.** Solo un `borrador` con los mínimos de esta sección pasa a `confirmado`. Sin permiso `catalog.items.confirm`, rechazo.
11. **Descartar.** Solo un `borrador` pasa a `descartado`. Un descartado no se reabre (`000A` §5 punto 6).
12. **Anular.** Solo un `confirmado` puede pasar a `anulado`, con motivo en bitácora. No se borra. El SKU sigue reservado. Caso normal, con `inventory` inactivo: no se llama `InventoryService.productHasOnHand` y el confirmado pasa a `anulado`. Caso normal, con `inventory` activo y `productHasOnHand` falso: el confirmado pasa a `anulado`. Rechazo, con `inventory` activo y `productHasOnHand` verdadero: el artículo sigue `confirmado`. `productHasOnHand` es verdadero si el producto tiene cantidad distinta de cero en cualquier almacén y lote de la empresa (`SPEC-ALMACEN` §3.10).
13. **Corregir confirmado.** Solo nombre y unidad, con `catalog.items.edit`. La unidad nueva debe estar activa. El cambio deja bitácora con el valor anterior y el nuevo. SKU, tipo y lote no cambian.
14. **Consulta pública.** `getActiveItem` devuelve solo un `confirmado` de esa empresa. Borrador, anulado y descartado no se referencian. No exige `catalog.items.read`.
15. **Importación.** Una fila con error rechaza el archivo completo y no inserta ninguna fila (`000A` §5 punto 7). SKU, nombre, tipo, código de unidad y lote son obligatorios. Un archivo limpio deja artículos `confirmado`. El reintento con el mismo archivo y el mismo `client_operation_id` no duplica el padrón.

## 3.13 Seguridad y datos sensibles
No guarda datos personales de personas físicas. Guarda datos maestros de operación: SKU, nombre, tipo, unidad, control por lote y estado.

- Cada acción de pantalla exige el permiso de la sección 3.3.
- La consulta pública no exige `catalog.items.read`; exige el permiso del llamador, empresa de la sesión, RLS y artículo `confirmado`.
- Cada petición declara la empresa. El aislamiento es el de `000B` §4.7: PostgreSQL real, RLS activo, rol de aplicación que no es dueño.
- No guarda fotos ni evidencias de campo.
- El archivo de importación, cuando el motor exista, se sube y se descarga según `000B` §4.10. La descarga exige `catalog.items.import` o `catalog.items.read`, y queda en bitácora si el núcleo trata esa descarga como dato sensible (`000A` §6.3.1).
- No muestra el padrón de otra empresa ni acepta un identificador de artículo o de unidad de otra empresa.

## 3.14 Pruebas de aceptación
Además de `000C` §4, cuando exista código:

**Flujo principal**
1. Al activar Catálogo, la empresa tiene `PZA`, `KG`, `LT` y `SERV`.
2. Captura crea un borrador de producto con lote y otro sin lote, y un servicio sin lote.
3. Un servicio con lote se rechaza.
4. Administración confirma. Otro módulo obtiene ese artículo por `getActiveItem`, sin `catalog.items.read` en la cuenta llamadora, con el permiso de esa operación.
5. Un SKU duplicado en la misma empresa se rechaza, también si el previo está anulado o descartado.
6. Corregir nombre o unidad de un confirmado, con `catalog.items.edit`, deja bitácora. Cambiar SKU, tipo o lote de un confirmado se rechaza.
7. Inactivar una unidad usada por un confirmado se rechaza.
8. Descartar un borrador y anular un confirmado dejan bitácora y no borran la fila.
9. Con `inventory` activo, anular un producto con existencia distinta de cero se rechaza: el artículo sigue `confirmado` y el SKU sigue reservado. Anular un producto sin existencia sigue el flujo de la prueba 8.
10. Con `inventory` inactivo, anular un confirmado no llama `InventoryService.productHasOnHand` y pasa a `anulado`.
11. Logout invalida la sesión en el servidor.

**Aislamiento y permiso**
- Sin permiso: bloqueado, incluido `catalog.units.manage`.
- Usuario de otra empresa: bloqueado. Corre contra PostgreSQL real, con RLS activo y rol de aplicación que no es dueño.
- Pestaña cuya ruta declara otra empresa: no opera.
- `relforcerowsecurity = true` en `catalog_items` y en `catalog_units`.
- Este módulo no aplica sucursal ni almacén.

**Idempotencia**
- Reintento de confirmar, anular, descartar o importar con el mismo `client_operation_id` y el mismo contenido: no hay segundo efecto.
- Segundo envío mientras la primera operación sigue en curso: `409` con `code` `idempotency_in_progress` y `Retry-After: 1`, sin error interno.
- Mismo identificador con contenido distinto, o usado por otro usuario de la empresa: `409` con `code` `idempotency_conflict`, sin devolver el resultado ajeno.

**Importación**
- Rechazo de `.xls`, de archivo fuera de los topes de `000B` §5, de Zip Bomb, de macros y de vínculos externos.
- SKU vacío o duplicado, unidad inexistente o inactiva, o servicio con lote: rechaza el archivo completo.
- El worker se prueba después de `next build` (`000B` §5 y §7).
- Un usuario de otra empresa no obtiene la descarga del archivo.
- Estas pruebas de archivo entran cuando se construya el motor. La primera rebanada no las ejecuta.

**Anulación con existencia**
- La prueba 10 aplica mientras `inventory` esté inactivo.
- La prueba 9 entra cuando exista código de Almacén y `inventory` pueda activarse. Este SPEC no aprueba `SPEC-ALMACEN.md` ni declara el Hito 3 operable.

## 3.15 Fuera de este SPEC
Existencias, lotes físicos, kardex, costeo, listas de precios, impuestos, CFDI, variantes, código de barras, y las demás decisiones abiertas de `000A` §12. El motor de importación no se construye en la primera rebanada.

## 3.16 Preguntas abiertas
Ninguna. No hay pregunta que bloquee la construcción de este módulo. La importación `.xlsx` sigue especificada aquí y se construye en una rebanada posterior, con OK explícito de Luis.

## Cierre
Luis aprobó este SPEC el 22 de diciembre de 2026. El archivo vigente es `docs/SPEC-CATALOGO.md`. Autoriza la construcción de `src/modules/catalog/` cuando una tarea lo pida y, con ese código existente, que Administración active `catalog`. La corrección del 23 de diciembre de 2026 cierra la anulación de un producto con existencia. No declara el Hito 2 operable. No declara el Hito 3 operable. No autoriza activar `inventory`, `field_service`, `repairs` ni `manufacturing`. No aprueba `SPEC-ALMACEN.md`.
