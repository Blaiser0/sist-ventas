# Conexión después del cambio de Wi-Fi

La dirección Wi-Fi comprobada de la laptop central es `40.0.0.142`. El panel está en **https://40.0.0.142:4100/admin/**. El 02/11/2026 se verificaron `/health` y `/admin/` con respuesta 200, validación de la CA del cliente y validación HTTPS de Windows.

Se renovó únicamente el certificado público del servidor con la misma CA y clave existentes. El certificado cubre localhost, 127.0.0.1, 192.168.1.6 y 40.0.0.142. No se reemplazaron la CA ni las claves, bases o credenciales de caja. La copia del certificado previo y del perfil anterior se conserva bajo `data/tls-sucursal-nueva/network-*`.

`config/central.json` guarda la escucha y rutas TLS de esta instalación. Está excluido de Git. Las variables `CENTRAL_HOST`, `CENTRAL_PORT`, `POS_TLS_CERT` y `POS_TLS_KEY`, si se definen manualmente, tienen prioridad. Se inició la central en segundo plano; no iniciar otra instancia mientras el puerto 4100 siga ocupado. Sus registros están en `data/central-network.stdout.log` y `data/central-network.stderr.log`.

El perfil `config/cajas/sucursal-red-caja-02.json` disponible en esta laptop ahora apunta a `https://40.0.0.142:4100`. Esto no modifica automáticamente el archivo que existe en otra laptop.

En la otra laptop, cerrar la caja y editar **su propio** `config/cajas/sucursal-red-caja-02.json`: cambiar solo `central` de `https://192.168.1.6:4100` a `https://40.0.0.142:4100`. Conservar los demás campos y reiniciar con su mismo comando. Si se había definido `CENTRAL_URL` en esa terminal, actualizar también esa variable. No volver a importar la caja ni copiar la base o el perfil de otra máquina. El archivo `entrega/Actualizar-Conexion-Caja.ps1` automatiza el reemplazo sobre los perfiles de esta dirección anterior, ejecutándolo desde el proyecto de esa laptop.

Las laptops deben tener conectividad entre sí en esta red. Algunas redes Wi-Fi aíslan los clientes; no se cambió el firewall ni se verificó una conexión desde la otra laptop. Las cajas preparadas siguen registrando ventas offline mientras se restablece esa conexión. Esta dirección puede volver a cambiar al conectarse a otra red.
