# Una cuenta para distintas cajas y sucursales

Actualización: 1 de noviembre de 2026. Sustituye el límite anterior de cuentas exclusivamente locales. Las ventas y las cuentas locales existentes se conservan; ninguna cuenta existente se publica automáticamente.

## Modificar, eliminar y cerrar sesión

En Usuarios, cada cuenta tiene Modificar y Eliminar. Modificar permite nombre, usuario y rol; una contraseña nueva de 10 a 256 caracteres reemplaza la actual, y dejar el campo vacío la conserva. Para una cuenta compartida se exige autorización central y el cambio se distribuye a las demás cajas al conectarse. Si un cambio de nombre coincide con otra cuenta local, se registra el conflicto y debe elegirse otro nombre; no se sobrescribe la otra cuenta.

Eliminar requiere confirmación. Se quita el acceso y la fila desaparece de la lista, pero permanece una referencia interna inactiva para preservar ventas, intentos de cobro y auditoría. No es borrado físico de datos históricos. Los nombres eliminados siguen reservados. No se puede eliminar la propia cuenta conectada ni eliminar/degradar al último administrador local activo. Una cuenta compartida eliminada no se reactiva mediante Activar: se propaga una marca de eliminación con versión nueva. En cajas desconectadas la baja se aplica al recibir la actualización.

Cambiar usuario, rol o contraseña invalida las sesiones anteriores de esa cuenta en cada caja cuando el cambio se aplica. Cambiar solo el nombre visible no obliga a autenticarse de nuevo. El administrador dispone de Cerrar sesión en el encabezado y en el menú lateral; el encabezado sigue visible en móvil. Cerrar sesión elimina el token de memoria y caduca la cookie. Reiniciar la caja también exige nuevo login.

Pruebas de esta ampliación: tests/user-management.test.js, evidencia-gestion-usuarios.json.

## Para el caso de una cuenta ya creada en laptop 2

1. Actualizar las carpetas src y public del proyecto tanto en la laptop servidor como en las laptops cajeras. No copiar ni reemplazar data o config de otro equipo.
2. Detener y volver a iniciar la central con sus mismos comandos, rutas TLS y variables de red. Reiniciar cada caja usando su mismo archivo de configuración. Las tablas nuevas se crean automáticamente; no se requiere repetir importación de paquetes, borrar bases ni ejecutar migración de cifrado.
3. En la caja donde se creó la cuenta, entrar como administrador local y abrir Usuarios.
4. En Autorización de administración central, escribir un administrador de la central. En la demostración inicial es admin / Admin2026!, salvo que esa cuenta se haya configurado de otro modo.
5. Junto al usuario local, pulsar Compartir esta cuenta y confirmar. Se publica el hash scrypt existente, conservando la contraseña actual; no hay que conocerla ni reemplazarla.
6. En la otra caja, entrar como administrador y pulsar Actualizar cuentas desde central, o esperar el ciclo automático mientras la caja está conectada.
7. Cerrar sesión e ingresar con ese mismo usuario y contraseña. Debe descargarse al menos una vez para poder entrar posteriormente sin conexión.

Si ya existe otra cuenta local con el mismo nombre en el destino, no se sobrescribe. Se muestra un conflicto. Con autorización de administrador central se puede pulsar Usar cuenta de central: reemplaza explícitamente la contraseña/permisos por los definidos en central, conservando el identificador local y el historial anterior. Las cuentas iniciales admin y cajero permanecen locales y sus nombres están reservados en central.

## Crear nuevas cuentas

En Usuarios, elegir Compartido: todas las cajas de la cadena, completar nombre, usuario, contraseña y rol, proporcionar las credenciales administrativas centrales y pulsar Crear usuario. Por defecto la nueva interfaz propone compartido. Local: solo esta caja sigue disponible para cuentas que no se quieran distribuir.

Crear/publicar/adoptar/activar/desactivar una cuenta compartida requiere conexión y autorización administrativa central además de la sesión administrativa local. Una caja con su credencial de dispositivo no puede crear administradores por sí sola. No se conserva la contraseña del administrador central en almacenamiento del navegador ni en el registro de auditoría.

## Descarga y autenticación offline

El motor descarga el directorio firmado al terminar cada ciclo de sincronización exitoso (normalmente cada cinco segundos), sin necesidad de iniciar sesión en la interfaz. El login verifica primero la cuenta local; si no encuentra una combinación válida, intenta actualizar el directorio y vuelve a comprobar. Un usuario ya descargado puede entrar offline inmediatamente con su copia local. Una cuenta desconocida no puede autorizarse por primera vez sin haber conectado esa caja.

La descarga usa la credencial propia de la caja, TLS validado en la ejecución normal y HMAC sobre el directorio, ligado al ID del dispositivo. Se distribuyen hashes scrypt, no contraseñas legibles. La caché reside en la base cifrada local. Las consultas normales de API y el visor no muestran esos hashes. Los fixtures de integración usan loopback aislado; los comandos normales de central y caja siguen utilizando HTTPS.

## Estados y conflictos

Las cuentas compartidas tienen UUID central, versión monotónica y bandera active. Las cajas mantienen un enlace con su ID local. Una versión antigua no puede reemplazar una más reciente. Publicar el mismo intento no cambia otra cuenta del mismo nombre. Las colisiones se registran en user_conflicts y requieren una adopción explícita; no se sobreescriben cuentas silenciosamente.

Activar/desactivar en la cadena solicita aprobación central y aumenta la versión. Al recibir una baja, una caja rechaza también las sesiones ya abiertas porque verifica active en cada operación. **No hay revocación instantánea cuando una caja está desconectada:** seguirá aceptando la última autorización descargada hasta recuperar conexión. Las sesiones locales duran doce horas; esa duración no es una caducidad del permiso offline ni sustituye una política de bajas para producción. No se elimina una cuenta por faltar en una respuesta; la baja se comunica mediante active=0.

La disponibilidad de las cuentas compartidas es para todas las cajas activas aprovisionadas de esta cadena, incluso de distintas sucursales. No hay todavía grupos o asignación granular por tienda. El directorio es autoridad central; las ediciones locales de cuentas compartidas no se propagan de vuelta como cambios de contraseña automáticos.

## Tablas y rutas

- shared_users: directorio en la central con hash, rol, estado y versión.
- shared_user_links: vínculo entre usuario local e identidad central.
- user_conflicts: colisiones de nombres que requieren revisión.
- GET /users: directorio firmado para una caja autenticada.
- POST /users: alta central con administrador verificado.
- POST /users/authorize y /users/status: autorización para adopción y cambio de estado.
- API local /api/users y /api/users/publish, /download, /adopt, /status: acciones del administrador local.

Cada caja usa ahora una cookie con nombre pos_ID-DE-CAJA, evitando que una sesión de otro puerto borre la de la primera durante la demostración en una sola computadora. Tras actualizar habrá que volver a iniciar sesión.

## Verificación

`node --test tests/shared-users.test.js` verifica creación en A y acceso en otra sucursal B con credenciales de dispositivo distintas, login y venta offline después de reiniciar B, publicación de cuenta local conservando contraseña, conflicto y adopción explícita, autorización administrativa, baja aplicada a una sesión y rechazo de directorios alterados o versiones antiguas. Resultados en docs/evidencia-usuarios-compartidos.json. Son pruebas aisladas; no se publicaron ni cambiaron cuentas reales del usuario.
