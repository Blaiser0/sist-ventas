# Manual de usuario

Comprobantes: Punto de venta permite Boleta de venta (nombre/DNI opcionales) o Factura (al menos nombre o RUC). DNI de 8 dígitos y RUC de 11 si se completan. La selección y los datos quedan guardados e impresos; son formatos internos sin validez tributaria. Ver Comprobantes.md. Esta opción sustituye la descripción anterior de ticket único.

Gestión de usuarios: Modificar edita nombre, usuario, rol y contraseña opcional; Eliminar retira el acceso conservando ventas/auditoría. Las cuentas compartidas requieren autorización central para esos cambios. Cerrar sesión está disponible también arriba, en el encabezado, para administrador y cajero. Los cambios de credenciales invalidan la sesión anterior al recibirse en cada caja.

Actualización 01/11/2026: Usuarios permite elegir cuentas compartidas de la cadena o solo locales. Para una cuenta existente, Compartir esta cuenta conserva su contraseña y permite descargarla en otras cajas/sucursales. Requiere autorización de administrador central y conexión inicial; después funciona offline con la copia recibida. Ver Usuarios_Compartidos.md. Las instrucciones antiguas que mencionan únicamente cuentas locales se amplían con este mecanismo.

Abrir la dirección local de caja e iniciar sesión. La sesión dura 12 horas y puede abrirse con la central apagada. Cerrar sesión desde el menú lateral; si se reinicia el proceso, volver a autenticarse.

## Venta

El rol cajero dispone de una vista de atención con tabla de productos a la izquierda y panel de comprobante y cobro a la derecha (en móvil se apilan). Puede indicar una cantidad antes de escanear, buscar por nombre, explorar el catálogo y agregar un nombre de cliente opcional, que se conserva en la venta y en el ticket. Los botones Monto exacto, S/ 20, S/ 50 y S/ 100 rellenan el efectivo recibido; el vuelto se actualiza al instante. Esta vista trabaja con precios finales, sin añadir un IGV adicional, y emite únicamente tickets internos con pago en efectivo.

1. Entrar en Punto de venta o pulsar F2.
2. Escribir el código y Enter, o buscar por nombre y seleccionar un producto.
3. Ajustar cantidades, quitar líneas o vaciar carrito. El stock local no puede quedar negativo.
4. Revisar subtotal y total. Solo administrador puede aplicar descuento.
5. Ingresar efectivo en soles; revisar vuelto.
6. Confirmar y cobrar o F8; aceptar la confirmación únicamente después de recibir el efectivo.
7. La venta se guarda en SQLite y aparece el comprobante. Imprimir desde ese diálogo o reimprimir desde Historial.

El comprobante es interno, sin validez tributaria. No se procesan tarjetas, billeteras ni comprobantes SUNAT. Los precios son finales; no se genera liquidación fiscal de IGV.

## Estado y consulta

Sin conexión indica que la central no respondió; la caja continúa operando localmente. Pausado es una decisión del administrador, no prueba de pérdida de Internet. Pendiente significa que falta el acuse central; sincronizada significa recepción confirmada; conflicto exige revisión técnica y conserva la venta. No editar directamente ventas ni borrar la cola.

Dashboard muestra ventas e ingresos locales del día en hora de Perú. Historial permite filtrar por UUID o fecha ISO AAAA-MM-DD y consultar comprobantes. Inventario muestra stock asignado a esta caja y movimientos. Reportes exporta CSV y muestra evidencia técnica; los estados pendientes no equivalen a errores del cajero.

## Administración

Productos permite alta, edición y desactivación. Guardar el motivo del ajuste de stock; queda auditado. Los cambios de catálogo y stock son locales: no asumir que ya existen en central o en otra caja. Productos desconocidos y diferencias de reserva pueden generar conflicto. Usuarios crea cuentas locales con rol y contraseña de al menos 10 caracteres. Sucursales y cajas consulta la provisión inicial; no ofrece altas de sucursales.

Sincronización verifica central, reintenta, pausa/reanuda, genera ventas de prueba y consulta recepción central. Los datos de prueba son ventas persistentes y consumen stock. Solicitar apoyo técnico ante conflictos; nunca borrar una venta para ocultar una diferencia.

## Recuperación de un cobro sin respuesta

Si se pierde la respuesta después de confirmar, no crees otra venta para reemplazarla. Usa Recuperar cobro sin duplicar. El navegador conserva el identificador por usuario y caja incluso al recargar; la caja devuelve la misma venta si ya se guardó. Primero recupera ese intento antes de cambiar sus productos o efectivo. El indicador de conexión se actualiza cada cinco segundos sin borrar los campos en edición.
