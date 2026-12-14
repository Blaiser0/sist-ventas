# Revisión del documento y del repositorio

Se leyó el contenido OOXML completo de `doc.docx`, incluidas tablas y Anexo A. La revisión es de contenido, sin modificar el Word ni afirmar que se verificó su maquetación. El documento es una planificación: VII.5 declara explícitamente que no existe ejecución del pipeline. El prompt adjunto coincide con su Anexo A y pide una implementación nueva, no reutilizar las evidencias históricas.

## Coincidencias

- Tres factores seleccionados: fiabilidad, eficiencia de rendimiento, seguridad, modelo2011 solicitado.
- 16 casos:5FIA,5REN,6SEG;13 en push/PR y16 manual/nocturno.
- Contratos reales: POST /api/login JSON, cookie HttpOnly; GET /api/state; GET /api/products/lookup?code=; POST /api/sales requiere requestId UUIDv4, items/productId/quantity/cash. Gestión: POST /api/products y /api/users.
- Node24, módulo nativo better-sqlite3-multiple-ciphers13.0.3, undici8.12.2. SQLite cifrado ChaCha20, claves DPAPI en Windows y archivos0600 en Linux. Central HTTPS.

## Discrepancias y adaptación explícita

1. El Word cita el commit22762092e1046fa2ffdc3a44c409f4effaf434b8; es el HEAD inicial, pero el árbol tiene múltiples cambios previos sin confirmar (panel, jerarquía, catálogo y otros). Se preservan. Se registra dirty=true y manifiesto de hashes del código probado; no se afirma haber evaluado únicamente el commit limpio.
2. El arranque normal de la caja utiliza gateway y Worker (`src/async-box.js`, `src/box-worker.js`), además de `local.js`. El laboratorio nuevo utiliza ese gateway real para representar el proceso actual.
3. Los roles actuales son SuperAdmin, Administrador y Cajero. Se activa user_stock_v1 en datos sintéticos y se asigna stock independiente por cajero. No se modifica la configuración real.
4. La API local es HTTP limitado a loopback por diseño. No se cambia a una API pública para acomodar ZAP; su contenedor comparte red host Linux. Caja-central mantiene HTTPS con CA temporal, rejectUnauthorized=true. No hay bypass TLS.
5. El rechazo por permisos en la API local usa actualmente400, no necesariamente403. SEG-04 exige4xx y comprueba datos intactos; no exige un403 que el contrato no promete. SEG-03/06 sí exigen401.
6. SEG-02 usa Chromium real para comprobar que el XSS almacenado en producto no se ejecuta; una respuestaJSON con cadenas escapadas no se presenta como prueba de ausencia de ejecución en navegador.
7. El entorno local inicial es Windows; Docker no operativo y gh sin autenticación. No hay evidencia de Actions/ZAP hasta ejecutar en Linux. Se mantienen pendientes, no aprobados.
8. REN-04 exige treinta minutos reales. No se transforma en un ensayo breve ni se reutiliza la antigua prueba de ocho horas para sustituirlo.

## Trazabilidad y límites

La rama local es `quality/ci`. Se ejecutó npm ci contra lockfile sin cambiar dependencias. No se publican ni fusionan cambios. El pipeline excluye los tests anteriores por selección explícita de archivos. El stock es sintético y grande para evitar que una prueba de rendimiento falle por agotamiento del inventario. La sincronización e integridad se validan en FIA, no se deducen solo de respuestas2xx de JMeter.

La evaluación no certifica ISO, capacidad nacional, usabilidad ni cumplimiento tributario. Reportes históricos de docs/ y entrega/ no se leen como resultados de esta evaluación.
