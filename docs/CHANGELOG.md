# CHANGELOG — Paquete ERP Modular

Historial de correcciones autorizadas por el dueño. Los contratos vigentes viven en `docs/000A-Anteproyecto.md`, `docs/000B-Stack Tecnologico.md`, `docs/000C-Harness.md`, `docs/000D-Plantilla-SPEC.md`, `docs/000E-Arranque-local.md` y el SPEC del módulo. Este archivo no redefine reglas.

## 29 de diciembre de 2026 — Construcción de Fabricaciones

Luis autorizó construir el módulo Fabricaciones según `docs/SPEC-FABRICACIONES.md`. El código vive en `src/modules/manufacturing/`: órdenes de fabricación con insumos previstos, reportes de producción parciales y finales con insumos usados, conciliación de insumos y producto terminado contra Almacén y el servicio público de su §3.10. La migración es `src/modules/manufacturing/sql/0011_manufacturing.sql`. Administración puede activar `manufacturing`, que nace inactivo.

Del núcleo solo cambiaron las piezas listadas en §3.11 de ese SPEC: la lista de módulos construidos, que pasa al archivo nuevo `src/core/master/built-modules.ts`, los permisos de los roles semilla, la navegación y dos pruebas. Las pruebas de módulo no construido, en el núcleo y en `src/test/inventory.test.ts`, conservan el rechazo simulando que `manufacturing` no está construido. Almacén, Terceros, Catálogo, Servicio técnico y Reparaciones no cambiaron.

Esta entrada no activa `manufacturing` en ninguna empresa y no declara operable el Hito 4: esa declaración es de Luis. Las decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 29 de diciembre de 2026 — Aprobación de SPEC-FABRICACIONES.md

Luis aprobó `docs/SPEC-FABRICACIONES.md` el 29 de diciembre de 2026, con los detalles propuestos en su §3.16. Entre ellos: una orden fabrica un solo producto y solo admite productos como insumos; un insumo no puede ser el mismo producto que fabrica la orden; y el reporte final no se confirma mientras haya otro borrador de reporte.

Luis autorizó también tocar las piezas del núcleo y las pruebas listadas en §3.11 de ese SPEC, y aplicar la migración del módulo en la base local de desarrollo. La aprobación no cambia reglas del SPEC, no activa `manufacturing` y no declara operable el Hito 4. Las decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 29 de diciembre de 2026 — Borrador de SPEC-FABRICACIONES.md

Existe `docs/SPEC-FABRICACIONES.md` en borrador. No está aprobado y espera la revisión de Luis. Cubre la orden de fabricación, los reportes de producción y la conciliación de insumos y producto terminado contra los movimientos de Almacén. Se redactó con las respuestas de Luis del mismo día: insumos capturados en cada orden, varios reportes por orden, insumos previstos y usados, merma incluida en lo usado, Administración confirma, la orden termina con un reporte final, se puede producir más o menos de lo pedido y el costo unitario se sigue capturando en Almacén. Los detalles propuestos están en su §3.16.

Este borrador no autoriza construcción, no construye código, no activa `manufacturing` y no declara operable el Hito 4. Las decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 29 de diciembre de 2026 — Construcción de Reparaciones

Luis autorizó construir el módulo Reparaciones según `docs/SPEC-REPARACIONES.md`. El código vive en `src/modules/repairs/`: órdenes de reparación, reportes de taller con refacciones usadas, entrega del equipo, conciliación contra Almacén y el servicio público de su §3.10. La migración es `src/modules/repairs/sql/0010_repairs.sql`. Administración puede activar `repairs`, que nace inactivo.

Del núcleo solo cambiaron las piezas listadas en §3.11 de ese SPEC: los módulos construidos, los permisos de los roles semilla, la navegación y dos pruebas. La prueba de Almacén que comprueba los módulos no construidos conserva solo `manufacturing`. Almacén, Terceros, Catálogo y Servicio técnico no cambiaron.

Esta entrada no activa `repairs` en ninguna empresa y no declara operable el Hito 4: esa declaración es de Luis, y el Hito 4 también necesita Fabricaciones, que no está construido. Las decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 29 de diciembre de 2026 — Aprobación de SPEC-REPARACIONES.md

Luis aprobó `docs/SPEC-REPARACIONES.md` el 29 de diciembre de 2026, con los detalles propuestos en su §3.16. Entre ellos: la fecha de salida la pone el servidor al registrar la entrega; la factura y el medio de entrega son obligatorios; y solo Administración registra y anula entregas, y solo de una orden terminada.

Luis autorizó también tocar las piezas del núcleo y las pruebas listadas en §3.11 de ese SPEC, y aplicar la migración del módulo en la base local de desarrollo. La aprobación no cambia reglas del SPEC, no activa `repairs` y no declara operable el Hito 4. Las decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 29 de diciembre de 2026 — Construcción de Servicio técnico, parte del Hito 4

Luis autorizó construir la parte del Hito 4 de Servicio técnico según `docs/SPEC-SERVICIO-TECNICO.md`. El código vive en `src/modules/field-service/`: órdenes, técnico responsable, días por tercero, reporte de campo en línea y sin fotos, conciliación contra Almacén, aviso trimestral y el servicio público de su §3.10. Administración puede activar `field_service`, que nace inactivo.

Luis autorizó también tres ajustes de documentos. `000D` §3.14 y §5 precisan que los puntos y pruebas offline aplican al reporte de campo sin conexión, no al reporte en línea. `000B` §7 precisa lo mismo en su frase de pruebas. `SPEC-SERVICIO-TECNICO.md` §3.4, §3.10, §3.12 regla 20 y §3.14 indican que la partida usada guarda el tipo de artículo, copiado al confirmar el reporte, y que `listConfirmedOrders` lo devuelve: la conciliación ignora un servicio aunque después se anule en Catálogo.

Luis decidió dos puntos durante la construcción. Primero: descartar el borrador de reporte de otro técnico exige, además de `field_service.reports.discard`, el permiso `field_service.reports.void`, que hoy solo tiene Administración. Segundo: la prueba de Almacén que comprueba los módulos no construidos deja de incluir `field_service` y sigue comprobando `repairs` y `manufacturing`.

Esta entrada no declara el Hito 4 operable: esa declaración es de Luis, y el Hito 4 también necesita Reparaciones y Fabricaciones, que no están construidos. No se construye nada del Hito 5. Las decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 29 de diciembre de 2026 — Aprobación de SPEC-SERVICIO-TECNICO.md para el Hito 4

Luis aprobó `docs/SPEC-SERVICIO-TECNICO.md` el 29 de diciembre de 2026. La aprobación cubre el Hito 4: orden de servicio, reporte de campo en línea y sin fotos, días disponibles por tercero y conciliación. No cubre el Hito 5: el reporte sin conexión y las fotos siguen abiertos en la sección 5 de ese SPEC. Luis cerró las preguntas de su §3.16: una orden se anula sin consultar movimientos si `inventory` está inactivo; los ajustes no se suman en la conciliación y dejan la orden por revisar, sin cambiar `SPEC-ALMACEN.md`; al reasignar, el técnico anterior ya no opera su borrador de reporte, Administración lo descarta y el nuevo técnico captura el suyo; el aviso trimestral lo recibe Administración dentro del sistema, al entrar a Servicio técnico, y sus 3 meses cuentan desde la última revisión o, si no hay, desde la primera carga confirmada; la fecha programada de una orden confirmada no se cambia; cada módulo muestra su propia conciliación, y solo con órdenes confirmadas. Aceptó también los detalles propuestos en el borrador.

Luis autorizó dos cambios al paquete. `000A` §8.4 agrega que en Servicio técnico nace también el saldo de días de servicio por tercero, sin precio. `000B` §2, §6.4 y §8 precisan que los pendientes offline bloquean construir el reporte de campo sin conexión, no el reporte en línea del Hito 4.

Esta aprobación no construye código por sí sola, no activa `field_service` y no declara el Hito 4 operable. Autoriza construir la parte del Hito 4 de Servicio técnico cuando una tarea posterior lo pida. Servicio técnico no está construido. Las decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 29 de diciembre de 2026 — Días disponibles por tercero en el borrador de Servicio técnico

Luis pidió agregar a `docs/SPEC-SERVICIO-TECNICO.md` el control de días de servicio comprados por tercero. Decidió que viva dentro de Servicio técnico; que lo cargue solo Administración; que cada reporte confirmado descuente 1 día; que sin días disponibles el sistema avise y no deje registrar el reporte; que los días venzan y se use primero la carga que vence antes; y que cada 3 meses el sistema avise los días disponibles de cada tercero para programar servicios. No incluye precio ni venta.

El SPEC sigue en borrador y espera la aprobación de Luis. Sus preguntas abiertas están en su §3.16, incluida la de precisar `000A` §8.4. No autoriza construcción, no construye código y no activa `field_service`. Este archivo no redefine contratos.

## 29 de diciembre de 2026 — Borrador de SPEC-SERVICIO-TECNICO.md

Se redactó `docs/SPEC-SERVICIO-TECNICO.md` en borrador, con las respuestas de Luis del mismo día. Detalla el Hito 4: orden de servicio, reporte de campo en línea y sin fotos, y conciliación de órdenes contra movimientos de Almacén. Luis dejó el reporte sin conexión abierto para el Hito 5. También decidió para este borrador: solo los cuatro estados base; un técnico responsable por orden; varios reportes por orden; material previsto y usado con cantidad y sin precio; Administración confirma la orden y el técnico su propio reporte; 7 días como antigüedad máxima de `occurred_at` al confirmar; folio de orden único por empresa; y rechazo de anular una orden con reportes confirmados o movimientos vigentes.

El borrador tiene preguntas abiertas en su §3.16 y espera la aprobación de Luis. No autoriza construcción, no construye código, no activa `field_service` y no declara el Hito 4 operable. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 29 de diciembre de 2026 — Hito 3 operable

Luis declaró el Hito 3 operable. El Hito 3 cubre Almacén (`000A` §4). Almacén queda operable y conciliable: un movimiento que cubre una orden posterior captura tipo y folio de origen, y Almacén expone la consulta pública de movimientos por esa referencia. `inventory` sigue naciendo inactivo en cada empresa hasta que Administración lo active. Luis aprobó también el ajuste de `.dependency-cruiser.cjs` hecho al construir Almacén: un módulo puede importar de otro solo su archivo `public.ts`; los archivos internos siguen bloqueados. Este archivo no declara el Hito 4 operable. `field_service`, `repairs`, `manufacturing` y el reporte de conciliación del Hito 4 siguen sin construirse. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 29 de diciembre de 2026 — Construcción de Almacén

Luis autorizó construir Almacén según `docs/SPEC-ALMACEN.md` y `000B` §3.2. El código vive en `src/modules/inventory/`: almacenes, asignación a cuentas, razones, movimientos, costo, kardex, anulación y los servicios públicos de `SPEC-ALMACEN.md` §3.10. Administración puede activar `inventory`, que nace inactivo. La primera activación siembra las cuatro razones semilla y no siembra almacén. Catálogo aplica el rechazo de anular un producto con existencia de `SPEC-CATALOGO.md` §3.7, §3.11, §3.12 y §3.14.

Luis decidió dos puntos durante la construcción. Primero: `user_warehouses` e `inventory_movement_lines` llevan una columna técnica de retiro (`revoked_at` y `removed_at`), adicional a las columnas de `SPEC-ALMACEN.md` §3.4, porque la aplicación no borra filas. Segundo: al anular una entrada sin lote, una salida posterior ya anulada no la impide; solo cuentan las salidas y disminuciones que siguen confirmadas.

La regla de `dependency-cruiser` entre módulos ahora permite importar solo el archivo `public.ts` de otro módulo; el resto sigue bloqueado. Esta entrada no declara el Hito 3 operable: esa declaración es de Luis. No se construyen `field_service`, `repairs`, `manufacturing` ni el reporte de conciliación del Hito 4. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 23 de diciembre de 2026 — Aprobación de SPEC-ALMACEN.md

Luis aprobó `docs/SPEC-ALMACEN.md` el 23 de diciembre de 2026. El archivo vigente de Almacén queda aprobado. Esta aprobación no construye código por sí sola, no activa `inventory` y no declara el Hito 3 operable. Autoriza construir Almacén cuando una tarea posterior lo pida. Almacén no está construido. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 23 de diciembre de 2026 — Realineación de SPEC-ALMACEN.md con Catálogo

Luis autorizó realinear `docs/SPEC-ALMACEN.md` con la corrección ya hecha en `docs/SPEC-CATALOGO.md` sobre anular un producto con existencia. Almacén deja de decir que actualizar Catálogo espera OK. §3.10, §3.12 regla 18, §3.15 y §3.16 citan la regla ya cerrada: con `inventory` activo, Catálogo consulta `InventoryService.productHasOnHand`; si `inventory` está inactivo, Catálogo no usa esa consulta. Catálogo no lee tablas de Almacén (`000A` §5 punto 8 y §8.2). Esta corrección no construye código, no aprueba `docs/SPEC-ALMACEN.md` y no declara el Hito 3 operable. El resto del borrador de Almacén no se reabre. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 23 de diciembre de 2026 — Anulación de producto con existencia

Luis autorizó actualizar `docs/SPEC-CATALOGO.md` para rechazar la anulación de un producto con existencia. Si `inventory` está activo y `InventoryService.productHasOnHand` es verdadero, el confirmado no pasa a anulado. Si `inventory` está inactivo, Catálogo no consulta esa existencia y la anulación sigue el flujo ya aprobado. Catálogo no lee tablas de Almacén: llama el servicio público de `SPEC-ALMACEN.md` §3.10 (`000A` §5 punto 8 y §8.2). Esta corrección no construye código, no aprueba `docs/SPEC-ALMACEN.md` y no declara el Hito 3 operable. El resto de `SPEC-CATALOGO.md` no se reabre. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 23 de diciembre de 2026 — Hito 2 operable

Luis declaró el Hito 2 operable. El Hito 2 cubre Terceros y Catálogo, incluida la importación `.xlsx` (`000A` §4). El núcleo, el padrón de Terceros, el padrón de Catálogo con unidades de medida y la importación `.xlsx` de esos dos padrones quedan operables. Este archivo no declara el Hito 3 operable. `docs/SPEC-ALMACEN.md` sigue en borrador y no autoriza construcción. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 23 de diciembre de 2026 — Importación `.xlsx` de Terceros y Catálogo

Luis autorizó construir la rebanada de importación `.xlsx` del Hito 2: motor del núcleo, carga de Terceros y carga de Catálogo. El motor vive en el núcleo según `SPEC-NUCLEO.md` §3.9 y §4.14 y `000B` §5. Terceros y Catálogo usan `/api/t/{tenantId}/imports`. Un archivo limpio deja filas confirmadas. Un archivo con error no inserta ninguna fila y devuelve el reporte por fila. El almacenamiento local de desarrollo es S3-compatible; esta rebanada no elige SeaweedFS ni MinIO como producto de despliegue. Este archivo no declara el Hito 2 operable. Almacén no se construye. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 22 de diciembre de 2026 — Primera rebanada de Catálogo

Luis autorizó construir la primera rebanada de Catálogo: padrón por empresa y unidades de medida, sin motor de importación. El código vive en `src/modules/catalog/` según `SPEC-CATALOGO.md` y `000B` §3.2. Administración puede activar `catalog`. La primera activación siembra las unidades de `SPEC-CATALOGO`. Un confirmado solo corrige nombre y unidad, con la excepción de trigger de `SPEC-CATALOGO` §3.7. Esta rebanada no construye Almacén ni la importación `.xlsx`. Este archivo no declara el Hito 2 operable. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 22 de diciembre de 2026 — Costeo promedio y anulación de entrada sin lote

Luis cerró dos decisiones de `000A` §12 el 22 de diciembre de 2026. La política de costeo de Almacén es costo promedio. Anular una entrada de un producto sin lote exige que no existan salidas posteriores a la fecha de esa entrada; si las hay, la anulación se rechaza. Esas reglas viven en `000A` §3, §5 y §8.3. Dejan de bloquear la aprobación de `SPEC-ALMACEN.md`. Este archivo no declara el Hito 2 ni el Hito 3 operables. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 22 de diciembre de 2026 — Aprobación de SPEC-CATALOGO.md

Luis aprobó `docs/SPEC-CATALOGO.md` el 22 de diciembre de 2026. Cerró las preguntas de ese SPEC: el Catálogo no guarda costo de compra; todo producto es inventariable y un servicio no lo es; el SKU es obligatorio, único y no se libera al anular o descartar; hay unidades de medida por empresa, con semilla `PZA`, `KG`, `LT` y `SERV`; un confirmado solo corrige nombre y unidad, con `catalog.items.edit` y bitácora; la primera rebanada no publica importación. Autorizó la excepción de trigger para corregir nombre y unidad de un confirmado. Esta aprobación no construye código. Este archivo no declara el Hito 2 operable. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 22 de diciembre de 2026 — Aprobación de SPEC-TERCEROS.md

Luis aprobó `docs/SPEC-TERCEROS.md` el 22 de diciembre de 2026. Cerró las preguntas de la sección 3.16: un RFC capturado es único en la empresa, salvo `XAXX010101000` y `XEXX010101000`; un RFC capturado se puede corregir después de confirmar, con `partners.parties.edit` y bitácora; en la importación el RFC es obligatorio y el genérico solo se asigna en pantalla; la consulta pública no exige `partners.parties.read`. Autorizó también la excepción de trigger para corregir solo el RFC de un confirmado, y los toques mínimos de núcleo para activar `partners`, mostrar su navegación, cargar su migración y asignar sus permisos al crear empresa. La construcción de la primera rebanada de Terceros, padrón por empresa y sin motor de importación, queda autorizada. Este archivo no declara el Hito 2 operable. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 22 de diciembre de 2026 — Hito 1 operable y RFC de terceros

Luis declaró el Hito 1 operable. Cerró la decisión de `000A` §12 sobre RFC y campos mínimos de terceros. El alta pide RFC. Si el usuario guarda sin RFC, el sistema avisa que el dato está vacío y que, si continúa, asignará un RFC genérico. Si acepta, elige nacional o extranjero. Nacional guarda `XAXX010101000`. Extranjero guarda `XEXX010101000`. Ese tercero es ocasional. Obligatorios en v1: nombre o razón social y tipo de persona, física o moral. El resto de campos mexicanos del tercero queda opcional. La regla vive en `000A` §7 y §8.1. `docs/SPEC-TERCEROS.md` queda en borrador y no autoriza construcción. Las demás decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 22 de diciembre de 2026 — Aprobación de SPEC-NUCLEO.md

Luis aprobó el SPEC del núcleo el 22 de diciembre de 2026. El archivo vigente es `docs/SPEC-NUCLEO.md`. `docs/001A-spec_nucleo.md` queda como rastro del borrador. La construcción del núcleo ya puede empezar, por rebanadas, según `000A` §4 y los frenos de `000C`. Las decisiones de `000A` §12 y los pendientes de `000B` §8 siguen abiertos. Este archivo no redefine contratos.

## 22 de diciembre de 2026 — Séptima corrección

Autorizada por el dueño al pedir ejecutar el plan posterior a la revisión. Cierra huecos de contrato y recorta repetición.

- Spikes: CSP + Mantine 9 + `proxy.ts` y worker + Excel después de `next build`. Resultado en `spikes/hito1-stack/RESULTS.md`.
- Anexo 20: no se aplica cuando cantidad o valor unitario es 0. `multiplyCaptured` guarda escala 6.
- Bitácora: `metadata jsonb`.
- Login: la función `SECURITY DEFINER` devuelve `tenant_status` y rechaza empresa suspendida antes de crear sesión.
- CLI de plataforma: suspensión/reactivación y rescate de administrador; acceso a Valkey.
- Normalización: RFC `UPPER(TRIM)`, login `LOWER(TRIM)`, también en índices únicos.
- `proxy.ts`: matcher explícito. Caddy fija `X-Real-IP`.
- Folio: `PREFIJO-000001`. Referencia de Almacén con el mismo formato, sin consultar la orden.
- Hito 1 sin motor de importación y sin PgBouncer local.
- `000C` queda corto. `000E` y `docker-compose.yml` cierran el arranque local.
- `001A` agrega esquema físico y contrato HTTP.
- CSP: `get-nonce` / `setNonce` obligatorio; `cacheComponents` prohibido con nonce.

## 22 de diciembre de 2026 — Ubicación del paquete

Autorizada por el dueño el mismo día. El paquete de gobernanza pasa de la raíz del repositorio a `docs/`. Los nombres de archivo no cambian. Los contratos de `000A`, `000B`, `000C`, `000D` y `001A` no cambian. El índice de la raíz es `README.md`.

## 22 de diciembre de 2026 — Sexta corrección

Autorizada por el dueño el mismo día. Cierra huecos que la IA implementaría mal. El núcleo no se construye mientras `001A-spec_nucleo.md` no esté aprobado como `SPEC-NUCLEO.md`.

- Credenciales: el hash vive en `user_credentials`. El rol de aplicación no tiene privilegio sobre esa tabla. Login, alta, restablecimiento y cambio de contraseña leen o escriben el hash solo por funciones `SECURITY DEFINER`. Las funciones autenticadas validan `app.tenant_id` y, en el cambio propio, `app.user_id` dentro del SQL. El hash propio se lee solo por `auth_get_own_credential_hash()`, sin parámetros de usuario ni de empresa.
- RFC: después del alta, el administrador de la empresa no cambia el RFC. Una corrección, si hace falta, es CLI de plataforma.
- Contraseña temporal: la compuerta de cambio obligatorio vive en el servidor, dentro de `runInTenantTx`. El cambio de propia contraseña exige la contraseña actual. Una temporal caduca a las 72 horas si nadie la usa.
- CSRF anónimo: la cookie de pre-sesión es `httpOnly`. `proxy.ts` envía siempre el token vigente en `x-login-csrf-token`. El Server Component de `/login` lee únicamente esa cabecera y pone el token en un campo oculto. El POST exige cookie, campo y `Origin`.
- Sesiones al suspender empresa: se listan las cuentas de esa empresa y se recorre `user_sessions:{userId}` de cada una.
- Idempotencia: único orquestador `runIdempotentTenantTx`; `release` en transacción corta nueva tras `ROLLBACK`; retoma atómica del lease vencido; `payload_hash` canónico, con huella de archivo en importación `.xlsx`. El permiso de la acción es parámetro obligatorio de `runInTenantTx` y de `runIdempotentTenantTx`. El trabajo fuera de transacción, como el worker de importación, entra por `prepare`.
- SQL: `FORCE ROW LEVEL SECURITY`, `REVOKE`, `SECURITY DEFINER` y triggers viven en migraciones SQL propias. La suite exige `relforcerowsecurity = true`. Una vista de datos de empresa exige `security_invoker = true`.
- Importación: el worker es una entrada compilada aparte. Antes de construir el motor, se prueba `next build` e importación en modo producción. El `worker_thread` corre como `prepare` de `runIdempotentTenantTx`, fuera de toda transacción SQL, entre la reserva `in_progress` y la inserción. Si la validación falla o el worker vence, se libera la reserva.
- Dinero: captura no negativa; suma y resta con escala definida; división entre cero rechazada; `absorbResidual` rechaza salida mayor que la existencia restante.
- Almacén: la referencia de origen es dato capturado. Almacén no consulta Servicio técnico, Reparaciones ni Fabricaciones. Expone consulta pública por tipo y folio de origen. El reporte de conciliación cruzada se construye en el Hito 4.
- Operación local: el límite de tasa de GET `/login` en memoria tiene tope de 10 000 orígenes. Desarrollo y pruebas en red local pasan por Caddy con TLS local; no se quita `__Host-` ni `Secure`.

Valores autorizados con esta corrección: caducidad de 72 horas; captura de cantidad, costo e importe mayor o igual que cero.

## 22 de diciembre de 2026 — Quinta corrección

Autorizada por el dueño. Cierra contradicciones internas y adopta **cuentas por empresa**.

- Identidad: cada cuenta pertenece a una sola empresa. Unicidad `(tenant_id, identificador de acceso)`. El login pide RFC de la empresa, usuario y contraseña. Quien trabaja en dos empresas tiene dos cuentas. Desaparecen la membresía multiempresa, el selector de empresa y la vinculación silenciosa.
- Alta y restablecimiento: el administrador de la empresa siempre crea una cuenta nueva de esa empresa y siempre puede restablecer su contraseña. En ambos casos se muestra una sola vez la contraseña temporal.
- Bitácora: `platform_audit_logs` para identidad, login, bloqueos y contraseñas; `audit_logs` para hechos de negocio por empresa.
- GET `/login`: el límite de tasa sale de Valkey y vive en memoria de `proxy.ts`. `proxy.ts` emite la cookie `__Host-` del CSRF anónimo. Ese GET no escribe Valkey.
- Sesión: guarda usuario y empresa. Bloquear la cuenta invalida sus sesiones. Índice `user_sessions:{userId}` en Valkey.
- Transacciones: `runInTenantTx` fija primero `app.user_id`, después `app.tenant_id`, y revalida permiso dentro de la transacción. Los servicios públicos que escriben reciben `tx`.
- SQL: `REVOKE UPDATE, DELETE, TRUNCATE` solo en tablas de solo agregado. Documentos con ciclo de vida: `REVOKE DELETE, TRUNCATE` y trigger `BEFORE UPDATE`.
- Idempotencia: `INSERT ... ON CONFLICT DO NOTHING`, lectura, bitácora y `COMMIT` de la transacción corta. Sin capturar `23505` para después escribir en la misma transacción abortada.
- v1 prohíbe Server Actions. Mutaciones solo en Route Handlers `/api/t/{tenantId}/...`.
- Importación: máximo 2 `worker_thread` activos, timeout de 30 s y `worker.terminate()`. Plantillas oficiales con columnas de dinero como texto.
- Fechas: Almacén y costeo siguen con fecha de servidor. El reporte de campo separa `occurred_at` y `confirmed_at`.
- `MoneyService` incluye restar, dividir y comparar. Petición sin empresa exigida: `400`. El último administrador activo no puede dejarse sin `core.users.manage` ni `core.roles.manage`.
- El historial de correcciones sale de los encabezados y queda en este archivo.

## 22 de diciembre de 2026 — Cuarta corrección

Contexto de empresa declarado en cada petición, unicidad de idempotencia por empresa e identificador, ciclo de vida de contraseña con cambio propio, descarte lógico de borradores, Anexo 20 limitado a captura humana, fecha de servidor sin backdating, hitos de entrega de v1, CSRF anónimo firmado sin escribir Valkey en GET, `REVOKE FROM PUBLIC` de la función de login, rol y proceso de trabajos de limpieza, superadministrador por CLI, `yauzl`, lease diferenciado, `proxy.ts` para nonce y `request_id`, y desbloqueo de cola offline.

## 22 de diciembre de 2026 — Tercera corrección

Administración de usuarios sin escalamiento entre empresas, fencing de idempotencia, tope síncrono de importación, referencia de movimiento manual de almacén, anulación vs costeo, identificación de empresa, reserva de moneda, privilegios SQL de bitácora, CSP separado por elemento y atributo, retención de login sin bloqueo global de cuenta, IP solo desde Caddy, Mantine como único sistema de estilo, y fuente única de verdad entre documentos.

## 22 de diciembre de 2026 — Segunda corrección

Camino de autenticación sin romper RLS, idempotencia `in_progress` visible para devolver `409`, escala escrita del Anexo 20, orden de bloqueo existencias→folio, rechazo al anular una entrada ya consumida, defensa de ZIP, lectura Excel sin `number`, CSP con nonce, Argon2id dummy, y modelo de llaves de la cola offline.

## 22 de diciembre de 2026 — Primera corrección

Autenticación, autorización de la acción, CSRF, RLS forzado, roles de base de datos, idempotencia ligada al usuario, rango del Anexo 20, lectura de Excel, precisión `NUMERIC`, matriz de roles semilla, anulación de almacén, formato oficial `.xlsx`, importación, almacenamiento S3, cola offline, cabeceras y mapa de documentos.

## 21 de diciembre de 2026 — Autorización inicial

El dueño autorizó `000A`, `000B`, `000C` y `000D`.
