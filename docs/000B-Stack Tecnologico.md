# 000B — Arquitectura y Stack Tecnológico (ERP Modular)

**Estado:** autorizado por el dueño de decisión el 21 de diciembre de 2026. Séptima corrección del 22 de diciembre de 2026. El historial vive en `docs/CHANGELOG.md`. El SPEC vigente del núcleo es `docs/SPEC-NUCLEO.md`, aprobado por Luis el 22 de diciembre de 2026. `docs/001A-spec_nucleo.md` es solo el rastro del borrador. La construcción del núcleo ya puede empezar, por rebanadas, según `000A` sección 4 y los frenos de `000C`. Los pendientes de la sección 8 siguen abiertos. Las decisiones de `000A` sección 12 también siguen abiertas.  
**Archivo:** `docs/000B-Stack Tecnologico.md`  
**Depende de:** `docs/000A-Anteproyecto.md`.

**Fuente única de verdad:** este archivo cierra la tecnología y las reglas técnicas. Las reglas de negocio, el Anexo 20 y los roles viven en `000A`. `000C`, `000D` y cada SPEC citan estas secciones.

## 1. Propósito del documento
Definir **con qué** tecnología y bajo qué reglas de arquitectura se construirá el ERP definido en `000A-Anteproyecto.md`, para evitar deriva entre módulos, librerías improvisadas y acoplamientos indebidos durante el desarrollo asistido por IA (Grok Bot 4.6 / 4.7).

---

## 2. Stack tecnológico oficial (congelado)

Se congelan las **líneas mayores**. Un parche de seguridad dentro de la misma línea mayor se aplica en cuanto esté disponible; se informa al dueño. Un cambio de línea mayor, o adoptar una versión candidata (release candidate), requiere ADR y OK explícito del dueño.

| Capa | Tecnología | Línea congelada | Uso / Regla |
| --- | --- | --- | --- |
| **Runtime** | Node.js | 24 LTS | Entorno de desarrollo y de ejecución. Las rutas de negocio corren en runtime Node.js. Prohibido el runtime Edge para autenticación, RLS, dinero, folios, existencias o importación. Node.js 24 no incluye parser ZIP en la biblioteca estándar. |
| **Gestor de paquetes** | `pnpm` | 10 | Único gestor permitido. Prohibido mezclar `npm` o `yarn`. |
| **Lenguaje** | TypeScript | 5.9, modo `strict` | TypeScript 6 o 7 no se adopta en v1 sin ADR. Next.js 16 documenta TypeScript 5.1 como mínimo. |
| **Frontend / PWA** | Next.js (App Router) + React | Next.js 16, React 19.2 | Interfaz web unificada. PWA **solo** en reportes de campo de Servicio técnico. El nonce de CSP exige renderizado dinámico. Queda prohibido `cacheComponents` / PPR mientras el CSP use nonce. El nonce y el `request_id` se generan en `proxy.ts`, según la sección 4.1. |
| **UI / Estilos** | Mantine UI | Mantine 9 | Única fuente de componentes, formularios, tablas, modales, layout y tema compartido. Layout y espaciado usan `Stack`, `Group`, `Flex`, `Grid` y las props de Mantine. Prohibido un segundo design system. Prohibido agregar Tailwind u otra librería de utilidades CSS sin ADR y OK del dueño. Prohibido resolver un choque de estilos con `!important`. |
| **Backend / API** | TypeScript: Route Handlers delgados + servicios de dominio | — | Los Route Handlers validan entrada, llaman servicios de dominio y responden. Toda mutación o consulta de negocio pasa por servicios tipados. En v1 quedan prohibidas las Server Actions. Toda mutación de empresa vive en `/api/t/{tenantId}/...`. |
| **Validación en frontera** | Zod | 4 | Esquemas de entrada y salida antes de tocar base de datos o cola offline. Importes y cantidades se validan como texto decimal, no como `number`. |
| **Dinero y cantidades** | `decimal.js` | 10 | Única librería de cálculo. Todo importe, costo y cantidad pasa por el servicio de dinero del núcleo. Regla de negocio en `000A`, sección 5.1. |
| **Contraseñas** | `argon2` | 0.45 | Único hash permitido: Argon2id. Prohibido MD5, SHA, bcrypt de ronda baja o guardar la contraseña en claro. |
| **ORM / migraciones** | Drizzle ORM | 0.45 estable | Acceso a PostgreSQL y migraciones versionadas; respetar RLS y `tenant_id`. Drizzle 1.0 no se usa mientras siga en release candidate. Las migraciones corren con el rol de migración, no con el rol de la aplicación. Drizzle Kit genera tablas, columnas e índices. `FORCE ROW LEVEL SECURITY`, `REVOKE`, `GRANT` por columna o por tabla, funciones `SECURITY DEFINER`, triggers `BEFORE UPDATE` y vistas `WITH (security_invoker = true)` viven en migraciones SQL propias, revisadas, según la sección 4.2. Queda prohibido dar por aplicada una de esas piezas solo porque existe en el esquema TypeScript. |
| **Lectura Excel** | `read-excel-file` | 9 | Único lector de celdas. Solo `.xlsx`. Cantidad, costo, valor unitario e importe se leen como texto mediante `parseNumber: (texto) => texto`. Declarar esas columnas como `String` en el esquema **no basta**, porque la librería convierte antes la celda numérica a `number` y después a texto. `parseNumber` aplica a celdas numéricas sin formato de fecha. Una celda con formato de fecha llega como `Date`. Una fecha serial sin formato llega como texto serial. El motor lee crudo y Zod valida después, según `000A` §5.1. Antes de parsear, se inspecciona el ZIP. El parseo corre fuera del hilo principal. Prohibido `xlsx` y `exceljs`. El motor se construye en el Hito 2. |
| **Inspección ZIP** | `yauzl` | 3 | Única librería para leer el directorio central del `.xlsx` antes de parsear celdas. No extrae el libro completo. Prohibido un parser ZIP casero. Prohibido subir a Node.js 26 solo para obtener la API experimental de ZIP. |
| **Autenticación / sesión** | Sesión en Valkey + cookie `__Host-` `httpOnly`, `Secure` y `SameSite=Lax` | — | La sesión guarda al usuario y a la empresa de su cuenta. Cada petición declara la empresa en la ruta y el servidor exige que coincida con la sesión. La sucursal, cuando aplique, viaja en `X-Branch-Id`. Sin JWT de larga vida en el cliente como fuente de verdad. Duración: 12 horas por inactividad y tope absoluto de 24 horas. El detalle está en las secciones 4.4 y 4.8. |
| **Base de datos** | PostgreSQL + Row-Level Security (RLS) | PostgreSQL 18 | Aislamiento obligatorio por empresa (`tenant_id`). Toda tabla con datos de empresa usa `ENABLE` y `FORCE ROW LEVEL SECURITY`. PostgreSQL 19 no se adopta en v1 sin ADR. |
| **Pooling** | PgBouncer | Modo transacción | Obligatorio al desplegar. En el arranque local inicial no se levanta (`000E`). El cliente usa `prepare: false` desde el primer día. El contexto de empresa se fija dentro de cada transacción (sección 4). |
| **Caché / sesiones** | Valkey | 8.0 | Sesiones, índice `user_sessions:{userId}`, CSRF de sesión, retención de login por origen, RFC e identificador, y cachés cortos. El CSRF anónimo de login no se guarda en Valkey. El límite de tasa de GET `/login` no usa Valkey: vive en memoria de `proxy.ts`, con tope de entradas según la sección 4.8. La cola offline de campo no vive en Valkey: vive en el dispositivo, según la sección 6. La política de memoria no expulsa sesiones vivas. |
| **Archivos / evidencias** | Almacenamiento S3-compatible (SeaweedFS o MinIO) | API S3 única | Fotos, evidencias y adjuntos de importación. Un solo cliente S3 para todos los módulos. Cubo privado. Llave de objeto con prefijo de empresa. Descarga solo con URL firmada de vida corta, después de comprobar permiso. La elección entre SeaweedFS y MinIO se hace antes de desplegar. |
| **Proxy / TLS** | Caddy | 2 | HTTPS y enrutamiento. HTTPS es prerequisito de PWA instalable y de cookie `Secure`. Desarrollo y pruebas en red local, incluido Android, pasan por Caddy con TLS local. Queda prohibido quitar el prefijo `__Host-` o el atributo `Secure` para destrabar HTTP. Next.js no se publica directo a internet. Nginx no se usa en v1 sin ADR. |
| **Pruebas** | Vitest | 5 | Flujo principal y pruebas negativas. Node.js 24 cubre el mínimo de Vitest 5. Las pruebas de aislamiento Empresa A / Empresa B corren contra PostgreSQL real, con el rol de aplicación y RLS activos. Prohibido mockear la base, Drizzle o las políticas RLS en esas pruebas. |
| **Registro / rastreo** | `pino` | 10 | Logging estructurado en JSON. El servidor genera siempre el `request_id`. Ese identificador viaja en los logs y se muestra al usuario como código de rastreo cuando algo falla. El reintento idempotente legítimo se registra aquí, no en la bitácora de negocio. |
| **CSP de overlays** | `get-nonce` | 1.0 | `setNonce` en el provider de Mantine. Sin eso, el modal inyecta un `<style>` sin nonce y el CSP lo bloquea. |
| **Calidad** | TypeScript `strict`, ESLint con `eslint-config-next`, `dependency-cruiser` | ESLint 9 | `dependency-cruiser` es obligatorio, no un ejemplo. Impide imports cruzados entre módulos. |

La librería concreta de Service Worker / PWA **no** queda elegida en este documento. Se decide con ADR y OK del dueño antes de construir el reporte de campo sin conexión. Hasta entonces no se agrega esa dependencia.

---

## 3. Arquitectura modular (sin clonar Odoo)

### 3.1 Forma compartida
Un shell común: layout, barra con la empresa de la sesión y sucursal activa para folios, navegación, tabla estándar, ficha estándar y ubicación consistente de botones. Base: Mantine + tema único. El almacén activo, cuando exista, lo define el módulo de Almacén; no sustituye a la sucursal. No hay selector de empresa: para operar otra empresa se cierra sesión y se entra con la cuenta de esa empresa.

Identificadores de código, tablas, columnas y carpetas en **inglés**. Textos, etiquetas y mensajes al usuario en **español**.

### 3.2 Mapa de carpetas
Una sola aplicación. Cada módulo vive en su carpeta y no importa archivos internos de otro módulo. Los documentos de gobernanza viven en `docs/` y no forman parte de `src/`. El código no los importa. `dependency-cruiser`, ESLint y TypeScript miran `src/`.

```
docs/                     paquete de gobernanza: 000A, 000B, 000C, 000D, CHANGELOG y SPEC
src/core/                 núcleo: identidad, autenticación, permisos, bitácora, folios, moneda, dinero, importación, idempotencia, rastreo, archivos, shell
src/modules/partners/     Terceros
src/modules/catalog/      Catálogo de productos y servicios
src/modules/inventory/    Almacén
src/modules/field-service/ Servicio técnico
src/modules/repairs/      Reparaciones
src/modules/manufacturing/ Fabricaciones
src/app/                  rutas Next.js; solo componen pantallas y llaman servicios
src/jobs/                 trabajos de limpieza; proceso distinto del servidor web
```

Cada módulo contiene su manifiesto, permisos, migraciones, servicios de dominio, servicio público y pantallas. El núcleo es el único que puede ser importado por todos los módulos. Un módulo puede importar el **servicio público** de otro módulo; no puede importar sus tablas, pantallas ni servicios internos.

### 3.3 Regla de comunicación
Un módulo **no puede** consultar ni mutar tablas internas de otro módulo. La interacción permitida es:
1. Contratos del núcleo (`000A`, sección 5).
2. Servicio público del módulo proveedor, declarado en el SPEC de ese módulo.

`dependency-cruiser` valida esta frontera en cada cierre de tarea.

### 3.4 Activación desde el módulo maestro
Un módulo declarado solo se habilita por empresa desde el módulo maestro, respetando roles, permisos y bloqueos. El módulo maestro es la gobernanza del núcleo.

---

## 4. Aislamiento multiempresa, autenticación y auditoría

### 4.1 Orden obligatorio de cada petición
1. En `proxy.ts`, runtime Node.js, generar el `request_id` y el nonce de CSP de esa petición. Reenviar ambos hacia la aplicación. No se acepta un `request_id` enviado por el cliente. El matcher de `proxy.ts` cubre páginas y `/api`, incluido `/login`. Excluye `/_next/static`, `/_next/image`, `favicon.ico` y estáticos con extensión de imagen. En GET `/login`, `proxy.ts` aplica el límite de tasa por origen en memoria del proceso, emite o reutiliza la cookie `__Host-` del CSRF anónimo y reenvía siempre el token vigente al Server Component en la cabecera interna `x-login-csrf-token`, según la sección 4.8. Cualquier valor de `x-login-csrf-token` enviado por el cliente se ignora y se sustituye, igual que el `request_id`. `proxy.ts` no lee Valkey, no abre PostgreSQL y no resuelve sesión.
2. Aplicar las cabeceras de seguridad de la sección 4.9, incluido el nonce de CSP de esa petición. Abrir el registro estructurado con ese `request_id`.
3. Si la petición es login, aplicar la sección 4.8 y terminar este flujo en la creación de sesión.
4. Leer la cookie de sesión y resolver la sesión en Valkey. Sin sesión válida, rechazar. La sesión identifica al usuario y a la empresa de su cuenta.
5. Si la petición muta estado, validar CSRF según la sección 4.8. Un GET no muta estado.
6. Leer la empresa declarada en la ruta `/t/{tenantId}/...` o `/api/t/{tenantId}/...` y, cuando la operación lleve folio o sucursal, la sucursal declarada en la cabecera `X-Branch-Id` de esa misma petición. Si la petición no declara empresa cuando la operación la exige, responder `400`. Si exige sucursal y falta `X-Branch-Id`, responder `400`. Si la empresa declarada no coincide con la empresa de la sesión, responder `403`.
7. Si la petición es una mutación sujeta a idempotencia, exigir `client_operation_id`.
8. Si la mutación es idempotente, el único camino permitido es `runIdempotentTenantTx`. Ese orquestador abre la transacción corta de reserva: fijar contexto según el paso 10, reservar, consultar o retomar el `client_operation_id` según la sección 4.5 y confirmar esa transacción **antes** de abrir la transacción del efecto de negocio. Si ya terminó con el mismo contenido, devolver el resultado original y no repetir el efecto. Si sigue en curso, responder `409`. Si el contenido es distinto, o el identificador pertenece a otro usuario, rechazar. Si esta petición reserva o retoma la llave, obtiene el `attempt_id` vigente. Un módulo no arma a mano el ciclo de reserva, efecto y cierre. Si la mutación declara `prepare`, esa fase corre después de confirmar la reserva y **antes** de `runInTenantTx`, fuera de toda transacción SQL. En una importación `.xlsx`, `prepare` es el `worker_thread` de la sección 5. Esa fase no abre PostgreSQL y no corre dentro de `runInTenantTx`. Si `prepare` falla o el worker vence, se libera la reserva en una transacción corta nueva, cercada por `attempt_id`, y se responde el rechazo. Solo un archivo válido abre la transacción de inserción.
9. Abrir la transacción de la consulta o del efecto de negocio. Toda lectura o escritura de empresa corre dentro de `runInTenantTx`, o dentro de `runIdempotentTenantTx` cuando la mutación es idempotente. El permiso de la acción es parámetro obligatorio de esas dos firmas, según el SPEC del núcleo. Omitirlo es un error de compilación.
10. Dentro de esa transacción, fijar primero `set_config('app.user_id', <usuario>, true)` y después `set_config('app.tenant_id', <empresa de la sesión>, true)`. Cuando aplique, fijar también `set_config('app.branch_id', <sucursal declarada>, true)`. El tercer argumento `true` limita el valor a la transacción. Comprobar que la cuenta y la empresa no están bloqueadas. Comprobar que la cuenta no tiene pendiente el cambio de contraseña temporal; si lo tiene, rechazar, salvo que la operación sea el cambio de propia contraseña o el cierre de sesión. Comprobar que la sucursal, si aplica, pertenece a esa empresa y está asignada al usuario. Volver a comprobar el permiso de la acción y que el módulo esté activo. Pertenecer a la empresa no sustituye el permiso.
11. Solo si la operación es nueva y mueve existencia: comprobar que el almacén está autorizado para el usuario; bloquear las filas de existencia con `SELECT ... FOR UPDATE` antes de descontar o aumentar. Si hay varias partidas, bloquear siempre en el mismo orden: `warehouse_id`, `product_id`, `lot_id`. Una salida que dejaría existencia negativa se rechaza. Una anulación cuyo contra-movimiento dejaría existencia negativa también se rechaza.
12. Ejecutar la consulta o la mutación de negocio. RLS usa ese contexto. Folios, bitácora e idempotencia usan el mismo `tx`.
13. Solo si la operación es nueva y emite folio: bloquear la fila de esa serie con `SELECT ... FOR UPDATE`, asignar el siguiente número e incrementar el consecutivo. El folio se toma al final, después de validar existencias y reglas de negocio.
14. Si la mutación es idempotente, marcar la llave como `completed` y guardar la respuesta, dentro de esta misma transacción, solo si `status = 'in_progress'` y `attempt_id` es el de este intento. Si esa actualización afecta 0 filas, se revierte toda la transacción.
15. Confirmar o revertir la transacción de negocio. Si se revierte, liberar la reserva `in_progress` solo cuando `attempt_id` sigue siendo el de este intento. Esa liberación **no** usa la transacción revertida: abre una transacción corta nueva, con el mismo contexto de empresa y usuario. Un módulo no llama `release` sobre una `tx` ya abortada.
16. Responder. Si hay error visible, incluir el código de rastreo (`request_id`).

Prohibido fijar `tenant_id` en la sesión de PostgreSQL fuera de la transacción: con PgBouncer en modo transacción ese valor no es confiable y puede filtrar datos de otra empresa.

El login no usa el camino de los pasos 6 a 15. Tiene su propio camino cerrado en las secciones 4.2 y 4.8. Queda prohibido abrir una política `USING (true)` en `users` o `tenants` para “hacer que el login funcione”.

`GET /api/health` no recorre este flujo de negocio. Responde si el proceso está vivo. No lee datos de empresa, no escribe Valkey y no exige sesión.

### 4.2 Reglas de base de datos
- Hay tres roles de PostgreSQL. El rol de migración es dueño de las tablas, tiene `BYPASSRLS` y no lo usa la aplicación ni el proceso web. Ese `BYPASSRLS` es necesario porque `FORCE ROW LEVEL SECURITY` también sujeta al dueño, y el login, el bootstrap, el CLI de plataforma y la función `SECURITY DEFINER` no pueden depender de una política abierta. El rol de la aplicación no es dueño, no es `superuser` y no tiene `BYPASSRLS`. El rol de trabajos tiene `BYPASSRLS`, no es dueño, no es `superuser` y solo existe para los trabajos de limpieza de las secciones 4.5 y 4.10. Sus credenciales no viven en el proceso web.
- Toda tabla con datos de empresa ejecuta `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY`. `users`, `user_credentials` y `tenants` también usan `ENABLE` y `FORCE ROW LEVEL SECURITY`. `users` lleva `tenant_id`. El RFC se guarda ya normalizado: `rfc = UPPER(TRIM(rfc))`, con `UNIQUE (rfc)`. El login se guarda ya normalizado: `login = LOWER(TRIM(login))`, con `UNIQUE (tenant_id, login)`. La normalización ocurre en el servidor antes del rate limit y antes de SQL.
- Drizzle Kit no sustituye la migración SQL propia. Cada tabla nueva del esquema `public` cierra, en SQL revisado, `ENABLE` y `FORCE ROW LEVEL SECURITY`, las políticas, los `GRANT` y `REVOKE` que correspondan, y el trigger `BEFORE UPDATE` cuando la tabla tiene ciclo de vida. Al arrancar la suite, y al cerrar una tarea que toque migraciones, una aserción consulta `pg_class` y exige `relrowsecurity = true` y `relforcerowsecurity = true` en toda tabla de datos de empresa, y también en `users`, `user_credentials` y `tenants`.
- Queda prohibida una vista sobre datos de empresa sin `WITH (security_invoker = true)`. El dueño de las vistas de migración es el rol de migración, que tiene `BYPASSRLS`. Una vista sin esa opción se evalúa con los privilegios del creador y puede devolver filas de otra empresa. En v1 se prefiere no crear vistas de datos de empresa. Si una vista hace falta, lleva `security_invoker = true` y la prueba de aislamiento la consulta con el rol de aplicación.
- Toda tabla operativa incluye `tenant_id`, usuario creador y `created_at`. Las tablas que se modifican incluyen también `updated_by` y `updated_at`. Las tablas de solo agregado (`audit_logs`, `platform_audit_logs`, kardex) no llevan columnas de modificación. `audit_logs` lleva `metadata jsonb` opcional. Incluye `branch_id` cuando el documento lleva folio de esa sucursal. Las tablas de existencia y de movimiento de inventario incluyen `warehouse_id` cuando el SPEC de Almacén las defina. En negocio, `tenant_id` es la empresa, `branch_id` es la sucursal del folio y `warehouse_id` es el almacén de la existencia.
- Las políticas RLS de datos de empresa usan `USING` y `WITH CHECK` sobre `tenant_id` igual al contexto de la transacción. Sin `app.tenant_id`, esas consultas no devuelven filas y la escritura falla.
- El hash de la contraseña vive en `user_credentials`, no en `users`. `user_credentials` lleva `tenant_id`, `user_id`, `password_hash` y `temporary_expires_at`. `users` conserva `must_change_password`, porque el paso 10 de la sección 4.1 debe leer esa marca sin tocar el hash. El rol de la aplicación no tiene `SELECT`, `INSERT`, `UPDATE`, `DELETE` ni `TRUNCATE` sobre `user_credentials`. Un `SELECT` directo del rol de aplicación sobre `users` no puede devolver un hash, porque esa columna no existe en `users`. Un `SELECT` sobre `user_credentials` falla por privilegio.
- El login todavía no tiene sesión. El servicio de autenticación obtiene credenciales **solo** mediante una función `SECURITY DEFINER` mínima, cuyo dueño es el rol de migración, con `search_path` fijo, que recibe el RFC ya normalizado y el identificador ya normalizado y devuelve únicamente `id`, `tenant_id`, `password_hash`, `status` de la cuenta, `tenant_status`, si la cuenta debe cambiar la contraseña y si la contraseña temporal ya caducó. Si `tenant_status` es `suspendida`, el login se rechaza y no se crea sesión. El mensaje no revela si la empresa existe. Las migraciones ejecutan `REVOKE ALL ON FUNCTION ... FROM PUBLIC` y `GRANT EXECUTE ON FUNCTION ... TO` el rol de la aplicación. El rol de la aplicación puede ejecutar esa función. `PUBLIC` no puede ejecutarla.
- El alta, el restablecimiento y el cambio de propia contraseña escriben el hash solo mediante funciones `SECURITY DEFINER` mínimas, con el mismo dueño, el mismo `search_path` fijo y el mismo `REVOKE FROM PUBLIC`. Esas funciones corren dentro de la transacción autenticada, después de fijar `app.user_id` y `app.tenant_id`. Si falta cualquiera de esos dos valores, o llega vacío, la función rechaza. El dueño de esas funciones tiene `BYPASSRLS`: el aislamiento lo impone el SQL de la función, no TypeScript.
- El alta y el restablecimiento pueden recibir el `user_id` de la cuenta destino. El SQL exige que esa cuenta exista y que su `tenant_id` sea igual a `current_setting('app.tenant_id', true)::uuid`. Un `user_id` de otra empresa se rechaza. El permiso de administrador se comprueba en el servidor; el aislamiento entre empresas lo comprueba PostgreSQL.
- El cambio de propia contraseña no recibe `tenant_id` ni `user_id`. Escribe solo la fila cuyo `tenant_id` es `current_setting('app.tenant_id', true)::uuid` y cuyo `user_id` es `current_setting('app.user_id', true)::uuid`. Antes de ese cambio, el servicio lee el hash propio **solo** mediante `auth_get_own_credential_hash()`, función `SECURITY DEFINER` mínima, con el mismo dueño, el mismo `search_path` fijo y el mismo `REVOKE FROM PUBLIC`. Esa función no recibe parámetros de usuario ni de empresa. Lee exclusivamente `current_setting('app.tenant_id', true)` y `current_setting('app.user_id', true)` y devuelve solo el hash de la sesión actual. Argon2id verifica la contraseña actual en Node.js contra ese hash. El cambio de propia contraseña exige comprobar antes la contraseña actual. Las funciones de escritura no devuelven el hash al listar o editar cuentas.
- Contexto de una petición autenticada: dentro de la transacción se fija primero `app.user_id` y después `app.tenant_id`. Una fila de usuario es visible solo si pertenece a la empresa del contexto. El rol de la aplicación no lista usuarios de otras empresas. El hash de la contraseña no sale de las funciones de autenticación, de lectura propia y de escritura de credenciales.
- Sucursales asignadas y `audit_logs`, con empresa declarada, siguen la regla de `tenant_id`. Sin contexto válido, no hay filas.
- `platform_audit_logs` no lleva `tenant_id` obligatorio. El rol de la aplicación no tiene `SELECT`, `UPDATE`, `DELETE` ni `TRUNCATE` sobre esa tabla. El `INSERT` ocurre solo mediante una función `SECURITY DEFINER` mínima, con `REVOKE FROM PUBLIC`. El CLI de plataforma consulta esa bitácora con el rol de migración.
- La tabla de operaciones idempotentes guarda `tenant_id`, `user_id`, `client_operation_id`, huella SHA-256 del contenido, estado (`in_progress` o `completed`), `attempt_id`, `lease_until` y resultado. La unicidad es por empresa e identificador de operación: `UNIQUE (tenant_id, client_operation_id)`. `user_id` se guarda para ligar la reserva a quien la creó. La reserva usa `INSERT ... ON CONFLICT (tenant_id, client_operation_id) DO NOTHING RETURNING *`. Si no devuelve fila, se lee el registro existente, se compara `user_id` y `payload_hash`, se escribe el rechazo en `audit_logs` y se confirma esa transacción corta. Queda prohibido capturar el error `23505` y escribir después en la misma transacción: PostgreSQL la deja abortada (`25P02`).
- Si la reserva existente está `in_progress` y `lease_until` ya venció, la retoma es un solo `UPDATE ... WHERE tenant_id = $1 AND client_operation_id = $2 AND status = 'in_progress' AND lease_until <= now() RETURNING *`. Esa sentencia asigna un `attempt_id` nuevo y un `lease_until` nuevo. Si dos reintentos llegan al mismo tiempo, solo uno obtiene la fila. Queda prohibido leer el vencimiento y después actualizar en otra sentencia.
- `payload_hash` es el SHA-256 de una serialización canónica. En una mutación JSON, el objeto se serializa con llaves ordenadas en cada nivel, sin espacios insignificantes, y se excluye `client_operation_id`. Los importes y las cantidades entran como el texto decimal aceptado. En una importación `.xlsx`, la huella es el SHA-256 del archivo, más `moduleKey` y la empresa. Un reintento con otro orden de llaves y el mismo contenido no se trata como conflicto.
- La reserva `in_progress` se confirma en una transacción corta **anterior** a la transacción del efecto de negocio, con contexto RLS de empresa y usuario. Así una segunda petición concurrente puede ver `in_progress` y responder `409`. El `completed` se escribe dentro de la transacción del efecto de negocio, cercado por `attempt_id`.
- La existencia se bloquea con `SELECT ... FOR UPDATE` dentro de la transacción que confirma, después de resolver el `client_operation_id` y **antes** del folio. La serie de folios se bloquea al final de esa misma transacción, justo antes de emitir el número. Prohibido emitir folio o mover existencia leyendo el valor, soltando la fila y escribiendo después.
- Si un movimiento bloquea varias existencias, los `SELECT ... FOR UPDATE` se adquieren siempre en orden determinista: `warehouse_id`, `product_id`, `lot_id`. Prohibido bloquear en el orden de captura de las partidas. El folio nunca se bloquea antes que las existencias.
- Semillas, scripts y pruebas de aplicación sin contexto de empresa fallan cerrado. No existe “empresa 1” por defecto. El script de bootstrap y el CLI de plataforma corren con el rol de migración, en el servidor.
- Cliente PostgreSQL con `prepare: false`.
- La primera empresa y el primer administrador se crean con un script de instalación ejecutado en el servidor, con el rol de migración. No existe un endpoint público de registro. El alta posterior de empresas, la corrección de RFC, la suspensión o reactivación de una empresa y el restablecimiento de emergencia de un administrador son CLI de plataforma, con el rol de migración. El CLI de plataforma tiene acceso a Valkey para recorrer `user_sessions:{userId}` al suspender una empresa o al rescatar un administrador. En v1 no hay panel web de superadministrador. El administrador de la empresa no cambia el RFC ni suspende su propia empresa.
- Las migraciones del núcleo ejecutan `REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM` el rol de la aplicación. Ese rol conserva `INSERT` y `SELECT` sobre `audit_logs`. Sobre `platform_audit_logs` el rol de la aplicación no tiene `SELECT`, `INSERT`, `UPDATE`, `DELETE` ni `TRUNCATE`; el alta ocurre solo por la función `SECURITY DEFINER`. Sobre kardex, cuando esa tabla exista, se revoca `UPDATE`, `DELETE` y `TRUNCATE`. Un `GRANT` amplio por defecto no sustituye esta revocación.
- En tablas de documentos con ciclo de vida (`borrador`, `confirmado`, `anulado`, `descartado`) el rol de la aplicación conserva `UPDATE` para editar borradores y para las transiciones controladas. Esas tablas revocan `DELETE` y `TRUNCATE`. Un trigger `BEFORE UPDATE` impide reescribir una fila `confirmado`, `anulado` o `descartado`, salvo la transición `confirmado` → `anulado` con motivo.
- El rol de la aplicación no tiene `DELETE` sobre `idempotency_keys`. Esa baja la hace solo el rol de trabajos.

### 4.3 Moneda, dinero, bitácora y no borrado
- La moneda base (MXN) y la reserva de `currency_code` y `exchange_rate` viven en el contrato del núcleo (`000A`, sección 5).
- Cantidad, costo unitario, valor unitario e importe de partida: `NUMERIC(18,6)`. Total de documento en MXN: `NUMERIC(18,2)`.
- Cada campo de partida guarda también su escala escrita (entero de 0 a 6). En captura o importación, esa escala sale del texto decimal aceptado. En un valor calculado, la escala es 6. Esa escala es la que usan el Anexo 20, cuando aplica según `000A` sección 5.1, y más adelante el CFDI. Queda prohibido inferirla del texto que PostgreSQL devuelve al leer `NUMERIC(18,6)`.
- El importe de partida, el rango del Anexo 20, el costo interno calculado, el redondeo del total y el viaje como texto decimal siguen `000A`, sección 5.1. Este archivo no reescribe esa fórmula.
- Drizzle lee esas columnas como texto. El servicio las convierte a `decimal.js`. No se convierten a `number`. Al devolverlas por API, se emiten con la escala escrita guardada, sin rellenar a 6 decimales, salvo un valor calculado.
- Prohibido `float`, `double`, `real`, `number` de JavaScript y `parseFloat` en cualquier cálculo o guardado de dinero, costo o cantidad.
- Bitácora inmutable: los eventos de empresa de `000A`, sección 6.3.1, van a `audit_logs`. Los eventos de identidad de `000A`, sección 6.3.2, van a `platform_audit_logs`. La inmutabilidad se sostiene también con la revocación de privilegios de la sección 4.2.
- Movimientos y documentos confirmados o descartados no se eliminan. Toda corrección de un confirmado usa contra-movimiento o anulación auditable. Un borrador nunca confirmado pasa a `descartado`.
- Prohibido `DELETE` sobre kardex, documentos confirmados, documentos descartados y bitácora.

### 4.4 Sesión
- Cookie de sesión con prefijo `__Host-`, `httpOnly`, `Secure`, `SameSite=Lax`, `Path=/` y sin atributo `Domain`. Desarrollo y pruebas en red local, incluido Android, usan Caddy con TLS local para que el navegador acepte esa cookie. Queda prohibido quitar `__Host-` o `Secure` para operar en HTTP.
- La sesión vive en Valkey. Cerrar sesión invalida esa sesión en el servidor.
- Al iniciar sesión se emite un identificador de sesión nuevo. El identificador anterior, si existía, queda inválido.
- La sesión guarda al usuario y a la empresa de su cuenta. Cada petición de datos declara esa empresa en la ruta `/t/{tenantId}/...`. Si la ruta declara otra empresa, se rechaza.
- Para operar otra empresa se cierra sesión y se entra con la cuenta de esa empresa.
- Valkey mantiene el set `user_sessions:{userId}` con los identificadores de sesión vivos de esa cuenta. Bloquear la cuenta, restablecer la contraseña o cambiar la propia contraseña recorre ese set y borra esas sesiones, sin `SCAN`. El cambio de propia contraseña conserva y rota solo la sesión desde la que se hizo el cambio.
- Al suspender una empresa, el servidor lista las cuentas de esa empresa con el contexto de esa empresa y recorre `user_sessions:{userId}` de cada una, sin `SCAN`. v1 no exige un índice `tenant_sessions:{tenantId}`. Aunque una sesión residual no se hubiera borrado, el paso 10 de la sección 4.1 rechaza la empresa bloqueada.
- La sesión vence a las 12 horas de inactividad y, aunque haya actividad, a las 24 horas desde su creación. Una sesión no puede quedar abierta sin vencimiento.

### 4.5 Idempotencia
- Confirmación, anulación, contra-movimiento, descarte, importación y sincronización de campo exigen `client_operation_id`.
- El cliente genera ese identificador antes del primer intento y lo reutiliza en cada reintento, doble clic o reenvío de la cola offline.
- En base de datos hay unicidad por `tenant_id` + `client_operation_id`.
- El primer intento reserva la llave en estado `in_progress`, genera un `attempt_id` nuevo y **confirma esa reserva** en una transacción corta, antes del efecto de negocio. El `lease_until` dura 30 segundos en confirmación, anulación, contra-movimiento, descarte y demás mutaciones transaccionales cortas, y 5 minutos en importación y sincronización de campo. Esa duración vence si el proceso muere.
- En PostgreSQL `READ COMMITTED`, una fila insertada y aún no confirmada no es visible para otra transacción. Por eso queda prohibido registrar `in_progress` solo dentro de la transacción larga del efecto de negocio: la segunda petición no vería la reserva y quedaría esperando el `COMMIT`, ocupando el pool de PgBouncer.
- Si llega el mismo identificador, del mismo usuario, y la primera operación ya terminó, con el mismo contenido, se devuelve el resultado original. No crea otro documento, no mueve otra vez la existencia y no emite otro folio. Ese reintento se registra en `pino`, no en la bitácora de negocio.
- Si llega el mismo identificador mientras la reserva `in_progress` sigue vigente, el servidor responde conflicto temporal (`409`) con `Retry-After: 1`. No espera el resultado original y no devuelve un error 500 de unicidad.
- Si la reserva venció y sigue `in_progress`, un reintento del mismo usuario y del mismo contenido puede tomarla de nuevo, con un `attempt_id` nuevo y un `lease_until` nuevo. Esa retoma usa el `UPDATE ... RETURNING *` atómico de la sección 4.2. El intento anterior deja de ser el vigente. Una reserva vencida no autoriza un segundo efecto si el primero ya quedó `completed`.
- Dentro de la transacción de negocio, el `UPDATE` que marca `completed` exige `status = 'in_progress'` y `attempt_id` igual al de este intento. Si afecta 0 filas, se revierte toda la transacción: no queda documento, existencia ni folio de un intento que ya no es el vigente.
- Si la transacción de negocio se revierte, se libera la reserva solo si `attempt_id` sigue siendo el de este intento. Esa liberación abre una transacción corta nueva. Un intento anterior no libera la reserva de un intento posterior. El único camino de un módulo es `runIdempotentTenantTx`.
- En una importación, si el `worker_thread` rechaza el archivo o vence el timeout, no hay transacción de negocio que revertir. La reserva se libera igual, en una transacción corta nueva, solo si `attempt_id` sigue siendo el de este intento. El lease de 5 minutos cubre el timeout de 30 segundos del worker.
- Si llega el mismo identificador con contenido distinto, se rechaza y ese rechazo queda en bitácora.
- Si llega el mismo identificador desde otro usuario de la misma empresa, se rechaza y ese rechazo queda en bitácora. No se devuelve el resultado del primer usuario. La reserva usa `INSERT ... ON CONFLICT (tenant_id, client_operation_id) DO NOTHING RETURNING *`, según la sección 4.2. Un `SELECT` previo no es la única defensa.
- Un módulo no implementa un mecanismo paralelo de reintento.
- Un trabajo en el servidor, fuera del proceso web, con el rol de trabajos, borra las llaves `completed` con más de 30 días, y las `in_progress` cuyo `lease_until` venció hace más de 1 día y que no tienen efecto confirmado. Ese trabajo no borra bitácora. Lo dispara `cron` o un timer de `systemd` en el servidor. El proceso web no ejecuta ese trabajo.

### 4.6 Registro estructurado y código de rastreo
- El servidor genera siempre el `request_id` de cada petición, en `proxy.ts`. No se acepta un `request_id` enviado por el cliente.
- Los logs son JSON estructurado con `pino`. Cada línea lleva al menos `request_id`, ruta, resultado, y cuando ya se resolvió la sesión: usuario y empresa declarada.
- El reintento idempotente legítimo, mismo `client_operation_id` y mismo contenido, se registra en `pino`.
- El mensaje de error al usuario es claro, en español, e incluye el código de rastreo. El detalle técnico queda en el log del servidor.
- Prohibido escribir en logs secretos, cookies, tokens, contraseñas, hashes de contraseña o el contenido completo de un archivo de importación.

### 4.7 Pruebas de aislamiento
- Las pruebas negativas Empresa A contra Empresa B se ejecutan contra PostgreSQL real.
- Usan el mismo rol de aplicación, sin ser dueño de tablas, sin `superuser` y sin `BYPASSRLS`, y fijan el contexto como en la sección 4.1.
- Al arrancar la suite, una aserción automática ejecuta `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user` y exige ambos `false`. También exige que `current_user` no sea dueño de las tablas de negocio. Si esa aserción falla, la suite no corre.
- Comprueban también que, con el rol de aplicación, `FORCE ROW LEVEL SECURITY` impide leer filas de otra empresa aunque la consulta omita el filtro de `tenant_id`.
- Comprueban que el rol de aplicación no puede `UPDATE`, `DELETE` ni `TRUNCATE` sobre `audit_logs` ni sobre `platform_audit_logs`.
- Comprueban que el rol de aplicación no puede `SELECT` sobre `platform_audit_logs`.
- Comprueban que `PUBLIC` no puede ejecutar la función `SECURITY DEFINER` de login, ni las de lectura propia y escritura de credenciales.
- Comprueban que `relforcerowsecurity = true` en las tablas de la sección 4.2.
- Comprueban que el rol de aplicación no puede `SELECT` sobre `user_credentials`, y que `users` no tiene columna de hash.
- Comprueban que, con el contexto de Empresa A, las funciones de alta o restablecimiento rechazan un `user_id` de Empresa B, y que `auth_get_own_credential_hash()` y el cambio de propia contraseña no leen ni escriben otra cuenta. Sin `app.tenant_id` o sin `app.user_id`, esas funciones fallan cerrado.
- Si existe una vista de datos de empresa, comprueban que tiene `security_invoker = true` y que, con el rol de aplicación, no devuelve filas de otra empresa.
- Prohibido mockear PostgreSQL, Drizzle o las políticas RLS para dar por buena una prueba de aislamiento.
- Un mock puede usarse en pruebas que no afirman aislamiento entre empresas. No sustituye la prueba de RLS.

### 4.8 Autenticación, contraseña y CSRF
- El login usa RFC de la empresa, usuario y contraseña. La contraseña se guarda solo como hash Argon2id.
- La contraseña tiene mínimo 12 caracteres. El SPEC del núcleo puede endurecer esa política; no puede debilitarla.
- El servicio de autenticación lee credenciales solo por la función `SECURITY DEFINER` de la sección 4.2. El hash no se lee de `users` ni de `user_credentials` con un `SELECT` del rol de aplicación.
- Una contraseña temporal caducada no inicia sesión. El mensaje no revela si la empresa o el usuario existen. El administrador debe restablecerla.
- El cambio de propia contraseña exige la contraseña actual, la nueva y la confirmación. Sin la contraseña actual, se rechaza. El servicio obtiene el hash propio solo por `auth_get_own_credential_hash()`, según la sección 4.2, y verifica Argon2id en Node.js.
- Mientras la cuenta tenga pendiente el cambio de la contraseña temporal, el servidor rechaza cualquier operación de empresa que no sea ese cambio o el cierre de sesión, según el paso 10 de la sección 4.1.
- Tras 5 intentos fallidos del mismo trío origen + RFC + identificador, ese trío queda retenido 15 minutos. Un tercero no autenticado no deja fuera al usuario cuando entra desde otro origen. El intento fallido no revela si la empresa o el usuario existen.
- Si el RFC o el identificador no existen, el servidor ejecuta de todos modos un cálculo dummy de Argon2id, con los mismos parámetros, para igualar el tiempo de respuesta. Queda prohibido responder de inmediato solo porque la empresa o el usuario no existen.
- El POST de login tiene límite de tasa por origen, RFC e identificador, registrado en Valkey. El RFC y el identificador se normalizan antes de esa retención. GET `/login` tiene límite de tasa por origen en memoria de `proxy.ts`, con ventana corta y tope de 10 000 orígenes. Si el mapa llega a ese tope, se expulsa el origen menos usado recientemente. v1 asume un solo proceso Node detrás de Caddy. El origen es la cabecera `X-Real-IP` que Caddy fija. Caddy borra cualquier `X-Forwarded-For` que llegue del cliente. Next.js no se publica directo. Queda prohibido leer `X-Forwarded-For` para el rate limit. Si más adelante hay otro proxy delante de Caddy, Caddy solo confía ese hop con `trusted_proxies`.
- No hay registro público. El restablecimiento de contraseña y el cambio de propia contraseña siguen `000A`, sección 5, punto 14, y quedan en `platform_audit_logs`.
- Toda mutación exige cookie de sesión válida, cabecera `Origin` igual al origen de la aplicación, y un token CSRF ligado a la sesión. El token viaja fuera de la cookie de sesión. Una petición sin esos tres elementos se rechaza.
- GET `/login` emite, desde `proxy.ts`, un token CSRF anónimo firmado con HMAC y expiración corta, dentro de una cookie `__Host-` propia de pre-sesión, distinta de la cookie de sesión. Esa cookie es `httpOnly`, `Secure`, `SameSite=Lax`, `Path=/` y sin atributo `Domain`. Un Server Component no emite `Set-Cookie`. Si la cookie de la petición sigue vigente, `proxy.ts` reutiliza ese token; si falta o ya no es válido, emite uno nuevo y lo pone en `Set-Cookie`. En ambos casos envía el token vigente en la cabecera interna de petición `x-login-csrf-token`. Ignora y sustituye cualquier valor de esa cabecera enviado por el cliente, igual que hace con el `request_id`. El Server Component de `/login` lee únicamente `x-login-csrf-token` y coloca ese token en el campo oculto del formulario. Ese GET no escribe Valkey. El POST de login exige `Origin` válido, la cookie de pre-sesión y el mismo token en el formulario, para impedir que un sitio ajeno inicie sesión con otra cuenta. El secreto HMAC vive solo en el servidor. Queda prohibido dejar esa cookie legible por JavaScript.
- Al crear la sesión, el token CSRF anónimo queda inválido y se emite el token CSRF ligado a la sesión nueva.
- GET, HEAD y OPTIONS no cambian estado.
- Valkey de sesiones usa `maxmemory-policy noeviction`. Una sesión viva no se expulsa para hacer lugar a otra clave.

### 4.9 Cabeceras de seguridad
Toda respuesta de la aplicación incluye:
- `Strict-Transport-Security` cuando el sitio ya opera en HTTPS
- `Content-Security-Policy` con nonce distinto en cada petición:
  - `script-src 'self' 'nonce-…' 'strict-dynamic'`
  - `style-src-elem 'self' 'nonce-…'`
  - `style-src-attr 'unsafe-inline'`
  - imágenes y conexiones de origen propio, salvo el almacenamiento S3 firmado cuando haga falta mostrar una evidencia
- Next.js aplica el nonce a sus scripts de hidratación. Mantine recibe el mismo nonce con `getStyleNonce`. El provider también llama `setNonce` de `get-nonce`, porque el modal inyecta un `<style>` de bloqueo de scroll fuera de Mantine. Sin `setNonce`, el CSP bloquea esa etiqueta.
- El nonce autoriza etiquetas `<style>` y `<script>`. No autoriza atributos `style="..."`. Por eso `style-src-attr` queda separado. `'unsafe-inline'` en `style-src-attr` cubre atributos de estilo; no autoriza scripts ni etiquetas `<style>`.
- Queda prohibido `'unsafe-inline'` en `script-src` y en `style-src-elem`. Queda prohibido `'unsafe-eval'` en producción. Queda prohibido poner `'unsafe-inline'` en un `style-src` genérico para destrabar la pantalla.
- En desarrollo se permite solo lo que Next.js documente como necesario para depurar.
- El spike del 22 de diciembre de 2026 (`spikes/hito1-stack/RESULTS.md`) abrió login, modal, menú, tooltip y selector bajo esta política, con `setNonce`. Los atributos `style` de Mantine siguieron necesitando `'unsafe-inline'` en `style-src-attr`.
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `X-Frame-Options: DENY` y `frame-ancestors 'none'`
- `Permissions-Policy` que desactiva cámara, micrófono y geolocalización, salvo que el SPEC de Servicio técnico autorice la cámara para fotos de campo

### 4.10 Archivos y evidencias
- El cubo es privado. Prohibido un objeto público.
- La llave del objeto empieza por el `tenant_id` y no usa el nombre original del archivo como ruta.
- Subir o descargar exige sesión, permiso y empresa declarada. La descarga usa URL firmada con vida máxima de 5 minutos.
- Se valida tipo real del archivo, no solo la extensión. Un ejecutable o un tipo no declarado en el SPEC se rechaza.
- Evidencias de campo: JPEG, PNG o WebP. Importación: solo `.xlsx`.
- Un archivo de una empresa no se firma ni se entrega a un usuario de otra empresa.
- Si una importación falla la validación o se aborta antes de una carga limpia, se borra el objeto S3 de ese intento. La bitácora conserva la huella y el reporte. Un trabajo en el servidor, fuera del proceso web, con el rol de trabajos, borra objetos de importación sin carga asociada y con más de 1 día.

### 4.11 Amenazas que este stack cierra
| Amenaza | Cierre |
| --- | --- |
| Ver o editar datos de otra empresa | RLS forzado, contexto local a la transacción, pruebas A contra B con rol de aplicación |
| Pestaña que declara una empresa distinta de la sesión | Empresa y sucursal declaradas en cada petición; la empresa de la ruta debe coincidir con la de la sesión |
| Login abriendo `users` a todos | Función `SECURITY DEFINER` mínima; `REVOKE FROM PUBLIC`; prohibido `USING (true)` |
| Hash de contraseña leído por el rol de aplicación | Hash en `user_credentials`; el rol de aplicación no tiene privilegio sobre esa tabla; lectura y escritura solo por funciones `SECURITY DEFINER` |
| Función `SECURITY DEFINER` que escribe credenciales de otra empresa | El SQL de alta y restablecimiento exige `tenant_id = app.tenant_id`; el cambio y la lectura propios no reciben `user_id` ni `tenant_id` y usan solo el contexto de la transacción |
| Vista que se salta RLS | Vista de datos de empresa solo con `security_invoker = true`; prueba de aislamiento sobre esa vista |
| Tabla nueva sin `FORCE ROW LEVEL SECURITY` | Migración SQL propia; aserción sobre `pg_class.relforcerowsecurity` |
| Administrador de una empresa que opera cuentas de otra | Cuentas por empresa, según `000A`, sección 5, punto 14 |
| Administrador que conserva la contraseña vigente del empleado | Contraseña temporal de un solo uso, caducidad a las 72 horas y cambio propio obligatorio |
| Operar con contraseña temporal saltándose la pantalla | Compuerta del paso 10 de la sección 4.1, dentro de `runInTenantTx` |
| Cambio de propia contraseña en una sesión desatendida | El cambio exige la contraseña actual |
| Administrador de empresa que cambia el RFC y deja fuera a su plantilla | RFC inmutable para el administrador; corrección solo por CLI de plataforma |
| Operar sin permiso, o en sucursal o almacén ajenos | Orden de la sección 4.1, pasos 10 y 11, revalidado dentro de la transacción |
| Adivinar contraseña, enumerar usuarios por tiempo o reutilizar sesión | Argon2id, cálculo dummy si la empresa o el usuario no existen, retención por origen, RFC e identificador, límite de tasa, rotación de sesión, invalidación al bloquear |
| Dejar fuera a un usuario con fallos de login ajenos | Retención del trío origen + RFC + identificador; el origen sale solo de Caddy |
| Mutación o login desde un sitio ajeno | CSRF de sesión o CSRF anónimo firmado de login, `Origin` y cookie `__Host-`; el formulario de `/login` toma el token vigente solo de `x-login-csrf-token` |
| Llenar Valkey con GET de login no autenticado | CSRF anónimo sin escritura en Valkey; límite de tasa de GET `/login` en `proxy.ts`; `noeviction` de sesiones |
| XSS por script o estilo inline | CSP con nonce por petición; `style-src-elem` con nonce; `style-src-attr` separado |
| Archivo malicioso, Zip Bomb o fuga de evidencia | Inspección ZIP con `yauzl`, cubo privado, prefijo de empresa, URL firmada, tipo real, límites de importación |
| Reintento que duplica folio o existencia, o que lee el resultado de otro usuario | Unicidad por empresa e identificador, `ON CONFLICT DO NOTHING`, `in_progress` confirmado antes del efecto, retoma atómica del lease vencido, `payload_hash` canónico, `release` en transacción nueva y orquestador único `runIdempotentTenantTx` |
| Reescribir o borrar bitácora | `REVOKE UPDATE, DELETE, TRUNCATE` al rol de aplicación sobre tablas de solo agregado |
| Trabajo de limpieza con el rol de migración dentro del proceso web | Rol de trabajos aparte, proceso aparte, credenciales fuera de Next.js |
| Datos de campo en un dispositivo perdido | Cola cifrada, ligada a usuario y empresa, borrada al cerrar sesión |
| Técnico que anota la contraseña porque se recicló la pestaña | Desbloqueo con llave ligada al dispositivo cuando exista; prohibido PIN corto |

---

## 5. Reglas para importación en frío (`.xlsx`)
- El formato oficial es `.xlsx`. Un `.xls` se rechaza completo, con mensaje claro.
- Tamaño máximo del archivo comprimido: 2 MiB. Máximo de filas de datos: 2 000. Máximo de hojas: 1 hoja de datos, más la hoja de instrucciones si la plantilla la trae. Un archivo fuera de esos límites se rechaza completo. Esos topes no se suben sin ADR y OK del dueño. En v1 la importación es síncrona: el usuario espera la respuesta. Un catálogo más grande se parte en varios archivos.
- El Route Handler recibe el archivo y responde. La inspección del ZIP, el parseo, Zod y `decimal.js` corren en un `worker_thread` de Node.js, para no congelar el hilo principal. Prohibido parsear el libro en el hilo del Route Handler.
- En una importación, `runIdempotentTenantTx` reserva la llave en la transacción corta de `in_progress` con lease de 5 minutos, según la sección 4.5. El `worker_thread` corre como `prepare`, después de confirmar esa reserva y **fuera** de toda transacción SQL. Queda prohibido ejecutar el worker dentro de `runInTenantTx` o con una transacción de PostgreSQL abierta. Si la validación falla o el worker vence, se libera la reserva en una transacción corta nueva, cercada por `attempt_id`. Si el archivo es válido, la inserción, la bitácora y el `completed` corren en la transacción de negocio.
- El worker de importación es una entrada compilada aparte del bundle del Route Handler. El proceso de build emite ese archivo a una ruta estable, y el Route Handler lo carga por esa ruta. Queda prohibido dar por bueno el worker solo porque `next dev` lo arranca. Antes de construir el motor de importación, una prueba ejecuta `next build` y una importación en modo producción. Si el worker no carga, el motor no se construye.
- Como máximo hay 2 `worker_thread` de importación activos en el proceso. Si no hay cupo, la petición responde `503`. Cada worker tiene timeout duro de 30 segundos; al vencer, se llama `worker.terminate()` y la importación se rechaza completa.
- Antes de parsear celdas, `yauzl` inspecciona el directorio central del ZIP, sin extraer el libro completo. Se rechaza el archivo si: no es un ZIP con `[Content_Types].xml` y `xl/workbook.xml`; tiene más de 100 entradas; el tamaño descomprimido total supera 20 MiB; alguna entrada supera 8 MiB descomprimida; la razón descomprimido/comprimido supera 100; hay rutas con `..` o absolutas; aparece `xl/vbaProject.bin`; aparece `xl/externalLinks/`; o el tipo de contenido declara un libro con macros. Los tamaños declarados en el directorio no bastan: al leer cada parte se corta si los bytes reales superan el tope.
- Se valida que el contenido sea un `.xlsx` real. Un archivo que no abra como libro se rechaza completo.
- La carga masiva pasa por validación previa en servidor: Zod y reglas de negocio (tipado, duplicados, campos obligatorios, referencias existentes).
- Las plantillas oficiales formatean como texto las columnas de cantidad, costo, valor unitario e importe.
- Cantidad, costo, valor unitario e importe se leen como texto decimal, nunca como `number` de JavaScript. La lectura usa `parseNumber: (texto) => texto` de `read-excel-file`. Esa opción afecta a todas las celdas numéricas: el motor lee crudo y Zod aplica la regla de `000A`, sección 5.1, solo a las columnas de dinero o cantidad. Fechas y enteros se validan aparte, según el SPEC del módulo. Queda prohibido confiar solo en `type: String` del esquema. La escala escrita de ese texto aceptado se guarda junto al valor.
- **Todo o nada:** si existe al menos un error, no se inserta ninguna fila y se devuelve un reporte detallado por fila.
- Una importación posterior solo se ejecuta cuando el archivo validado no tiene errores.
- Toda importación exitosa deja registro en bitácora (archivo, huella SHA-256 del archivo, usuario, empresa, fecha y conteo de filas).
- La importación exige `client_operation_id`. Reenviar el mismo archivo con el mismo identificador no vuelve a insertar.
- Los adjuntos de importación usan el cliente S3 único y las reglas de la sección 4.10.

---

## 6. Offline / PWA — solo Servicio técnico (reportes en campo)

### 6.1 Alcance offline (congelado)
- **Único módulo con capacidad offline:** Servicio técnico, **únicamente** el flujo de **reportes en campo** (captura, avance y guardado local sin conectividad).
- El resto del ERP opera **online**: núcleo, terceros, catálogo, almacén, reparaciones, fabricaciones, y el resto de Servicio técnico que no sea reporte de campo.
- En campo el técnico trabaja desde **computadora (navegador)** o **Android**, guarda progreso sin internet y, al recuperar conectividad, sincroniza con el servidor.

### 6.2 Entrega en Android sin app de tienda
v1 de campo se construye como **PWA instalable** (opción A), usable en PC y Android. El navegador sin instalar (opción B) queda como uso complementario. No se inicia Capacitor/APK ni Play Store salvo decisión explícita del dueño documentada en ADR.

| Opción | Qué es | Decisión |
| --- | --- | --- |
| **A. PWA instalable** | Misma web; instalar o agregar a pantalla de inicio. Service Worker, almacenamiento local y cola de sync. | **Elegida** |
| **B. Solo navegador** | Abrir la URL en Chrome. | Complementaria a A |
| **C. APK interna (Capacitor)** | WebView del mismo frontend, distribuida fuera de la tienda. | Solo si A no cubre un requisito real de campo, con ADR |
| **D. Play Store** | Publicación en tienda. | Fuera de alcance |

### 6.3 Reglas técnicas de sync y numeración
- Folios temporales locales no colisionan con folios emitidos en línea. Al sincronizar, el servidor asigna el folio definitivo, sella `confirmed_at` y la bitácora registra quién capturó offline, `occurred_at` y `confirmed_at`, según `000A`, sección 5, punto 5.
- Cada elemento de la cola offline nace con su `client_operation_id`. Si la respuesta se corta, el reintento usa el mismo identificador y no duplica el reporte.
- La cola offline guarda borradores y avances de reporte de campo. El servidor valida con Zod y reglas de dominio **antes** de confirmar.
- Fotos y evidencias tomadas offline se encolan y suben al storage S3-compatible al sincronizar.
- Límites de tamaño, cantidad de fotos y regla de conflicto se definen en el SPEC de Servicio técnico **antes** de construir ese flujo. Si faltan, se detiene el trabajo y se pregunta al dueño.
- La librería de PWA se elige con ADR antes de implementar este flujo.

### 6.4 Protección de la cola en el dispositivo
- La cola y las fotos locales se guardan cifradas con WebCrypto (AES-GCM).
- Se genera una llave de datos aleatoria por cola. Esa llave cifra los borradores y las fotos. No se guarda en claro.
- La llave de datos se envuelve con una llave derivada en el dispositivo a partir de la contraseña de sesión del usuario y de un salt propio de esa cola. Esa contraseña tiene mínimo 12 caracteres. Queda prohibido un PIN de campo y queda prohibido cualquier secreto de menos de 12 caracteres. WebCrypto nativo del navegador no ofrece Argon2; `SPEC-SERVICIO-TECNICO.md` cierra PBKDF2 u otra derivación permitida, con parámetros suficientes para un secreto de esa longitud.
- Una `CryptoKey` no extraíble guardada en IndexedDB no dispara el desbloqueo biométrico del teléfono: cualquiera con el teléfono ya desbloqueado puede usarla. Eso no cuenta como llave ligada al dispositivo.
- Si `SPEC-SERVICIO-TECNICO.md` cierra un mecanismo real de llave ligada al dispositivo (por ejemplo WebAuthn con extensión PRF, si el soporte del navegador de campo queda demostrado), la llave de datos también se envuelve con esa llave. Así, si Android o el navegador reciclan la pestaña, el técnico reabre la cola con el desbloqueo del dispositivo, sin reteclear la contraseña de 12 caracteres. Tras cerrar sesión, bloquear al usuario o perder esa llave, hace falta de nuevo la contraseña de sesión.
- Mientras no exista esa llave ligada al dispositivo, el reciclaje de pestaña exige desbloqueo offline explícito: el técnico reingresa la contraseña, se deriva de nuevo la llave y se abre la cola. Sin ese desbloqueo, la cola permanece cifrada. Ese es el camino por defecto de v1.
- Queda prohibida una llave fija en el frontend y prohibido guardar la llave de datos en claro junto a los datos. El envoltorio sí puede persistir; la llave de datos en claro vive solo en memoria.
- No se guarda un verificador de la contraseña en IndexedDB. Una contraseña incorrecta falla al desenvolver; no hay un hash local contra el cual probar. `SPEC-SERVICIO-TECNICO.md` cierra el tope de intentos locales y el borrado de la cola tras ese tope.
- Cada elemento queda ligado al usuario y a la empresa de la sesión que lo capturó. Otro usuario del mismo dispositivo no lee ni sincroniza esa cola.
- Cerrar sesión o bloquear la cuenta borra la cola y las fotos locales de esa sesión, después de avisar si hay avances no sincronizados.
- La cookie de sesión no se copia al almacenamiento local. El service worker no guarda respuestas de otras empresas.
- `SPEC-SERVICIO-TECNICO.md` cierra los parámetros de derivación, el uso de llave ligada al dispositivo y el flujo de desbloqueo **antes** de construir el reporte de campo sin conexión. Sin ese cierre, no se implementa la cola.

---

## 7. Gobierno de cambios y trabajo con IA
- Prohibido agregar dependencias nuevas sin justificación breve y aprobación del dueño de decisión.
- Prohibido modificar el núcleo o contratos compartidos “de paso” mientras se desarrolla un módulo operativo.
- Prohibido meter lógica de negocio en Route Handlers o componentes UI. En v1 están prohibidas las Server Actions.
- Cada cambio al stack o a la arquitectura base se documenta como ADR corto antes de implementarse.
- Calidad mínima: pruebas del flujo principal y pruebas negativas de aislamiento (usuario sin permiso / empresa distinta). La prueba de empresa distinta corre contra PostgreSQL real. Si la tarea toca autenticación: login válido con RFC, usuario y contraseña; login fallido; cálculo dummy cuando la empresa o el usuario no existen; retención por origen, RFC e identificador; CSRF ausente; CSRF anónimo de login emitido por `proxy.ts`; primer GET `/login` sin cookie previa con token no vacío en el formulario; GET de login sin escritura en Valkey y cookie de sesión. Si la tarea toca folios o existencias: prueba de dos confirmaciones simultáneas sin folio repetido y sin existencia negativa. Si la tarea toca idempotencia: reintento con el mismo contenido, conflicto con contenido distinto, segundo envío mientras la primera operación sigue en curso que recibe `409` sin error 500, mismo identificador usado por otro usuario, y un intento vencido que no puede cerrar la llave después de que otro intento la retomó. Si la tarea toca importación: lectura con `parseNumber` a texto, rechazo de Zip Bomb, macros y vínculos externos, parseo fuera del hilo principal, worker fuera de toda transacción SQL, tope de 2 workers y timeout con `terminate`. Servicio técnico, en el reporte de campo sin conexión, no en el reporte en línea: cola offline → sync, caso feliz, rechazo por validación y reintento con el mismo `client_operation_id` sin duplicar.
- Los comandos de verificación, cuando el repo exista, son: `pnpm exec tsc --noEmit`, `pnpm exec eslint .`, `pnpm exec depcruise src`, `pnpm exec vitest run`.
- Si la tarea toca autenticación, también se prueba: `SELECT` del rol de aplicación sobre `user_credentials` rechazado por privilegio; usuario con contraseña temporal que llama `/api/t/{tenantId}/...` sin pasar por la pantalla, bloqueado; cambio de propia contraseña sin la contraseña actual, rechazado; contraseña temporal vencida, rechazada; GET `/login` con cookie CSRF `httpOnly` y token en el formulario; primer GET `/login` sin cookie previa, con token no vacío en el campo oculto; funciones de credenciales que rechazan un `user_id` de otra empresa y que fallan cerrado sin contexto de transacción.
- Si la tarea toca migraciones, también se prueba `relforcerowsecurity = true` y, si hay vista de datos de empresa, `security_invoker = true`.
- Si la tarea toca importación, también se prueba el worker después de `next build`.

---

## 8. Pendientes técnicos
| Pendiente | Bloquea |
| --- | --- |
| Node.js 24 LTS y Docker en la máquina de desarrollo | Arrancar el entorno de `000E` |
| Hosting definitivo | Desplegar |
| Respaldos automáticos y prueba de restauración de PostgreSQL y del storage | Desplegar |
| SeaweedFS o MinIO | Desplegar |
| PgBouncer en el entorno de despliegue | Desplegar |
| Librería de PWA / Service Worker | Construir el reporte de campo sin conexión |
| Límites y conflictos de sync | Construir el reporte de campo sin conexión |
| Destino de los logs en el hosting definitivo | Desplegar |
| Parámetros de derivación de la llave offline y llave ligada al dispositivo | Construir el reporte de campo sin conexión |

El spike de CSP con Mantine 9 y el de worker + Excel ya corrieron el 22 de diciembre de 2026. El motor de importación sigue fuera del Hito 1.
