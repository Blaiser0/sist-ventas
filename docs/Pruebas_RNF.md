# Plan, evidencias y limitaciones

> **Estado actual (15/10/2026): bases cifradas y sincronización HTTPS implementadas y probadas.** Ver [Seguridad_Cifrado_TLS.md](Seguridad_Cifrado_TLS.md) para instalación actual (`npm ci` y configuración de certificados), migración y evidencias. Los párrafos anteriores a esta actualización sobre SQLite sin cifrado/TLS pendiente describen la versión histórica.


## Automatizadas

Ejecutar `npm test` desde la raíz. Usa node:test, bases temporales independientes y puertos loopback efímeros. Necesita permisos TCP locales. Cada caso escribe su estado real y duración en evidencia-tests.json. Un fallo produce exit code no cero. No se emplean dependencias de red externas.

Casos implementados: venta offline y reapertura de SQLite; importes y stock; rollback ante fallo a mitad de venta; restricciones de rol; scrypt; HMAC y trigger; idempotencia; 100 ventas con central HTTP realmente cerrada y posterior recuperación automática; conflictos preservados; socket destruido después de commit con backoff; dos cajas separadas; rendimiento; login, venta e historial mediante HTTP.

La caída central se prueba cerrando su listener y reabriendo el mismo puerto; la demostración manual detiene todo el proceso. La persistencia automatizada reabre las bases y recrea el motor, sin reiniciar Windows. El flujo HTTP no equivale a una prueba del navegador con teclado ni a evaluación humana.

Rendimiento: 100 búsquedas de barcode indexado y 30 cierres ACID, catálogo inicial de 12 productos, una caja, mismo proceso/hardware. p95 por rango más próximo (elemento 95 de 100 ordenados); máximo de 30 cierres. Métricas de dominio sin renderizado ni lector físico. Ver versión de Node y métricas reales en JSON. RNF-03 completo requiere además medir la interacción del usuario.

## RNF-01 · ocho horas reales

Detener central y ejecutar `npm run soak` con el equipo encendido y el puerto 3118 libre. El ensayo inicia una caja HTTP aislada y una base propia por ejecución. Cada minuto verifica central apagada, registra una venta por HTTP y coteja todos los UUID previos; cada hora reinicia el proceso real y vuelve a autenticarse. Utiliza tiempo monotónico y falla ante intervalos superiores a 90 segundos o cambios del reloj. Finaliza después de al menos ocho horas reales, con evidencia-8h.json. Interrumpirlo deja Pendiente. No se ejecutó completo en esta entrega. El worker no envía ventas de ensayo a la central. Complementar con observación de la interfaz; el ensayo HTTP no representa ocho horas de operación humana. Ver Correcciones_RNF.md para las ocho regresiones agregadas y los límites de medición.

## Guion manual de demostración

1. Iniciar central y caja; registrar el número inicial de ventas centrales N desde Sincronización.
2. Detener central con Ctrl+C y esperar a que la caja muestre Sin conexión.
3. Registrar cinco ventas por caja o usar Generar 5 ventas (se identifican en el historial).
4. Anotar UUID, importes, stock y cola.
5. Detener caja con Ctrl+C, reiniciar con npm start e iniciar sesión offline.
6. Verificar los mismos UUID y stocks; no crear ventas adicionales.
7. Restaurar central con npm run central. Esperar envío automático.
8. Consultar central y verificar N+5 ventas, exactamente los cinco UUID anotados.
9. Reintentar y consultar de nuevo. No aumenta el total.
10. Revisar comprobante y exportar reporte CSV. No es comprobante SUNAT.

## RNF-05 · evaluación con participantes

Capacitar al cajero sobre F2, selección de producto, cantidades, efectivo y F8. Cada participante debe registrar una unidad de los productos con códigos 775000001 a 775000010 (10 líneas), cobrar S/ 100 y emitir comprobante. Total inicial S/ 70.10, vuelto S/ 29.90, sin descuentos (si cambia el catálogo, recalcular antes). No intervenir durante la tarea. Registrar errores, ayuda, finalización y tiempo real. Cancelar una impresión no cuenta como emisión física si se evalúa impresora.

| Participante anónimo | Capacitado | Inicio | Fin | Segundos | 10 productos correctos | Cobro / vuelto correctos | Comprobante | Errores | Ayuda | Éxito |
|---|---|---|---|---|---|---|---|---|---|---|
| Pendiente | | | | | | | | | | |

Éxito = todas las tareas correctas, cero errores, sin ayuda. Porcentaje = éxitos / participantes capacitados evaluados × 100. Definir muestra y equipo antes del ensayo; se sugieren 20 participantes para observar un umbral del 95% con al menos 19 éxitos. Cero participantes implica Pendiente, nunca 100%. No se han realizado evaluaciones humanas.


## Arquitectura asíncrona · 29/10/2026

`node --test tests/async-architecture.test.js` arranca gateway y worker reales, somete el worker a 20 autenticaciones scrypt concurrentes y comprueba respuesta del gateway por health-local. Ejecuta 100 consultas indexadas por código y 30 cierres por el gateway, comprueba persistencia/stock y reenvío sin duplicación. Métricas en evidencia-arquitectura-asincrona.json. Esta prueba verifica separación y operaciones asíncronas de la propuesta RNF-03; no mide lector físico, renderizado ni impresión. La prueba de cadena también recorre el nuevo CLI de worker en sus diez procesos. Suite completa: 23 casos aprobados el 29/10/2026 (Perú).
