# Cambiar la IP de la central sin reinstalar NexoPOS

Dirección comprobada el 03/11/2026: **40.0.1.70**. Panel: **https://40.0.1.70:4100/admin/**.

Se actualizaron certificado, configuración, un perfil disponible en esta laptop y diez paquetes de instalación correspondientes a la misma CA. No se detuvo ni se inició la central: la instancia que ya estaba abierta necesita reiniciarse para cargar el nuevo certificado. Tampoco se modificaron bases de datos, cuentas, existencias, claves ni la confianza de Windows.

## Cuando vuelvas a cambiar de Wi-Fi

### 1. Identificar la dirección de la laptop servidor

En la laptop central:

```powershell
ipconfig
```

Buscar **Adaptador de LAN inalámbrica Wi-Fi → Dirección IPv4**. No usar las direcciones de VMware, VirtualBox ni la puerta de enlace. El valor puede cambiar al conectar otra red.

### 2. Actualizar la central

Entrar al proyecto. Detener la central con Ctrl+C en su terminal y ejecutar, sustituyendo la IP del ejemplo por la que aparece en Wi-Fi:

```powershell
npm run central:ip -- --ip 40.0.1.70
npm run central
```

El primer comando renueva solo el certificado del servidor, conservando la misma CA y claves. Conserva los nombres/IP anteriores del certificado y agrega la nueva IP. Usa las rutas TLS de `config/central.json`, actualiza la URL pública de referencia y los perfiles/paquetes disponibles aquí que confían en esa CA. Guarda copias previas en `data/cambios-red/cambio-*`. No toca bases ni usuarios, no cambia el firewall y no inicia/detiene servicios.

Si el comando señala que falta la CA privada original, no crear otra CA automáticamente: las cajas confían en la original. Revisar las rutas y conservar los archivos. Si las variables `POS_TLS_CERT` y `POS_TLS_KEY` se habían definido manualmente, deben seguir apuntando a los certificados de esta instalación; esas variables tienen prioridad sobre el JSON.

`host` debe seguir siendo `0.0.0.0`: es la dirección de escucha. No reemplazarla por la IP al azar. `publicUrl` es una referencia del destino, pero editar ese campo a mano no actualiza el certificado; usar el comando.

### 3. Actualizar cada laptop caja

En cada laptop, cerrar su proceso de caja y abrir **su propio** archivo:

```text
config/cajas/sucursal-red-caja-02.json
```

Para caja 03, usar `sucursal-red-caja-03.json`. Cambiar únicamente:

```json
"central": "https://40.0.1.70:4100"
```

Guardar como UTF-8 sin BOM y reiniciar con su mismo comando. No cambiar `device`, `database`, `caPath`, puerto ni importar otra vez el paquete. Las copias del perfil en la laptop servidor no cambian automáticamente los archivos de otras laptops.

Si esta pequeña actualización de herramientas ya está instalada en esa caja, se puede hacer sin editar JSON:

```powershell
npm run caja:central -- --device sucursal-red-caja-02 --url https://40.0.1.70:4100
npm run caja -- --config config/cajas/sucursal-red-caja-02.json --port 3100
```

Para caja 03, cambiar el identificador en ambos comandos. El primer comando guarda respaldo del perfil y cambia solo su URL. Si existe una variable `CENTRAL_URL` definida manualmente, actualizarla también o quitar esa asignación del comando de inicio, porque tiene prioridad sobre el perfil.

### 4. Abrir el nuevo panel

```text
https://40.0.1.70:4100/admin/
```

Si el navegador conserva el aviso anterior, cerrar y volver a abrir después de reiniciar la central. La CA no cambió, por lo que los equipos que ya confiaban en ella no requieren instalar otra. Un equipo nuevo sí debe confiar en la CA pública para abrir el panel con el navegador.

## Qué cambia y qué se conserva

- Cambia: URL de la central en cada caja, certificado del servidor y URL usada para abrir el panel.
- Se conserva: IP dinámica de las cajas, identidades de instalación, credenciales, bases, cuentas, ventas, stocks y clave de cifrado.
- No es necesario ejecutar `npm ci`, recrear usuarios ni volver a importar cajas.
- Las laptops deben poder comunicarse en la red. Esta operación no configura acceso entre redes distintas ni elimina aislamiento de clientes Wi-Fi.

Los nuevos comandos se incluyen en el paquete pequeño `Cambio-IP-NexoPOS-2026-11-03.zip`. Extraerlo en la carpeta del proyecto para añadir `src/network-config.js`, `scripts/change-network.js` y las entradas de comandos en `package.json`, sin incluir datos/configuraciones privadas. No reemplazar archivos de una copia que esté ejecutando una prueba larga: las pruebas de Ubuntu usan loopback y no necesitan este cambio de IP de producción.
