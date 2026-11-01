# Boleta de venta y factura internas

En Punto de venta (cajero y administrador) se elige Boleta de venta o Factura antes de cobrar. La boleta es la opción inicial.

| Opción | Nombre | Documento |
|---|---|---|
| Boleta de venta | Opcional | DNI opcional, 8 dígitos si se completa |
| Factura | Opcional si se completa RUC | RUC opcional si se completa nombre; 11 dígitos si se completa |

Para factura se exige al menos uno: nombre o RUC. Se permite completar ambos. Si ambos están vacíos, el sistema no confirma ni descuenta stock. Cambiar de tipo conserva el nombre y limpia el documento para evitar reutilizar un DNI como RUC o viceversa. Las entradas se validan en interfaz y servidor con las mismas reglas. Se comprueba únicamente formato y longitud, no existencia del DNI/RUC ni consulta a RENIEC/SUNAT.

Los campos se guardan en el sobre firmado de la venta como receipt: {type,name,document}; se conservan en SQLite cifrado, cola, sincronización y reimpresión desde Historial. No se requiere modificar físicamente las columnas ni migrar el cifrado. Los comprobantes anteriores conservan su formato/historial y no se les inventa documento ni tipo fiscal. La identidad del intento de cobro incluye los datos del comprobante: reintentar el mismo cobro no duplica la venta, y cambiar el comprobante en ese mismo intento se rechaza.

La impresión muestra tipo, nombre cuando existe y DNI/RUC cuando existe. Conserva el texto **comprobante interno sin validez tributaria**. Estos formatos no emiten comprobantes electrónicos SUNAT ni incorporan series fiscales, autorización, XML/CDR, consulta tributaria o liquidación adicional de IGV. Los precios siguen siendo los precios finales del catálogo.

Para actualizar varias laptops: detener central/cajas, reemplazar el código de src y public en el servidor y cada caja, reiniciar con sus configuraciones habituales y recargar con Ctrl+F5. No borrar data/config, importar de nuevo ni regenerar claves. Servidor y cajas deben usar la misma versión para conservar el flujo del sobre firmado.

Pruebas: tests/receipts.test.js. Evidencia: evidencia-comprobantes.json. Incluyen las combinaciones de campos, formato, atomicidad ante factura inválida, reapertura cifrada, envío central, firma, idempotencia y conservación de ventas anteriores.
