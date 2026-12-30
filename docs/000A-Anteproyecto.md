# 000A — Anteproyecto: ERP Modular para el Mercado Mexicano

**Estado:** autorizado por el dueño de decisión el 21 de diciembre de 2026. Séptima corrección del 22 de diciembre de 2026. El mismo día Luis declaró el Hito 1 operable y cerró la decisión de RFC de terceros de la sección 12. El historial vive en `docs/CHANGELOG.md`. El SPEC vigente del núcleo es `docs/SPEC-NUCLEO.md`, aprobado por Luis el 22 de diciembre de 2026. `docs/001A-spec_nucleo.md` es solo el rastro del borrador. `docs/SPEC-TERCEROS.md` y `docs/SPEC-CATALOGO.md` están aprobados. `docs/SPEC-ALMACEN.md` está aprobado por Luis el 23 de diciembre de 2026. El 22 de diciembre de 2026 Luis cerró también la política de costeo y la regla de anulación de entrada sin lote de la sección 12. Las demás decisiones abiertas de la sección 12 siguen abiertas. Los pendientes de `000B` sección 8 también siguen abiertos.  
**Archivo:** `docs/000A-Anteproyecto.md`  
**Documentos del paquete:** `docs/000A-Anteproyecto.md`, `docs/000B-Stack Tecnologico.md`, `docs/000C-Harness.md`, `docs/000D-Plantilla-SPEC.md`, `docs/000E-Arranque-local.md`, `docs/CHANGELOG.md`.

**Fuente única de verdad:** el alcance, los contratos de negocio, el glosario, los roles y las fronteras viven en este archivo. La tecnología, el aislamiento, la autenticación, la importación y las cabeceras viven en `000B-Stack Tecnologico.md`. `000C`, `000D` y cada SPEC citan esas secciones. No copian otra vez la fórmula, el tope, el nombre de la función ni el parámetro.

## 1. Propósito
Construir un ERP modular orientado al mercado mexicano para sustituir de manera gradual un sistema legado existente, priorizando el **control operativo** en las áreas que hoy no están cubiertas sobre la eliminación inmediata del doble trabajo.

## 2. Principios de operación y transición
- **Sustitución gradual en frío:** No se realiza ninguna migración ni operación en caliente; la carga inicial se hace importando catálogos en formato `.xlsx` para reducir errores.
- **Doble captura temporal aceptada, con tope:** Se asume y acepta la captura manual en paralelo contra el sistema legado durante el periodo de transición. Esa doble captura tiene un máximo de **6 semanas por módulo**. Al vencer el tope, el dueño decide el corte, una extensión escrita o la pausa del módulo. No se deja abierta “hasta que cuadre”.
- **Modularidad sin clonación:** El sistema debe operar por módulos independientes y configurables (con la lógica de activación de Odoo), pero **sin clonar** su arquitectura interna ni su interfaz.
- **Forma compartida, fondo independiente:** Todos los módulos comparten la misma coherencia visual, lógica de botones, navegación y operación intuitiva (usable sin códigos complejos). Cada módulo define su propio fondo y reglas de negocio en un documento independiente, usando la plantilla `000D-Plantilla-SPEC.md`.
- **Núcleo obligatorio:** Multiempresa claramente delimitada, multiusuario con roles, permisos y bloqueos configurables por usuario y por empresa, cuentas de acceso propias de cada empresa, sucursales para la emisión de folios, y bitácoras de operación. Las existencias se llevan por almacén; los almacenes se definen en el módulo de Almacén. Quien trabaja en dos empresas tiene dos cuentas.

## 3. Alcance mínimo v1 (congelado)
Todo lo no listado aquí queda **declarado, no construido** en esta ola.

### 3.1 Núcleo y esqueleto
El **núcleo** es la base compartida del sistema. El **módulo maestro** es la pieza de gobernanza de ese núcleo: desde ahí se activan y configuran módulos, usuarios, permisos, derechos, bloqueos y definiciones generales. No son dos productos distintos; “esqueleto + módulo maestro” = núcleo operable.

El núcleo incluye:
- Multiempresa y sucursales
- Usuarios, roles, permisos y bloqueos
- Autenticación por contraseña, sesión de servidor, cambio de propia contraseña y cierre de sesión
- Bitácora de operación
- Activación y configuración de módulos desde el módulo maestro
- Series de folios por empresa, sucursal y tipo de documento, emitidas sin colisión aunque dos usuarios confirmen al mismo tiempo
- Idempotencia de confirmaciones, anulaciones, importaciones y sincronizaciones, incluido el doble clic mientras la primera operación sigue en curso
- Código de rastreo de cada petición, generado por el servidor y visible cuando algo falla
- Moneda base MXN
- Regla estricta de dinero, costos y cantidades (sección 5)
- Importación `.xlsx` con validación previa obligatoria
- Forma compartida (navegación, botones, tabla y ficha)

**Definiciones generales** que el módulo maestro configura, y que ningún módulo redefine:
- Empresas y sucursales
- Usuarios, roles, permisos y bloqueos
- Módulos activos por empresa
- Series de folios por empresa, sucursal y tipo de documento
- Moneda base
- Política de costeo de Almacén: costo promedio

### 3.2 Módulos operativos v1
- **Terceros**
- **Catálogo de productos y servicios**
- **Almacén:** definición de almacenes, kardex, existencias por almacén, costos, lotes, movimientos de entrada y salida **manuales**
- **Servicio técnico**
- **Reparaciones**
- **Fabricaciones**

v1 **incluye costos**. El método de costeo es costo promedio. No bloquea el núcleo, Terceros ni el Catálogo.

### 3.3 Declarados, no construidos en v1
Ventas, Compras, Finanzas, Flotillas, Recursos humanos y cualquier módulo adicional futuro. Permanecen nombrados en el mapa del sistema para no perder visión de conjunto, pero **no se inician** hasta que concluya v1 y exista especificación propia aprobada.

## 4. Estructura general del sistema
- **Esqueleto y módulo maestro primero:** Se construye primero el núcleo operable (esqueleto + módulo maestro, según 3.1), desde el cual se activan y configuran los demás módulos y las definiciones generales de operación.
- **Orden de v1:** Núcleo → Terceros → Catálogo de productos y servicios → Almacén → Servicio técnico → Reparaciones → Fabricaciones.
- **Qué significa el orden:** “Especificación aprobada del anterior” es prerequisito para **iniciar la construcción (código)** del siguiente. No exige que el código del anterior esté terminado. Las especificaciones de módulos posteriores **sí pueden diseñarse en paralelo** (p. ej. Servicio técnico y Reparaciones), siempre que respeten los contratos del núcleo, las fronteras de la sección 8 y no asuman APIs o reglas del módulo previo que aún no estén aprobadas en su spec.
- **Hitos de entrega operable, sin recortar v1:** Hito 1, núcleo operable. Hito 2, Terceros y Catálogo. Hito 3, Almacén. Hito 4, Servicio técnico, Reparaciones y Fabricaciones en línea. Hito 5, reporte de campo sin conexión. El alcance congelado de la sección 3 no cambia. El hito 5 no se abre antes de tener Almacén conciliable. En el Hito 3, Almacén conciliable significa que todo movimiento que cubre una orden posterior captura tipo y folio de origen, y que Almacén expone la consulta pública de movimientos por esa referencia. El reporte que cruza órdenes confirmadas contra esos movimientos se construye en el Hito 4, cuando esos módulos ya existen.
- **Hito 1 por rebanadas, sin recortar el núcleo:** primero login, RLS y shell; después folios e idempotencia. El motor de importación `.xlsx` se construye en el Hito 2, cuando Terceros y Catálogo lo usan. Cada rebanada cierra con las pruebas de `000C` que le correspondan. El Hito 1 no se declara operable hasta cubrir el núcleo de la sección 3.1, salvo la importación, que el núcleo expone a partir del Hito 2.
- **Plantilla obligatoria:** todo SPEC de módulo se escribe con `000D-Plantilla-SPEC.md`. Un SPEC incompleto respecto de esa plantilla no se considera aprobado.
- **Preparación a futuro:** El sistema debe quedar preparado para incorporar módulos adicionales sin romper los contratos del núcleo.

## 5. Contratos compartidos del núcleo (no negociables sin autorización)
Estos contratos son comunes a todos los módulos. Ningún módulo define variantes locales sin aprobación explícita del dueño de decisión:

1. **Identidad:** empresa, sucursal, usuario y contexto activo de operación. Cada cuenta de usuario pertenece a una sola empresa. El identificador de acceso es único dentro de esa empresa. El login pide el RFC de la empresa, el usuario y la contraseña. Antes de buscar, retener intentos o guardar, el servidor normaliza: RFC = `UPPER(TRIM(rfc))`, usuario = `LOWER(TRIM(login))`. El RFC identifica a la empresa en toda la plataforma y es único entre empresas después de esa normalización. Después del alta, el administrador de la empresa no puede cambiar ese RFC. Una corrección de RFC, si hace falta, la hace solo el CLI de plataforma. Quien trabaja en dos empresas tiene dos cuentas, dos contraseñas y dos sesiones. La **moneda base** y la reserva de `currency_code` y `exchange_rate` viven en este contrato del núcleo; ningún módulo define un campo o modelo de moneda paralelo. En v1, `currency_code` queda fijo en `MXN` y `exchange_rate` fijo en `1.000000`. Los catálogos de terceros y de productos/servicios pertenecen a la **empresa**. La **sucursal** es el contexto de los folios: cada serie se emite por empresa, sucursal y tipo de documento. Las existencias se llevan por **almacén**. Los almacenes se definen en el módulo de Almacén, en su SPEC; el núcleo no los define. El usuario opera siempre con la empresa de su cuenta y, cuando el documento lleva folio, con una sucursal activa. El usuario solo activa una sucursal que le haya sido asignada en esa empresa. Cada petición que opera datos de una empresa declara la empresa en la ruta, y la sucursal cuando aplique. El servidor comprueba que esa declaración coincide con la empresa de la sesión. Una pestaña no opera otra empresa con la sesión de la cuenta actual. El detalle técnico de autenticación, sesión, declaración de contexto y aislamiento está en `000B-Stack Tecnologico.md`.
2. **Permisos y bloqueos:** modelo único de roles, derechos y restricciones por usuario y por empresa. Los roles semilla de v1 están en la sección 6. El dueño puede ajustarlos antes de construir el núcleo; un módulo no crea un modelo de permisos propio. Toda consulta o mutación comprueba el permiso de esa acción en la empresa de la sesión. Pertenecer a la empresa no autoriza por sí solo a confirmar, anular, importar ni configurar. Un bloqueo de la cuenta o de la empresa prevalece sobre el rol. El administrador de una empresa bloquea y desbloquea solo las cuentas de esa empresa. El último usuario activo con rol de Administración de la empresa no puede bloquearse, quitarse ese rol, ni perder `core.users.manage` o `core.roles.manage`.
3. **Auditoría:** hay dos bitácoras de solo agregado. La bitácora de empresa registra quién / qué / cuándo / empresa, y motivo cuando aplique. La bitácora de plataforma registra login, retención por intentos, alta de cuenta, bloqueo, restablecimiento y cambio de propia contraseña. Eventos mínimos en la sección 6. Ninguna de las dos se edita ni se borra. El detalle técnico de privilegios SQL está en `000B`.
4. **Catálogos maestros referenciables:** terceros y productos/servicios son la base compartida para Almacén, Servicio técnico, Reparaciones y Fabricaciones. Cada empresa tiene sus propios catálogos. Un catálogo no es global entre empresas.
5. **Estados y numeración:** todo documento operativo usa al menos los estados **borrador**, **confirmado**, **anulado** y **descartado**. Un módulo puede agregar estados en su SPEC sin renombrar estos cuatro. Los folios definitivos los emite el núcleo, por empresa, sucursal y tipo de documento. El texto emitido es `PREFIJO-000001`: prefijo en mayúsculas, guion, consecutivo rellenado a la longitud de la serie. Si el consecutivo rebasa esa longitud, el folio crece; no se trunca. En v1 el consecutivo no reinicia por año. Dos confirmaciones simultáneas de la misma serie no pueden obtener el mismo folio: el núcleo bloquea esa serie dentro de la transacción antes de emitir el siguiente número. Ese bloqueo de folio se toma **al final** de la transacción de confirmación, después de validar el negocio y, si hay movimiento de almacén, después de bloquear y validar las existencias. Así la serie de la sucursal queda tomada el menor tiempo posible. En reportes de campo de Servicio técnico, el folio temporal offline **no colisiona** con el folio emitido en línea; el folio definitivo se asigna al sincronizar, y la bitácora registra quién capturó y cuándo se sincronizó. En v1, Almacén, costos y el resto de documentos en línea usan como fecha operativa la fecha y hora del servidor al confirmar. Queda prohibido capturar una fecha retroactiva en esos documentos, salvo decisión escrita posterior del dueño. En el reporte de campo, `occurred_at` es la fecha y hora en que ocurrió el hecho en campo, y `confirmed_at` es el sello inmutable del servidor al sincronizar. `occurred_at` no puede ser posterior a `confirmed_at`. `SPEC-SERVICIO-TECNICO.md` cierra la ventana permitida de `occurred_at` antes de construir ese flujo.
6. **Anulación / no borrado:** no se borran movimientos ni documentos operativos; toda corrección de un confirmado se hace por contra-movimiento o anulación con motivo registrado en bitácora. Un borrador puede descartarse solo si nunca fue confirmado: pasa a estado **descartado**, no se borra físicamente, y ese descarte queda en bitácora. Un documento descartado no se confirma ni se reabre. En Almacén, anular un movimiento confirmado genera el contra-movimiento en la misma transacción: no queda un documento anulado con la existencia sin revertir. Si ese contra-movimiento es una salida que dejaría existencia negativa —porque el stock o el lote de una entrada ya fue consumido por una salida posterior—, la anulación se rechaza. Anular una entrada de un producto sin lote exige además que no existan salidas posteriores a la fecha de esa entrada, porque el costo de esas salidas pudo haberse calculado con esa entrada aunque todavía quede existencia. Si hay una salida posterior de ese producto y almacén, la anulación se rechaza.
7. **Importación en frío:** plantillas oficiales `.xlsx`. En esas plantillas, las columnas de cantidad, costo, valor unitario e importe vienen formateadas como texto. Un archivo `.xls` se rechaza; el usuario lo guarda como `.xlsx` antes de importar. Antes de leer celdas, el servidor inspecciona el archivo como ZIP: rechaza bomba de descompresión, macros y vínculos externos. El servidor valida el archivo completo. Si existe al menos un error (duplicado, llave rota, referencia inexistente, campo obligatorio, tipo inválido, archivo fuera de límite o cantidad/importe que no cumpla la regla determinista de Excel de la sección 5.1), **no se inserta ninguna fila** y se devuelve un reporte por fila. Una carga posterior solo ocurre cuando el archivo queda limpio. No se permite importar a ciegas. Los topes de archivo y de filas viven en `000B`, sección 5. No se suben sin ADR y autorización del dueño.
8. **Integración entre módulos:** el núcleo posee identidad, autenticación, permisos, bitácora, folios, moneda, importación, idempotencia, rastreo de errores y forma compartida. Cada módulo expone un **servicio público** pequeño, declarado en su SPEC. Otro módulo puede llamar ese servicio público. Ningún módulo lee ni escribe las tablas internas de otro. No hay llamadas ad hoc.
9. **Forma compartida:** coherencia visual, navegación, botones y patrones de operación comunes. Textos de pantalla en español. Fechas y números en formato de México (`es-MX`). Zona horaria de operación: `America/Mexico_City`. Cuando una operación falla, la pantalla muestra un mensaje claro y un **código de rastreo**. Ese código lo genera el servidor y liga la pantalla con el registro del servidor.
10. **Dinero, costos y cantidades:** contrato único del núcleo. Ningún módulo calcula, redondea ni guarda un importe por su cuenta. La regla completa está en la sección 5.1. v1 no factura, y aun así todo costo, cantidad e importe se guarda con esta regla para que la facturación posterior no tenga que reconstruir montos desde valores ya redondeados o imprecisos.
11. **Idempotencia:** toda confirmación, anulación, contra-movimiento, importación y sincronización de campo lleva un `client_operation_id` generado en el cliente **antes** del primer intento. El reintento, el doble clic o el reenvío de la cola offline reutilizan el mismo identificador. El servidor, por empresa, ejecuta esa operación **una sola vez**. El identificador queda ligado a la empresa y al usuario que lo reservó. Si llega de nuevo el mismo identificador, del mismo usuario, con el mismo contenido, devuelve el resultado original: no crea otro documento, no mueve otra vez la existencia, no quema otro folio y no bloquea la serie ni el inventario de otras operaciones. El mismo contenido significa el mismo efecto de negocio, aunque el JSON llegue con otro orden de llaves. En una importación, el mismo contenido es el mismo archivo. Si la primera operación todavía está en curso, el servidor responde conflicto temporal (`409`) para que el cliente reintente; no espera con la conexión abierta y no responde con un error interno. El estado `in_progress` queda visible para esa segunda petición **antes** de que termine el efecto de negocio. Cada reserva o retoma de esa llave lleva un identificador de intento. Solo el intento vigente puede marcar la operación como terminada o liberar la reserva. Un intento anterior que termine tarde no crea un segundo efecto. Si llega el mismo identificador con contenido distinto, se rechaza y ese rechazo sí queda en bitácora. Si llega el mismo identificador desde otro usuario de la misma empresa, se rechaza y ese rechazo también queda en bitácora. El reintento legítimo, con el mismo contenido, queda en el registro técnico del servidor. Un módulo no inventa su propio mecanismo de reintento. El detalle técnico está en `000B`, sección 4.5.
12. **Existencias sin carrera:** al confirmar un movimiento de almacén, el sistema bloquea la existencia de ese producto, almacén y lote dentro de la misma transacción, después de resolver la idempotencia y **antes** de bloquear la serie de folios. Una salida no puede dejar existencia negativa. Dos confirmaciones simultáneas no pueden descontar la misma pieza dos veces. Si el movimiento tiene varias partidas, los bloqueos se toman siempre en el mismo orden. El usuario solo mueve existencia de un almacén que tenga autorizado. Anular una entrada confirmada cuyo stock o lote ya fue consumido se rechaza, porque su contra-movimiento dejaría existencia negativa.
13. **Seguridad de operación:** la sesión, la defensa CSRF, el aislamiento RLS, los archivos, la cola offline y las cabeceras de la aplicación siguen `000B-Stack Tecnologico.md`. Un módulo no abre una vía paralela de login, de archivos ni de almacenamiento local.
14. **Cuentas por empresa:** el administrador de una empresa da de alta, edita, bloquea y desbloquea solo las cuentas de esa empresa. La suspensión de una empresa y el rescate de un administrador que olvidó su contraseña son exclusivos del CLI de plataforma. El identificador de acceso es único dentro de la empresa. El mismo identificador puede existir en otra empresa como otra cuenta, con otra contraseña. El alta siempre crea una cuenta nueva de esa empresa: el sistema genera una contraseña temporal de un solo uso, la muestra una sola vez a quien dio de alta, y obliga a cambiarla en el primer inicio de sesión. Si el identificador ya existe en esa empresa, el alta se rechaza. El administrador de la empresa restablece la contraseña de una cuenta de esa empresa: el sistema genera una contraseña temporal nueva, la muestra una sola vez, invalida las sesiones de esa cuenta y obliga a cambiarla en el siguiente inicio de sesión. Una contraseña temporal caduca a las **72 horas** de haberse generado si nadie la usa; vencida, no inicia sesión y el administrador debe restablecerla. Todo usuario autenticado puede cambiar su propia contraseña, y para hacerlo debe presentar la contraseña actual. Mientras la cuenta tenga pendiente el cambio de la contraseña temporal, el servidor solo permite cambiarla o cerrar sesión: esa compuerta vive en el servidor, no solo en la pantalla. El detalle técnico está en `000B`, secciones 4.1, 4.2 y 4.8, y en el SPEC del núcleo.

### 5.1 Regla estricta de dinero
Esta regla aplica a costo, precio, importe, total y cantidad. Queda cerrada en este paquete. `000B`, `000C`, `000D` y cada SPEC citan esta sección; no reescriben la fórmula.

Hay dos orígenes de valor:
- **Captura humana o importación:** cantidad, valor unitario y costo unitario capturado conservan escala escrita. El importe de partida derivado se guarda con escala 6. El rango del Anexo 20 se aplica solo cuando cantidad > 0 y valor unitario > 0. Si cualquiera de los dos es 0, el importe es 0 y no se aplica ese rango.
- **Cálculo interno:** costo promedio, costo de una salida, cierre de fabricación u otro valor que el sistema obtiene por división o promedio. Lo calcula solo el servicio de dinero, con `decimal.js`, y se guarda a 6 decimales con mitad hacia arriba. Su escala escrita es 6. No se le aplica el rango del Anexo 20, porque no existe un texto capturado. Cuando la existencia de un producto, almacén y lote llega a cero, la última salida toma el valor residual de inventario, de modo que existencia cero implique valor cero.

1. **Precisión de cálculo.** Cantidad, valor unitario, costo unitario e importe de partida admiten hasta **6 decimales**. Es el máximo que después acepta un CFDI en esos campos. Los cálculos intermedios usan esos 6 decimales. No se recortan a 2 decimales a mitad de una multiplicación o de una suma. En base de datos esos valores usan `NUMERIC(18,6)`. El total en MXN usa `NUMERIC(18,2)`. Un valor que no cabe en esa precisión se rechaza.
2. **Importe de partida.** El importe de cada partida es cantidad por valor unitario, o cantidad por costo unitario. Lo calcula solo el servicio de dinero del núcleo. Si el producto trae más de 6 decimales, se redondea a 6 con mitad hacia arriba. Ese valor se guarda con escala escrita 6. Queda prohibido guardar un importe de partida ya recortado a 2 decimales. Cuando cantidad y valor unitario, o cantidad y costo unitario, provienen de captura o importación, y ambos son mayores que cero, el importe guardado debe quedar dentro del rango del Anexo 20 del SAT, con los decimales escritos de esos textos y con los 6 decimales del importe:
   - Límite inferior: `(Cantidad − 10^(−NumDecimalesCantidad) / 2) × (ValorUnitario − 10^(−NumDecimalesValorUnitario) / 2)`, truncado a los decimales del importe guardado.
   - Límite superior: `(Cantidad + 10^(−NumDecimalesCantidad) / 2 − 10^(−12)) × (ValorUnitario + 10^(−NumDecimalesValorUnitario) / 2 − 10^(−12))`, redondeado hacia arriba a los decimales del importe guardado.
   - El importe guardado debe ser mayor o igual que el límite inferior y menor o igual que el límite superior.
   - Si el redondeo a 6 decimales queda fuera de ese rango, la operación se rechaza. No se guarda un importe fuera de rango.
   - `NumDecimalesCantidad` y `NumDecimalesValorUnitario` son los decimales **escritos** en el texto decimal de captura o de importación, contando ceros a la derecha si el usuario los escribió (`"10.50"` tiene 2; `"10.5"` tiene 1). No se toman de la escala fija de `NUMERIC(18,6)`.
   Así, cuando exista facturación, el `Importe` del concepto podrá tomarse de este valor sin reconstruirlo. Un costo interno calculado no entra a esta validación de rango.
3. **Totales en MXN.** El total de un documento en pesos se expresa con **2 decimales**. Es el redondeo, con mitad hacia arriba, de la **suma de los importes de partida tal como están guardados**. El redondeo a 2 decimales ocurre **una sola vez, al total**, y solo lo hace el servicio de dinero del núcleo. Esa misma cuenta es la que después usará el `SubTotal` de un CFDI: el redondeo de la suma de los importes, no la suma de partidas ya mostradas o recortadas a 2 decimales.
4. **Una sola cuenta.** Sumar, restar, multiplicar, dividir y redondear dinero o cantidades pasa por el servicio de dinero del núcleo. Un módulo no redondea por su lado ni usa otra librería.
5. **Guardado exacto.** En base de datos, esos valores se guardan como decimal exacto. Queda prohibido guardarlos como número de punto flotante. Junto a cada cantidad, costo unitario, valor unitario e importe de partida se guarda también la **escala escrita** (cuántos decimales tenía el texto aceptado, de 0 a 6). En un valor calculado, esa escala es 6. `NUMERIC(18,6)` conserva el valor; no conserva por sí solo cuántos decimales se escribieron. Cualquier revalidación del Anexo 20, y la emisión futura de un CFDI, usan esa escala guardada y emiten el texto con esos mismos decimales. Queda prohibido reconstruir `NumDecimalesCantidad` leyendo el `NUMERIC` como `"10.500000"`.
6. **Viaje exacto.** Entre pantalla, servidor, importación y cola offline, un importe o una cantidad viaja como texto decimal (`"1230.00"`, `"3.141649"`). No viaja como número JSON. La respuesta conserva los decimales escritos aceptados; no rellena a 6 decimales, salvo un valor calculado, cuya escala es 6.
7. **Pantalla.** La pantalla puede mostrar la partida y el total con 2 decimales y formato de México, para lectura. Ese formato no reemplaza el valor guardado ni entra en la suma del total. El total se calcula con los importes guardados de hasta 6 decimales.
8. **Excel.** Al importar, cantidad, costo, valor unitario e importe se leen como texto decimal, nunca como `number` de JavaScript. La regla es determinista y aplica solo a esas columnas de dinero o cantidad:
   - Las plantillas oficiales entregan esas columnas formateadas como texto. El usuario captura el decimal en esa plantilla.
   - Si la celda es texto, se acepta solo si ese texto es un decimal con máximo 6 decimales, sin notación científica.
   - Si la celda es numérica, se toma el **valor almacenado** de la celda, convertido a texto decimal sin pasar por `number` de JavaScript. Declarar la columna como texto en el esquema del lector **no basta**: el lector debe entregar el texto crudo del número, sin convertirlo antes a `number`. El formato visible de la hoja no entra en la cuenta. Se acepta solo si ese valor queda con máximo 6 decimales.
   - Se rechaza la fila, y con ella el archivo completo, si hay fórmula con error, notación científica, más de 6 decimales, o un valor que no se puede normalizar a decimal exacto.
   - Fechas, enteros de folio interno y demás columnas que no son cantidad, costo, valor unitario ni importe no usan esta regla de 6 decimales. Se leen en crudo y se validan después con Zod, según el SPEC del módulo. Una celda de fecha con formato de fecha llega como fecha. Una fecha guardada como número general llega como serial (`"46378"`) y se rechaza, salvo que el SPEC del módulo acepte ese serial de forma explícita.
   - No se intenta adivinar si Excel “perdió precisión” por dentro. Se aplica solo esta regla.
   El mecanismo técnico de lectura está en `000B`.
9. **Prohibido.** Queda prohibido usar el `number` de JavaScript, `float`, `double`, `real` o `parseFloat` para calcular o guardar dinero, costos o cantidades.
10. **Facturación futura.** Cuando exista facturación, tomará la cantidad, el valor unitario y el importe de partida guardados, **con la escala escrita** que se conservó al capturarlos. El `SubTotal` será el redondeo de la suma de esos importes. No recalculará un CFDI a partir de un total que ya se redondeó partida por partida. No emitirá `"10.500000"` si lo capturado fue `"10.50"`. Los impuestos por concepto, cuando existan, se especificarán en el módulo de facturación; v1 no los calcula.
11. **Signos en captura.** Cantidad, valor unitario, costo unitario capturado e importe de captura o importación son mayores o iguales que cero. Un valor negativo en captura se rechaza. El sentido de un movimiento de almacén lo da el tipo de documento (entrada, salida, ajuste o contra-movimiento), no un signo en la cantidad capturada. Un resultado interno de resta o de residual sí puede ser negativo cuando la cuenta lo produce; ese resultado no se captura a mano.
12. **Suma y resta.** Sumar o restar dos valores produce la suma o la resta exacta. Si ambos operandos son de captura, la escala escrita del resultado es la mayor de las dos escalas. Si alguno es un valor calculado, la escala del resultado es 6. No se redondea a 2 decimales en la suma ni en la resta.
13. **División.** Dividir entre cero se rechaza. El resultado de una división es un valor calculado, con escala 6.
14. **Residual al agotar existencia.** Si la cantidad de salida es igual a la existencia restante, la salida toma el valor residual de inventario. Si la cantidad de salida es menor, el costo de esa salida lo calcula el servicio de dinero con costo promedio. Si la cantidad de salida es mayor que la existencia restante, la operación se rechaza.

## 6. Glosario, roles semilla y bitácora mínima

### 6.1 Glosario
| Término | Significado en este ERP |
| --- | --- |
| **Empresa** | Unidad legal y de aislamiento. Los datos de una empresa no se mezclan con los de otra. En la base de datos, la empresa es el `tenant_id`. |
| **Sucursal** | Unidad de una empresa usada para emitir y distinguir folios. El usuario solo activa una sucursal que tenga asignada. |
| **Almacén** | Ubicación donde se lleva la existencia de un producto. Se define en el módulo de Almacén. Una empresa puede tener varios almacenes. El usuario solo opera un almacén que tenga autorizado. |
| **Tercero** | Persona o empresa con la que se opera: cliente, proveedor u otro contacto. Pertenece a una empresa del ERP. |
| **Tercero ocasional** | Tercero cuyo RFC no lo captura el usuario. El sistema le asigna el RFC genérico de la sección 7. |
| **Producto o servicio** | Artículo del catálogo de la empresa. Un producto puede tener existencia; un servicio no mueve almacén por sí mismo. |
| **Lote** | Identificador de un grupo de existencias del mismo producto, cuando el producto se controla por lote. |
| **Kardex** | Historial de movimientos de un producto en un almacén: entradas, salidas, ajustes y anulaciones, con existencia resultante. |
| **Existencia** | Cantidad disponible de un producto en un almacén, y en un lote cuando aplique. No puede quedar negativa. |
| **Folio** | Número de documento emitido por el núcleo, por empresa, sucursal y tipo de documento, con formato `PREFIJO-000001`. El folio definitivo no se genera solo en el cliente. Dos confirmaciones simultáneas de la misma serie no reciben el mismo folio. |
| **Borrador** | Documento aún no confirmado. Puede corregirse. |
| **Confirmado** | Documento que ya produjo efecto operativo. No se borra. |
| **Anulación** | Corrección de un documento o movimiento confirmado, con motivo, sin borrado físico. En Almacén, la anulación genera el contra-movimiento en la misma transacción. |
| **Descartado** | Borrador que nunca fue confirmado y se retira de operación. Conserva su registro, pasa a este estado y deja rastro en bitácora. No se borra físicamente. |
| **Contra-movimiento** | Movimiento de almacén que revierte el efecto de otro movimiento confirmado. |
| **Bitácora** | Registro de quién hizo qué, cuándo, en qué empresa, y el motivo cuando la operación lo exige. |
| **Servicio público de módulo** | Única puerta por la que otro módulo puede consultar o pedir una operación a ese módulo. |
| **Importe** | Resultado de cantidad por valor unitario o costo unitario. Se guarda con escala 6. Debe coincidir con esa multiplicación. Si cantidad y valor unitario fueron capturados y ambos son mayores que cero, además queda dentro del rango del Anexo 20. |
| **Total del documento** | Redondeo a 2 decimales de la suma de los importes de partida guardados. El redondeo a 2 decimales ocurre solo aquí. |
| **Decimal exacto** | Valor de dinero o cantidad que conserva todos sus decimales. No es un número aproximado de punto flotante. |
| **`client_operation_id`** | Identificador que el cliente genera antes de confirmar, anular, importar o sincronizar. El reintento usa el mismo valor. Es único por empresa. Queda ligado al usuario que lo reservó. El servidor no repite el efecto. |
| **Intento de idempotencia** | Identificador del intento vigente de una operación idempotente. Solo ese intento puede cerrar o liberar la reserva. |
| **Código de rastreo** | Identificador de la petición (`request_id`) que genera el servidor y que la pantalla muestra cuando algo falla, para encontrar el registro del servidor. |
| **Permiso de acción** | Derecho concreto para consultar, crear, editar, confirmar, anular, importar o configurar. El formato lo cierra el SPEC del núcleo. |
| **Cuenta de empresa** | Usuario de acceso que pertenece a una sola empresa. El identificador es único dentro de esa empresa. Quien trabaja en dos empresas tiene dos cuentas. |
| **Contraseña temporal** | Contraseña de un solo uso, generada por el sistema, que el usuario debe cambiar en el primer inicio de sesión. Quien la entregó no puede volver a verla. Caduca a las 72 horas si nadie la usa. |
| **RFC de la empresa** | Identificador fiscal de la empresa y llave de login. Es único en la plataforma. Después del alta no lo cambia el administrador de la empresa. |
| **`occurred_at`** | Fecha y hora en que ocurrió el hecho en campo. Aplica al reporte de campo de Servicio técnico. |
| **`confirmed_at`** | Sello inmutable del servidor al confirmar o, en campo, al sincronizar. |

### 6.2 Roles semilla de v1
Estos roles se crean con el núcleo. Son configurables después; no son un modelo paralelo por módulo. Crear o editar un borrador, confirmar, anular, importar y configurar son permisos distintos.

| Rol | Puede | No puede, salvo permiso explícito posterior |
| --- | --- | --- |
| **Administración de la empresa** | Configurar cuentas, roles, permisos, bloqueos, sucursales, asignación de sucursales, módulos activos y series de folios de su empresa. Editar razón social, nombre comercial y domicilio de su empresa. Consultar bitácora de su empresa. Restablecer la contraseña de una cuenta de su empresa. Cambiar su propia contraseña. | Operar documentos de un módulo inactivo. Saltarse un bloqueo. Ver o editar datos de otra empresa. Dejar a la empresa sin un administrador activo. Cambiar el RFC de su empresa. |
| **Captura** | Crear y editar borradores de terceros, catálogo y documentos operativos de los módulos activos, en las sucursales asignadas. Cambiar su propia contraseña. | Confirmar, anular, importar o configurar, salvo que Administración le otorgue ese permiso. |
| **Almacén** | Registrar, confirmar y anular movimientos manuales, y consultar kardex y existencias, solo de los almacenes autorizados. Cambiar su propia contraseña. | Operar un almacén no autorizado. Configurar el módulo maestro. |
| **Técnico de campo** | Capturar y avanzar reportes de campo de Servicio técnico, incluso sin conexión, y sincronizarlos. Cambiar su propia contraseña. | Confirmar órdenes de otros módulos. Operar almacén. |
| **Solo lectura** | Consultar la información autorizada de su empresa, sucursales y almacenes asignados. Cambiar su propia contraseña. | Crear, editar, confirmar, anular, importar o configurar. |

Una cuenta pertenece a una sola empresa y tiene roles de esa empresa. Un bloqueo de la cuenta o de la empresa prevalece sobre el rol. El SPEC del núcleo cierra el catálogo de permisos con formato `<modulo>.<recurso>.<accion>` y la asignación inicial de cada rol semilla.

### 6.3 Eventos mínimos de bitácora

### 6.3.1 Bitácora de empresa (`audit_logs`)
- Alta de un registro maestro o de un documento
- Cambio de estado (incluido confirmar y descartar)
- Anulación o contra-movimiento, con motivo
- Cambio de permisos, roles o bloqueos de cuentas de esa empresa
- Importación, con archivo, huella del archivo, usuario, empresa, fecha y conteo de filas
- Cambio de costo de un producto, cuando Almacén esté construido
- Sincronización de un reporte de campo, con quién capturó offline, `occurred_at` y `confirmed_at`
- Rechazo por conflicto de idempotencia: mismo `client_operation_id` con contenido distinto, o mismo identificador usado por otro usuario
- Descarga de un archivo de importación o de una evidencia, cuando el SPEC del módulo lo trate como dato sensible

### 6.3.2 Bitácora de plataforma (`platform_audit_logs`)
- Inicio de sesión fallido reiterado y retención temporal de acceso por intentos
- Alta de cuenta, bloqueo y desbloqueo de cuenta
- Restablecimiento de contraseña y cambio de propia contraseña
- Alta de empresa por CLI de plataforma
- Corrección de RFC de una empresa por CLI de plataforma
- Suspensión y reactivación de una empresa por CLI de plataforma
- Restablecimiento de emergencia de la contraseña de un administrador por CLI de plataforma

## 7. Orientación al mercado mexicano (v1)
Sin convertir v1 en cumplimiento fiscal avanzado, el producto asume desde el núcleo:

- Identificación de empresas con razón social y RFC obligatorios. Nombre comercial y domicilio fiscal u operativo son opcionales en v1. El RFC queda fijo después del alta, salvo corrección por CLI de plataforma, según la sección 5, punto 1.
- Identificación de terceros. El alta pide RFC. Si el usuario guarda sin RFC, el sistema avisa que ese dato está vacío y que, si continúa, asignará un RFC genérico. Si el usuario acepta, pregunta si el tercero es nacional o extranjero. Nacional guarda `XAXX010101000`. Extranjero guarda `XEXX010101000`. Ese tercero es ocasional. Los campos mínimos obligatorios en v1 son nombre o razón social y tipo de persona, física o moral. El resto de datos mexicanos del tercero queda opcional en v1. El detalle de pantallas vive en `SPEC-TERCEROS.md`.
- **Moneda base MXN** por empresa (contrato de identidad del núcleo, sección 5). La operación multi-moneda queda fuera de v1. El núcleo reserva `currency_code` y `exchange_rate`.
- Dinero, costos y cantidades con la regla estricta de la sección 5.1, aunque la facturación electrónica quede fuera de v1.
- Soporte de sucursales para folios. Las existencias se distinguen por almacén, según se defina en el módulo de Almacén.
- Pantallas, mensajes, fechas y números en español de México.

**Fuera de v1:** facturación electrónica (CFDI), complementos, timbrado, cumplimiento normativo avanzado e integraciones fiscales automatizadas, salvo que el dueño los incorpore explícitamente en una ola posterior. También queda fuera de v1 el segundo factor de autenticación, el inicio de sesión único y el registro público de empresas.

## 8. Fronteras de los módulos v1
Estas fronteras cierran el borde común. El detalle interno de cada módulo vive en su SPEC y no puede cruzar este borde.

### 8.1 Terceros
- **Nace aquí:** el alta y la ficha del tercero de la empresa.
- **Identidad:** el RFC se pide en el alta. Sin RFC capturado, el usuario confirma el aviso y elige nacional o extranjero; el sistema guarda el RFC genérico de la sección 7. Nombre o razón social y tipo de persona son obligatorios. El resto de campos mexicanos del tercero es opcional en v1.
- **Expone:** consulta de un tercero existente y activo, para que otros módulos lo referencien.
- **No hace:** productos, existencias, órdenes de servicio, reparaciones ni fabricaciones.

### 8.2 Catálogo de productos y servicios
- **Nace aquí:** el alta y la ficha del producto o servicio, incluida la indicación de si se controla por lote.
- **Expone:** consulta de un producto o servicio existente y activo.
- **No hace:** movimientos de existencia, costos de almacén ni documentos de servicio, reparación o fabricación. El costo operativo lo lleva Almacén.

### 8.3 Almacén
- **Nace aquí:** la definición de los almacenes de la empresa; el movimiento manual de entrada, salida, ajuste o contra-movimiento; el kardex; la existencia por almacén y lote; el costo promedio. Al confirmar, la existencia se bloquea en la misma transacción y una salida no puede dejarla negativa. El folio del movimiento se bloquea y se emite después de validar existencias. Anular un movimiento confirmado genera el contra-movimiento en la misma transacción. Anular una entrada confirmada cuyo stock o lote ya fue consumido se rechaza. Anular una entrada de un producto sin lote exige además que no existan salidas posteriores a la fecha de esa entrada. El detalle de qué es un almacén, cuántos puede haber y cómo se autoriza cada uno se escribe en `SPEC-ALMACEN.md`.
- **Consume:** terceros y productos, por sus servicios públicos. No consume Servicio técnico, Reparaciones ni Fabricaciones.
- **Expone:** consulta de movimientos por tipo de documento de origen y folio de origen, para que un reporte posterior cruce órdenes contra almacén sin que Almacén lea esos módulos.
- **No hace:** órdenes de servicio, de reparación o de fabricación. En v1, Servicio técnico, Reparaciones y Fabricaciones **no descuentan existencia por sí solos**. Si hace falta mover almacén, se registra un movimiento manual en Almacén. Almacén no consulta ni valida la existencia de esas órdenes.
- **Referencia de origen:** si el movimiento manual cubre una orden de Servicio técnico, Reparaciones o Fabricaciones, el movimiento captura tipo de documento de origen y folio de esa orden. El folio capturado se normaliza a mayúsculas, sin espacios, y debe cumplir `^[A-Z0-9]+-[0-9]+$`. Almacén no consulta si esa orden existe. Un movimiento que no proviene de esas órdenes declara origen interno de almacén. Esa referencia es un dato capturado de Almacén. `SPEC-ALMACEN.md` cierra los campos y la pantalla. Sin esa referencia, la conciliación semanal no puede cruzar órdenes contra existencias.
- **Conciliación:** el Hito 3 deja Almacén conciliable: la referencia queda capturada y se puede consultar. El reporte que cruza órdenes confirmadas de Servicio técnico, Reparaciones o Fabricaciones contra los movimientos de almacén se especifica y se construye en el Hito 4, llamando los servicios públicos de esos módulos y la consulta pública de Almacén. Ese reporte no vive dentro de Almacén y no autoriza a Almacén a importar esos módulos. Es la herramienta de la conciliación semanal de la sección 13.
- **Fecha:** en v1 el movimiento usa la fecha y hora del servidor al confirmar, según la sección 5, punto 5.

### 8.4 Servicio técnico
- **Nace aquí:** la orden de servicio, el reporte de campo y el saldo de días de servicio por tercero, sin precio. El reporte de campo es el único flujo con trabajo sin conexión.
- **Consume:** terceros y productos/servicios, por sus servicios públicos. Cuando exista el reporte de conciliación del Hito 4, también consulta movimientos de Almacén por la referencia de origen, según la sección 8.3.
- **No hace:** la reparación de taller como documento propio, ni la fabricación de un artículo, ni el movimiento automático de almacén.

### 8.5 Reparaciones
- **Nace aquí:** la orden de reparación de taller sobre un equipo.
- **Consume:** terceros y productos, por sus servicios públicos. Las refacciones, si se usan, salen por un movimiento manual de Almacén, con referencia al folio de la orden. Cuando exista el reporte de conciliación del Hito 4, también consulta movimientos de Almacén por esa referencia, según la sección 8.3.
- **No hace:** la visita o el reporte en campo (eso es Servicio técnico) ni la producción de un artículo nuevo (eso es Fabricaciones).

### 8.6 Fabricaciones
- **Nace aquí:** la orden de fabricación o armado de un producto del catálogo.
- **Consume:** productos, por el servicio público del catálogo. Insumos y producto terminado se mueven, en v1, con movimientos manuales de Almacén, con referencia al folio de la orden. Cuando exista el reporte de conciliación del Hito 4, también consulta movimientos de Almacén por esa referencia, según la sección 8.3.
- **No hace:** atención en campo ni reparación de un equipo de cliente.

El SPEC de cada uno de estos tres módulos puede detallar estados, pantallas y campos. No puede mover una de estas responsabilidades a otro módulo sin aprobación del dueño.

## 9. Exclusiones explícitas del anteproyecto
- Migración en caliente o integraciones automáticas en tiempo real con el ERP legado.
- Especificación funcional detallada, tablas, pantallas o reglas internas de cada módulo (eso se define en el SPEC del módulo, con la plantilla `000D`).
- Movimientos de almacén automáticos provenientes de Servicio técnico, Reparaciones, Fabricaciones o de módulos no construidos (Ventas, Compras, etc.). En v1 los movimientos de entrada y salida son **manuales**.
- Facturación electrónica o cumplimiento normativo avanzado en la primera ola.
- Construcción de módulos declarados fuera de la sección 3.2.
- Operación sin conexión fuera del reporte de campo de Servicio técnico.
- Importación de archivos `.xls`. El formato oficial de v1 es `.xlsx`.
- Registro público de empresas o de usuarios. La primera empresa y el primer administrador se crean con un procedimiento de instalación en el servidor.
- Recuperación de contraseña por correo. Si el único administrador olvida su contraseña, el rescate es CLI de plataforma.
- Fecha retroactiva de documentos o movimientos en línea en v1. El reporte de campo usa `occurred_at` y `confirmed_at`, según la sección 5, punto 5.
- Cuenta única compartida entre empresas, selector de empresa y vinculación de un mismo login a varias empresas.

## 10. Equipo, roles y autoridad de decisión
- **Desarrollo:** Realizado mediante agentes de IA (Grok Bot 4.6 y/o 4.7) bajo la dirección de un agente humano con amplio conocimiento del negocio y perfil principiante en programación.
- **Dueño de decisión:** El agente humano aprueba cambios de alcance, prioridades, reglas de negocio y cualquier modificación que afecte al núcleo o a los contratos compartidos entre módulos.
- **Regla de trabajo:** La IA no debe modificar convenciones comunes ni estructuras del núcleo sin autorización explícita.
- **Regla de módulos:** Ningún módulo se construye sin su especificación propia aprobada, escrita con `000D-Plantilla-SPEC.md`. Ningún cambio a los contratos de la sección 5 se hace “de paso” dentro de un módulo.
- **Aprobación de este paquete:** el dueño autorizó `000A`, `000B`, `000C` y `000D` el 21 de diciembre de 2026. Las correcciones posteriores, incluida la quinta corrección de cuentas por empresa y la sexta corrección, quedan en `docs/CHANGELOG.md`. El dueño autorizó la sexta corrección el 22 de diciembre de 2026. Cualquier cambio posterior a estos documentos requiere autorización explícita del dueño.

## 11. Riesgos principales y mitigaciones
| Riesgo | Mitigación |
| --- | --- |
| **Deriva entre módulos** (estilos o comportamientos distintos por desarrollo asistido por IA) | Contratos compartidos del núcleo (sección 5); fronteras (sección 8); forma compartida; cambios al núcleo solo con autorización explícita; fuente única de verdad entre documentos. |
| **Doble captura prolongada** y fatiga del personal | Plan de transición (sección 13): tope de 6 semanas por módulo, conciliación periódica, criterio de corte y decisión obligatoria del dueño al vencer el tope. |
| **Errores en carga en frío** por catálogos `.xlsx` sucios o duplicados | Plantillas oficiales; validación del archivo completo; regla determinista de Excel (sección 5.1); si hay un error no se inserta ninguna fila; reporte por fila; rechazo de `.xls`. |
| **Archivo de importación o evidencia usado como vía de ataque o de fuga** | Límites de tamaño y filas; inspección previa del ZIP (tamaño descomprimido, macros y vínculos externos); lectura en servidor; almacenamiento por empresa; descarga firmada y temporal, según `000B`. |
| **Alcance que se infla** hacia Ventas/Compras/Finanzas/CFDI | Lista v1 congelada (sección 3); exclusiones (sección 9); cualquier ampliación requiere decisión explícita del dueño. |
| **Tres módulos que se pisan** (Servicio técnico, Reparaciones, Fabricaciones) | Fronteras de la sección 8; cada SPEC detalla el interior y respeta ese borde. |
| **Datos de una empresa visibles en otra** | Catálogos por empresa; aislamiento en base de datos según `000B-Stack Tecnologico.md`; pruebas negativas obligatorias contra PostgreSQL real, según `000C-Harness.md`. |
| **Pestaña que declara una empresa distinta de la sesión** | Contrato 5, punto 1: cada petición declara empresa y sucursal; el servidor exige que la empresa coincida con la cuenta de la sesión. |
| **Administrador de una empresa que opera cuentas de otra empresa** | Contrato 5, punto 14: cada cuenta pertenece a una sola empresa; el administrador solo da de alta, bloquea y restablece cuentas de la suya. |
| **Administrador que conoce la contraseña vigente del empleado** | Contraseña temporal de un solo uso, caducidad a las 72 horas, cambio obligatorio en el primer inicio de sesión, exigencia de la contraseña actual al cambiar la propia, y compuerta de servidor mientras el cambio siga pendiente (sección 5, punto 14). |
| **Cambio del RFC de la empresa por el administrador** | El RFC es llave de login y queda inmutable para el administrador de la empresa. Una corrección, si hace falta, la hace solo el CLI de plataforma (sección 5, punto 1). |
| **Hash de contraseña leído por un SELECT de la aplicación** | Las credenciales viven fuera del alcance de lectura del rol de aplicación. Las funciones que leen o escriben el hash validan el contexto de la transacción. El detalle técnico está en `000B`, sección 4.2. |
| **Usuario autenticado que opera sin permiso, o en sucursal o almacén ajenos** | Permiso de la acción en cada petición; sucursal asignada; almacén autorizado; bloqueo que prevalece sobre el rol. |
| **Acceso por contraseña adivinada o sesión robada** | Contraseña con Argon2id, retención temporal por origen e identificador, sesión de servidor, cookie protegida y defensa CSRF, según `000B`. |
| **Montos que no cuadran al facturar** | Regla estricta de dinero (sección 5.1): decimal exacto, importe de partida = cantidad por valor unitario con hasta 6 decimales, rango del Anexo 20 con la escala escrita conservada en captura, total = redondeo de la suma de esos importes, y un solo servicio de cálculo en el núcleo. |
| **Operación duplicada por reintento o doble clic** | Contrato de idempotencia (sección 5, punto 11): un `client_operation_id` por intento de negocio, único por empresa y ligado al usuario que lo reservó; el reintento devuelve el resultado original y no quema otro folio. Si la primera operación sigue en curso, se responde `409` temporal, sin error interno. Solo el intento vigente cierra la reserva. |
| **Folio repetido o existencia negativa por confirmaciones simultáneas** | Bloqueo de existencias y, al final, de la serie de folios dentro de la misma transacción (sección 5, puntos 5 y 12; detalle técnico en `000B`). Anular una entrada ya consumida se rechaza. |
| **Conciliación imposible entre órdenes y almacén** | Movimiento manual con referencia al folio de la orden de origen, consulta pública de Almacén por esa referencia, y reporte de cruce en el Hito 4, sin que Almacén dependa de los módulos posteriores (sección 8.3). |
| **Dependencia circular entre Almacén y los módulos posteriores** | Almacén solo consume Terceros y Catálogo. Servicio técnico, Reparaciones y Fabricaciones pueden consultar el servicio público de Almacén. El reporte de conciliación se arma en el Hito 4 (sección 8.3). |
| **Hito 1 atrapado en plomería del núcleo** | El Hito 1 se construye por rebanadas (sección 4), sin recortar RLS, dinero ni idempotencia. La importación `.xlsx` pasa al Hito 2. |
| **Falla en planta sin causa diagnosticable** | Código de rastreo generado por el servidor, visible en el mensaje de error, y registro estructurado según `000B-Stack Tecnologico.md`. |
| **Reporte de campo expuesto en un dispositivo perdido** | Cola offline cifrada, ligada a usuario y empresa, y borrada al cerrar sesión, según `000B`. |
| **Técnico que anota la contraseña en el teléfono** porque Android recicló la pestaña | Desbloqueo de la cola con llave ligada al dispositivo cuando el equipo lo permite; la contraseña de sesión sigue siendo el secreto de alta; queda prohibido un PIN corto, según `000B`. |

## 12. Decisiones abiertas
Los principios de este anteproyecto pueden aprobarse con estas decisiones todavía abiertas. Cada una indica qué bloquea.

| Decisión | Bloquea | No bloquea |
| --- | --- | --- |
| Límites de fotos, tamaño de cola y regla de conflicto al sincronizar reportes de campo | Construir el flujo offline de Servicio técnico | El resto de Servicio técnico en línea, y los módulos anteriores |
| Hosting y modelo de despliegue (local, nube, híbrido) | Desplegar | Especificar y construir en entorno de desarrollo |
| Criterios numéricos exactos del corte de doble captura (porcentaje, ventana de días, umbral de desviación) | Ejecutar el corte de un módulo | Construir v1 |
| Elección entre SeaweedFS y MinIO, y estrategia de respaldos | Desplegar | Construir, mientras el acceso a archivos sea S3-compatible |

Las decisiones ya cerradas viven en las secciones 3 a 9 y en el changelog. Esta sección solo lista lo que sigue abierto.

## 13. Plan de transición (doble captura y corte)
- **Qué se opera en paralelo:** los procesos de v1 que aún existan en el legado y los nuevos que solo vivan en el sistema nuevo.
- **Conciliación:** semanal sobre existencias, movimientos de almacén y estados de órdenes de servicio, reparación y fabricación según aplique. El movimiento manual de almacén que cubra una de esas órdenes lleva la referencia de origen de la sección 8.3. En el Hito 3 esa referencia queda capturada y consultable. El reporte que cruza esas órdenes contra esos movimientos se construye en el Hito 4, con los servicios públicos de esos módulos y la consulta pública de Almacén.
- **Criterio de corte por módulo:** un módulo de v1 deja la doble captura cuando, durante un periodo acordado, las operaciones relevantes cierran de forma consistente solo en el sistema nuevo y la conciliación no muestra desviaciones materiales. Los números exactos de ese criterio siguen abiertos (sección 12).
- **Tope de duración:** la doble captura de un módulo dura como máximo **6 semanas**, contadas desde el primer día en que ese módulo opera en el sistema nuevo. La conciliación es semanal dentro de ese plazo.
- **Al vencer el tope:** el dueño decide, por escrito, una de estas tres salidas: cortar la doble captura, extender el plazo con fecha nueva, o pausar el módulo. Seguir capturando en paralelo sin esa decisión no está permitido.
- **Dueño del corte:** decisión de negocio (agente humano), no de desarrollo.
- **Carga inicial:** solo mediante plantillas validadas y la regla de todo o nada; la primera carga exitosa de catálogos maestros (terceros, productos/servicios) es prerequisito para operar Almacén y los módulos de servicio, reparación y fabricación. Si un catálogo supera el tope de `000B`, sección 5, se parte en varios archivos.

## 14. Cierre del anteproyecto
El dueño autorizó este anteproyecto el 21 de diciembre de 2026. Las correcciones posteriores están en `docs/CHANGELOG.md`. El SPEC vigente del núcleo es `docs/SPEC-NUCLEO.md`, aprobado por Luis el 22 de diciembre de 2026. `docs/001A-spec_nucleo.md` es solo el rastro del borrador. La construcción del núcleo ya puede empezar, por rebanadas, según la sección 4 y los frenos de `000C`. El 22 de diciembre de 2026 Luis declaró el Hito 1 operable y cerró la decisión de RFC de terceros: vive en las secciones 7 y 8.1. El mismo día cerró la política de costeo, costo promedio, y la regla de anulación de entrada sin lote: viven en las secciones 3, 5 y 8.3. El 23 de diciembre de 2026 Luis aprobó `docs/SPEC-ALMACEN.md`. Esa aprobación no construye código por sí sola, no activa `inventory` y no declara el Hito 3 operable. Las demás decisiones de la sección 12 siguen abiertas. Los pendientes de `000B` sección 8 también siguen abiertos.

## 15. Mapa de documentos
El paquete de gobernanza vive en `docs/`. El código, cuando exista, vive en `src/`. El índice de la raíz es `README.md`.

| Archivo | Para qué sirve |
| --- | --- |
| `docs/CHANGELOG.md` | Historial de correcciones autorizadas. No redefine contratos. |
| `docs/000A-Anteproyecto.md` | Alcance, contratos de negocio, glosario, fronteras y decisiones abiertas. Fuente de las reglas de negocio. |
| `docs/000B-Stack Tecnologico.md` | Tecnología congelada, carpetas, aislamiento, autenticación y reglas técnicas. Fuente de las reglas técnicas. |
| `docs/000C-Harness.md` | Frenos de trabajo para la IA y evidencia mínima para cerrar una tarea. Cita `000A` y `000B`; no redefine sus parámetros. |
| `docs/000D-Plantilla-SPEC.md` | Estructura obligatoria de la especificación de cada módulo. |
| `docs/000E-Arranque-local.md` | Cómo se levanta el entorno de desarrollo. |
| `docs/SPEC-NUCLEO.md` | SPEC vigente del núcleo, aprobado por Luis el 22 de diciembre de 2026. Autoriza la construcción del núcleo, por rebanadas, según la sección 4 y los frenos de `000C`. |
| `docs/SPEC-TERCEROS.md` | SPEC vigente de Terceros, aprobado por Luis el 22 de diciembre de 2026. |
| `docs/SPEC-CATALOGO.md` | SPEC vigente de Catálogo, aprobado por Luis el 22 de diciembre de 2026. |
| `docs/SPEC-ALMACEN.md` | SPEC vigente de Almacén, aprobado por Luis el 23 de diciembre de 2026. |
| `docs/001A-spec_nucleo.md` | Rastro histórico del borrador del SPEC del núcleo. No es el contrato vigente. |
| SPEC de cada módulo | Detalle interno del módulo. Se crea en `docs/` cuando toque especificarlo. El nombre de aprobación sigue `000D`. |
