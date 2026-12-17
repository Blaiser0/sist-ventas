# Tres roles e inventario por usuario

## Roles

| Rol | Funciones |
| --- | --- |
| SuperAdmin | Acceso general a la central; crea y modifica Administradores y Cajeros, asigna cada Cajero a un Administrador, da de baja y recupera cuentas, consulta toda la operación. |
| Administrador | Puede iniciar sesión en una caja o en la central con su cuenta compartida. Crea y administra sus propios cajeros; consulta sus ventas e inventarios y asigna unidades desde la caja donde atenderán. No crea Administradores ni modifica cajeros de otros responsables. |
| Cajero | Vende, consulta su inventario y su historial. Descuenta exclusivamente sus unidades asignadas. |

El rol depende de la cuenta, no de la IP ni de la laptop. Se puede cerrar sesión en la laptop 2 y entrar con otra cuenta de Administrador o Cajero. SuperAdmin es una cuenta propia de la central; su hash no se distribuye a las cajas.

## Actualizar y activar

Esta actualización agrega tablas y el tercer rol, sin borrar usuarios ni alterar comprobantes firmados, contraseñas, cola de ventas, claves o perfiles de caja. La modalidad anterior continúa hasta activar expresamente la nueva política. Esto permite actualizar los equipos antes de cambiar la organización de sus inventarios.

1. Actualizar el código en servidor y **todas las laptops caja**, conservando `data`, `config` y las claves existentes. No importar nuevamente los perfiles ni copiar bases entre computadoras. No usar cajas con versiones antiguas una vez activada la nueva modalidad.
2. Detener los procesos de central/cajas para terminar la actualización. No cerrar terminales con cobros aún sin respuesta; recuperarlos primero. La cola persistente no se elimina.
3. En la laptop servidor, dentro del proyecto, ejecutar una sola vez:

```powershell
npm run superadmin -- --username admin
```

El comando convierte la cuenta propia `admin` de la central en **SuperAdmin**, conservando exactamente su contraseña actual. No modifica cuentas locales llamadas `admin` que existan en otras bases. Si el administrador general usa otro nombre, sustituir `admin` por ese usuario. El comando es repetible para la misma cuenta; no genera contraseñas ni duplica inventarios.

4. Reiniciar central con las mismas variables TLS y dirección que ya utilizaba:

```powershell
$env:POS_TLS_CERT='data/tls-sucursal-nueva/central.crt'
$env:POS_TLS_KEY='data/tls-sucursal-nueva/central.key'
$env:CENTRAL_HOST='0.0.0.0'
$env:CENTRAL_PORT='4100'
npm run central
```

5. Abrir `https://192.168.1.6:4100/admin/` si esa sigue siendo la IP del servidor. Entrar como `admin` con su contraseña actual. El encabezado muestra SuperAdmin.
6. En Usuarios, crear una cuenta **Administrador**. Luego crear los Cajeros, seleccionando su Administrador responsable. Una cuenta nueva de Cajero requiere un Administrador activo; no se inventa uno automáticamente cuando SuperAdmin crea la cuenta.
7. Reiniciar cada caja con su mismo comando `npm run caja -- --config ...` y dejar que descargue las cuentas y la política firmada. Recargar con Ctrl+F5. No cambia su perfil ni su identidad de sincronización.

No es necesario ejecutar el comando `superadmin` en las cajas.

## Usar la laptop 2

1. Abrir su dirección local habitual, por ejemplo `http://127.0.0.1:3100/`.
2. Iniciar sesión con el **Administrador compartido** creado en la central. El primer acceso requiere que las cuentas hayan sido descargadas; un login de usuario desconocido también intenta descargarlas.
3. Para crear un cajero desde esa laptop, abrir Usuarios y usar una cuenta compartida. Autorizar con las credenciales de ese Administrador: el nuevo cajero quedará ligado a él. Una vez habilitada la nueva política, las cuentas nuevas son compartidas para que SuperAdmin pueda supervisarlas y recuperarlas.
4. Abrir Inventario, seleccionar el Cajero, Producto y Cantidad, y pulsar Asignar unidades.
5. Cerrar sesión e ingresar con el Cajero. Solo verá su stock y sus propias ventas. Al cambiar a otro cajero, verá un inventario diferente.

No se crean nuevas bases por cada inicio de sesión. Los inventarios están separados dentro de la base cifrada existente.

## Stock existente y asignaciones

La reserva que antes pertenecía a la caja **se conserva sin copiarse**. Los cajeros empiezan con cero unidades propias hasta recibir una asignación. Asignar diez unidades a Renzo reduce la reserva diez unidades y aumenta solo el inventario de Renzo. Asignar siete unidades a María no cambia el de Renzo. Una venta de Renzo descuenta únicamente su stock.

La asignación y el descuento se guardan mediante transacciones. Las asignaciones tienen UUID y firma, y se envían a la central antes que las ventas que las consumen. El reenvío por pérdida de respuesta no vuelve a asignar ni descontar cantidades. Si una asignación no puede conciliarse con la reserva central, se conserva pendiente y se informa el error de sincronización; no se declara exitosa ni se omite para enviar sus ventas.

Las reservas están separadas **por usuario y caja/laptop**. Iniciar sesión con el mismo cajero en otra laptop no copia sus unidades de una máquina a otra: debe tener una asignación allí. Así pueden funcionar varias cajas offline sin vender dos veces la misma reserva. El panel central muestra los inventarios reportados de cada cajero dentro de cada caja y sus fechas de actualización. No transfiere reservas entre laptops.

No se reconstruye la distribución pasada de un inventario que antes era compartido, ni se reasignan retrospectivamente ventas antiguas. Los comprobantes y movimientos anteriores conservan sus firmas e identidades.

## Cuentas anteriores y recuperación

Las cuentas compartidas anteriores pueden modificarse desde SuperAdmin para asignarles su Administrador responsable. Las cuentas exclusivamente locales no se convierten en compartidas automáticamente. Para gestionarlas desde SuperAdmin, publicarlas explícitamente desde Usuarios de esa caja, conservando su contraseña; si autoriza SuperAdmin, seleccionar también un Administrador responsable compartido. Resolver expresamente los conflictos de nombres antes de asignar stock, sin copiar cuentas ni bases de otra máquina.

Las cuentas locales antiguas sin relación quedan vinculadas al primer Administrador local activo al recibir la nueva política. Esto conserva una vía local para administrar esas cuentas anteriores mientras se publican. Las nuevas cuentas se crean compartidas.

Dar de baja mantiene la cuenta, el historial y sus unidades. SuperAdmin ve las cuentas de baja y dispone de **Recuperar cuenta**. La recuperación reactiva el mismo ID y conserva contraseña e inventarios; las cajas reciben el cambio en una versión nueva del directorio firmado. Una caja sin conexión conserva sus permisos descargados hasta que se vuelva a conectar; no existe revocación remota instantánea offline. SuperAdmin no puede eliminarse ni degradarse desde la interfaz.

## Esquema añadido

- `account_profiles`: relación entre el identificador canónico del Cajero y el Administrador.
- `cashier_stocks`: cantidad por caja, cajero y producto.
- `stock_allocations`: asignaciones firmadas e idempotentes, pendientes o sincronizadas.
- `settings.user_stock_v1`: activación explícita de esta política; se distribuye en el directorio firmado.

Las ventas nuevas llevan `stockOwner`, que debe coincidir con su Cajero. Las ventas antiguas sin ese campo conservan su formato y se siguen verificando/sincronizando. Los permisos se verifican también en servidor, no solamente ocultando botones.

## Pruebas

`tests/superadmin-stock.test.js` comprueba activación conservando datos, permisos de los tres roles, relación obligatoria, aislamiento entre administradores, recuperación firmada, stock cero inicial, asignaciones sin duplicación, ventas ACID por usuario, creación desde otra laptop, cambio de rol mediante login y persistencia offline tras reinicio. `tests/central-panel.test.js` incluye el flujo HTTPS de SuperAdmin y sus límites para Administrador. La regresión completa incluye además diez procesos de caja, TLS, cifrado y ventas offline.
