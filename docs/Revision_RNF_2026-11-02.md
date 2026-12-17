# Revisión de las propuestas RNF de NexoPOS

Fecha: 02/11/2026, Perú. Revisión del código y de las evidencias guardadas; no se iniciaron procesos ni se ejecutó una nueva regresión para este informe.

## RNF-01 — Disponibilidad

**Implementado para la operación de caja preparada.** Cada instalación conserva su base SQLite cifrada, cuentas descargadas, catálogo, existencias y ventas. `src/local.js` atiende el navegador local; `src/domain.js:saveSale` confirma la venta en la base local sin consultar la central. `src/shared-users.js:applyUserFeed` conserva las cuentas para autenticación posterior offline.

La laptop necesita tener instalado y ejecutándose el servicio local. Una cuenta nueva debe haberse descargado y el cajero debe tener stock asignado antes de trabajar desconectado. No se puede consultar información nueva de otras cajas durante una desconexión. No se ha demostrado un ensayo continuo de varias horas en laptops físicas ni alta disponibilidad del servidor central.

**Evidencia:** `tests/chain.test.js`, `tests/superadmin-stock.test.js`, `docs/evidencia-cadena.json`: diez procesos, cien ventas offline, reinicio de una caja y recuperación posterior; ensayo en una computadora.

## RNF-02 — Capacidad de recuperación

**Implementado para las ventas; parcial al considerar las nuevas asignaciones de stock.** `src/domain.js:saveSale` inserta la venta y su entrada de `outbox` dentro de la misma transacción. `src/sync.js:SyncEngine` ejecuta el ciclo automático cada cinco segundos. Ante un fallo de venta conserva intentos, próxima fecha y error; calcula espera exponencial con máximo de treinta segundos. Solo elimina la entrada de cola después de recibir y validar el acuse de la central. `src/domain.js:receiveSale` detecta reenvíos por UUID/firma para evitar duplicación. Los rechazos por conflicto se registran en `conflicts`, conservando la venta y su cola.

Las asignaciones de stock de `src/cashier-stock.js` también son persistentes, firmadas e idempotentes y se envían antes de las ventas. **No tienen todavía backoff individual persistente:** se reintentan en el ciclo general. Una asignación rechazada puede bloquear ese ciclo antes de procesar sus ventas. La resolución de discrepancias de stock no es automática; detectarlas y conservarlas no equivale a reconciliarlas.

**Evidencia:** `tests/system.test.js`, `tests/rnf-regressions.test.js`, `tests/superadmin-stock.test.js` y las pruebas de caída/pérdida de respuesta del proyecto. Las evidencias de recuperación de cadena están en `docs/evidencia-cadena.json`.

## RNF-03 — Comportamiento temporal

**Propuesta arquitectónica implementada; rendimiento a gran escala pendiente de demostrar.** `src/db.js:openDb` utiliza SQLite embebido, WAL, transacciones y los índices declarados. El arranque habitual de `src/local.js` utiliza `src/async-box.js:startAsyncBox`: el navegador es atendido por un gateway con proxy asíncrono, mientras `src/box-worker.js` ejecuta SQLite, contraseñas y sincronización en otro hilo. Las consultas SQLite siguen siendo síncronas dentro de ese worker; no se presentan como una API SQL asíncrona.

El último registro `docs/evidencia-arquitectura-asincrona.json` indica cien búsquedas y treinta cobros; p95 de búsqueda aproximado de 1,61 ms y máximo de cierre aproximado de 5,26 ms. Son mediciones del gateway/backend en el equipo de ensayo: no incluyen renderizado, impresora ni infraestructura nacional. La central no tiene la misma separación por worker y sus consultas consolidadas no están validadas bajo carga nacional.

## RNF-04 — Integridad

**Implementado en el código y demostrado en pruebas.** `src/domain.js` usa UUID para ventas, validación de importes/stock, transacciones y firmas HMAC. `src/cashier-stock.js` aplica UUID, firma y recepción idempotente a las asignaciones. `src/db.js:openDb` cifra los archivos mediante SQLite3MultipleCiphers con `cipher='chacha20'`; DPAPI protege por separado las claves en Windows. No se confunde protección de clave con cifrado del archivo.

`src/tls.js` configura la CA de confianza y `rejectUnauthorized:true`. `src/http.js` utiliza TLS 1.2 o superior cuando se inicia HTTPS. El arranque normal de central/cajas mantiene HTTPS para sincronización. `src/db.js:audit` registra fecha, actor, acción y detalle, con triggers que impiden modificar/borrar auditorías mediante las operaciones normales de la aplicación. También existen controles de inmutabilidad de ventas y validación de sus registros asociados.

`http://127.0.0.1:3100` corresponde al navegador y servicio local de la misma laptop; el transporte entre la caja y la central utiliza HTTPS. La confianza del navegador y el certificado deben corresponder a la dirección actual del servidor.

**Evidencia:** `tests/encryption-tls.test.js`, `docs/evidencia-cifrado-tls.json`: archivo sin cabecera SQLite legible, rechazo de clave errónea/ausente, reapertura conservando venta, TLS real con CA validada y rechazo de CA/nombre incorrectos. No equivale a una auditoría independiente de seguridad.

## RNF-05 — Operabilidad

**Elementos solicitados implementados; usabilidad formal pendiente.** `public/cashier.js` contiene búsqueda/escaneo, detalle de venta, efectivo recibido, vuelto y emisión de comprobante. `public/app.js` implementa F2 para búsqueda y F8 para cobro del Cajero, estado de conexión y aviso de guardado local. Los mensajes de `public/cashier.js` explican stock insuficiente, cantidades inválidas y efectivo insuficiente. `public/checkout.js` conserva el intento de cobro por usuario y caja y permite recuperarlo sin duplicar la venta cuando se pierde la respuesta.

El rol Cajero mantiene Punto de venta, Inventario e Historial de ventas. Los permisos de los demás roles se aplican también en servidor. No se han medido tasas de error, tiempos de aprendizaje o satisfacción con un grupo de cajeros reales; eso requiere una evaluación con usuarios.

## Resultado

Las cinco propuestas tienen implementación identificable. RNF-02 tiene un pendiente concreto en la nueva cola de asignaciones de stock: backoff individual y tratamiento de su bloqueo. RNF-01, RNF-03 y RNF-05 necesitan además ensayos prolongados, de carga real o con usuarios para afirmar cumplimiento de objetivos medibles. RNF-04 tiene evidencia automatizada de sus mecanismos, sin certificación externa.

`docs/evidencia-superadmin.json` registra una regresión de 48 pruebas aprobadas y cero fallos. Esa evidencia no sustituye pruebas de despliegue en cada laptop ni certifica los RNF para una cadena nacional.
