# Arquitectura implementada según las cinco propuestas

Actualizado: 29 de octubre de 2026, Perú. Esta es la descripción vigente; sustituye las versiones históricas que mezclaban SQLite sin cifrado o tareas de datos ejecutadas en el hilo de HTTP.

## Correspondencia con la imagen del enunciado

| Propuesta | Implementación concreta | Archivos principales | Evidencia |
|---|---|---|---|
| RNF-01 · Disponibilidad | Offline-First. Catálogo, cuentas autorizadas, reservas y ventas en SQLite cifrado local. Confirmar venta no consulta central. | local.js, domain.js, db.js | Persistencia, reinicio y diez cajas vendiendo con central detenida |
| RNF-02 · Recuperación | Outbox en la misma transacción de venta, sincronización automática, acuse por UUID, reintentos/backoff persistentes y conflictos conservados. | sync.js, domain.js | Recuperación automática, pérdida de respuestas, rechazo de conflictos y reenvíos idempotentes |
| RNF-03 · Comportamiento temporal | Base embebida e indexada, gateway HTTP asíncrono y worker separado para operaciones SQLite y contraseñas. La red usa operaciones asíncronas. | async-box.js, box-worker.js, local.js | Gateway responde durante carga de autenticación; 100 consultas indexadas y 30 cierres por API |
| RNF-04 · Integridad | UUID, ACID, idempotencia del cierre y de la recepción central, ChaCha20-Poly1305, claves DPAPI/ACL, TLS validado, HMAC y auditoría. | db.js, domain.js, tls.js, central.js | Claves incorrectas rechazadas, migración, certificados incorrectos rechazados, atomicidad y ausencia de duplicados en escenarios probados |
| RNF-05 · Operabilidad | Vista de caja en español, F2 buscar, F8 cobrar, etiquetas, cantidades validadas, efectivo/vuelto, confirmación y mensajes de error/offline actualizados sin borrar el carrito. | public/app.js, cashier.js, checkout.js | Flujo técnico y guion de evaluación disponibles; pendiente evaluación con participantes |

**Implementar estas propuestas no equivale a aprobar todas sus métricas.** Siguen pendientes el ensayo de ocho horas, la medición integral del navegador/lector/impresión y el 95% de éxito con cajeros reales. Los resultados aprobados se limitan a los escenarios ejecutados.

## Componentes y separación asíncrona

```mermaid
flowchart LR
  N[Navegador de caja] --> G[Gateway HTTP local / hilo principal]
  G -->|HTTP interno asíncrono| W[Worker de operaciones de caja]
  G --> H[Archivos de interfaz y health-local]
  W --> D[(SQLite cifrado propio)]
  W --> M[Motor de sincronización asíncrono]
  M -->|HTTPS + HMAC + UUID| C[Central de la cadena]
  C --> CD[(SQLite central cifrado)]
```

El arranque habitual (`npm start`, `npm run caja`, `npm run caja2`, `npm run demo:chain`) utiliza `startAsyncBox`. Cada caja tiene un proceso Node con un hilo principal de gateway y un worker de negocio/datos. El worker es dueño de su conexión SQLite, sesiones y motor; no se comparten conexiones ni sesiones entre hilos ni bases entre cajas. La interfaz permanece en el navegador, con operaciones de red asíncronas.

El gateway atiende los archivos de la interfaz y `/health-local` sin esperar las consultas SQLite. Reenvía las operaciones API por loopback de forma asíncrona y conserva cookies, códigos de estado y cuerpo. Valida host/origen y el worker vuelve a aplicar autenticación/permisos. El puerto interno es efímero y solo escucha en loopback. No es una API pública de administración.

El driver SQLite es síncrono **dentro del worker**. No se afirma que internamente sea un driver asíncrono: el aislamiento permite que esas tareas no bloqueen el hilo que sirve la interfaz. Las transacciones se serializan y pueden esperar bloqueos; no hay garantía de latencia para cargas arbitrarias. La central permanece como proceso separado. Las pruebas de dominio y algunos fixtures usan `localServer` directamente para inspeccionar su base; las pruebas multicaja arrancan el CLI y por tanto recorren gateway y worker reales.

## Registro de una venta

```mermaid
sequenceDiagram
  actor Cajero
  participant UI as Navegador
  participant Gateway
  participant Worker
  participant DB as SQLite local
  participant Central
  Cajero->>UI: Confirmar efectivo
  UI->>UI: Conservar requestId del intento
  UI->>Gateway: POST venta / requestId
  Gateway->>Worker: Reenvío asíncrono local
  Worker->>DB: BEGIN IMMEDIATE
  Worker->>DB: Validar stock y guardar venta/pago/movimientos/outbox/auditoría
  Worker->>DB: COMMIT (WAL / FULL)
  Worker-->>Gateway: Venta confirmada
  Gateway-->>UI: Mismo UUID y comprobante
  UI-->>Cajero: Ticket interno
  opt Central disponible
    Worker->>Central: HTTPS / venta firmada
    Central->>Central: Validar caja/sucursal/firma y COMMIT idempotente
    Central-->>Worker: UUID aceptado
    Worker->>DB: Marcar sincronizada y quitar outbox atómicamente
  end
```

El cierre no depende de una petición a la central. Si falta la respuesta local, el navegador conserva requestId; reintentar devuelve la venta existente sin nuevo descuento de stock. Si falta la respuesta central después de guardar, se reenvía el mismo UUID y no se repite la recepción.

## Recuperación y conflictos

La disponibilidad central se verifica realmente por red cada cinco segundos. Reintento por transacción: 1, 2, 4, 8, 16 y máximo 30 segundos de backoff persistente; el ciclo de cinco segundos determina cuándo se atiende un vencimiento. No se simula éxito por cambiar una variable. La cola solo se elimina después de un acuse positivo por UUID. Se recupera tras reiniciar.

Firma inválida, incoherencia de pago/movimientos o stock central insuficiente se registra como conflicto y conserva el envío. No hay reconciliación automática que borre ventas. El reintento manual ignora el próximo vencimiento. Una reserva independiente por caja evita depender de un stock global accesible durante desconexión; los ajustes y distribución de nuevos productos aún requieren administración explícita.

## Persistencia y seguridad

SQLite3MultipleCiphers, ChaCha20-Poly1305; no se presenta como SQLCipher. Clave de cifrado independiente de HMAC, protegida con DPAPI y ACL en Windows. WAL, synchronous FULL, FK y restricciones de integridad. Venta, detalles, pago, movimientos, cola e intento idempotente se confirman en una sola transacción. UUID/código de barras únicos e índices por código, nombre y fecha. Las API verifican coherencia de sobre firmado y tablas relacionadas; los triggers impiden modificar/eliminar ventas, pagos, detalles y auditoría confirmados por operaciones ordinarias.

La central habitual utiliza HTTPS con TLS mínimo 1.2; el cliente valida la CA y el nombre sin desactivar certificados. Las cajas nuevas tienen credenciales diferentes y sucursal asignada. La demostración antigua caja-01/caja-02 conserva compatibilidad de credenciales. Un administrador que controla el equipo y las claves queda fuera de la protección contra manipulación; esto no es una certificación de seguridad nacional.

## Ejecución y evidencias

Se mantienen los comandos del README; no se requiere reinstalar ni migrar las bases por incorporar el worker. Reiniciar las cajas para cargar el nuevo arranque. Para otras laptops, copiar también los nuevos archivos src/async-box.js y src/box-worker.js junto al resto de src.

- `npm test`: suite de dominio, API, cifrado, TLS, recuperación, red, multicaja y aislamiento asíncrono.
- `docs/evidencia-arquitectura-asincrona.json`: carga sobre el worker, respuesta del gateway, p95 de 100 consultas por código y máximo de 30 cierres, con alcance HTTP/SQLite declarado.
- `docs/evidencia-cadena.json`: diez procesos, dos sucursales, ventas offline y recuperación automática HTTPS.
- `docs/evidencia-cifrado-tls.json`: apertura sin clave/clave incorrecta, migración y certificados.
- `docs/Pruebas_RNF.md`: ensayo real de ocho horas y guion de participantes, pendientes cuando no exista ejecución suficiente.
