# Cinco pruebas de NexoPOS con Apache JMeter en Ubuntu

## 1. Qué se prepara

El paquete incluye un plan real de JMeter 5.6.3, `tests/jmeter/nexo.jmx`, y controladores que crean cajas y una central **solo de ensayo**. Todas las bases y claves se generan dentro de carpetas nuevas de `data/pruebas-jmeter`. No se cargan las ventas, cuentas, configuraciones o credenciales reales.

Cada laboratorio genera ahora una contraseña temporal distinta. Los cinco comandos `bash scripts/jmeter/run.sh 1|2|3|4|5` cargan automáticamente su archivo privado `accounts.json`; no debes introducir una contraseña fija ni copiar ese archivo a los informes. Para ejecutar el plan desde la interfaz gráfica con un laboratorio iniciado manualmente, abre `bash scripts/jmeter/abrir-jmeter-es.sh /ruta/de/ese/laboratorio`. Sin ese argumento puedes abrir y observar el plan, pero para ejecutar sus solicitudes necesitas el laboratorio y sus cuentas temporales.

Usar Ubuntu 22.04/24.04 de 64 bits, Intel/AMD o ARM64. Para el ensayo de diez instancias es razonable disponer de 8 GB de RAM y varios núcleos; registrar los recursos reales asignados. Si Ubuntu es una máquina virtual, declarar sus CPU/RAM y el sistema anfitrión en el informe. Son condiciones propuestas de ensayo, no exigencias de la diapositiva.

No necesitas conectar las laptops reales, cambiar la IP de tu central ni iniciar NexoPOS manualmente. La prueba se ejecuta en Ubuntu, en puertos locales distintos de producción: cajas 43101 a 43110, central HTTPS 44100 y controlador 44200. Deben estar libres. La conexión de JMeter a la caja es HTTP de loopback; la sincronización de la aplicación a su central de ensayo usa HTTPS con CA validada. No se desactiva TLS ni se instala una CA de ensayo en el navegador.

Las cinco pruebas miden HTTP y backend con SQLite cifrado. No incluyen tiempos de renderizado, dispositivos físicos de escaneo, impresoras ni usuarios humanos. El ensayo de varias cajas utiliza instancias con bases/credenciales distintas y workers independientes dentro de un proceso anfitrión, en un mismo equipo; no son diez laptops físicas.

## 2. Copiar el proyecto

Transferir el archivo `NexoPOS-JMeter-5-Pruebas-2026-11-02.zip` a Ubuntu. Guardarlo en la carpeta personal y renombrarlo **NexoPOS-JMeter.zip**. No copiar `node_modules`, `data` o `config` de Windows.

Abrir la terminal con Ctrl+Alt+T. Instalar el descompresor:

```bash
sudo apt update
sudo apt install -y unzip
```

Comprobar la ubicación del ZIP:

```bash
ls "$HOME/NexoPOS-JMeter.zip"
```

Debe mostrar el archivo; si dice que no existe, copiarlo a la carpeta personal antes de continuar. Después:

```bash
mkdir -p "$HOME/NexoPOS-JMeter"
unzip "$HOME/NexoPOS-JMeter.zip" -d "$HOME/NexoPOS-JMeter"
cd "$HOME/NexoPOS-JMeter"
ls package.json
```

## 3. Instalar herramientas

```bash
bash scripts/jmeter/install-ubuntu.sh
```

El instalador pide la contraseña de Ubuntu para APT e instala Java, OpenSSL, sysstat y herramientas de compilación. Descarga Node 24.15.0 desde nodejs.org y JMeter 5.6.3 desde Apache, verifica checksums y los instala en `~/.local/nexo-jmeter`. Python es auxiliar de compilación de dependencias nativas, no un requisito del código de la aplicación. No modifica tus certificados de Windows ni las bases del proyecto.

Si una descarga o checksum falla, no continuar como si la instalación hubiera terminado. Conservar el mensaje y revisar la conexión.

Después de instalar:

```bash
source "$HOME/.local/nexo-jmeter/entorno.sh"
node --version
java -version
"$JMETER_BIN" -v
npm ci
```

Debe mostrarse Node 24, una versión compatible de Java y JMeter 5.6.3. El primer `npm ci` requiere Internet. No ejecutar Node/npm con sudo.

**Cada vez que abras una terminal nueva**, preparar el entorno antes de probar:

```bash
cd "$HOME/NexoPOS-JMeter"
source "$HOME/.local/nexo-jmeter/entorno.sh"
```

No necesitas ejecutar `npm run central`, `npm run caja`, importar perfiles ni activar SuperAdmin. El controlador prepara sus propios tres roles y cuentas ficticias.

## 4. Primera prueba: búsqueda de productos

```bash
bash scripts/jmeter/run.sh 1
```

El controlador crea una caja conectada, autentica un cajero una sola vez y realiza **100 búsquedas** por la ruta real de productos. JMeter mide HTTP y valida código de respuesta y producto obtenido.

**Criterio:** p95 de BUSCAR ≤ 1000 ms, cero solicitudes fallidas y cien búsquedas realizadas. El p95 significa que al menos el 95 % de las muestras quedan en ese valor o por debajo.

Se relaciona con RNF-03: consulta de SQLite embebido y atención mediante gateway/worker.

## 5. Segunda prueba: cierre conectado frente a cierre offline

```bash
bash scripts/jmeter/run.sh 2
```

Se ejecutan dos escenarios nuevos y separados:

- `cobros-conectados`: treinta ventas con la central de ensayo disponible.
- `cobros-offline`: treinta ventas con el listener de la central detenido.

Cada venta utiliza un UUID nuevo, una cuenta con stock propio y cantidad uno. La reserva está preparada de antemano para poder vender offline. Se comprueban ventas persistidas, stock restante y ausencia de duplicados.

**Criterio:** máximo de COBRAR ≤ 3000 ms en ambos escenarios, cero errores y treinta ventas conservadas por escenario. En offline, central debe tener cero ventas recibidas y la caja treinta pendientes. En conectado, se espera la sincronización antes de verificar el estado final.

Se relaciona con RNF-01 y RNF-03: la confirmación de la venta depende de la transacción local, no de que la central responda. Comparar los resultados; no inventar que offline siempre será más rápido.

## 6. Tercera prueba: carga de 1, 5 y 10 cajas

```bash
bash scripts/jmeter/run.sh 3
```

Se realizan tres escenarios independientes, con uno, cinco y diez usuarios concurrentes. Cada usuario utiliza una instancia de caja, credencial, base y stock distintos. Cada uno efectúa cien ciclos de búsqueda y venta: el escenario de diez instancias produce mil búsquedas y mil ventas.

**Criterios:** p95 de BUSCAR ≤ 1000 ms, máximo de COBRAR ≤ 3000 ms, cero errores, todas las ventas conservadas y recibidas, cero duplicados y stock correcto. Comparar además solicitudes por segundo, CPU y memoria entre los tres escenarios.

Se relaciona con RNF-03, transacciones de RNF-04 y separación de reservas. No demuestra capacidad nacional ni el comportamiento de diez laptops físicas. Las cantidades y niveles de carga son decisiones de este protocolo de ensayo.

## 7. Cuarta prueba: recuperación de cien pendientes

```bash
bash scripts/jmeter/run.sh 4
```

El controlador inicia una caja preparada, mantiene su central de ensayo detenida y JMeter registra cien ventas. Después vuelve a iniciar ese listener y mide cuánto tarda en dejar la cola vacía, conservando los mismos identificadores y comprobando las ventas centrales.

**Criterios:** cien ventas recibidas, cien locales, cero pendientes, cero duplicados, stock correcto y `elapsedMs < 300000`. El tiempo se mide de manera conservadora desde la solicitud que restablece la central hasta la comprobación final. El escenario estándar se prepara sin conflictos intencionales; un conflicto no resuelto hace fallar este ensayo y debe explicarse, no ocultarse.

El tiempo de recuperación está en `verificacion.json`, campo `elapsedMs`. No confundirlo con el tiempo de cada solicitud de COBRAR que muestra el dashboard.

Se relaciona con RNF-02 y RNF-04: outbox persistente, sincronización automática, reintentos e idempotencia. El controlador también verifica firmas y consistencia de las ventas mediante las funciones de dominio.

## 8. Quinta prueba: resistencia de ocho horas offline

Antes de iniciar, conectar el cargador y desactivar temporalmente la suspensión automática de Ubuntu desde Configuración → Energía. Si es una VM, impedir también que el anfitrión se suspenda. No cambiar el reloj ni pausar la VM durante el ensayo.

```bash
bash scripts/jmeter/run.sh 5
```

El ensayo dura aproximadamente **ocho horas y dos minutos**, más preparación/cierre. La holgura permite que la ventana real entre primeras y últimas operaciones alcance ocho horas tras el inicio de sesión. Se realizan búsquedas y ventas periódicas con pausas de diez segundos aplicadas a los samplers; no es una carga saturada de ocho horas.

**Criterios:** al menos ocho horas entre muestras de operaciones, ninguna separación superior a noventa segundos, cero solicitudes fallidas, ventas conservadas y pendientes, central sin ventas recibidas, stock correcto, p95 de BUSCAR ≤ 1000 ms y máximo de COBRAR ≤ 3000 ms. El límite adicional de noventa segundos es un control del protocolo para detectar pausas/suspensión, no un valor de la diapositiva.

Si interrumpes con Ctrl+C, no se considera aprobado el requisito de ocho horas. Se conservan los archivos parciales para explicar la interrupción. El script detiene únicamente el laboratorio y su monitor de recursos.

Se relaciona con RNF-01 y RNF-03. Una prueba breve no sustituye este ensayo real. No se ha ejecutado el ensayo completo de ocho horas en este chat.

## 9. Archivos y gráficos

Cada comando imprime una ruta nueva dentro de `resultados-jmeter/`. Por ejemplo:

```text
resultados-jmeter/prueba-3-FECHA-HORA-PROCESO/carga-10/
    html/index.html
    muestras.jtl
    verificacion.json
    verificacion.resumen.json
    resumen.log
    recursos-node.log
    ejecucion.log
    laboratorio.log
    jmeter.log
```

La carpeta superior incluye `equipo.txt` con versiones, CPU y RAM.

Abrir desde Archivos la carpeta `html` del escenario y hacer doble clic en `index.html`. El informe HTML de JMeter muestra percentiles, máximos, errores, solicitudes por segundo y gráficos temporales. Seleccionar las filas **BUSCAR** y **COBRAR**; no usar la fila Total para compararlas con los límites, porque también contiene autenticación y preparación.

`verificacion.resumen.json` contiene el resultado de aprobación calculado por nuestro analizador, con muestras mínimas, tiempos y comprobaciones de stock/ventas. JMeter puede terminar sin error de programa aunque haya muestras fallidas; por eso también se aplica este analizador. Si un comando termina con error, revisar y conservar logs y archivos parciales; no declarar aprobado porque exista un HTML.

`recursos-node.log` proviene de pidstat y corresponde al proceso de laboratorio de NexoPOS, que incluye sus workers; no es solo el consumo de JMeter. CPU puede superar 100 % al utilizar varios núcleos. Las diapositivas no establecen límites de CPU/RAM: registrar esos valores como observación, sin inventar umbrales de aprobación.

Los tiempos y checks de firmas/stock no constituyen por sí solos una prueba independiente del cifrado o del rechazo de certificados; para esa evidencia ejecutar también `node --test tests/encryption-tls.test.js`. RNF-05 requiere aparte una prueba con cajeros reales: venta de diez productos, al menos 95 % sin ayuda ni errores. No la sustituye un usuario virtual de JMeter.

## 10. Mostrar el plan en la interfaz gráfica

```bash
"$JMETER_BIN" -t tests/jmeter/nexo.jmx
```

Esto permite enseñar el grupo de usuarios, cookies, autenticación, condiciones, búsqueda, cobro y validaciones. No pulsar Run sin haber iniciado el laboratorio: las cajas de ensayo no son servidores permanentes. Para las ejecuciones anteriores usar siempre `bash scripts/jmeter/run.sh N`, que prepara el entorno completo y usa el modo no gráfico recomendado para carga. Cerrar la interfaz antes de medir para no añadir consumo innecesario.

## 11. Qué presentar

Para cada prueba, incluir objetivo, RNF vinculado, equipo/versión, cantidad de cajas/usuarios/operaciones, procedimiento, resultado medido, criterio, aprobado/fallido y alcance. Adjuntar JSON, JTL, logs y dashboard HTML del ensayo ejecutado en Ubuntu. No usar los tiempos de validación en Windows como si fueran resultados de Ubuntu.

| Prueba | Evidencia principal | Criterio |
| --- | --- | --- |
| Búsqueda | BUSCAR / p95 | ≤ 1000 ms |
| Cierre conectado/offline | COBRAR / máximo, dos escenarios | ≤ 3000 ms |
| Carga | BUSCAR, COBRAR, errores, throughput, pidstat | Mismos tiempos, cero errores y datos correctos |
| Recuperación | verificacion.json | 100/100, cero pendientes/duplicados, < 300000 ms |
| Ocho horas | Ventana de muestras y verificaciones | ≥ 28800000 ms, operación continua y tiempos requeridos |

## Fuentes oficiales de herramientas

- Apache JMeter: https://jmeter.apache.org/download_jmeter.cgi
- Ejecución de carga sin GUI: https://jmeter.apache.org/usermanual/get-started.html
- Cookies, HTTP y aserciones: https://jmeter.apache.org/usermanual/component_reference.html
- Dashboard: https://jmeter.apache.org/usermanual/generating-dashboard
- Node 24.15.0 para Linux: https://nodejs.org/en/download/archive/v24.15.0
