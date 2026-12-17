# Panel de administración central de NexoPOS

**Actualización de roles e inventarios:** la nueva modalidad SuperAdmin/Administrador/Cajero y el stock por usuario reemplazan el reparto compartido cuando se activa. Ver [SuperAdmin_Inventarios_Usuarios.md](SuperAdmin_Inventarios_Usuarios.md) antes de actualizar las laptops.

El panel se ejecuta en el mismo proceso HTTPS y puerto que la central. No requiere iniciar sesión en una caja, ejecutar `npm run caja`, importar perfiles ni utilizar `sucursal-red-caja-01` o `sucursal-red-caja-02`. Consulta la base central existente y no abre las bases locales de las cajas.

## Iniciar en la laptop servidor

En PowerShell, dentro del proyecto:

```powershell
cd "C:\Users\snake\OneDrive\Documentos\9 ciclo\Sist Ventas"
npm run central
```

Con la configuración TLS por defecto, abrir **https://127.0.0.1:4100/admin/** en el navegador de esa laptop. La central utiliza `data/central.sqlite` y los certificados `data/tls/central.crt` y `data/tls/central.key`. No regenerarlos si ya existe una instalación preparada.

Si la central ya estaba funcionando para las cajas de red, detener solo su proceso con Ctrl+C y reiniciarlo con **las mismas variables TLS, puerto y dirección de escucha usados antes**. Las cajas pueden seguir registrando ventas localmente durante ese reinicio y sincronizarán al recuperar la central. No lanzar una segunda central en el mismo puerto.

En esta instalación, la CA del perfil `config/cajas/sucursal-red-caja-02.json` coincide con `data/tls-sucursal-nueva/ca.crt` y el destino del perfil es `https://192.168.1.6:4100`. Para mantener esa configuración:

```powershell
$env:POS_TLS_CERT='data/tls-sucursal-nueva/central.crt'
$env:POS_TLS_KEY='data/tls-sucursal-nueva/central.key'
$env:CENTRAL_HOST='0.0.0.0'
$env:CENTRAL_PORT='4100'
npm run central
```

Usar las rutas reales de tu configuración si son diferentes. No cambiar los archivos `config/cajas/*.json`. Desde otro equipo, acceder a **https://IP-O-DNS-DEL-SERVIDOR:4100/admin/**; si tu servidor sigue siendo `192.168.1.6`, sería **https://192.168.1.6:4100/admin/**. El certificado debe cubrir esa IP o DNS y el puerto debe estar permitido en la red prevista. `0.0.0.0` es una dirección de escucha y no se escribe como dirección del navegador.

## Confianza del certificado en el navegador

La confianza TLS de las cajas mediante su archivo CA no instala automáticamente esa CA en el navegador. Para el certificado académico propio, importar **solo la CA pública de esta central** (`ca.crt` de la carpeta TLS que realmente utiliza el servidor) como entidad raíz de confianza del usuario Windows en cada laptop que abra el panel. Puede hacerse abriendo `certmgr.msc` y utilizando Entidades de certificación raíz de confianza → Certificados → Importar. Edge y Chrome utilizan esta confianza del sistema; otros navegadores pueden requerir importar la CA en su propio almacén.

Verificar primero que el archivo provenga de tu servidor. No importar ni compartir `ca.key`, `central.key` ni las claves de sincronización. Abrir el panel con un nombre incluido en el certificado. No se ha desactivado la validación TLS ni se ofrecen accesos administrativos por HTTP. No se modifica automáticamente el almacén de confianza ni el firewall.

## Iniciar sesión

Usar una cuenta activa con rol `administrador` registrada **en la central**. Se reutiliza `requireCentralAdmin`, por lo que funcionan tanto administradores propios de la central como administradores compartidos autorizados en ella. Ser administrador local de una caja, sin cuenta equivalente en central, no concede acceso.

En instalaciones académicas cuyos datos iniciales no hayan cambiado:

- Usuario: `admin`
- Contraseña: `Admin2026!`

No se crea otra cuenta ni se restablece ninguna contraseña al actualizar. Si esas credenciales fueron modificadas, utilizar las actuales. La interfaz no recibe ni solicita una clave de sincronización.

## Funciones

- Resumen: número de ventas recibidas, ingresos, ticket promedio y totales por sucursal.
- Sucursales y cajas: estaciones registradas, ventas del periodo, último reporte de inventario y último cajero reportado.
- Historial general: ventas consolidadas, detalle de comprobante e impresión interna, exportación CSV.
- Reportes: totales por sucursal y día con exportación CSV. Los filtros de fechas son inclusivos y usan el horario de Perú.
- Inventarios: unidades disponibles según la última información enviada por cada caja, fecha de actualización y búsqueda por producto.
- Usuarios: consulta de cuentas centrales y compartidas, creación/modificación/eliminación de compartidas mediante los servicios existentes. Se preservan ventas y bajas lógicas; los cambios llegan a las cajas cuando sincronizan. Las cuentas propias de central son de consulta en este panel. Los usuarios exclusivamente locales de otras cajas no se convierten automáticamente en cuentas centrales.

Los filtros de fecha, tienda y caja solo aparecen y se aplican en Resumen, Historial general y Reportes. Tiendas y cajas, Inventarios y Usuarios muestran su información completa, aunque se hubiera seleccionado un filtro en otra pantalla. Inventarios conserva su búsqueda específica por producto. Se actualiza al navegar o pulsar Actualizar.

## Seguridad y alcance

Sesión propia, aleatoria, en memoria de central con caducidad de ocho horas, cookie `__Host-nexo-central` Secure/HttpOnly/SameSite=Strict, token CSRF en cambios, validación de origen y límite de intentos de login. Cerrar sesión invalida el token. Reiniciar central cierra sesiones administrativas; no modifica las credenciales de las cajas. Se vuelve a verificar que la cuenta siga activa y sea administradora; cambios de contraseña, usuario o rol revocan la sesión.

`GET /summary` acepta esta sesión para consultas consolidadas y filtros `from`, `to`, `branch`, `device`; conserva la autenticación Bearer y su alcance por dispositivo para clientes existentes. Las rutas `/admin/api/*` no aceptan la clave de sincronización en sustitución del login. Las respuestas de usuarios omiten contraseñas y hashes. Los reportes de inventario conservan su firma y origen. No hay migraciones, cambios de esquema, edición de ventas, ajustes de stock ni cambios de configuración necesarios para el panel.

El panel muestra información recibida, no ventas que todavía solo existen en cajas offline. Una caja sin reportes figura como tal; un reporte antiguo no certifica conectividad actual. No hay inventarios remotos actuales garantizados durante una desconexión.

## Pruebas

`node --test tests/central-panel.test.js` prueba HTTPS con CA validada, dos cajas con credenciales independientes, consolidación, límites diarios en horario Perú, sucursal/caja, fechas inválidas, inventarios, ausencia de secretos en respuestas, preservación de ventas/stocks, aislamiento de caja, rechazo de cajero, origen/CSRF, revocación por cambio de contraseña, cierre de sesión, bloqueo de intentos y CRUD de usuarios compartidos.

`npm test` ejecuta también la regresión de ventas offline, cifrado, sincronización, multicaja y usuarios. Todas estas pruebas utilizan bases temporales; no operan sobre las ventas reales de esta instalación.

Resultado de esta actualización: **40 pruebas aprobadas, cero fallos**, incluidas tres pruebas nuevas del panel y la prueba de diez procesos de caja con caída/recuperación HTTPS de central. Evidencia resumida: `docs/evidencia-panel-central.json`.

## Interfaz simplificada

El panel oculta las sucursales de demostración identificadas como `lima`, `lima-central`, `lima-norte` y `arequipa`, incluidas sus cajas y ventas, en sus listados, filtros, totales y archivos exportados. No elimina datos de las bases ni cambia las respuestas originales de `/summary` para las cajas. La instalación `sucursal-red` se presenta como «Tienda principal» y sus estaciones como «Caja 1», «Caja 2», etc. Las tiendas con nombres propios configurados los conservan.

El historial oculta UUID y nombres internos de dispositivos. Las exportaciones muestran importes en soles en lugar de céntimos. Se retiraron términos técnicos y columnas de conciliación del inventario; se conserva la fecha de actualización para identificar información antigua. Dos pruebas de presentación y las tres pruebas HTTPS del panel fueron ejecutadas después de esta simplificación: **cinco aprobadas**.

Las cajas se identifican ahora por el primer nombre del último cajero conocido (por ejemplo, «Renzo»), tomado del reporte firmado de la caja o de su venta más reciente. Se utiliza el dato más reciente disponible y no depende del periodo de ventas seleccionado. Si no existe esa información, se conserva «Caja 1», «Caja 2», etc. Los identificadores de las cajas y los nombres históricos de quienes realizaron las ventas se conservan. En las pantallas locales de caja también se ocultan los identificadores técnicos visibles.

Cada sección del panel tiene un botón «Refrescar» en su encabezado. Consulta nuevamente los datos y muestra «Refrescando…» mientras espera, conservando los filtros aplicados en las vistas que los permiten. Las pruebas de presentación, HTTPS e inventarios se ejecutaron tras este cambio: **nueve aprobadas**.
