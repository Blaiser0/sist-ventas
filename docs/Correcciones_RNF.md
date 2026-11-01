# Correcciones técnicas y alcance verificado

> **Estado actual (15/10/2026): bases cifradas y sincronización HTTPS implementadas y probadas.** Ver [Seguridad_Cifrado_TLS.md](Seguridad_Cifrado_TLS.md) para instalación actual (`npm ci` y configuración de certificados), migración y evidencias. Los párrafos anteriores a esta actualización sobre SQLite sin cifrado/TLS pendiente describen la versión histórica.


Actualización del 15 de octubre de 2026. Este documento reemplaza los hallazgos abiertos de Revision_RNF.md en los aspectos indicados; ese informe y evidencia-revision-rnf.json se conservan como antecedentes históricos.

## Corregido

- **Reintento de cobro local:** POST /api/sales exige requestId. Una tabla persistente asocia el intento al usuario, caja, firma de la solicitud y venta. Repetir el intento devuelve la misma venta; cambiar su contenido lo rechaza. No descuenta stock ni genera pagos por segunda vez. La búsqueda precede a la comprobación del stock actual, por lo que se puede recuperar una venta aunque haya agotado existencias.
- **Navegador:** guarda el intento antes de enviarlo y lo elimina tras recibir la venta confirmada. Ante resultado incierto, conserva el intento incluso después de recargar y muestra Recuperar cobro sin duplicar. El almacenamiento se separa por usuario y caja. Los errores 4xx explícitos liberan intentos rechazados. El carrito aún sin confirmar no es un registro de venta y no se garantiza conservarlo ante reinicio.
- **Conectividad:** se consulta /api/status cada cinco segundos y se actualizan el indicador y aviso de Punto de venta sin reconstruir el carrito, búsqueda ni efectivo. Este endpoint no carga todo el historial. El catálogo mostrado en una caja no se distribuye automáticamente desde otra sesión; el servidor vuelve a validar existencias y precio al confirmar.
- **Integridad:** pagos, detalles y auditoría confirmados rechazan UPDATE/DELETE mediante triggers. Cada lectura de historial de las API y cada envío del motor comprueba firma HMAC y coherencia entre sobre, pago, detalles y movimientos. Una alteración detectada en cola se conserva como conflicto. Estas restricciones no resisten a un administrador que elimine los triggers y controle las claves.
- **Windows:** la clave local se cifra con DPAPI CurrentUser y se verifica su recuperación antes de eliminar la copia antigua en claro. La clave continúa siendo la misma al migrar, por lo que las ventas anteriores conservan su firma. Las bases y archivos WAL/SHM existentes se restringen mediante ACL al usuario de ejecución y SYSTEM. Para otros usuarios/máquinas se requiere aprovisionamiento explícito; no copiar hmac.dpapi como si fuera una clave portable.
- **Ensayo prolongado:** npm run soak inicia una caja HTTP aislada con base propia por ejecución, registra ventas cada minuto, reinicia el proceso cada hora y coteja todos los UUID registrados. Usa tiempo monotónico, detecta huecos superiores a 90 segundos y cambios de reloj. No sincroniza ventas de ensayo con la central real. Una interrupción manual deja Pendiente. La ejecución completa no se ha realizado en esta entrega.

## Evidencias ejecutadas

`npm test`: **17 pruebas aprobadas, cero fallos**, en Windows/Node 24.15.0. Incluye ocho regresiones nuevas:

1. Mismo cobro después de reabrir SQLite: un único UUID; contenido distinto rechazado.
2. Pagos/detalles/auditoría inmutables y detección de movimiento alterado.
3. Pérdida real del socket local después del commit y reintento HTTP: una sola venta.
4. Motor continuo, central detenida/restaurada: 100 ventas recuperadas automáticamente en **4828.26 ms**. No se fuerza el segundo tick.
5. Cien consultas HTTP de estado: p95 **0.968 ms**; treinta cierres HTTP: máximo **2.327 ms**. Incluye API/SQLite y transporte loopback; **no incluye renderizado, lector físico ni impresión**.
6. DPAPI: misma clave recuperada, sin archivo de clave en claro.
7. Intento del navegador conservado ante pérdida de respuesta y recuperado sin duplicar.
8. Proceso real de caja de ensayo reiniciado: venta y cola conservadas, sin enviar datos de prueba a central.

Los valores son una ejecución concreta; consultar evidencia-correcciones-rnf.json y evidencia-tests.json para la última ejecución. Reportes agrega ambos conjuntos de pruebas. No extrapolar a cargas o hardware no ensayados.

## Límites que siguen vigentes

**SQLite continúa sin cifrado de contenido.** DPAPI protege la clave; las ACL restringen acceso a archivos. Ninguno equivale a SQLCipher. No se ha instalado ni demostrado un motor SQLite cifrado. El usuario de Windows que ejecuta la aplicación puede utilizar DPAPI; un administrador del equipo puede superar estas barreras. El secreto común de demostración tampoco proporciona aislamiento criptográfico entre cajas. TLS remoto sigue requiriendo proxy/certificado externo. No se declara RNF-04 íntegramente aprobado.

RNF-01: pendiente ocho horas reales. RNF-02: aprobado en escenarios ejecutados. RNF-03: dominio y API medidos, pendiente medición integral de navegador con catálogo/carga representativos. RNF-04: correcciones y pruebas de integridad aprobadas con límites de seguridad descritos. RNF-05: implementación disponible, pendiente evaluación con cajeros capacitados.

## Ejecución y migración

Reiniciar tanto caja como central tras actualizar el código. En Windows usar la misma cuenta para ambos procesos en la demostración; la primera ejecución migra automáticamente demo-hmac.key a hmac.dpapi. Conservar el perfil Windows y una política de recuperación de claves: la protección DPAPI no sustituye respaldos. POS_HMAC_KEY sigue siendo una opción externa de provisión y requiere al menos 32 caracteres; quien configura esa variable debe protegerla.

`npm test` y `node scripts/audit-rnf.js` ejecutan las regresiones. Para RNF-01, detener central, reservar puerto 3118 y ejecutar `npm run soak` con el equipo despierto ocho horas. Genera docs/evidencia-8h.json. No se inicia automáticamente un trabajo de ocho horas ni se detiene la central del usuario como parte de los tests cortos.
