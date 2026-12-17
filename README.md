# Nexo · Punto de venta Offline-First

**Corrección de productos nuevos:** catálogo y ajustes se publican mediante cola firmada antes de asignaciones y ventas. Incluye recuperación conservadora de ventas anteriores por productos desconocidos. Actualizar central y cajas conservando datos/configuración; sin dependencias nuevas. Ver [Correccion_Productos_Sincronizacion.md](docs/Correccion_Productos_Sincronizacion.md). Regresión: **59 pruebas aprobadas**.

**Cinco ensayos con JMeter en Ubuntu:** plan HTTP listo, laboratorio aislado con stock por usuario, reportes HTML y monitor de recursos. Instalación y comandos de las cinco pruebas: [JMeter_Ubuntu_Paso_a_Paso.md](docs/JMeter_Ubuntu_Paso_a_Paso.md). Los resultados de preparación en Windows no sustituyen las mediciones que deben obtenerse en Ubuntu ni el ensayo real de ocho horas.

**SuperAdmin e inventarios por Cajero:** se agregó el tercer rol, responsables de cajeros, bajas/recuperación y stock independiente por usuario y caja. Actualizar todos los equipos antes de activar con `npm run superadmin -- --username admin` en la central; conserva contraseña, ventas y existencias previas como reserva. Instrucciones: [SuperAdmin_Inventarios_Usuarios.md](docs/SuperAdmin_Inventarios_Usuarios.md).

**Panel central:** iniciar la central con su configuración HTTPS existente y abrir `https://127.0.0.1:4100/admin/` (o la IP/DNS del servidor). Inicio de sesión independiente de las cajas, ventas consolidadas y filtros, reportes, inventarios y usuarios. Ver [Panel_Central.md](docs/Panel_Central.md) para acceso desde otras laptops y confianza del certificado.

**Interfaz administrativa (01/11/2026):** oculta Punto de venta, retira el bloque ISO/IEC de Reportes e incorpora inventarios reportados por caja y cajero, con fechas, diferencias frente a central y caché offline. Ver [Inventario_Administrador.md](docs/Inventario_Administrador.md). Para varias laptops se debe actualizar central y todas las cajas conservando `data` y `config`.

**Comprobantes (01/11/2026):** Punto de venta permite Boleta de venta (nombre/DNI opcionales) y Factura (al menos nombre o RUC). Guarda e imprime los datos como comprobantes internos sin validez tributaria. Ver [Comprobantes.md](docs/Comprobantes.md). Regresión completa: **34 pruebas aprobadas**.

**Gestión de cuentas (01/11/2026):** Usuarios incorpora Modificar y Eliminar para cuentas locales/compartidas; mantiene historial mediante baja lógica. Cerrar sesión también está en el encabezado. Cambios de credenciales invalidan sesiones anteriores. Última regresión: **31 pruebas aprobadas, cero fallos**. Para varias laptops, actualizar servidor y cajas sin reemplazar data/config.

**Usuarios compartidos (01/11/2026):** crear cuentas una sola vez y descargarlas en distintas cajas/sucursales para login offline. Las cuentas locales existentes pueden publicarse explícitamente; no se sobrescriben conflictos de nombres. Ver [Usuarios_Compartidos.md](docs/Usuarios_Compartidos.md). La regresión de esta actualización aprobó **28 pruebas**.

**Multicaja:** admite sucursales y cajas aprovisionadas, credenciales independientes y conexión HTTPS de red. `npm run demo:prepare` configura dos sucursales y diez cajas; `npm run demo:chain` las ejecuta (central aparte). Para instalar en equipos físicos, ver [Cadena_Multicaja.md](docs/Cadena_Multicaja.md). La prueba con diez procesos en una computadora no equivale a diez equipos físicos ni a validación nacional.

Prototipo académico funcional para el Caso 10 de Calidad Aplicada al Software. Node.js 24, interfaz local en español, SQLite cifrado y sincronización HTTPS con central independiente. Funciona sin Internet después de instalar las dependencias y preparar esta instalación.

**Propuestas RNF:** las cinco propuestas arquitectónicas del enunciado están vinculadas al código en [Arquitectura.md](docs/Arquitectura.md). El arranque de caja ahora utiliza gateway asíncrono y un worker separado para SQLite, contraseñas y sincronización; no cambian los comandos ni se requiere migrar las bases por este cambio.

## Preparación en Windows 11

```powershell
npm ci
npm run secure:setup
```

Se necesita OpenSSL; en este equipo se detecta el incluido en Git para Windows. También se puede indicar OPENSSL_PATH. Para bases de una versión anterior: detener cajas y central y ejecutar `npm run secure:migrate`. En esta instalación las tres bases ya se migraron y verificaron, conservando todas las filas.

En terminales separadas:

```powershell
npm run central
```

```powershell
npm start
```

Abrir http://127.0.0.1:3100. Segunda caja: `npm run caja2`, abrir http://127.0.0.1:3102. La central recibe ventas por **https://127.0.0.1:4100**. La interfaz HTTP local y el canal HTTPS de sincronización son conexiones diferentes.

| Usuario | Contraseña | Rol |
|---|---|---|
| admin | Admin2026! | Administrador |
| cajero | Caja2026! | Cajero |

Credenciales de demostración almacenadas con scrypt, no para producción.

## Seguridad implementada

- Bases de ambas cajas y central cifradas mediante SQLite3MultipleCiphers / ChaCha20-Poly1305. No se presenta como SQLCipher.
- Clave de base independiente de HMAC, protegida con DPAPI y ACL en Windows.
- Central HTTPS, TLS mínimo 1.2, certificado firmado por CA académica local; cadena y nombre verificados por la caja sin desactivar validación ni instalar una CA global.
- Migración con respaldo AES-256-GCM y comparación de todas las filas.
- UUID, HMAC, transacciones ACID, integridad entre pagos/detalles/movimientos y cierre idempotente.

Ver [Seguridad_Cifrado_TLS.md](docs/Seguridad_Cifrado_TLS.md) para claves, respaldo, instalación, configuración de otros equipos y límites del modelo. No copiar solo los archivos cifrados y perder la clave/perfil Windows. Un administrador que controla ese perfil puede acceder a los datos mediante la aplicación.

## Demostración offline

Detener central con Ctrl+C. La caja guarda ventas y stock localmente. Reiniciar caja conserva las ventas confirmadas. Al iniciar central, el motor consulta cada cinco segundos y envía pendientes con acuse por UUID; reintentar no duplica ventas. El formulario conserva un identificador de cobro para recuperar respuestas perdidas. Consultar Sincronización con administrador. Pausar envíos por software es distinto de detener el servidor.

## Pruebas y evidencias

`npm test`: **23 pruebas aprobadas, cero fallos**, en la última ejecución del 29/10/2026 (Perú). Incluyen arquitectura asíncrona bajo carga, diez cajas/dos sucursales, recuperación offline, cifrado, TLS, red e idempotencia. Las pruebas usan almacenes aislados y necesitan conexiones loopback. La evidencia de API no incluye renderizado ni evaluación humana.

- [evidencia-arquitectura-asincrona.json](docs/evidencia-arquitectura-asincrona.json)
- [evidencia-cifrado-tls.json](docs/evidencia-cifrado-tls.json)
- [evidencia-migracion-cifrado.json](docs/evidencia-migracion-cifrado.json)
- [evidencia-despliegue-seguro.json](docs/evidencia-despliegue-seguro.json)
- [evidencia-correcciones-rnf.json](docs/evidencia-correcciones-rnf.json)
- [evidencia-tests.json](docs/evidencia-tests.json)

`npm run soak`: ensayo aislado de ocho horas reales, pendiente de ejecución completa. La evaluación del 95% de éxito de cajeros requiere participantes reales. El rendimiento de dominio/API tiene evidencia; aún falta medir el flujo integral del navegador.

## Estructura y alcance

`src/`: dominio, persistencia cifrada, API, TLS y sincronización. `public/`: interfaz y caja. `tests/`: pruebas. `scripts/`: certificados, migración, verificación y ensayo prolongado. `docs/`: documentación y evidencias. `data/`: generado, privado y excluido de Git; contiene claves, certificados, bases y respaldos cifrados.

Incluye usuarios/roles, catálogo local, inventario reservado por caja, efectivo/vuelto, comprobantes internos imprimibles, historial, dashboard y CSV. Es web local, sin instalador Electron. No emite comprobantes SUNAT ni procesa Yape/tarjetas. Los ajustes y productos nuevos no se distribuyen automáticamente; las diferencias generan conflictos visibles. La CA local no equivale a un certificado público ni a un despliegue productivo nacional.
