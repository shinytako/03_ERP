# SPEC-NUCLEO — Núcleo y Módulo Maestro

- **Módulo:** Núcleo (Esqueleto + Módulo Maestro)
- **Archivo:** `docs/SPEC-NUCLEO.md`
- **Estado:** aprobado por el dueño
- **Fecha:** 22 de diciembre de 2026
- **Depende de:** Ninguno. El núcleo es el primer módulo del orden de `000A` §4.
- **Decisiones abiertas de `000A` o `000B` que este SPEC necesita cerradas:** ninguna de negocio. Las de `000A` §12 no bloquean el núcleo. Node 24 LTS y Docker ya están en la máquina de desarrollo; el arranque de `000E` quedó comprobado el 22 de diciembre de 2026. El shell tiene spike de CSP en `spikes/hito1-stack/RESULTS.md`. El motor de importación se construye en el Hito 2.

Este SPEC cita `000A` y `000B`. No reescribe la fórmula del Anexo 20, los topes de importación, el texto de `parseNumber` ni el detalle de RLS. El arranque local vive en `000E`. Luis lo aprobó el 22 de diciembre de 2026. Autoriza la construcción del núcleo según `000A` §4.

## 3.1 Propósito
Dar a cada empresa una base operable: entrar con RFC, usuario y contraseña; trabajar solo con los datos de esa empresa; administrar sucursales, cuentas, roles, módulos y series de folios; emitir folios sin colisión; calcular dinero con una sola regla; no repetir una confirmación por doble clic; y dejar rastro de quién hizo qué. El módulo maestro es la gobernanza de este núcleo (`000A` §3.1).

## 3.2 Qué no hace
- No define almacenes, existencias, lotes, kardex ni política de costeo (`000A` §3.1, §8.3 y §12).
- No administra terceros ni el catálogo de productos (`000A` §8.1 y §8.2).
- No opera ventas, compras, finanzas, flotillas ni recursos humanos (`000A` §3.3).
- No opera multi-moneda. Reserva `currency_code` y `exchange_rate` según `000A` §5 punto 1 y §7.
- No emite CFDI ni calcula impuestos (`000A` §7 y §9).
- No implementa offline ni PWA (`000A` §9, `000B` §6).
- No construye el motor de importación `.xlsx` en el Hito 1. El contrato queda en este SPEC; la construcción es Hito 2 (`000A` §4, `000B` §5).
- No ofrece registro público, 2FA, SSO, recuperación por correo, panel web de plataforma ni selector de empresa (`000A` §7 y §9).
- No permite al administrador de la empresa cambiar el RFC ni suspender su propia empresa (`000A` §5 puntos 1 y 14).
- No construye el reporte de conciliación del Hito 4 (`000A` §8.3).
- No levanta PgBouncer ni S3 en el arranque local inicial (`000E`).

## 3.3 Actores y permisos
Formato cerrado: `<modulo>.<recurso>.<accion>`. Un módulo posterior nombra sus permisos en su SPEC; no crea otro modelo (`000A` §5 punto 2 y §6.2).

### Catálogo del núcleo

| Permiso | Acción |
| --- | --- |
| `core.session.use` | Entrar al shell, activar sucursal asignada, cambiar la propia contraseña y cerrar sesión |
| `core.company.configure` | Editar razón social, nombre comercial y domicilio. Consultar definiciones generales |
| `core.branches.manage` | Alta, edición, activación e inactivación de sucursales, y asignación a cuentas |
| `core.folios.manage` | Alta y edición de series de folios |
| `core.modules.manage` | Activar o desactivar módulos declarados de esa empresa |
| `core.roles.manage` | Crear y editar roles de la empresa y asignar permisos |
| `core.users.manage` | Alta, edición, bloqueo y desbloqueo de cuentas de esa empresa |
| `core.users.reset_password` | Restablecer la contraseña de una cuenta de esa empresa |
| `core.audit.read` | Consultar la bitácora de esa empresa |

### Asignación inicial de roles semilla
Los roles de `000A` §6.2 se crean por empresa en el bootstrap o en el alta de empresa por CLI.

| Rol semilla | `code` | Permisos iniciales |
| --- | --- | --- |
| Administración de la empresa | `company_admin` | Todos los de la tabla anterior |
| Captura | `captura` | `core.session.use` |
| Almacén | `almacen` | `core.session.use` |
| Técnico de campo | `tecnico_campo` | `core.session.use` |
| Solo lectura | `solo_lectura` | `core.session.use` |

Administración puede otorgar después `core.audit.read` a Solo lectura. Captura, Almacén y Técnico no configuran el módulo maestro, salvo permiso explícito posterior (`000A` §6.2).

### Bloqueos y alcance
- Un bloqueo de la cuenta o de la empresa prevalece sobre el rol (`000A` §5 punto 2).
- El último usuario activo con rol `company_admin` no puede bloquearse, perder ese rol, ni perder `core.users.manage` o `core.roles.manage` (`000A` §5 punto 2).
- El administrador solo opera cuentas, sucursales y series de su empresa (`000A` §5 punto 14).
- El usuario solo activa una sucursal que tenga asignada (`000A` §5 punto 1). Todos los roles semilla usan solo las sucursales asignadas a su cuenta. El núcleo no autoriza almacenes: ningún rol opera almacén desde aquí.
- Plataforma no usa estos permisos. Opera solo por CLI: alta de empresa, corrección de RFC, suspensión, reactivación y rescate de administrador (`000A` §5 punto 14, `000B` §4.2).

## 3.4 Entidades y estados
Identificadores de entidad: UUIDv7. Tiempos: `timestamptz` en UTC. Pantalla: `America/Mexico_City` y `es-MX` (`000A` §5 punto 9). Toda tabla del esquema `public` de este núcleo, incluidas `permissions` y `platform_audit_logs`, usa `ENABLE` y `FORCE ROW LEVEL SECURITY` (`000B` §4.2). El esquema físico está en §4.16.

| Entidad de negocio | Tabla | Por empresa | Estados |
| --- | --- | --- | --- |
| Empresa | `tenants` | Es el `tenant_id` | `activa`, `suspendida` |
| Sucursal | `branches` | Sí | `activa`, `inactiva` |
| Cuenta | `users` | Sí | `activo`, `bloqueado` |
| Credencial | `user_credentials` | Sí | Caducidad de temporal, si aplica |
| Rol | `roles` | Sí | `activo`, `inactivo` |
| Permiso | `permissions` | Catálogo global | — |
| Serie de folios | `folio_series` | Sí, y por sucursal | `activa`, `inactiva` |
| Módulo activo | `tenant_modules` | Sí | `activo`, `inactivo` |
| Definiciones generales | `tenant_settings` | Sí | — |
| Bitácora de empresa | `audit_logs` | Sí | Solo agregado |
| Bitácora de plataforma | `platform_audit_logs` | Opcional | Solo agregado |
| Llave de idempotencia | `idempotency_keys` | Sí | `in_progress`, `completed` |

Estados de documento operativo (`000A` §5 punto 5 y §6.1): el núcleo no emite documentos de negocio. Cierra el estado compartido `descartado` para un borrador que nunca se confirmó: pasa a `descartado`, no se borra, queda en bitácora, y no se confirma ni se reabre (`000A` §5 punto 6). Cada módulo aplica ese estado a sus documentos.

La sucursal existe aquí solo para folios. Los almacenes no se definen en el núcleo (`000D` §4).

## 3.5 Folios
El núcleo emite el folio definitivo por empresa, sucursal y tipo de documento (`000A` §5 punto 5). Formato exacto: `PREFIJO-000001`. Prefijo en mayúsculas, guion, consecutivo rellenado a `pad_length`. Si el consecutivo rebasa esa longitud, el folio crece; no se trunca. En v1 el consecutivo no reinicia por año.

`FolioService.issue` bloquea la serie al final de la transacción, después de validar el negocio y, si hay almacén, después de las existencias (`000A` §5 punto 5, `000B` §4.1 pasos 11 a 13). El núcleo no inventa tipos de documento de otros módulos: cada SPEC nombra su `document_type` y pide la serie.

Una serie `inactiva` no emite. No puede haber dos series `activa` con el mismo `document_type` en la misma empresa y sucursal.

## 3.6 Dinero, costos y cantidades
El núcleo es el único que calcula, redondea y guarda dinero, costos y cantidades (`000A` §5 punto 10 y §5.1, `000B` §4.3). Este SPEC no reescribe esa regla.

Campos que el núcleo reserva para todos los módulos: cantidad, costo unitario, valor unitario, importe de partida, total en MXN, y la escala escrita de cada valor de captura o de cálculo. Tipos: `000B` §4.3. Viaje por API: texto decimal (`000A` §5.1 punto 6).

Firmas de `MoneyService` en §3.10; semántica en §4.13. El núcleo no tiene partidas propias. `"0"` × `"0"` se acepta: el importe es `"0"` con escala 6, y el rango del Anexo 20 no aplica cuando cantidad o valor unitario es 0 (`000A` §5.1).

## 3.7 Operaciones y bitácora
Operaciones del flujo principal:

| Operación | Confirma / anula / descarta | Bitácora | `client_operation_id` |
| --- | --- | --- | --- |
| Login y logout | No | Plataforma, según `000A` §6.3.2 | No |
| Cambio de propia contraseña | No | Plataforma | No |
| Activar sucursal de sesión | No | No | No |
| Editar empresa, sucursales, series, módulos | No | Empresa, alta o cambio | No |
| Alta, bloqueo, desbloqueo y roles de cuenta | No | Empresa y plataforma, según `000A` §6.3 | No |
| Restablecer contraseña | No | Plataforma | No |
| Emisión de folio, dentro de la transacción del módulo | La hace el módulo | La hace el módulo | La exige el módulo |
| Descarte de un borrador nunca confirmado | Descarta | Empresa | Sí (`000B` §4.5) |
| CLI: bootstrap, alta de empresa, corrección de RFC, suspensión, reactivación, rescate | No | Plataforma | No |

Eventos mínimos: `000A` §6.3.1 y §6.3.2. Toda confirmación, anulación, contra-movimiento, descarte, importación o sincronización de un módulo usa el `client_operation_id` del núcleo (`000A` §5 punto 11).

```
AuditService.record(tx, context, { action, entity, entityId, reason?, metadata?, branchId? })
PlatformAuditService.record({ action, tenantId?, login?, reason?, metadata? })
```

`AuditService.record` corre dentro de la `tx` de empresa. `PlatformAuditService.record` inserta solo por la función `SECURITY DEFINER` de `000B` §4.2. El reintento idempotente legítimo se registra en `pino`, no en bitácora (`000B` §4.5 y §4.6).

## 3.8 Pantallas
Forma compartida: `000B` §3.1. Textos en español. Shell Mantine 9 con CSP de `000B` §4.9 y `setNonce`. Rutas de pantalla bajo `/t/{tenantId}/...`, salvo `/login`.

| Pantalla | Ruta | Quién entra | Acciones |
| --- | --- | --- | --- |
| Login | `/login` | Anónimo | RFC, usuario, contraseña, CSRF oculto |
| Cambio de contraseña | `/t/{tenantId}/password` | Sesión; obligatorio si hay temporal pendiente | Contraseña actual, nueva y confirmación |
| Inicio del shell | `/t/{tenantId}` | `core.session.use` | Ver empresa, sucursal activa, módulos activos |
| Empresa | `/t/{tenantId}/company` | `core.company.configure` | Editar razón social, nombre comercial y domicilio. RFC solo lectura |
| Sucursales | `/t/{tenantId}/branches` | `core.branches.manage` | Lista, ficha, alta, edición, asignación a cuentas |
| Cuentas | `/t/{tenantId}/users` | `core.users.manage` | Lista, ficha, alta, bloqueo, desbloqueo. Restablecer exige `core.users.reset_password` |
| Roles | `/t/{tenantId}/roles` | `core.roles.manage` | Lista, ficha, permisos |
| Módulos | `/t/{tenantId}/modules` | `core.modules.manage` | Activar o desactivar módulos declarados |
| Series de folios | `/t/{tenantId}/folio-series` | `core.folios.manage` | Lista, ficha, alta, edición |
| Bitácora | `/t/{tenantId}/audit` | `core.audit.read` | Consulta con filtros. Sin edición |

La barra muestra la empresa de la sesión y la sucursal activa. No hay selector de empresa. Un error visible muestra mensaje en español y el código de rastreo (`000A` §5 punto 9).

## 3.9 Importación
El núcleo no importa archivos de catálogo. El motor `.xlsx` es contrato del núcleo y se construye en el Hito 2, cuando Terceros y Catálogo lo usan (`000A` §4 y §5 punto 7, `000B` §2 y §5).

Contrato que el Hito 2 debe respetar, sin reescribir topes ni lectura Excel:
- Formato oficial `.xlsx`. Un `.xls` se rechaza (`000A` §5 punto 7).
- Topes, inspección ZIP, worker y todo o nada: `000B` §5.
- Cantidad, costo, valor unitario e importe: `000A` §5.1 punto 8 y `000B` §5.
- Idempotencia y `prepare` fuera de transacción SQL: `000B` §4.1 paso 8 y §4.5.
- El worker se prueba después de `next build` (`000B` §5 y §7). El spike de worker + Excel ya pasó (`spikes/hito1-stack/RESULTS.md`).

Firma del reporte por fila, para el Hito 2:

```
ImportRowError { row: number, column?: string, code: string, message: string }
ImportReport {
  fileName: string
  sha256: string
  rowCount: number
  errors: ImportRowError[]
}
```

Si `errors` no está vacío, no se inserta ninguna fila (`000A` §5 punto 7). El Hito 1 no expone ruta de importación.

## 3.10 Servicio público
Tipos:

```
DecimalText = string          // texto decimal aceptado; nunca number
WrittenScale = 0 | 1 | 2 | 3 | 4 | 5 | 6
MoneyValue { amount: DecimalText, writtenScale: WrittenScale }
TenantContext {
  requestId: string
  userId: string
  tenantId: string
  branchId?: string
  permission: string
}
Tx                            // transacción Drizzle ya abierta, con contexto RLS
```

Firmas que otro módulo puede llamar:

```
AuthContextService.resolveSession(request) → { userId, tenantId } | rechazo
runInTenantTx(context, permission, fn: (tx, context) => T) → T
runIdempotentTenantTx(context, permission, {
  clientOperationId,
  payload,
  prepare?: () => Promise<Prepared>,
  execute: (tx, context, prepared?) => Promise<Result>
}) → Result
PermissionService.require(tx, context, permission) → void | rechazo
ModuleRegistryService.isActive(tx, context, moduleKey) → boolean
FolioService.issue(tx, context, { documentType }) → { folio: string }
MoneyService.acceptCaptured(text) → MoneyValue
MoneyService.multiplyCaptured(quantity, unitValue) → MoneyValue
MoneyService.compute(amount, writtenScale = 6) → MoneyValue
MoneyService.add(a, b) → MoneyValue
MoneyService.subtract(a, b) → MoneyValue
MoneyService.divide(a, b) → MoneyValue
MoneyService.compare(a, b) → -1 | 0 | 1
MoneyService.roundTotalMxn(lineAmounts: MoneyValue[]) → DecimalText  // escala 2
MoneyService.absorbResidual({ remainingQty, remainingValue, outboundQty }) → MoneyValue
AuditService.record(...)
PlatformAuditService.record(...)
LoggerService.forRequest(requestId) → logger
```

`permission` es obligatorio en `runInTenantTx` y `runIdempotentTenantTx`. Omitirlo es error de compilación (`000B` §4.1 paso 9). `prepare` corre fuera de toda transacción SQL (`000B` §4.1 paso 8).

Importación y storage se exponen a partir del Hito 2. El núcleo no expone tablas internas a otros módulos (`000A` §5 punto 8).

## 3.11 Servicios que consume
PostgreSQL 18, Valkey 8, Caddy 2, `decimal.js` 10, Zod 4, `argon2` 0.45, `pino` 10, Mantine 9, `get-nonce` 1.0, Next.js 16 (`000B` §2). El cliente PostgreSQL usa `prepare: false` (`000B` §4.2). PgBouncer no es requisito local (`000E`). El núcleo no consume servicios públicos de Terceros, Catálogo, Almacén ni de los módulos posteriores.

## 3.12 Reglas de negocio
Cada regla cita el contrato. Aquí solo se cierra el caso normal y el rechazo.

1. **Identidad.** Login pide RFC, usuario y contraseña. El servidor normaliza RFC y login antes de retener intentos o buscar (`000A` §5 punto 1). Caso normal: entra a la empresa de esa cuenta. Rechazo: mensaje genérico; no revela si la empresa o el usuario existen (`000B` §4.8).
2. **RFC.** Único en la plataforma después de normalizar. Tras el alta, el administrador no lo cambia. Una corrección es CLI (`000A` §5 punto 1). Rechazo de `PATCH` de empresa si intenta enviar un RFC distinto.
3. **Cuentas.** El alta crea una cuenta nueva de esa empresa y muestra la temporal una sola vez. Login duplicado en la misma empresa: rechazo. Temporal caducada: no inicia sesión (`000A` §5 punto 14).
4. **Compuerta de temporal.** Con cambio pendiente, el servidor solo permite cambiar la propia contraseña o cerrar sesión (`000A` §5 punto 14, `000B` §4.1 paso 10).
5. **Cambio propio.** Exige contraseña actual, nueva y confirmación (`000A` §5 punto 14). Sin la actual: rechazo.
6. **Empresa suspendida.** El login no crea sesión. Una sesión residual no opera: el paso 10 de `000B` §4.1 rechaza. El mensaje de login no revela si la empresa existe.
7. **Contexto.** La ruta declara la empresa. Si falta, `400`. Si no coincide con la sesión, `403`. Si la operación lleva folio o sucursal y falta `X-Branch-Id`, `400` (`000A` §5 punto 1, `000B` §4.1 paso 6).
8. **Sucursal.** Solo se activa una sucursal asignada, de esa empresa y `activa`. Si no: rechazo.
9. **Último administrador.** No puede dejarse a la empresa sin un `company_admin` activo con `core.users.manage` y `core.roles.manage` (`000A` §5 punto 2). Rechazo con motivo claro.
10. **Folio.** Formato de §3.5. Dos confirmaciones simultáneas de la misma serie no obtienen el mismo folio. Serie inactiva o inexistente: rechazo; no se inventa un folio.
11. **Idempotencia.** Solo `runIdempotentTenantTx` (`000A` §5 punto 11, `000B` §4.5). Reintento con el mismo contenido: resultado original. En curso: `409` `idempotency_in_progress` con `Retry-After: 1`. Contenido distinto u otro usuario: `409` `idempotency_conflict`, sin `Retry-After`, y bitácora.
12. **Dinero.** Solo `MoneyService` (`000A` §5.1). Captura negativa: rechazo. División entre cero: rechazo. `absorbResidual` rechaza una salida mayor que la existencia restante.
13. **No borrado.** Caso normal: cuentas, sucursales, series y roles se inactivan o bloquean. Rechazo: un `DELETE` de bitácora, de cuenta, de sucursal, de serie, de rol o de documento confirmado o descartado (`000A` §5 punto 6, `000B` §4.3).
14. **Módulos.** Un módulo inactivo no opera documentos. El núcleo permanece activo. Activar un módulo no construido en v1 se rechaza.
15. **Mutaciones.** Caso normal: toda mutación de empresa vive en `/api/t/{tenantId}/...` (`000B` §2). Rechazo: Server Action, o mutación de empresa fuera de ese prefijo.

## 3.13 Seguridad y datos sensibles
Datos personales y de operación: RFC, razón social, domicilio, login, nombre visible, hash de contraseña, sesiones, bitácora e IP de origen del login. El hash no vive en `users` (`000B` §4.2). Secretos, cookies, tokens, contraseñas y hashes no se escriben en logs (`000B` §4.6).

Cada petición de empresa declara la empresa en la ruta (`000A` §5 punto 1). El aislamiento, la sesión, CSRF, RLS, cabeceras y archivos siguen `000B` §4. El matcher de `proxy.ts` y `X-Real-IP` están en `000B` §4.1 y §4.8. El núcleo del Hito 1 no guarda archivos. Cuando existan, rige `000B` §4.10.

Permiso por acción: §3.3 y §4.17. Detalle de autenticación, CSRF y roles SQL: §4.5 a §4.9.

## 3.14 Pruebas de aceptación
Además de `000C` §4, cuando exista código:

**Flujo principal**
1. CLI de bootstrap crea la primera empresa, sucursal, series semilla del núcleo si aplican, roles semilla y el primer administrador con temporal de un solo uso.
2. GET `/login` entrega cookie CSRF `httpOnly` y token no vacío en el campo oculto, también en el primer GET sin cookie previa.
3. Login válido con RFC, usuario y contraseña crea sesión y obliga a cambiar la temporal.
4. Tras el cambio, el administrador edita la empresa, crea una sucursal, asigna la sucursal, da de alta una cuenta y consulta bitácora.
5. Logout invalida la sesión en el servidor.

**Aislamiento y permiso** (`000D` §3.14, `000B` §4.7)
- Usuario sin permiso: bloqueado.
- Usuario de otra empresa: bloqueado. Corre contra PostgreSQL real, con RLS activo y rol de aplicación que no es dueño de las tablas.
- Pestaña cuya ruta declara una empresa distinta de la sesión: no opera.
- Usuario de la misma empresa en sucursal no asignada: bloqueado.
- `FORCE ROW LEVEL SECURITY` impide leer filas de otra empresa aunque la consulta omita `tenant_id`.
- Al arrancar la suite: el rol de aplicación no es `superuser`, no tiene `BYPASSRLS` y no es dueño de las tablas. `relforcerowsecurity = true` en las tablas de `000B` §4.2.

**Autenticación** (`000B` §7)
- Login fallido y cálculo dummy cuando la empresa o el usuario no existen.
- Retención por origen, RFC e identificador. El origen sale solo de `X-Real-IP`.
- CSRF ausente: rechazo. CSRF anónimo emitido por `proxy.ts`. GET `/login` sin escritura en Valkey.
- Empresa suspendida: el login no crea sesión. RFC `abc...` y `ABC...` son la misma empresa.
- Contraseña temporal vencida: rechazada. Usuario con temporal que llama `/api/t/{tenantId}/...` sin pasar por el cambio: bloqueado.
- Cambio de propia contraseña sin la contraseña actual: rechazado.
- `SELECT` del rol de aplicación sobre `user_credentials`: rechazado por privilegio. `users` no tiene columna de hash.
- `PUBLIC` no ejecuta las funciones `SECURITY DEFINER` de login ni de credenciales.
- Con contexto de Empresa A, alta o restablecimiento rechazan un `user_id` de Empresa B. `auth_get_own_credential_hash()` y el cambio propio no leen ni escriben otra cuenta. Sin `app.tenant_id` o sin `app.user_id`, fallan cerrado.
- El rol de aplicación no puede `UPDATE`, `DELETE` ni `TRUNCATE` sobre `audit_logs` ni `platform_audit_logs`, y no puede `SELECT` sobre `platform_audit_logs`.

**Folios, idempotencia y dinero**
- Dos emisiones simultáneas de la misma serie: folios distintos, formato `PREFIJO-000001`. El folio se bloquea al final (`000A` §5 punto 5).
- Reintento o doble envío con el mismo `client_operation_id` y el mismo contenido: no hay segundo efecto ni segundo folio.
- Segundo envío mientras la primera operación sigue en curso: `409` con `code` `idempotency_in_progress` y `Retry-After: 1`, sin error interno.
- Mismo `client_operation_id` con contenido distinto: `409` con `code` `idempotency_conflict`, sin `Retry-After`.
- Mismo `client_operation_id` usado por otro usuario de la misma empresa: `409` con `code` `idempotency_conflict`, sin devolver el resultado ajeno.
- Un intento vencido no cierra la llave después de que otro intento la retomó.
- `"0"` × `"0"` aceptado. `"10.50"` × `"2.0"` produce importe con escala 6. Cumple `000A` §5.1. Un `number` de JavaScript no entra al cálculo.

**Shell**
- Login, modal, menú, tooltip y selector abren bajo el CSP de `000B` §4.9, con 0 violaciones, como en `spikes/hito1-stack/RESULTS.md`.

**CLI**
- Suspender la empresa: el paso 10 rechaza. Reactivar: el login vuelve a crear sesión.
- Rescate de administrador: temporal nueva, sesiones invalidadas, bitácora de plataforma.

**Fuera de las pruebas del Hito 1:** importación `.xlsx`, Zip Bomb, worker de producción, almacén, offline y descarga S3. Esas pruebas entran cuando se construya cada flujo (`000D` §3.14, `000B` §7).

## 3.15 Fuera de este SPEC
2FA, SSO, recuperación por correo, registro público, panel web de plataforma, selector de empresa, importación en el Hito 1, storage S3, PgBouncer local, offline / PWA, CFDI, multi-moneda, almacenes, costeo, y las decisiones de `000A` §12.

## 3.16 Preguntas abiertas
Ninguna. No hay pregunta de negocio abierta. Node 24 y Docker ya no faltan. La política de costeo sigue abierta en `000A` §12 y no se cierra aquí (`000D` §4).

## 4. Secciones adicionales del núcleo
Cierran `000D` §4. Citan `000A` y `000B`; no copian RLS, CSRF ni Anexo 20.

### 4.1 Empresas, sucursales y contexto declarado
Campos mínimos de empresa (`000A` §7): RFC y razón social obligatorios. Nombre comercial y domicilio opcionales. RFC de persona moral: 12 caracteres. RFC de persona física: 13. Tras normalizar: `^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$`.

El bootstrap y el CLI de alta crean la empresa `activa`, `tenant_settings` con los valores de §4.12, los cinco roles semilla y una sucursal `MATRIZ` asignada al primer administrador.

Cada petición de datos declara la empresa en `/t/{tenantId}/...` o `/api/t/{tenantId}/...`. La sucursal, cuando aplique, viaja en `X-Branch-Id` (`000B` §4.1 paso 6). El shell guarda la sucursal activa en la sesión de Valkey; cada petición que opera folio o sucursal la reenvía en esa cabecera. El servidor comprueba asignación y pertenencia dentro de `runInTenantTx`.

### 4.2 Roles, permisos y bloqueos
Ver §3.3. Un rol `inactivo` no otorga permisos. Una cuenta puede tener varios roles de su empresa; el permiso efectivo es la unión. El bloqueo de cuenta o de empresa anula esa unión.

### 4.3 Cuentas por empresa y ciclo de contraseña
Sigue `000A` §5 punto 14 y `000B` §4.2, §4.4 y §4.8.

- Login único dentro de la empresa, guardado ya normalizado.
- Alta: el sistema genera una temporal de al menos 12 caracteres, la muestra una sola vez y marca `must_change_password`. Caduca a las 72 horas si nadie la usa.
- Restablecimiento: temporal nueva, sesiones de esa cuenta invalidadas, cambio obligatorio.
- Cambio propio: contraseña actual, nueva y confirmación. Conserva y rota solo la sesión desde la que se hizo el cambio (`000B` §4.4).
- Política: mínimo 12 caracteres (`000B` §4.8). Este SPEC no la debilita.
- Quien entregó la temporal no puede volver a verla.

### 4.4 RFC inmutable para el administrador
`GET` y `PATCH` de `/api/t/{tenantId}/company` devuelven el RFC y no lo aceptan como campo editable. Un cuerpo con `rfc` distinto se rechaza. La corrección es solo `cli:platform tenant correct-rfc` (§4.8).

### 4.5 Autenticación y sesión
Sigue `000B` §4.4 y §4.8.

- Cookie de sesión: `__Host-erp_session`, `httpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, sin `Domain`.
- Cookie de CSRF anónimo de login: `__Host-erp_login_csrf`, con los mismos atributos.
- Queda prohibido quitar `__Host-` o `Secure` (`000B` §4.4, `000E`).
- La sesión vive en Valkey: usuario, empresa, sucursal activa si ya se eligió, token CSRF de sesión, `created_at` y `last_seen_at`.
- Duración: 12 horas por inactividad y tope absoluto de 24 horas (`000B` §4.4).
- Índice `user_sessions:{userId}`. Bloqueo, restablecimiento, cambio propio, suspensión de empresa y rescate recorren ese set, sin `SCAN`.
- Login: RFC + usuario + contraseña. Camino de `000B` §4.1 pasos 1 a 3 y §4.8. No usa los pasos 6 a 15.
- La función de login de §4.6 devuelve `tenant_status`. Si es `suspendida`, no se crea sesión.

### 4.6 Camino de login y credenciales
Sigue `000B` §4.2. Hash Argon2id en `user_credentials`. El rol de aplicación no tiene privilegio sobre esa tabla.

Funciones `SECURITY DEFINER`, dueño el rol de migración, `search_path` fijo, `REVOKE ALL ... FROM PUBLIC`, `GRANT EXECUTE` al rol de aplicación:

| Función | Uso |
| --- | --- |
| `auth_login_lookup(p_rfc, p_login)` | Login. Recibe RFC y login ya normalizados. Devuelve `id`, `tenant_id`, `password_hash`, `status` de la cuenta, `tenant_status`, `must_change_password` y si la temporal caducó |
| `auth_get_own_credential_hash()` | Cambio propio. Sin parámetros. Lee solo el contexto de la transacción |
| `auth_insert_credential(p_user_id, p_password_hash, p_temporary_expires_at)` | Alta |
| `auth_reset_credential(p_user_id, p_password_hash, p_temporary_expires_at)` | Restablecimiento de administrador o rescate CLI |
| `auth_change_own_password(p_password_hash)` | Cambio propio. Sin `user_id` ni `tenant_id` |
| `platform_audit_insert(p_action, p_tenant_id, p_login, p_reason, p_metadata)` | Único `INSERT` de aplicación sobre `platform_audit_logs`. `p_tenant_id`, `p_login`, `p_reason` y `p_metadata` pueden ser nulos |

Alta y restablecimiento exigen que el `user_id` destino pertenezca a `app.tenant_id`. El cambio propio escribe solo la fila de `app.tenant_id` y `app.user_id`. Sin esos valores, fallan cerrado. Argon2id verifica en Node.js. Si el RFC o el login no existen, se ejecuta el cálculo dummy (`000B` §4.8).

### 4.7 CSRF de login y de sesión
Sigue `000B` §4.8.

- GET `/login`: `proxy.ts` emite o reutiliza el CSRF anónimo firmado, cookie `__Host-erp_login_csrf`, y reenvía el token vigente en `x-login-csrf-token`. El Server Component lee únicamente esa cabecera y la pone en el campo oculto `csrf`. Ese GET no escribe Valkey.
- POST `/api/login`: exige `Origin` igual al origen de la aplicación, la cookie de pre-sesión y el mismo token. La pantalla lee el campo oculto `csrf` del formulario y lo envía en el JSON de §4.17.
- Mutación autenticada: cookie de sesión, `Origin` válido y cabecera `X-CSRF-Token` igual al token ligado a la sesión en Valkey. El token viaja fuera de la cookie de sesión.
- GET, HEAD y OPTIONS no cambian estado.
- Al crear la sesión, el CSRF anónimo queda inválido y se emite el CSRF de sesión. La respuesta de login incluye `csrfToken` para que el shell lo envíe en `X-CSRF-Token`.

### 4.8 Bootstrap y CLI de plataforma
Sin registro público. Sin panel web de superadministrador. Corren en el servidor, con el rol de migración. El CLI de plataforma accede a Valkey (`000B` §4.2).

```
pnpm cli:bootstrap --rfc --legal-name --admin-login --admin-name [--trade-name] [--address] [--branch-code MATRIZ] [--branch-name Matriz]
pnpm cli:platform tenant create --rfc --legal-name --admin-login --admin-name [--trade-name] [--address]
pnpm cli:platform tenant correct-rfc --rfc-actual --rfc-nuevo --reason
pnpm cli:platform tenant suspend --rfc --reason
pnpm cli:platform tenant reactivate --rfc --reason
pnpm cli:platform admin rescue --rfc --login --reason
```

- Bootstrap solo corre si no existe ninguna empresa. Si ya hay una, termina sin crear otra.
- El alta posterior de empresas es `tenant create`.
- Toda alta muestra la temporal del administrador una sola vez en la salida del CLI.
- `suspend` marca la empresa `suspendida`, lista sus cuentas y borra `user_sessions:{userId}` de cada una.
- `reactivate` marca la empresa `activa`. No restaura sesiones viejas.
- `admin rescue` solo aplica a una cuenta con rol `company_admin` de esa empresa. Restablece la temporal, invalida sus sesiones y deja bitácora de plataforma. No revela la contraseña anterior. Si el login no es administrador de esa empresa, el comando se rechaza.
- Cada comando escribe el evento correspondiente de `000A` §6.3.2.

### 4.9 Roles de PostgreSQL y RLS
Sigue `000B` §4.2. Este SPEC nombra los roles y no copia el texto de las políticas.

| Rol | Nombre | Uso |
| --- | --- | --- |
| Migración | `erp_migrator` | Dueño de tablas, `BYPASSRLS`. Migraciones, bootstrap y CLI |
| Aplicación | `erp_app` | Proceso web. Sin dueño, sin `superuser`, sin `BYPASSRLS` |
| Trabajos | `erp_jobs` | Limpieza de `000B` §4.5 y §4.10. Fuera del proceso web |

Cada tabla nueva cierra en SQL propio `ENABLE` y `FORCE ROW LEVEL SECURITY`, políticas, `GRANT`/`REVOKE` y, si aplica, el trigger `BEFORE UPDATE`. Drizzle Kit no sustituye esa migración. En v1 el núcleo no crea vistas de datos de empresa. Si hiciera falta una, lleva `security_invoker = true`.

`permissions` no lleva `tenant_id`. Su política permite `SELECT` al rol de aplicación; no abre `users` ni `tenants`. `platform_audit_logs` no concede privilegio de tabla a `erp_app`; el `INSERT` entra solo por `platform_audit_insert`. El CLI lee esa bitácora con `erp_migrator`.

Privilegios que el SQL del núcleo debe dejar aplicados:
- `erp_app`: `INSERT` y `SELECT` sobre `audit_logs`; sin `UPDATE`, `DELETE` ni `TRUNCATE`.
- `erp_app`: ningún privilegio de tabla sobre `platform_audit_logs` ni sobre `user_credentials`.
- `erp_app`: `SELECT` sobre `permissions`; sin `INSERT`, `UPDATE`, `DELETE` ni `TRUNCATE`.
- `erp_app`: sin `DELETE` sobre `idempotency_keys`.
- `PUBLIC`: sin `EXECUTE` sobre las funciones de §4.6.

La aserción de `000B` §4.2 y §4.7 corre al arrancar la suite.

### 4.10 Firmas de transacción
`runInTenantTx` y `runIdempotentTenantTx` son el único camino de lectura o escritura de empresa (`000B` §4.1). Dentro de la transacción se fija primero `app.user_id` y después `app.tenant_id`; si aplica, `app.branch_id`. El tercer argumento de `set_config` es `true`. Prohibido fijar `tenant_id` fuera de la transacción.

`GET /api/health` no recorre ese flujo (`000B` §4.1).

### 4.11 CSP
Toda respuesta de la aplicación aplica `000B` §4.9. Mantine recibe el nonce con `getStyleNonce`. El provider llama `setNonce` de `get-nonce`. Queda prohibido `cacheComponents` / PPR mientras el CSP use nonce (`000B` §2). El spike del 22 de diciembre de 2026 ya abrió login, modal, menú, tooltip y selector (`spikes/hito1-stack/RESULTS.md`).

### 4.12 Moneda, definiciones generales y descartado
`tenant_settings` guarda:
- `currency_code = MXN`
- `exchange_rate = 1.000000`
- `locale = es-MX`
- `timezone = America/Mexico_City`
- `costing_policy` nulo hasta que el dueño decida `000A` §12

Definiciones generales del módulo maestro (`000A` §3.1): empresas y sucursales; usuarios, roles, permisos y bloqueos; módulos activos; series de folios; moneda base; política de costeo cuando exista. Ningún módulo redefine esas piezas.

`module_key` declarados en v1: `core`, `partners`, `catalog`, `inventory`, `field_service`, `repairs`, `manufacturing`. `core` nace `activo` y no se desactiva. Los demás nacen `inactivo` hasta que Administración los active, y solo pueden activarse si su SPEC ya está aprobado y el código de ese hito existe. El Hito 1 deja activos solo `core`.

Estado `descartado`: §3.4.

### 4.13 Firmas de dinero, folios, idempotencia y request_id
Dinero: §3.10. Semántica, sin reescribir `000A` §5.1:
- `acceptCaptured` acepta texto decimal con máximo 6 decimales y conserva la escala escrita.
- `multiplyCaptured` calcula el importe de partida, guarda escala 6 y aplica el rango del Anexo 20 solo cuando `000A` §5.1 lo exige.
- `compute` produce un valor calculado con escala 6.
- `add` y `subtract` siguen la escala de `000A` §5.1 punto 12.
- `divide` rechaza el cero y devuelve escala 6.
- `roundTotalMxn` redondea una sola vez, a 2 decimales, la suma de los importes guardados.
- `absorbResidual` aplica `000A` §5.1 punto 14.
- Captura negativa: rechazo.

Folios:

```
FolioService.issue(tx, context, { documentType }) → { folio }
```

Usa la serie `activa` de esa empresa, la sucursal de `X-Branch-Id` y ese `document_type`. Formato: §3.5 y §4.18.

Idempotencia: `000A` §5 punto 11 y `000B` §4.2 y §4.5. `client_operation_id` es UUID generado por el cliente. `payload_hash` es SHA-256 de la serialización canónica. Lease: 30 segundos en mutaciones cortas y 5 minutos en importación y sincronización, cuando existan. Si sigue `in_progress`, `409` con `code` `idempotency_in_progress` y `Retry-After: 1`. Si el contenido es distinto o el identificador es de otro usuario, `409` con `code` `idempotency_conflict` y sin `Retry-After`. `release` abre una transacción corta nueva. Un módulo no arma el ciclo a mano.

`request_id`: UUID generado en `proxy.ts`. No se acepta el del cliente. Viaja en logs, en la cabecera de respuesta `X-Request-Id` y en el error estándar. Es el código de rastreo (`000A` §5 punto 9, `000B` §4.6).

### 4.14 Motor de importación
Contrato citado en §3.9. Construcción en el Hito 2. El Hito 1 no agrega `read-excel-file` ni `yauzl` al ERP.

### 4.15 Contenido de las definiciones generales
Pantallas de §3.8 y rutas de §4.17. El administrador consulta y edita solo su empresa. Plataforma no usa esas pantallas.

### 4.16 Esquema físico mínimo
UUIDv7 en `id`. `created_at` / `updated_at`: `timestamptz NOT NULL`. `created_by` / `updated_by`: `uuid`. Toda tabla de empresa lleva `tenant_id uuid NOT NULL`. RLS: `000B` §4.2.

#### `tenants`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `rfc` | `text` | NOT NULL |
| `legal_name` | `text` | NOT NULL |
| `trade_name` | `text` | NULL |
| `address` | `text` | NULL |
| `status` | `text` | NOT NULL. `activa` \| `suspendida` |
| `created_by` | `uuid` | NULL en el bootstrap |
| `created_at` | `timestamptz` | NOT NULL |
| `updated_at` | `timestamptz` | NOT NULL |
| `updated_by` | `uuid` | NULL |

- UNIQUE `tenants_rfc_uidx` (`rfc`)
- CHECK `rfc = upper(btrim(rfc))`
- CHECK de longitud 12 o 13 y del patrón de §4.1
- CHECK `status IN ('activa', 'suspendida')`

#### `branches`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `code` | `text` | NOT NULL |
| `name` | `text` | NOT NULL |
| `status` | `text` | NOT NULL. `activa` \| `inactiva` |
| `created_by` | `uuid` | NOT NULL |
| `created_at` | `timestamptz` | NOT NULL |
| `updated_by` | `uuid` | NOT NULL |
| `updated_at` | `timestamptz` | NOT NULL |

- UNIQUE `branches_tenant_code_uidx` (`tenant_id`, `code`)
- INDEX `branches_tenant_idx` (`tenant_id`)
- CHECK `code = upper(btrim(code))` y `code ~ '^[A-Z0-9]+$'`
- CHECK `status IN ('activa', 'inactiva')`

#### `users`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `login` | `text` | NOT NULL |
| `display_name` | `text` | NOT NULL |
| `status` | `text` | NOT NULL. `activo` \| `bloqueado` |
| `must_change_password` | `boolean` | NOT NULL |
| `created_by` | `uuid` | NULL en el bootstrap |
| `created_at` | `timestamptz` | NOT NULL |
| `updated_by` | `uuid` | NULL en el bootstrap |
| `updated_at` | `timestamptz` | NOT NULL |

- UNIQUE `users_tenant_login_uidx` (`tenant_id`, `login`)
- INDEX `users_tenant_idx` (`tenant_id`)
- CHECK `login = lower(btrim(login))`
- CHECK `status IN ('activo', 'bloqueado')`
- Sin columna de hash

#### `user_credentials`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `user_id` | `uuid` | PK, FK `users(id)` |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `password_hash` | `text` | NOT NULL |
| `temporary_expires_at` | `timestamptz` | NULL |
| `created_by` | `uuid` | NULL en el bootstrap |
| `created_at` | `timestamptz` | NOT NULL |
| `updated_by` | `uuid` | NULL en el bootstrap |
| `updated_at` | `timestamptz` | NOT NULL |

- UNIQUE `user_credentials_tenant_user_uidx` (`tenant_id`, `user_id`)
- INDEX `user_credentials_tenant_idx` (`tenant_id`)
- `erp_app` sin privilegios de tabla

#### `roles`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `code` | `text` | NOT NULL |
| `name` | `text` | NOT NULL |
| `is_seed` | `boolean` | NOT NULL |
| `status` | `text` | NOT NULL. `activo` \| `inactivo` |
| `created_by` | `uuid` | NULL en el bootstrap |
| `created_at` | `timestamptz` | NOT NULL |
| `updated_by` | `uuid` | NULL en el bootstrap |
| `updated_at` | `timestamptz` | NOT NULL |

- UNIQUE `roles_tenant_code_uidx` (`tenant_id`, `code`)
- INDEX `roles_tenant_idx` (`tenant_id`)
- CHECK `status IN ('activo', 'inactivo')`

#### `permissions`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `code` | `text` | PK |
| `description` | `text` | NOT NULL |

Catálogo global, sin `tenant_id`. Semilla: los permisos de §3.3. Un módulo posterior inserta los suyos en su migración. RLS: §4.9. `erp_app` solo `SELECT`.

#### `role_permissions`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `role_id` | `uuid` | NOT NULL, FK `roles(id)` |
| `permission_code` | `text` | NOT NULL, FK `permissions(code)` |
| `created_by` | `uuid` | NULL en el bootstrap |
| `created_at` | `timestamptz` | NOT NULL |

- PK (`role_id`, `permission_code`)
- INDEX `role_permissions_tenant_idx` (`tenant_id`)

#### `user_roles`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `user_id` | `uuid` | NOT NULL, FK `users(id)` |
| `role_id` | `uuid` | NOT NULL, FK `roles(id)` |
| `created_by` | `uuid` | NULL en el bootstrap |
| `created_at` | `timestamptz` | NOT NULL |

- PK (`user_id`, `role_id`)
- INDEX `user_roles_tenant_idx` (`tenant_id`)
- INDEX `user_roles_tenant_user_idx` (`tenant_id`, `user_id`)

#### `user_branches`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `user_id` | `uuid` | NOT NULL, FK `users(id)` |
| `branch_id` | `uuid` | NOT NULL, FK `branches(id)` |
| `created_by` | `uuid` | NULL en el bootstrap |
| `created_at` | `timestamptz` | NOT NULL |

- PK (`user_id`, `branch_id`)
- INDEX `user_branches_tenant_idx` (`tenant_id`)
- INDEX `user_branches_tenant_user_idx` (`tenant_id`, `user_id`)

#### `tenant_modules`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `module_key` | `text` | NOT NULL |
| `status` | `text` | NOT NULL. `activo` \| `inactivo` |
| `created_by` | `uuid` | NULL en el bootstrap |
| `created_at` | `timestamptz` | NOT NULL |
| `updated_by` | `uuid` | NULL en el bootstrap |
| `updated_at` | `timestamptz` | NOT NULL |

- PK (`tenant_id`, `module_key`)
- CHECK `module_key` en el conjunto de §4.12
- CHECK `status IN ('activo', 'inactivo')`

#### `tenant_settings`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `tenant_id` | `uuid` | PK, FK `tenants(id)` |
| `currency_code` | `text` | NOT NULL |
| `exchange_rate` | `numeric(18,6)` | NOT NULL |
| `locale` | `text` | NOT NULL |
| `timezone` | `text` | NOT NULL |
| `costing_policy` | `text` | NULL |
| `created_by` | `uuid` | NULL en el bootstrap |
| `created_at` | `timestamptz` | NOT NULL |
| `updated_by` | `uuid` | NULL |
| `updated_at` | `timestamptz` | NOT NULL |

- CHECK `currency_code = 'MXN'`
- CHECK `exchange_rate = 1.000000`
- CHECK `locale = 'es-MX'`
- CHECK `timezone = 'America/Mexico_City'`

#### `folio_series`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `branch_id` | `uuid` | NOT NULL, FK `branches(id)` |
| `document_type` | `text` | NOT NULL |
| `prefix` | `text` | NOT NULL |
| `pad_length` | `integer` | NOT NULL |
| `next_number` | `bigint` | NOT NULL |
| `status` | `text` | NOT NULL. `activa` \| `inactiva` |
| `created_by` | `uuid` | NOT NULL |
| `created_at` | `timestamptz` | NOT NULL |
| `updated_by` | `uuid` | NOT NULL |
| `updated_at` | `timestamptz` | NOT NULL |

- UNIQUE parcial `folio_series_active_uidx` (`tenant_id`, `branch_id`, `document_type`) WHERE `status = 'activa'`
- INDEX `folio_series_tenant_branch_idx` (`tenant_id`, `branch_id`)
- CHECK `prefix = upper(btrim(prefix))` y `prefix ~ '^[A-Z0-9]+$'`
- CHECK `pad_length >= 1` y `pad_length <= 12`
- CHECK `next_number >= 1`
- CHECK `document_type ~ '^[a-z][a-z0-9_]*$'`
- CHECK `status IN ('activa', 'inactiva')`

#### `audit_logs`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `actor_user_id` | `uuid` | NOT NULL, FK `users(id)` |
| `branch_id` | `uuid` | NULL, FK `branches(id)` |
| `action` | `text` | NOT NULL |
| `entity` | `text` | NOT NULL |
| `entity_id` | `uuid` | NULL |
| `reason` | `text` | NULL |
| `metadata` | `jsonb` | NULL |
| `created_at` | `timestamptz` | NOT NULL |

- INDEX `audit_logs_tenant_created_idx` (`tenant_id`, `created_at`)
- INDEX `audit_logs_tenant_entity_idx` (`tenant_id`, `entity`, `entity_id`)
- Sin columnas de modificación

#### `platform_audit_logs`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `action` | `text` | NOT NULL |
| `tenant_id` | `uuid` | NULL |
| `login` | `text` | NULL |
| `reason` | `text` | NULL |
| `metadata` | `jsonb` | NULL |
| `created_at` | `timestamptz` | NOT NULL |

- INDEX `platform_audit_logs_created_idx` (`created_at`)
- INDEX `platform_audit_logs_tenant_created_idx` (`tenant_id`, `created_at`)
- Sin columnas de modificación
- `erp_app` inserta solo por `platform_audit_insert`

#### `idempotency_keys`
| Columna | Tipo | Nulabilidad |
| --- | --- | --- |
| `tenant_id` | `uuid` | NOT NULL, FK `tenants(id)` |
| `user_id` | `uuid` | NOT NULL, FK `users(id)` |
| `client_operation_id` | `uuid` | NOT NULL |
| `payload_hash` | `text` | NOT NULL |
| `status` | `text` | NOT NULL. `in_progress` \| `completed` |
| `attempt_id` | `uuid` | NOT NULL |
| `lease_until` | `timestamptz` | NOT NULL |
| `response` | `jsonb` | NULL |
| `created_at` | `timestamptz` | NOT NULL |
| `completed_at` | `timestamptz` | NULL |

- UNIQUE `idempotency_keys_tenant_op_uidx` (`tenant_id`, `client_operation_id`)
- PK (`tenant_id`, `client_operation_id`)
- INDEX `idempotency_keys_lease_idx` (`status`, `lease_until`)
- CHECK `status IN ('in_progress', 'completed')`
- CHECK `payload_hash` con 64 caracteres hexadecimales

### 4.17 Contrato HTTP
Prefijo de mutación y consulta de empresa: `/api/t/{tenantId}/...`. Toda respuesta lleva `X-Request-Id`. Las llaves JSON van en camelCase. Importes, cantidades y `exchangeRate` viajan como texto decimal. Las fechas viajan en ISO 8601 UTC.

#### Error estándar
```json
{ "error": { "code": "forbidden", "message": "No tienes permiso.", "request_id": "..." } }
```

| HTTP | `code` | Cuándo |
| --- | --- | --- |
| 400 | `bad_request` | Falta empresa, sucursal o cuerpo inválido |
| 401 | `unauthenticated` | Sin sesión válida, salvo login y health |
| 403 | `forbidden` | Sin permiso, empresa distinta, cuenta o empresa bloqueada, CSRF u `Origin` inválido |
| 403 | `password_change_required` | Temporal pendiente |
| 404 | `not_found` | Recurso de esa empresa inexistente |
| 409 | `conflict` | Unicidad de negocio o último administrador |
| 409 | `idempotency_in_progress` | La primera operación sigue en curso. Lleva `Retry-After: 1` |
| 409 | `idempotency_conflict` | Mismo `client_operation_id` con contenido distinto o de otro usuario. Sin `Retry-After` |
| 429 | `rate_limited` | Límite de login |
| 500 | `internal` | Error no previsto. El mensaje no filtra detalle técnico |

El mensaje va en español e incluye el código de rastreo cuando la pantalla lo muestra. Mientras la cuenta tenga temporal pendiente, las rutas `/api/t/{tenantId}/...` responden `403` `password_change_required`, salvo `POST .../password/change`. El cierre de sesión es `POST /api/logout`.

#### Paginación
`?limit=50&cursor=` → `{ "items": [], "next_cursor": null }`. `limit` máximo 100. El cursor es opaco. Listas no paginadas: `{ "items": [] }`.

#### Rutas

| Método | Ruta | Auth / permiso | Cuerpo o query | Respuesta |
| --- | --- | --- | --- | --- |
| GET | `/login` | anónimo | — | HTML. CSRF oculto desde `x-login-csrf-token` |
| POST | `/api/login` | anónimo + CSRF login | `{ "rfc", "login", "password", "csrf" }` | `{ "tenantId", "mustChangePassword", "csrfToken" }` y cookie de sesión |
| POST | `/api/logout` | sesión + CSRF | `{}` | `{ "ok": true }` |
| GET | `/api/health` | anónimo | — | `{ "ok": true }`. Sin Valkey ni datos de empresa |
| GET | `/api/t/{tenantId}/session` | `core.session.use` | — | `{ "user": { "id", "login", "displayName", "status", "mustChangePassword" }, "tenant": { "id", "rfc", "legalName", "tradeName", "address", "status" }, "branchId", "branches": [{ "id", "code", "name", "status" }], "permissions": [], "modules": [{ "moduleKey", "status" }], "mustChangePassword", "csrfToken" }` |
| POST | `/api/t/{tenantId}/session/branch` | `core.session.use` | `{ "branchId" }` | `{ "branchId" }` |
| POST | `/api/t/{tenantId}/password/change` | `core.session.use` | `{ "current", "next", "confirm" }` | `{ "ok": true, "csrfToken" }` |
| GET | `/api/t/{tenantId}/company` | `core.company.configure` | — | `{ "id", "rfc", "legalName", "tradeName", "address", "status", "settings": { "currencyCode", "exchangeRate", "locale", "timezone", "costingPolicy" } }` |
| PATCH | `/api/t/{tenantId}/company` | `core.company.configure` | `{ "legalName", "tradeName?", "address?" }` | misma ficha de `GET`. `rfc` y `status` no se aceptan |
| GET | `/api/t/{tenantId}/branches` | `core.branches.manage` | paginación | `{ "items": [{ "id", "code", "name", "status" }], "next_cursor" }` |
| POST | `/api/t/{tenantId}/branches` | `core.branches.manage` | `{ "code", "name" }` | `{ "id", "code", "name", "status", "userIds" }` |
| GET | `/api/t/{tenantId}/branches/{id}` | `core.branches.manage` | — | `{ "id", "code", "name", "status", "userIds" }` |
| PATCH | `/api/t/{tenantId}/branches/{id}` | `core.branches.manage` | `{ "name?", "status?" }` | `{ "id", "code", "name", "status", "userIds" }` |
| PUT | `/api/t/{tenantId}/branches/{id}/users` | `core.branches.manage` | `{ "userIds": [] }` | `{ "userIds": [] }` |
| GET | `/api/t/{tenantId}/users` | `core.users.manage` | paginación | `{ "items": [{ "id", "login", "displayName", "status", "mustChangePassword" }], "next_cursor" }`. Sin hash ni temporal |
| POST | `/api/t/{tenantId}/users` | `core.users.manage` | `{ "login", "displayName", "roleIds", "branchIds" }` | `{ "user": { "id", "login", "displayName", "status", "mustChangePassword", "roleIds", "branchIds" }, "temporaryPassword" }` una sola vez |
| GET | `/api/t/{tenantId}/users/{id}` | `core.users.manage` | — | `{ "id", "login", "displayName", "status", "mustChangePassword", "roleIds", "branchIds" }` |
| PATCH | `/api/t/{tenantId}/users/{id}` | `core.users.manage` | `{ "displayName?", "roleIds?", "branchIds?" }` | misma ficha de `GET` |
| POST | `/api/t/{tenantId}/users/{id}/block` | `core.users.manage` | `{ "reason" }` | misma ficha de `GET` |
| POST | `/api/t/{tenantId}/users/{id}/unblock` | `core.users.manage` | `{ "reason" }` | misma ficha de `GET` |
| POST | `/api/t/{tenantId}/users/{id}/reset-password` | `core.users.reset_password` | `{}` | `{ "temporaryPassword" }` una sola vez |
| GET | `/api/t/{tenantId}/roles` | `core.roles.manage` | — | `{ "items": [{ "id", "code", "name", "isSeed", "status" }] }` |
| POST | `/api/t/{tenantId}/roles` | `core.roles.manage` | `{ "code", "name", "permissionCodes" }` | `{ "id", "code", "name", "isSeed", "status", "permissionCodes" }` |
| GET | `/api/t/{tenantId}/roles/{id}` | `core.roles.manage` | — | `{ "id", "code", "name", "isSeed", "status", "permissionCodes" }` |
| PATCH | `/api/t/{tenantId}/roles/{id}` | `core.roles.manage` | `{ "name?", "status?", "permissionCodes?" }` | misma ficha de `GET` |
| GET | `/api/t/{tenantId}/permissions` | `core.roles.manage` | — | catálogo `{ "items": [{ "code", "description" }] }` |
| GET | `/api/t/{tenantId}/folio-series` | `core.folios.manage` | paginación | `{ "items": [{ "id", "branchId", "documentType", "prefix", "padLength", "nextNumber", "status" }], "next_cursor" }` |
| GET | `/api/t/{tenantId}/folio-series/{id}` | `core.folios.manage` | — | `{ "id", "branchId", "documentType", "prefix", "padLength", "nextNumber", "status" }` |
| POST | `/api/t/{tenantId}/folio-series` | `core.folios.manage` | `{ "branchId", "documentType", "prefix", "padLength" }` | misma ficha de `GET`. `nextNumber` inicia en 1 |
| PATCH | `/api/t/{tenantId}/folio-series/{id}` | `core.folios.manage` | `{ "prefix?", "padLength?", "status?" }` | misma ficha de `GET`. No rebobina `nextNumber` |
| GET | `/api/t/{tenantId}/modules` | `core.modules.manage` | — | `{ "items": [{ "moduleKey", "status" }] }` |
| PATCH | `/api/t/{tenantId}/modules` | `core.modules.manage` | `{ "moduleKey", "status" }` | `{ "moduleKey", "status" }` |
| GET | `/api/t/{tenantId}/audit-logs` | `core.audit.read` | paginación y filtros `from`, `to`, `actorUserId`, `entity`, `action` | `{ "items": [{ "id", "actorUserId", "branchId", "action", "entity", "entityId", "reason", "metadata", "createdAt" }], "next_cursor" }` |

Pantallas: §3.8. El Hito 1 no publica `/api/t/{tenantId}/imports`.

`POST /api/login` con empresa suspendida, temporal vencida, retención o credencial inválida responde el mismo `401` genérico, salvo `429` cuando el origen ya está limitado.

### 4.18 Formato exacto del folio emitido
`PREFIJO-000001`. Ejemplo: prefijo `OS`, `pad_length = 6`, primer folio `OS-000001`. El décimo es `OS-000010`. Si `next_number` pasa de `999999` con `pad_length = 6`, el siguiente es `OS-1000000`. El folio definitivo no se genera en el cliente (`000A` §5 punto 5 y §6.1).

## Cierre
Luis aprobó este SPEC el 22 de diciembre de 2026. El archivo vigente es `docs/SPEC-NUCLEO.md`. La construcción del núcleo queda autorizada por este documento y sigue el orden de `000A` §4 y los frenos de `000C`.
