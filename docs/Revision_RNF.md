# Revisión de cumplimiento de los RNF

> **Estado actual (15/10/2026): bases cifradas y sincronización HTTPS implementadas y probadas.** Ver [Seguridad_Cifrado_TLS.md](Seguridad_Cifrado_TLS.md) para instalación actual (`npm ci` y configuración de certificados), migración y evidencias. Los párrafos anteriores a esta actualización sobre SQLite sin cifrado/TLS pendiente describen la versión histórica.


> Actualización del 15/10/2026: ver [Correcciones_RNF.md](Correcciones_RNF.md). Incluye idempotencia local, conectividad en vivo, validación de integridad, protección DPAPI/ACL y 17 pruebas aprobadas. Las cifras y hallazgos anteriores se conservan como antecedentes; SQLite sigue sin cifrado de contenido.


Fecha: 15 de octubre de 2026, America/Lima. Criterios: los cinco RNF del enunciado del usuario; no se evalúa certificación ISO ni una edición externa del estándar. Revisión de código y ejecución de pruebas, sin cambios al comportamiento de la aplicación.

## Dictamen

El sistema cumple el flujo básico offline y dispone de evidencia favorable de recuperación e idempotencia central. **Todavía no se puede declarar que cumple íntegramente los cinco RNF.** Las nueve pruebas aprobadas verifican escenarios concretos, no todas las métricas de aceptación.

| RNF | Estado de cumplimiento | Evidencia disponible | Falta para cerrar |
|---|---|---|---|
| RNF-01 · Fiabilidad / Disponibilidad | Parcial; métrica de duración pendiente | Catálogo, cuentas y ventas locales. SQLite WAL/FULL. Venta con central no disponible y conservación al reabrir base. | Ocho horas continuas observadas, reinicio real del proceso durante desconexión y evidencia de inicio/fin. |
| RNF-02 · Fiabilidad / Recuperación | Aprobado en el escenario automático probado | 100/100 ventas, 100 UUID únicos, 304.9355 ms al restaurar central. Persistencia y reintento tras pérdida de respuesta central. | Ampliar evidencia al motor ya encendido durante caída/restauración, latencia, colas grandes y proceso realmente reiniciado. No es garantía universal de cinco minutos. |
| RNF-03 · Eficiencia / Comportamiento temporal | Parcial; dominio aprobado | 100 búsquedas SQLite: p95 0.0191 ms. 30 cierres: máximo 0.7922 ms. | Medición desde entrada/escaneo hasta respuesta visible y desde confirmar hasta comprobante, con catálogo/carga representativos y sincronización concurrente. |
| RNF-04 · Seguridad / Integridad | Parcial; se encontraron brechas | UUID, ACID, PK, HMAC, validación monetaria, trigger sobre sobre de venta, auditoría e idempotencia central probadas. | Protección en reposo verificable, claves protegidas, coherencia de tablas relacionadas y manejo idempotente del cierre local. |
| RNF-05 · Usabilidad / Operabilidad | Implementación parcial; resultado pendiente | Vista cajero, etiquetas, F2/F8, validaciones, efectivo/vuelto y ticket. Guion/formulario disponibles. | Participantes capacitados completando 10 productos sin ayuda/errores y porcentaje real ≥95%. Corregir indicador de conexión que puede quedar obsoleto. |

Las cifras corresponden a la ejecución de esta revisión. Los tiempos son de un equipo y un conjunto de datos específico. Las futuras ejecuciones sustituyen evidencia-tests.json.

## Hallazgos que impiden afirmar cumplimiento completo

### 1. Prioridad alta: el cierre local no es idempotente ante repetición de una solicitud

Referencia: `src/domain.js`, función saveSale; `src/local.js`, POST /api/sales; formularios de cobro.

Cada llamada al cierre genera un UUID nuevo. Si SQLite confirma una venta pero el navegador pierde la respuesta, el formulario puede conservar el carrito y permitir reintentar. El reintento se procesa como una segunda venta, con nuevo UUID y otro descuento de existencias. La protección de idempotencia caja-central funciona para el mismo UUID, pero no cubre este tramo navegador-caja.

Se reprodujo en base aislada que dos invocaciones con el mismo contenido crean dos ventas. Eso no significa que todas las ventas iguales sean duplicadas: el problema es la falta de una identidad estable de intento que permita distinguir un reintento tras un acuse perdido. No se ejecutó en esta revisión una pérdida HTTP local completa.

Recomendación: UUID/clave de intento estable creado antes del envío, conservado durante reintentos y restricción única en la caja; devolver la venta existente si el mismo intento tiene el mismo contenido. Si el contenido difiere, rechazarlo.

### 2. Prioridad alta: protección de datos en reposo y consistencia incompletas

Referencias: `src/db.js`, secret(), tablas payments/sale_items y triggers; `src/domain.js`, sales().

SQLite no está cifrado. La clave HMAC de demostración reside en un archivo junto a las bases y se comparte con todas las cajas y la central. El modo 0600 no demuestra una ACL NTFS apropiada en Windows. Una caja que conozca esa clave puede firmar en nombre de otra caja; no existe aislamiento de identidad criptográfica por dispositivo. TLS remoto exige configuración externa no demostrada aquí.

El trigger protege payload/signature de sales, pero no impide cambios de payments, sale_items, movimientos o auditoría por un actor con escritura directa en SQLite. Se modificó un pago en base aislada sin romper la firma del sobre de venta; el historial siguió leyendo el sobre sin detectar la inconsistencia. No es una capacidad del cajero mediante la API, y no se afirma que un trigger proteja frente a un administrador total del equipo.

Recomendación: definir el modelo de amenaza; protección de claves con mecanismos del sistema y permisos verificables, identidades separadas por caja, cifrado compatible comprobado si se exige, y validación/conciliación de relaciones entre sobre firmado y tablas normalizadas. Un cifrado de volumen externo debe presentarse como tal, no como SQLCipher implementado.

### 3. Prioridad media: conectividad visible desactualizada durante la venta

Referencia: `public/app.js`, actualización periódica al final del módulo.

Cada cinco segundos se obtiene estado nuevo, pero se vuelve a dibujar únicamente Dashboard y Sincronización. En Punto de venta, el encabezado y el aviso offline permanecen con el estado del último render hasta navegar o finalizar una venta. El motor puede detectar correctamente la caída mientras el cajero sigue viendo Conectado. La vista del cajero usa además el catálogo capturado al montarse, por lo que un ajuste desde otra sesión puede no reflejarse inmediatamente; la API sí vuelve a validar stock al confirmar.

Recomendación: actualizar el indicador y el aviso de forma independiente del carrito, sin reconstruir campos en edición. Refrescar existencias visibles sin perder cantidades ni efectivo.

### 4. Prioridad media: el ensayo prolongado necesita controles adicionales

Referencia: `scripts/soak.js`.

No existe evidencia-8h.json de una ejecución completada. El script opera sobre un almacén de prueba y reabre SQLite cada minuto; no prueba por sí solo el proceso de caja ni la interfaz durante ocho horas. La duración usa Date.now(), susceptible a cambios del reloj; una suspensión prolongada puede producir una gran diferencia entre muestras y aun alcanzar el umbral final. Un fallo de conectividad o permisos también se interpreta como central no disponible sin distinguir causas.

Recomendación: acompañar el ensayo con registros del proceso real, control de intervalos entre muestras, prevención/detección de suspensión y ajustes de reloj, reinicio real y verificación de UUID antes/después. No reducir la duración para aprobarlo. La sesión de doce horas permite un ensayo de ocho horas desde login reciente, pero no prueba disponibilidad sin límite.

### 5. Prioridad media: evidencia de recuperación y rendimiento más limitada que sus títulos

Referencias: `tests/system.test.js`, escenarios de recuperación y rendimiento; `src/local.js`, GET /api/state.

La recuperación arranca el motor cuando la central ya se restauró, por lo que el envío inmediato no mide la espera normal de detección de un motor que estaba activo. La prueba de respuesta perdida fuerza el segundo tick para ignorar el backoff. Ambas son pruebas útiles, pero faltan espera automática y reconexión sostenida del motor existente.

Rendimiento mide llamadas de dominio directas con 12 productos, sin navegador, confirmación ni impresión. SQLite es síncrono en el mismo proceso de la API. GET /api/state carga todas las ventas con detalles cada cinco segundos: sin paginación ni worker, el coste aumenta con el historial. No se observó un incumplimiento de tres segundos bajo carga; esa condición no se probó.

Recomendación: ensayo HTTP/UI con 100 escaneos y 30 cierres, hardware/catálogo/historial declarados, sincronización concurrente, p95 y máximo; paginación y separación de tareas si las mediciones lo justifican.

## Pruebas ejecutadas en esta revisión

- `npm test`: nueve casos aprobados, cero fallos; evidencia en evidencia-tests.json.
- `node scripts/audit-rnf.js`: dos reproducciones de limitaciones en SQLite en memoria; evidencia en evidencia-revision-rnf.json. No modifica bases ni ventas reales.
- Revisión estática del motor, API, dominio, esquema, interfaz y ensayo prolongado.

No se ejecutó ensayo de ocho horas, evaluación humana, pruebas de cifrado, corte eléctrico, reinicio de Windows, despliegue TLS remoto ni benchmark integral de navegador. La prueba de persistencia automatizada cierra y reabre SQLite; no equivale a caída brusca del proceso.

## Orden recomendado de cierre

1. Corregir idempotencia del cierre local y actualización visible de conectividad; agregar regresiones que reproduzcan pérdida del acuse local y cambios de conexión sin salir de caja.
2. Delimitar y completar la protección de integridad/en reposo, y documentar las excepciones aceptadas para el prototipo.
3. Ejecutar recuperación automática con el motor continuo y medición integral de rendimiento.
4. Ejecutar ocho horas reales y registrar reinicios/evidencias.
5. Evaluar cajeros reales con el guion de diez productos y calcular el porcentaje sin inventar resultados.

No se debe convertir un requisito pendiente en aprobado porque existan botones o pruebas parciales. Tampoco corresponde interpretar nueve pruebas aprobadas como cumplimiento del 100% de los RNF.
