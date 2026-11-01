# Inventarios del administrador

El administrador ya no tiene «Punto de venta» en su menú ni acceso a esa pantalla mediante F2/F8. El cajero conserva Punto de venta, Inventario e Historial de ventas. Reportes conserva el resumen de ventas locales y su exportación CSV; se retiró el bloque «Objetivos de calidad ISO/IEC» y sus indicadores.

## Existencias por caja

Inventario muestra sucursal, caja, último cajero que inició sesión, cajeros autorizados y productos con las cantidades de la base de esa caja. El stock pertenece a la caja: varios cajeros que usan la misma caja no tienen inventarios independientes. Los usuarios locales de otra laptop no se conocen hasta que esa caja envía su reporte.

La caja local se consulta directamente en SQLite al abrir o actualizar la pantalla. Cada caja envía un reporte firmado en el ciclo automático de sincronización (normalmente cada cinco segundos, si tiene conexión y la sincronización no está pausada). La central conserva el último reporte por caja, sin sustituir su stock conciliado. Se muestran ambas cantidades y su diferencia para revisión: un reporte no resuelve discrepancias ni modifica existencias.

No se presentan existencias inventadas para cajas provisionadas que todavía no reportaron. Los valores iniciales que ya existan en una base siguen siendo sus existencias registradas; para representar mercancía física deben haberse configurado correctamente en esa caja.

## Consultar desde otra laptop

1. Actualizar el servidor central y todas las cajas con esta versión, conservando `data` y `config`.
2. Reiniciar con los mismos comandos/configuraciones y dejar sincronizar cada caja.
3. Entrar como administrador y abrir Inventario.
4. Si aparece «Vista limitada a esta caja», desplegar «Consultar todas las cajas con administrador central», ingresar sus credenciales y pulsar «Actualizar inventarios».
5. Filtrar por sucursal, caja/cajero o producto. Pulsar Actualizar para renovar la consulta.

La clave de caja individual solo permite consultar su propio reporte. La consulta general requiere autorización de administrador central; las instalaciones antiguas con la clave central compartida conservan su alcance de cadena. Los cajeros no pueden consultar esta API administrativa, pero conservan su pantalla de inventario local.

## Sin conexión

Una caja remota desconectada puede continuar vendiendo: su último reporte no describe necesariamente sus existencias actuales. Se muestra la fecha del reporte. Si la consulta central falla, se utiliza la última consulta guardada para ese administrador en la base local cifrada y se señala explícitamente. El stock de la caja local se sigue leyendo de su base actual. Sin consulta previa no se inventan inventarios remotos.

## Validación

`tests/admin-inventory.test.js` verifica inventarios distintos por caja, reportes firmados, rechazo de versiones antiguas y contenido alterado, preservación del stock conciliado central, caché offline por administrador, stock local actual, permisos y envío del último cajero.
