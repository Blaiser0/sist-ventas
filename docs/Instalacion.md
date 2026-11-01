# Instalación y ejecución · Windows 11

> **Estado actual (15/10/2026): bases cifradas y sincronización HTTPS implementadas y probadas.** Ver [Seguridad_Cifrado_TLS.md](Seguridad_Cifrado_TLS.md) para instalación actual (`npm ci` y configuración de certificados), migración y evidencias. Los párrafos anteriores a esta actualización sobre SQLite sin cifrado/TLS pendiente describen la versión histórica.


1. Instalar Node.js 24 (incluye npm). Verificar `node --version`. Esta versión usa `node:sqlite` incorporado.
2. Abrir PowerShell en la carpeta del proyecto. No hace falta `npm install`: no hay dependencias de terceros.
3. Ejecutar `npm run central` y mantener abierta su terminal.
4. En otra terminal ejecutar `npm start`; abrir http://127.0.0.1:3100 en Edge o Chrome.
5. Para una segunda caja ejecutar `npm run caja2` en otra terminal; abrir http://127.0.0.1:3102.
6. Acceder con `admin / Admin2026!` o `cajero / Caja2026!`.

## Archivos y configuración

Se generan `data/caja-01.sqlite`, `data/caja-02.sqlite`, `data/central.sqlite`. Cada uno usa WAL y synchronous FULL. No compartir un archivo entre cajas. Todos los comandos deben ejecutarse desde la raíz del proyecto.

En Windows la primera ejecución crea `data/hmac.dpapi`, protegido con DPAPI CurrentUser, compartido entre procesos de esta demostración ejecutados bajo la misma cuenta. Si existe demo-hmac.key, se migra y se elimina su copia en claro después de verificar recuperación. Los archivos SQLite y WAL/SHM existentes reciben ACL restrictivas. Fuera de Windows se conserva demo-hmac.key con modo 0600. No publicar esta carpeta. En máquinas separadas establecer una clave secreta de al menos 32 bytes en `POS_HMAC_KEY` para todos los procesos autorizados y provisionar sus identidades. La clave común permite que una caja comprometida suplante a otra: limitación académica conocida. No es una solución multiempresa.

Para central remota: `$env:CENTRAL_URL='https://central.ejemplo'` antes de iniciar la caja. El cliente rechaza HTTP fuera de loopback. El proceso central escucha solo en loopback; requiere un proxy inverso con certificado TLS y configuración externa para uso remoto. No se entrega certificado ni infraestructura pública. `CENTRAL_PORT` cambia el puerto central (también ajustar CENTRAL_URL). Para caja: `node src/local.js --device caja-02 --port 3102`.

No ejecutar dos instancias de la misma caja sobre el mismo archivo. Cerrar los procesos antes de copiar `data` como respaldo; conservar la clave con el mismo nivel de protección que la base. Eliminar datos no es parte de los comandos de instalación.

## Seguridad local

Las cuentas se autorizan mediante provisión local. Sesión en memoria por 12 horas, cookie HttpOnly/SameSite Strict; reiniciar exige autenticarse otra vez sin consultar central. La cuenta se verifica activa en cada operación. Tras 5 intentos fallidos se bloquea el nombre durante un minuto (contador en memoria). No existe revocación central durante desconexión. Los roles se verifican en servidor local. Crear usuarios propios desde Usuarios; las credenciales de demostración no deben usarse fuera de la evaluación.

SQLite no está cifrado. SQLCipher y gestión de claves quedan pendientes. Proteger carpeta y copias con permisos NTFS y, si corresponde, cifrado de volumen externo; eso no convierte SQLite en SQLCipher. El servicio HTTP local solo escucha 127.0.0.1.

## Pruebas

`npm test` necesita permiso para conexiones loopback y escribe evidencia en docs. Si un sandbox bloquea TCP con EACCES, ejecutar en una terminal normal autorizada. Bases de pruebas aisladas en la carpeta temporal del sistema; no afecta datos de demostración.

`npm run soak`: mantener Windows despierto durante ocho horas, detener la central y no iniciarla hasta finalizar. Evidencia en docs/evidencia-8h.json. Esta prueba inicia una caja HTTP aislada en el puerto 3118 con un archivo data/soak-UUID.sqlite propio, reinicia el proceso cada hora y controla huecos y cambios de reloj. Nunca sincroniza esas ventas con la central. No se ejecutó durante la entrega.

Actualización: consultar Correcciones_RNF.md para el alcance de DPAPI y la recuperación de cobros sin duplicación. SQLite permanece sin cifrado de contenido; no es SQLCipher.
