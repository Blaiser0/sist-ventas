# Cómo funciona y cómo observar la base de datos

El proyecto utiliza SQLite3MultipleCiphers: SQLite embebido y cifrado con ChaCha20-Poly1305. No requiere instalar un servidor MySQL o SQL Server. Cada caja tiene su archivo local y la central otro archivo independiente. Las contraseñas de usuarios se almacenan con scrypt; las claves de cifrado se protegen con DPAPI del usuario Windows de la instalación.

## Dónde se guarda

En el servidor: data/central.sqlite. Caja básica antigua: data/caja-01.sqlite o data/caja-02.sqlite. Cajas importadas: data/devices/IDENTIFICADOR/box.sqlite. El archivo config/cajas/IDENTIFICADOR.json contiene la ruta exacta de su base. La clave original está junto a cada base como database-key.dpapi en Windows. No borrar la clave ni copiar archivos a otra cuenta suponiendo que se abrirán allí. Los archivos -wal y -shm son auxiliares de SQLite; no eliminarlos manualmente mientras el programa funciona.

## Flujo de venta

1. La caja lee su catálogo y existencias locales.
2. Al confirmar, una transacción guarda venta, detalles, pago, movimiento de inventario, auditoría, intento de cobro y cola outbox. Descuenta stock. Si falla, revierte todo.
3. La venta conserva el estado pendiente mientras no exista acuse central.
4. El motor envía por HTTPS cuando hay conexión. La central valida caja, sucursal, firma e importes y registra el UUID una sola vez.
5. Con acuse, la caja marca sincronizada y elimina únicamente el registro de cola. La venta y su historial se conservan.
6. Un conflicto se registra sin borrar la venta pendiente de revisión.

Ejemplo: precio 480 representa S/ 4.80. La caja recibe 1000 (S/ 10.00) y calcula vuelto 520 (S/ 5.20). Los importes se almacenan como enteros en céntimos. Las cantidades del inventario disminuyen en unidades, no en soles.

## Tablas

| Tablas | Contenido |
|---|---|
| users, roles | Usuarios locales y permisos; contraseña con hash, nunca contraseña legible |
| branches, registers | Sucursales y cajas asignadas |
| products, categories, stocks | Productos, categorías y existencias reservadas por caja |
| sales | UUID, caja, fecha, estado, sobre de venta y firma |
| sale_items | Productos, cantidades y precios de cada venta |
| payments | Efectivo recibido y vuelto |
| movements | Entradas/salidas o ajustes del inventario |
| outbox | Cola local de ventas pendientes, intentos y próximo reintento |
| checkout_requests | Identidad del intento de cobro, para no duplicar al reintentar |
| audit, conflicts | Acciones registradas y problemas que requieren revisión |
| settings, device_credentials | Identidad/configuración y credenciales de caja en central |

Una sucursal tiene varias cajas. Una venta pertenece a una caja, tiene varios detalles y un pago en efectivo. Cada detalle referencia un producto. La fila de outbox referencia la venta pendiente. No todas las tablas tienen el mismo uso en central y caja: outbox es la cola de salida local, por lo que puede estar vacía en central aunque existan ventas allí.

La sincronización envía ventas y sus movimientos asociados. Desde el 01/11/2026 también descarga las cuentas compartidas administradas en central (shared_users), vinculadas localmente mediante shared_user_links. Las cuentas exclusivamente locales no se publican sin aprobación y las colisiones se registran en user_conflicts. No replica automáticamente ediciones de catálogo ni ajustes de stock entre equipos. La reserva inicial se prepara al instalar cada caja. Ver Usuarios_Compartidos.md.

## Observar desde la interfaz

Ingresar como admin / Admin2026! en la URL de la caja. Productos muestra catálogo, Inventario existencias y movimientos, Historial de ventas muestra comprobantes y estados, Sincronización muestra la cola y conflictos. En Sincronización, Consultar central muestra las ventas recibidas. Una caja importada solo consulta sus propias ventas centrales; la instalación de demostración antigua con credencial global puede consultar toda la cadena. La central no tiene una página web administrativa independiente.

## Observar las tablas cifradas por consola

El visor incorporado abre la base en solo lectura, sin inicializar tablas ni datos, y oculta contraseñas y claves de sincronización. No necesita que la central esté encendida. Ejecutarlo desde la carpeta del proyecto y con el usuario Windows que tiene acceso a la clave original.

```powershell
npm.cmd run db:ver
```

El comando predeterminado lista tablas y cantidades de filas de data/central.sqlite. Ver ventas:

```powershell
npm.cmd run db:ver -- --db data/central.sqlite --table sales
```

Ver productos:

```powershell
npm.cmd run db:ver -- --db data/central.sqlite --table products
```

Ver estructura de una tabla:

```powershell
npm.cmd run db:ver -- --db data/central.sqlite --table sale_items --schema
```

Para una caja importada, usar su configuración, por ejemplo:

```powershell
npm.cmd run db:ver -- --config config/cajas/sucursal-red-caja-01.json
npm.cmd run db:ver -- --config config/cajas/sucursal-red-caja-01.json --table sales
npm.cmd run db:ver -- --config config/cajas/sucursal-red-caja-01.json --table outbox
```

Si la configuración tiene otro nombre, sustituirlo por el archivo real. También se puede indicar directamente --db data/devices/IDENTIFICADOR/box.sqlite. Las filas se limitan a 30 por defecto; --limit 100 aumenta ese máximo. Los valores monetarios de las tablas normales siguen en céntimos; la vista de sales añade total_soles para facilitar la lectura.

Un visor SQLite común puede informar que el archivo no es una base de datos porque está cifrado. No es por sí solo señal de corrupción. Usar el comando incorporado, que conoce el motor y recupera la clave mediante DPAPI, sin exportar una copia en claro.

Verificación del visor: node --test tests/db-viewer.test.js, sobre base temporal cifrada; comprueba consultas, ocultación de secretos, rechazo de tabla inválida, archivo sin cambios y rechazo si falta la clave original.
