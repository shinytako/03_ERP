# SPEC-TERCEROS — Terceros

- **Módulo:** Terceros
- **Archivo:** `docs/SPEC-TERCEROS.md`
- **Estado:** aprobado por el dueño
- **Fecha:** 22 de diciembre de 2026
- **Depende de:** `docs/SPEC-NUCLEO.md`, aprobado. El orden de construcción es el de `000A` §4.
- **Decisiones abiertas de `000A` o `000B` que este SPEC necesita cerradas:** ninguna de `000A` §12. La de RFC de terceros quedó cerrada el 22 de diciembre de 2026 y vive en `000A` §7 y §8.1. Las preguntas de RFC, unicidad, importación y consulta pública de este SPEC quedaron cerradas el mismo día. Los pendientes de `000B` §8 no bloquean este módulo.

Este SPEC cita `000A`, `000B` y `SPEC-NUCLEO`. No reescribe la fórmula del Anexo 20, los topes de importación, el texto de `parseNumber` ni el detalle de RLS. El arranque local vive en `000E`. Luis lo aprobó el 22 de diciembre de 2026. Autoriza la construcción de Terceros según `000A` §4. La primera rebanada de Hito 2 cubre el padrón por empresa, sin motor de importación.

## 3.1 Propósito
Dar a cada empresa su padrón de terceros: personas o empresas con las que opera, como clientes, proveedores u otros contactos. Otro módulo los referencia por el servicio público, sin leer las tablas de este módulo (`000A` §5 punto 4, punto 8 y §8.1).

## 3.2 Qué no hace
- No define productos, existencias, costos de almacén, órdenes de servicio, reparaciones ni fabricaciones (`000A` §8.1).
- No emite CFDI ni calcula impuestos (`000A` §7 y §9).
- No opera multi-moneda (`000A` §5 punto 1 y §7).
- No cambia el RFC de la empresa ni suspende la empresa (`000A` §5 puntos 1 y 14).
- No ofrece registro público, 2FA, SSO ni selector de empresa (`000A` §7 y §9).
- No construye Almacén, Servicio técnico, Reparaciones ni Fabricaciones.
- No elige SeaweedFS o MinIO. Si guarda el archivo de importación, usa el acceso S3 del núcleo (`000B` §4.10). La elección de producto sigue abierta en `000A` §12 y `000B` §8 y no bloquea este SPEC.
- La primera rebanada no construye el motor `.xlsx`, ni la ruta de importación, ni la pantalla de carga. Esas piezas esperan OK explícito de Luis.

## 3.3 Actores y permisos
Formato cerrado del núcleo: `<modulo>.<recurso>.<accion>` (`000A` §5 punto 2, `SPEC-NUCLEO` §3.3). El módulo es `partners`. No crea otro modelo de permisos.

| Permiso | Acción |
| --- | --- |
| `partners.parties.read` | Consultar la lista y la ficha de terceros de esa empresa |
| `partners.parties.draft` | Crear y editar un borrador |
| `partners.parties.edit` | Corregir el RFC capturado de un tercero confirmado |
| `partners.parties.confirm` | Confirmar un borrador |
| `partners.parties.discard` | Descartar un borrador que nunca fue confirmado |
| `partners.parties.void` | Anular un tercero confirmado, con motivo |
| `partners.parties.import` | Importar el padrón desde `.xlsx` |

### Asignación inicial sobre los roles semilla
Los roles siguen siendo los de `000A` §6.2. Este módulo agrega permisos; no crea roles nuevos.

| Rol semilla | Permisos iniciales de Terceros |
| --- | --- |
| Administración de la empresa | Todos los de la tabla anterior |
| Captura | `partners.parties.read` y `partners.parties.draft` |
| Almacén | `partners.parties.read` |
| Técnico de campo | `partners.parties.read` |
| Solo lectura | `partners.parties.read` |

Captura no confirma, no anula, no descarta, no importa y no corrige el RFC de un confirmado, salvo que Administración le otorgue ese permiso (`000A` §6.2). Un bloqueo de cuenta o de empresa prevalece sobre el rol (`000A` §5 punto 2). El usuario solo opera la empresa de su cuenta (`000A` §5 punto 1). Este módulo no usa sucursal ni almacén: no emite folios y no mueve existencia.

El módulo nace `inactivo` en la empresa. Administración lo activa con `core.modules.manage` cuando este SPEC esté aprobado y el código de este hito exista (`SPEC-NUCLEO` §4.12). Con el módulo inactivo, estas rutas no operan.

## 3.4 Entidades y estados
El tercero es un registro maestro de la empresa, no un documento con folio. Usa los cuatro estados de `000A` §5 punto 5. `000A` §8.1 llama activo al tercero que otros módulos pueden referenciar: en este SPEC ese estado es `confirmado`.

| Entidad | Por empresa | Estados |
| --- | --- | --- |
| Tercero | Sí | `borrador`, `confirmado`, `anulado`, `descartado` |

Datos del tercero:

| Dato | Obligatorio en v1 | Notas |
| --- | --- | --- |
| Nombre o razón social | Sí | Texto no vacío |
| Tipo de persona | Sí | `fisica` o `moral` |
| RFC capturado | Se pide siempre | Si queda vacío al guardar en pantalla, aplica la sección 3.12 |
| Origen del RFC | Sí, cuando el RFC es genérico | `nacional` o `extranjero`. No lo captura el usuario si escribió un RFC |
| RFC genérico | Lo asigna el sistema | Nacional `XAXX010101000`. Extranjero `XEXX010101000` (`000A` §7) |

Un tercero ocasional es aquel cuyo RFC no lo capturó el usuario y el sistema le asignó el genérico (`000A` §6.1 y §7).

Unicidad: un RFC capturado es único dentro de la empresa. `XAXX010101000` y `XEXX010101000` pueden repetirse. Esos dos valores no entran a la unicidad, aunque el usuario los haya escrito.

Tabla física `parties`: `id`, `tenant_id`, `display_name`, `person_type`, `rfc`, `rfc_source` (`capturado` o `generico`), `rfc_origin` (`nacional`, `extranjero` o nulo), `status`, `created_by`, `created_at`, `updated_by`, `updated_at`. `ENABLE` y `FORCE ROW LEVEL SECURITY` (`000B` §4.2). El rol de aplicación no borra filas.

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
| Anular | Pasa a `anulado`, con motivo | Anulación con motivo | Sí |
| Corregir RFC capturado de un confirmado | El RFC cambia; el estado sigue `confirmado` | Cambio, con RFC anterior y nuevo | No |
| Importar | Alta de filas válidas, todo o nada | Importación, con archivo, huella, usuario, empresa, fecha y conteo | Sí |

Un `descartado` no se confirma ni se reabre. Un `anulado` no se borra. Un `confirmado` no vuelve a borrador (`000A` §5 punto 6). En un `confirmado`, el trigger de ciclo de vida solo permite el paso a `anulado` con motivo, o la corrección del RFC capturado junto con `updated_by` y `updated_at`. El resto de la fila no se reescribe (`000B` §4.2, excepción autorizada por Luis el 22 de diciembre de 2026).

## 3.8 Pantallas
Forma compartida del núcleo: tabla estándar, ficha estándar y botones en la ubicación común (`000A` §5 punto 9, `000B` §3.1). Textos en español. Fechas y números en `es-MX` y `America/Mexico_City`.

1. **Lista.** Ruta `/t/{tenantId}/parties`. Tabla de terceros de la empresa: nombre, tipo de persona, RFC, estado y si el RFC es genérico. Acción de abrir ficha. Alta solo con `partners.parties.draft`.
2. **Ficha.** Ruta `/t/{tenantId}/parties/{id}`. Nombre o razón social, tipo de persona y RFC. El RFC se muestra como dato pedido. Guardar un borrador con RFC vacío abre el primer diálogo de la sección 3.12. Confirmar, descartar, anular y corregir RFC aparecen solo con su permiso. En un confirmado, nombre y tipo de persona no se editan.
3. **Diálogo de RFC vacío.** Texto: el RFC no está lleno; si continúa, el sistema ingresará el RFC genérico. Aceptar abre el segundo diálogo. Cancelar deja el borrador sin guardar ese RFC.
4. **Diálogo de origen.** Pregunta si el tercero es nacional o extranjero. Nacional asigna `XAXX010101000`. Extranjero asigna `XEXX010101000`. Cancelar no asigna RFC.
5. **Importación.** Pantalla de carga `.xlsx` con permiso `partners.parties.import`. Si el archivo trae errores, no inserta filas y muestra el reporte por fila del núcleo (`SPEC-NUCLEO` §3.9). Esa pantalla y su ruta no se publican en la primera rebanada.

Rutas HTTP de la primera rebanada, bajo el contrato de `SPEC-NUCLEO` §4.17: `GET` y `POST` `/api/t/{tenantId}/parties`; `GET` y `PATCH` `/api/t/{tenantId}/parties/{id}`; `POST` `.../confirm`, `.../discard`, `.../void` y `.../rfc`. Mutaciones de empresa viven en `/api/t/{tenantId}/...` (`000B` §2).

La navegación del shell muestra Terceros solo si el módulo está activo y la cuenta tiene `partners.parties.read`. No hay selector de empresa.

## 3.9 Importación
Este módulo carga el padrón con el motor `.xlsx` del núcleo. El motor se construye en el Hito 2 y este módulo lo usa; no lo reimplementa (`000A` §4 y §5 punto 7, `000B` §5, `SPEC-NUCLEO` §3.9 y §4.14). La primera rebanada no construye ese motor.

Columnas de la plantilla:

| Columna | Obligatorio en archivo | Regla |
| --- | --- | --- |
| Nombre o razón social | Sí | Texto no vacío |
| Tipo de persona | Sí | Física o moral |
| RFC | Sí | Se normaliza con la misma regla de RFC del núcleo (`SPEC-NUCLEO` §4.1). Una fila sin RFC rechaza el archivo completo |

El RFC genérico no se asigna en la importación. Los dos diálogos de `000A` §7 existen solo en pantalla. La plantilla no trae columna de origen nacional o extranjero.

Errores que rechazan el archivo completo: duplicado, llave rota, referencia inexistente, campo obligatorio, tipo inválido, archivo fuera de límite, o un valor que no cumpla `000A` §5.1 cuando la columna sea de dinero o cantidad. Este padrón no trae columnas de dinero. Un RFC capturado duplicado en el archivo, o ya existente en la empresa, rechaza el archivo. Un RFC genérico repetido no es duplicado. Los topes, la inspección ZIP, el worker y el todo o nada se citan en `000B` §5; no se copian aquí.

## 3.10 Servicio público
Otros módulos consultan un tercero confirmado. No leen tablas internas.

```
PartyRef { id, displayName, personType, rfc, genericRfc }
PartnersService.getActiveParty(tx, context, partyId) → PartyRef
```

- Entrada: `tx` de `runInTenantTx` o `runIdempotentTenantTx`, contexto de la empresa de la sesión, y el identificador del tercero.
- Salida: `PartyRef` solo si el tercero es de esa empresa y está `confirmado`.
- Errores: no existe o no está confirmado, rechazo. Otra empresa, rechazo por el aislamiento del núcleo (`000B` §4.7). Módulo `partners` inactivo, rechazo.
- No exige `partners.parties.read`. Basta el permiso del módulo que consulta, ya comprobado al abrir la `tx`. Terceros comprueba empresa, RLS y que el tercero esté confirmado.
- No expone alta, confirmación, anulación, corrección de RFC ni importación a otros módulos.

## 3.11 Servicios que consume
- `runInTenantTx` y `runIdempotentTenantTx` (`SPEC-NUCLEO` §3.10).
- `AuditService.record` para la bitácora de empresa.
- `ModuleRegistryService.isActive` para no operar con `partners` inactivo.
- Motor de importación del núcleo, cuando el Hito 2 lo construya (`SPEC-NUCLEO` §3.9). El worker entra como `prepare`, fuera de la transacción SQL (`000B` §4.1 paso 8).
- Sesión, CSRF, permisos, RLS y cabeceras del núcleo. Este módulo no abre otra vía de login ni de archivos (`000A` §5 punto 13).

No consume Catálogo, Almacén, Servicio técnico, Reparaciones ni Fabricaciones.

## 3.12 Reglas de negocio
1. **Empresa.** Cada tercero pertenece a una sola empresa. La petición declara esa empresa en la ruta. Si no coincide con la sesión, no opera (`000A` §5 punto 1).
2. **Mínimos.** Sin nombre o sin tipo de persona, el guardado se rechaza (`000A` §7).
3. **RFC pedido.** La ficha siempre pide RFC. Si el usuario escribió uno, el servidor lo normaliza con la regla de RFC del núcleo y lo guarda como RFC capturado. No abre los diálogos de genérico.
4. **RFC vacío.** Si el usuario guarda sin RFC, el primer diálogo avisa que el dato no está lleno y que, si continúa, el sistema ingresará el RFC genérico. Si cancela, no se asigna RFC y el guardado de ese intento no queda confirmado. El servidor no asigna el genérico si la pantalla no envió el origen.
5. **Origen.** Si acepta el primer diálogo, el segundo pregunta nacional o extranjero. Nacional guarda `XAXX010101000`. Extranjero guarda `XEXX010101000`. El tercero queda marcado como ocasional (`000A` §7).
6. **Unicidad.** Un RFC capturado, distinto de los dos genéricos, no puede repetirse en la misma empresa. El alta o la corrección se rechazan. Un RFC genérico puede repetirse.
7. **Confirmar.** Solo un `borrador` con nombre, tipo de persona y RFC, capturado o genérico, puede pasar a `confirmado`. Sin permiso `partners.parties.confirm`, rechazo.
8. **Descartar.** Solo un `borrador` pasa a `descartado`. Un descartado no se reabre (`000A` §5 punto 6).
9. **Anular.** Solo un `confirmado` pasa a `anulado`, con motivo en bitácora. No se borra.
10. **Corregir RFC.** Solo un `confirmado` con RFC capturado puede cambiar ese RFC. Exige `partners.parties.edit`. El RFC nuevo se normaliza, no puede quedar vacío y no usa los diálogos de genérico. Si el RFC nuevo ya existe como capturado en la empresa, rechazo. El cambio deja bitácora con el RFC anterior y el nuevo. Un RFC genérico de un ocasional no se corrige por este camino. Nombre y tipo de persona de un confirmado no cambian.
11. **Consulta pública.** `getActiveParty` devuelve solo un `confirmado` de esa empresa. Borrador, anulado y descartado no se referencian. No exige `partners.parties.read`.
12. **Importación.** Una fila con error rechaza el archivo completo y no inserta ninguna fila (`000A` §5 punto 7). El RFC es obligatorio. Una fila sin RFC rechaza el archivo completo. El reintento con el mismo archivo y el mismo `client_operation_id` no duplica el padrón (`000A` §5 punto 11).

## 3.13 Seguridad y datos sensibles
Guarda datos personales y de operación: nombre o razón social, tipo de persona y RFC. El RFC genérico no identifica a una persona real; igual se guarda como dato del padrón.

- Cada acción de pantalla exige el permiso de la sección 3.3.
- La consulta pública no exige `partners.parties.read`; exige el permiso del llamador, empresa de la sesión, RLS y tercero `confirmado`.
- Cada petición declara la empresa. El aislamiento es el de `000B` §4.7: PostgreSQL real, RLS activo, rol de aplicación que no es dueño.
- No guarda fotos ni evidencias de campo.
- El archivo de importación, cuando el motor exista, se sube y se descarga según `000B` §4.10. La descarga exige `partners.parties.import` o `partners.parties.read`, y queda en bitácora si el núcleo trata esa descarga como dato sensible (`000A` §6.3.1).
- No muestra el padrón de otra empresa ni acepta un `partyId` de otra empresa.

## 3.14 Pruebas de aceptación
Además de `000C` §4, cuando exista código:

**Flujo principal**
1. Con el módulo activo, Captura crea un borrador con nombre y tipo de persona.
2. Al guardar sin RFC, aparece el aviso de dato vacío y, si acepta, el diálogo nacional o extranjero.
3. Nacional guarda `XAXX010101000`. Extranjero guarda `XEXX010101000`. El tercero queda ocasional.
4. Un RFC capturado se guarda normalizado y no abre esos diálogos.
5. Administración confirma. Otro módulo obtiene ese tercero por `getActiveParty`, sin `partners.parties.read` en la cuenta llamadora, con el permiso de esa operación.
6. Un RFC capturado duplicado en la misma empresa se rechaza. Un genérico repetido se acepta.
7. Corregir un RFC capturado de un confirmado, con `partners.parties.edit`, deja bitácora.
8. Descartar un borrador y anular un confirmado dejan bitácora y no borran la fila.
9. Logout invalida la sesión en el servidor.

**Aislamiento y permiso**
- Sin permiso: bloqueado.
- Usuario de otra empresa: bloqueado. Corre contra PostgreSQL real, con RLS activo y rol de aplicación que no es dueño.
- Pestaña cuya ruta declara otra empresa: no opera.
- `relforcerowsecurity = true` en `parties`.
- Este módulo no aplica sucursal ni almacén.

**Idempotencia**
- Reintento de confirmar, anular, descartar o importar con el mismo `client_operation_id` y el mismo contenido: no hay segundo efecto.
- Segundo envío mientras la primera operación sigue en curso: `409` con `code` `idempotency_in_progress` y `Retry-After: 1`, sin error interno.
- Mismo identificador con contenido distinto, o usado por otro usuario de la empresa: `409` con `code` `idempotency_conflict`, sin devolver el resultado ajeno.

**Importación**
- Rechazo de `.xls`, de archivo fuera de los topes de `000B` §5, de Zip Bomb, de macros y de vínculos externos.
- Una fila sin RFC rechaza el archivo completo.
- El worker se prueba después de `next build` (`000B` §5 y §7).
- Estas pruebas de archivo entran cuando se construya el motor. La primera rebanada no las ejecuta.

## 3.15 Fuera de este SPEC
Catálogo de productos y servicios, almacenes, existencias, costeo, CFDI, régimen fiscal obligatorio, domicilio obligatorio, código postal obligatorio, correo, teléfono, y las demás decisiones abiertas de `000A` §12. Esos datos pueden agregarse después sin volver obligatorio lo que esta versión dejó opcional. Convertir un ocasional confirmado en tercero con RFC capturado queda fuera de esta versión. El motor de importación y `SPEC-CATALOGO.md` no se construyen en la primera rebanada.

## 3.16 Preguntas abiertas
Ninguna. No hay pregunta que bloquee la construcción de este módulo. La importación `.xlsx` sigue especificada aquí y se construye en una rebanada posterior, con OK explícito de Luis.

## Cierre
Luis aprobó este SPEC el 22 de diciembre de 2026. El archivo vigente es `docs/SPEC-TERCEROS.md`. Autoriza la construcción de `src/modules/partners/` y, con ese código existente, que Administración active `partners`. No declara el Hito 2 operable. No autoriza activar `catalog`, `inventory`, `field_service`, `repairs` ni `manufacturing`.
