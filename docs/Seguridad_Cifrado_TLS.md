# Cifrado real de bases y sincronización TLS

Actualización del 15 de octubre de 2026 (Perú). Este documento reemplaza las limitaciones anteriores sobre ausencia de cifrado y TLS de los informes históricos.

## Implementación

Las bases de caja y central usan **SQLite3MultipleCiphers**, mediante better-sqlite3-multiple-ciphers 13.0.3. Cifrado seleccionado explícitamente: **ChaCha20-Poly1305**, con autenticación por página; no es un cifrado de carpetas ni solo de la clave. No se presenta como SQLCipher. La clave aleatoria de 32 bytes se guarda como `data/database-key.dpapi`, protegida por Windows DPAPI CurrentUser y ACL. Es independiente de la clave HMAC de las ventas. Fuera de Windows se guarda en database-key.secret con modo 0600; se requiere protección externa equivalente para un despliegue real.

Las bases nuevas se crean cifradas. Una base antigua en claro se rechaza al iniciar hasta migrarla explícitamente. `npm run secure:migrate` exige detener las cajas y central, vacía WAL, obtiene acceso exclusivo, crea y verifica un respaldo AES-256-GCM y aplica rekey. Compara todas las filas de todas las tablas antes/después y comprueba apertura cifrada posterior. No deja una copia de respaldo deliberadamente en claro. Esto no garantiza borrado forense de copias antiguas o bloques liberados en discos, OneDrive o respaldos externos.

La central del comando `npm run central` sirve HTTPS con TLS mínimo 1.2. La caja utiliza por defecto `https://127.0.0.1:4100`. El cliente usa el certificado de CA local para validar cadena y nombre; no se usa rejectUnauthorized=false ni NODE_TLS_REJECT_UNAUTHORIZED=0. Los servidores HTTP utilizados por las pruebas son fixtures aislados, no el arranque habitual de la central.

La interfaz del navegador continúa en `http://127.0.0.1:3100`: es una conexión de interfaz local distinta del canal caja-central, que ahora es HTTPS. No se pide al usuario ignorar advertencias del navegador, ni se instala una CA global en Windows.

## Instalación reproducible

Node.js 24 en Windows. Ahora sí existen dependencias npm:

```powershell
npm ci
npm run secure:setup
# Con todas las cajas y central detenidas, únicamente al actualizar datos antiguos:
npm run secure:migrate
```

En terminales separadas:

```powershell
npm run central
```

```powershell
npm start
```

Segunda caja: `npm run caja2`. Ambas conservan sus archivos SQLite separados. Para abrirlas se necesita la misma cuenta Windows que protege la clave DPAPI de esta instalación. No basta copiar los archivos cifrados y perder la clave/perfil Windows.

secure:setup usa OpenSSL, disponible en esta máquina en `C:/Program Files/Git/usr/bin/openssl.exe`. Se puede configurar OPENSSL_PATH. Genera una CA propia y un certificado de servidor RSA 3072/SHA-256, con SAN localhost y 127.0.0.1, vigencia de 365 días. No sobrescribe claves existentes; una configuración incompleta exige revisión. Protege las claves privadas con ACL. Las claves y certificados viven en data/tls y no se versionan.

Variables para despliegue externo: CENTRAL_URL=https://host, POS_TLS_CA (certificado CA de confianza), POS_TLS_CERT y POS_TLS_KEY (archivos de la central). Para otra máquina hay que emitir certificado con el nombre/IP correctos y configurar red y secretos; los certificados localhost de esta demo no sirven para cualquier dominio. La central sigue escuchando solo en loopback. No se declara un despliegue público productivo ni certificado comercial.

## Evidencia

- `npm test`: incluye cifrado, migración y TLS además de las regresiones anteriores.
- Base sin clave rechazada por SQLite normal y por el motor cifrado.
- Clave incorrecta rechazada; clave correcta recupera la venta después de cerrar/reabrir.
- Archivo sin encabezado SQLite en claro y sin UUID de venta visible.
- Migración conserva las filas y produce respaldo cifrado verificado.
- Cinco ventas enviadas por HTTPS y recibidas exactamente una vez.
- CA no confiable, hostname incorrecto y HTTP contra puerto TLS rechazados.
- Versión TLS negociada y estados reales en `evidencia-cifrado-tls.json`.
- Bases de esta instalación migradas: `evidencia-migracion-cifrado.json`.
- Regresión completa: **20 pruebas aprobadas, cero fallos**. Comprobación de esta instalación ya iniciada: `evidencia-despliegue-seguro.json`, conexión HTTPS válida, ambas cajas y central cifradas, historial conservado y cola vacía. El comando `node scripts/check-secure-deployment.js` no crea ventas.

## Límites del modelo

El cifrado protege archivos robados sin la clave; no impide acceso de la propia aplicación o un administrador que controla el equipo y el perfil que descifra DPAPI. La demo mantiene una clave HMAC compartida; aún no es una PKI de identidad por caja. Certificados y claves requieren respaldo seguro, renovación y controles operativos. La CA académica local sí prueba TLS validado, pero no equivale a un despliegue multiempresa.

Siguen pendientes las ocho horas reales, la evaluación con cajeros y la medición integral del navegador. Implementar cifrado/TLS no aprueba automáticamente esas métricas.

## Referencias del motor

[Documentación oficial del driver](https://github.com/m4heshd/better-sqlite3-multiple-ciphers) y [cifrado ChaCha20-Poly1305 de SQLite3MultipleCiphers](https://utelle.github.io/SQLite3MultipleCiphers/docs/ciphers/cipher_chacha20/).
