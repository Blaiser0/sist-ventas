# Prueba de rendimiento en Ubuntu — RNF-03

Objetivos de la diapositiva: al menos el 95 % de las búsquedas/registros en un segundo o menos, y cierre de venta en tres segundos o menos. El ejecutor incluido mide gateway HTTP, búsqueda y confirmación de ventas persistidas en SQLite; no mide interacción visual del navegador ni impresión.

## Preparar una copia de ensayo

Utilizar Ubuntu de 64 bits y una carpeta separada del sistema real. El paquete de esta prueba no incluye bases, claves ni perfiles de producción. No copiar `node_modules` de Windows.

```bash
sudo apt update
sudo apt install -y curl xz-utils unzip openssl time build-essential python3
```

Node.js debe ser versión 24 o superior. Para instalar la misma versión 24.15.0 usada en el desarrollo, en Ubuntu Intel/AMD de 64 bits:

```bash
mkdir -p "$HOME/instalacion-node"
cd "$HOME/instalacion-node"
curl -fLO https://nodejs.org/dist/v24.15.0/node-v24.15.0-linux-x64.tar.xz
curl -fLO https://nodejs.org/dist/v24.15.0/SHASUMS256.txt
grep ' node-v24.15.0-linux-x64.tar.xz$' SHASUMS256.txt | sha256sum -c -
```

Continuar solo si la verificación indica OK:

```bash
mkdir -p "$HOME/.local/node24"
tar -xJf node-v24.15.0-linux-x64.tar.xz -C "$HOME/.local/node24" --strip-components=1
export PATH="$HOME/.local/node24/bin:$PATH"
node --version
npm --version
```

La variable PATH anterior aplica a esta terminal; repetir la línea `export` al abrir otra terminal para usar esa instalación. Si `uname -m` muestra `aarch64`, usar el archivo Linux ARM64 de Node en lugar de x64. Descargas oficiales: https://nodejs.org/en/download/archive/v24.15.0

Copiar el ZIP de pruebas a la carpeta personal y renombrarlo `NexoPOS-Ubuntu.zip`. Después:

```bash
mkdir -p "$HOME/NexoPOS-pruebas"
unzip "$HOME/NexoPOS-Ubuntu.zip" -d "$HOME/NexoPOS-pruebas"
cd "$HOME/NexoPOS-pruebas"
npm ci
bash scripts/rendimiento-ubuntu.sh
```

No se necesita iniciar central, abrir una caja manualmente, ejecutar SuperAdmin ni importar un paquete de caja para esta medición. La prueba crea su propia instancia con archivos temporales. La instalación inicial requiere acceso a los repositorios de dependencias.

## Qué hace el ejecutor

Ejecuta tres veces `tests/async-architecture.test.js`. En cada ejecución:

1. Inicia una caja temporal con SQLite cifrado en un worker y gateway HTTP.
2. Comprueba que el gateway responde durante carga de autenticación.
3. Hace cien búsquedas HTTP de producto y calcula su p95.
4. Registra treinta ventas HTTP y toma el máximo tiempo de cierre.
5. Repite un cobro y verifica que no se duplicó.
6. Verifica treinta ventas conservadas y el descuento correcto de stock.
7. Cierra la instancia de ensayo.

El criterio programado es p95 de búsqueda ≤ 1000 ms y máximo de cierre ≤ 3000 ms. La prueba adicional de disponibilidad del gateway exige respuesta < 1000 ms. El catálogo de ensayo tiene doce productos. Las tres repeticiones y esas cantidades son decisiones del protocolo de ensayo, no cantidades exigidas en la diapositiva.

## Resultados para presentar

En `resultados-ubuntu/FECHA-HORA-PROCESO/` se guardan:

- `equipo.txt`: entorno, CPU, memoria y versiones.
- `ejecucion-1.log`, `ejecucion-2.log`, `ejecucion-3.log`: salidas y errores.
- `mediciones-1.json`, etc.: tiempos y verificaciones de cada ejecución.
- `recursos-1.txt`, etc.: tiempo de ejecución y recursos del comando de prueba mediante `/usr/bin/time -v`. No son la suma de memorias de todas las cajas de una red.
- `resumen.json`: comparación con los criterios y resultado por ejecución.

No promediar los p95 para presentarlos como si fueran el p95 de todas las solicitudes. El resumen conserva cada ejecución por separado y exige que las tres aprueben. Si falla una ejecución, conservar sus resultados y explicar el fallo; no sustituirlos por mediciones de Windows.

Un ejemplo de redacción, completando los espacios con los resultados reales:

«Se ejecutaron tres ensayos en Ubuntu __, CPU __, RAM __ y Node __. Cada ensayo realizó cien búsquedas y treinta cobros HTTP con SQLite local cifrado. El p95 de búsqueda fue __/__ /__ ms y el máximo de cierre __/__ /__ ms. Se compararon con 1000 ms y 3000 ms. Se conservaron treinta ventas por ensayo y no hubo duplicación en el reintento. El ensayo mide backend/HTTP; no incluye renderizado ni impresión».

Para demostrar la experiencia completa del cajero también debe medirse desde el escaneo/clic en el navegador hasta su actualización o confirmación visible. Estos resultados de backend son evidencia de ese alcance, no certificación de toda la experiencia ni de escala nacional. No se han ejecutado estos ensayos en tu Ubuntu desde este chat; deben correrse allí y presentar sus resultados reales.
