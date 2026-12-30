# 000D — Plantilla de especificación de módulo

**Estado:** autorizado por el dueño de decisión el 21 de diciembre de 2026. Séptima corrección del 22 de diciembre de 2026. El historial vive en `docs/CHANGELOG.md`. El SPEC vigente del núcleo es `docs/SPEC-NUCLEO.md`, aprobado por Luis el 22 de diciembre de 2026. `docs/001A-spec_nucleo.md` es solo el rastro del borrador. La construcción del núcleo ya puede empezar, por rebanadas, según `000A` sección 4 y los frenos de `000C`. Las decisiones de `000A` sección 12 y los pendientes de `000B` sección 8 siguen abiertos.  
**Archivo:** `docs/000D-Plantilla-SPEC.md`

## 1. Para qué sirve
Todo SPEC de módulo de v1, incluido el SPEC del núcleo, se escribe copiando esta plantilla. Un SPEC al que le falte una sección obligatoria no se aprueba y no autoriza construcción.

El SPEC detalla el interior del módulo. No puede contradecir `000A-Anteproyecto.md` ni `000B-Stack Tecnologico.md`. Si hace falta cambiar un contrato, una frontera o el stack, se detiene la redacción y se pide autorización al dueño.

El SPEC cita `000A` y `000B` por sección. No copia otra vez la fórmula del Anexo 20, los topes de importación, el texto de `parseNumber` ni el detalle de RLS. El arranque local vive en `000E`.

Nombre de archivo del SPEC: `SPEC-<MODULO>.md`. Los SPEC viven en `docs/`. Ejemplos: `docs/SPEC-NUCLEO.md`, `docs/SPEC-TERCEROS.md`, `docs/SPEC-CATALOGO.md`, `docs/SPEC-ALMACEN.md`, `docs/SPEC-SERVICIO-TECNICO.md`, `docs/SPEC-REPARACIONES.md`, `docs/SPEC-FABRICACIONES.md`.

## 2. Encabezado obligatorio
- Módulo:
- Archivo:
- Estado: borrador / aprobado por el dueño
- Fecha:
- Depende de: SPEC del módulo anterior, si aplica, según el orden de `000A` sección 4
- Decisiones abiertas de `000A` o `000B` que este SPEC necesita cerradas:

## 3. Secciones obligatorias

### 3.1 Propósito
Qué problema de operación resuelve este módulo, en lenguaje de negocio.

### 3.2 Qué no hace
Lista explícita. Debe incluir las fronteras de `000A` sección 8 que aplican a este módulo, y lo que queda fuera de v1.

### 3.3 Actores y permisos
Qué roles semilla de `000A` sección 6.2 usan el módulo, qué puede hacer cada uno, y qué bloqueos aplican. Cada acción del flujo principal nombra el permiso `<modulo>.<recurso>.<accion>` que exige. Si hace falta un permiso nuevo, se nombra aquí; no se crea un modelo de permisos paralelo. Se declara qué sucursales y, si aplica, qué almacenes puede usar cada rol.

### 3.4 Entidades y estados
Entidades del módulo, en nombre de negocio. Estados propios, además de borrador, confirmado, anulado y descartado. Qué dato es por empresa. Qué documento usa sucursal para el folio. Si el módulo es Almacén, qué dato es por almacén.

### 3.5 Folios
Tipo de documento y serie, por empresa y sucursal. El folio definitivo lo emite el núcleo, según `000A`, sección 5, punto 5. Si el módulo no emite documentos, se dice “este módulo no emite folios”.

### 3.6 Dinero, costos y cantidades
Qué campos son cantidad, costo, valor unitario, importe o total. Todos usan `000A`, sección 5.1. Si el módulo no maneja ninguno, se dice “este módulo no maneja dinero ni cantidades”.

### 3.7 Operaciones y bitácora
Operaciones del flujo principal. Cuáles confirman, cuáles anulan, cuáles descartan y cuáles escriben bitácora. Los eventos mínimos de `000A` sección 6.3 son el piso. Toda confirmación, anulación, contra-movimiento, descarte, importación o sincronización declara que usa el `client_operation_id` del núcleo, según `000A`, sección 5, punto 11. Si el módulo es Almacén, la anulación sigue `000A`, sección 5, punto 6.

### 3.8 Pantallas
Lista, ficha y acciones, usando la forma compartida: tabla estándar, ficha estándar, botones en la ubicación común. Textos en español.

### 3.9 Importación
Si el módulo carga archivos: columnas de la plantilla `.xlsx`, campos obligatorios y errores que rechazan el archivo completo. Se citan `000A`, sección 5.1, y `000B`, sección 5. Si no importa, se dice “este módulo no importa archivos”.

### 3.10 Servicio público
Qué puede pedir otro módulo, con entradas, salidas y errores. Si el módulo no expone nada, se dice “este módulo no expone servicio público”. El SPEC del núcleo declara las firmas de sus servicios públicos.

### 3.11 Servicios que consume
Qué servicios públicos de otros módulos o del núcleo usa. Prohibido nombrar tablas internas de otro módulo.

### 3.12 Reglas de negocio
Reglas que el dueño aprueba. Cada regla dice qué pasa en el caso normal y qué pasa cuando se rechaza.

### 3.13 Seguridad y datos sensibles
Qué datos personales o de operación guarda el módulo. Qué permiso exige cada acción. Cómo se aísla por empresa. Cada petición declara la empresa, según `000A`, sección 5, punto 1. Si guarda archivos, cómo se suben y se descargan según `000B`, sección 4.10. Si el módulo no guarda datos personales ni archivos, se dice de forma explícita. Prohibido dejar esta sección vacía.

### 3.14 Pruebas de aceptación
- Flujo principal, en pasos de negocio.
- Usuario sin permiso: bloqueado.
- Usuario de otra empresa: bloqueado. Esa prueba corre contra PostgreSQL real, con RLS activo y rol de aplicación que no es dueño de las tablas.
- Pestaña cuya ruta declara una empresa distinta de la sesión: no opera en esa otra empresa.
- Usuario de la misma empresa en sucursal no asignada, o en almacén no autorizado: bloqueado, cuando aplique.
- Reintento o doble envío de una confirmación, anulación, descarte, importación o sync, con el mismo `client_operation_id`: no hay segundo efecto ni segundo folio.
- Segundo envío mientras la primera operación sigue en curso: `409` temporal, sin error interno.
- Mismo `client_operation_id` con contenido distinto: rechazo.
- Mismo `client_operation_id` usado por otro usuario de la misma empresa: rechazo, sin devolver el resultado ajeno.
- Si el módulo emite folio o mueve existencia: dos confirmaciones simultáneas no repiten folio ni dejan existencia negativa. El folio se bloquea después de las existencias.
- Si el módulo es Almacén: anular una entrada confirmada cuyo stock o lote ya fue consumido se rechaza. Un movimiento que cubre una orden de Servicio técnico, Reparaciones o Fabricaciones captura la referencia de origen de `000A`, sección 8.3. Almacén no consulta esos módulos. La consulta pública por tipo y folio de origen devuelve los movimientos de esa referencia.
- Si el SPEC es de Servicio técnico, Reparaciones o Fabricaciones y cubre el Hito 4: el reporte de conciliación cruza las órdenes confirmadas de ese módulo contra los movimientos de Almacén, llamando el servicio público de Almacén.
- Si el módulo es Servicio técnico y el SPEC cubre el reporte de campo sin conexión, no el reporte en línea: cola offline, sync exitoso, sync rechazado por validación y reintento del mismo `client_operation_id` sin duplicar. Cerrar sesión borra la cola local.
- Si el módulo maneja dinero, costo o cantidad: cumple `000A`, sección 5.1.
- Si el módulo importa: rechazo de `.xls`, de archivo fuera de los topes de `000B`, sección 5, de Zip Bomb, de macros, de vínculos externos y de valor Excel que no cumpla `000A`, sección 5.1.
- Si el módulo guarda archivos: un usuario de otra empresa no obtiene la descarga.

### 3.15 Fuera de este SPEC
Lo que se deja para una ola posterior, sin construirlo ahora.

### 3.16 Preguntas abiertas
Solo preguntas que este SPEC todavía no puede cerrar. Si una pregunta bloquea la construcción, el SPEC no se aprueba hasta resolverla. Prohibido dejar la pregunta escondida para que el código la invente.

## 4. Secciones adicionales del SPEC del núcleo
Además de la plantilla, `SPEC-NUCLEO.md` cierra:
- Empresas, sucursales, asignación de sucursales y contexto declarado en cada petición
- Roles semilla, catálogo de permisos `<modulo>.<recurso>.<accion>`, asignación inicial de cada rol y bloqueos
- Cuentas por empresa según `000A`, sección 5, punto 14, incluido el ciclo de vida de contraseña, la contraseña actual, la caducidad de la temporal y la compuerta de servidor
- RFC de la empresa inmutable para el administrador, según `000A`, sección 5, punto 1
- Autenticación según `000B`, secciones 4.4 y 4.8, con login por RFC, usuario y contraseña
- Camino de login según `000B`, sección 4.2, con hash en `user_credentials`
- Lectura del hash propio y escritura autenticada de credenciales según `000B`, sección 4.2, con validación de contexto dentro del SQL
- CSRF de login según `000B`, sección 4.8, con el formulario leyendo únicamente `x-login-csrf-token`
- Bootstrap y CLI de plataforma: script de instalación en servidor; sin registro público; sin panel web de superadministrador en v1; corrección de RFC solo por CLI
- Roles de PostgreSQL y RLS según `000B`, sección 4.2, incluida la revocación de privilegios sobre `audit_logs`, `platform_audit_logs` y `user_credentials`, el `REVOKE FROM PUBLIC` de las funciones de credenciales, `FORCE ROW LEVEL SECURITY` en SQL propio y la regla de vistas
- Firmas públicas con `tx`, `runInTenantTx` y `runIdempotentTenantTx`, según `000B`, sección 4.1, con el permiso de la acción como parámetro obligatorio y `prepare` opcional fuera de transacción
- CSP según `000B`, sección 4.9
- Series de folios por empresa, sucursal y tipo de documento, según `000A`, sección 5, punto 5
- La sucursal queda definida aquí solo para folios. Los almacenes no se definen en el núcleo.
- Moneda base MXN y reserva de `currency_code` y `exchange_rate`, según `000A`, sección 5
- Servicio de dinero del núcleo, según `000A`, sección 5.1, con firma de entradas, salidas, signos, escalas de suma y resta, división entre cero y residual
- Idempotencia según `000A`, sección 5, punto 11, y `000B`, sección 4.5, incluido el orquestador, la retoma atómica, el `payload_hash` canónico y la liberación en transacción nueva
- Código de rastreo: `request_id` generado por el servidor
- Duración de la sesión, según `000B`, sección 4.4
- Campos mínimos de identificación de empresa, según `000A`, sección 7
- Contenido de las definiciones generales del módulo maestro
- Motor de importación `.xlsx`, según `000B`, sección 5, con firma del reporte por fila y worker como `prepare` fuera de toda transacción SQL. Ese motor se construye en el Hito 2.
- Estado compartido `descartado` para borradores nunca confirmados
- Esquema físico mínimo: tablas, columnas, tipos, llaves e índices
- Contrato HTTP: rutas, payloads, error estándar y paginación
- Formato exacto del folio emitido

La política de costeo no se cierra en el núcleo. Se cierra antes de aprobar `SPEC-ALMACEN.md`.

## 4.1 Secciones adicionales de `SPEC-ALMACEN.md`
Además de la plantilla, `SPEC-ALMACEN.md` cierra:
- Qué es un almacén y cómo se da de alta
- Existencia, kardex y lote por almacén
- Bloqueo de la existencia al confirmar, y rechazo de una salida que dejaría existencia negativa
- Orden de bloqueo según `000B`, sección 4.1
- Anulación de un movimiento confirmado, según `000A`, sección 5, punto 6
- Si anular una entrada de un producto sin lote exige que no existan salidas posteriores a la fecha de esa entrada
- Referencia capturada al folio de la orden de origen cuando el movimiento cubre Servicio técnico, Reparaciones o Fabricaciones, según `000A`, sección 8.3, sin consultar esos módulos
- Servicio público de consulta de movimientos por tipo y folio de origen
- El reporte que cruza órdenes confirmadas contra esos movimientos no se cierra en `SPEC-ALMACEN.md`; se cierra en el Hito 4
- Costo e importe con `000A`, sección 5.1, incluido el costo interno calculado y el residual al agotar existencia
- Qué usuario puede operar cada almacén
- La sucursal del folio del movimiento, separada del almacén donde se mueve la existencia
- Fecha de servidor al confirmar, según `000A`, sección 5, punto 5

## 5. Secciones adicionales de Servicio técnico en campo
Además de la plantilla, el SPEC que autorice el reporte de campo sin conexión cierra los puntos siguientes. No aplican al reporte de campo en línea:
- Qué se puede capturar sin conexión
- Límite de fotos y de tamaño
- Límite de la cola local
- Aviso al técnico cuando se llega al límite
- Regla de conflicto si el mismo reporte se tocó en dos lados
- Qué queda en borrador y qué se confirma al sincronizar
- `occurred_at` y `confirmed_at`, según `000A`, sección 5, punto 5, incluida la ventana permitida de `occurred_at`
- `client_operation_id` de cada elemento de la cola, y qué ocurre si la respuesta se corta y el cliente reintenta
- Cifrado de la cola y de las fotos locales, según `000B`, sección 6.4
- Parámetros de derivación desde la contraseña de sesión, vida de la llave de datos solo en memoria, tope de intentos locales y flujo de desbloqueo offline si se pierde la pestaña. El camino por defecto reingresa la contraseña. Una `CryptoKey` en IndexedDB no cuenta como llave ligada al dispositivo. Si se propone WebAuthn PRF u otro mecanismo, este SPEC demuestra el soporte en el navegador de campo. Prohibido un PIN corto y prohibida una llave fija en el frontend
- Si la cámara queda autorizada para fotos de campo, y cómo se pide ese permiso

Sin esos puntos, el flujo offline no se construye.

## 6. Criterio de aprobación
El dueño aprueba un SPEC cuando:
1. Están todas las secciones de esta plantilla, incluida seguridad y datos sensibles.
2. Respeta contratos, glosario y fronteras de `000A`.
3. Respeta stack, carpetas, aislamiento, autenticación y archivos de `000B`.
4. No quedan preguntas abiertas que bloqueen su construcción.
5. El SPEC del módulo anterior en el orden de v1 ya está aprobado, si se va a **construir**. Diseñar el SPEC en paralelo sí está permitido.
