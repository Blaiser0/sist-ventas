# Cadena nacional: sucursales y cajas independientes

## Alcance implementado

La topología admite sucursales identificadas y cualquier caja aprovisionada, sin lista fija de dos dispositivos. Cada caja ejecuta una instancia Node en su equipo, con navegador local, SQLite cifrado independiente, clave de cifrado DPAPI del equipo y usuario Windows, credencial de sincronización única, reserva de stock y cola persistente. Vender y autenticarse localmente no requieren la central. Si toda la tienda pierde Internet, sus cajas continúan funcionando. La central HTTPS recibe ventas de las distintas tiendas al recuperar conectividad.

Se conserva la compatibilidad de las cajas antiguas caja-01/caja-02 y sus ventas, sin refirmar datos. Las cajas nuevas utilizan credenciales diferentes. La central verifica credencial por caja, firma, sucursal asignada y UUID. Una caja nueva solo consulta sus ventas recibidas; no obtiene las de otras cajas. El operador de la central con su credencial administrativa conserva acceso global. La base local se vincula a una identidad, impidiendo reutilizar el mismo archivo para otra caja.

No hay base compartida en red. No copiar el SQLite ni los archivos DPAPI del servidor a cada caja. El paquete de instalación contiene el catálogo inicial, credencial de esa caja, CA pública y configuración; al importarse, cada equipo genera/protege su clave de almacenamiento propia. Los paquetes son secretos: no subirlos a Git, enviarlos a terceros ni guardarlos en carpetas públicas. No contienen la clave privada de la CA ni la credencial administrativa de la central.

## Demostración en una computadora

Con dependencias instaladas y certificados locales disponibles, preparar dos sucursales con cinco cajas cada una:

Atajo para preparar toda la demostración una sola vez: `npm run demo:prepare`. En la instalación de esta entrega ya se ejecutó. Los comandos siguientes muestran el equivalente manual; no hace falta repetirlos sobre carpetas existentes.

```powershell
npm run chain:prepare -- --branch lima-norte --name "Lima Norte" --count 5 --first-port 3201 --output data/deploy/lima-norte
npm run chain:prepare -- --branch arequipa --name "Arequipa" --count 5 --first-port 3206 --output data/deploy/arequipa
Get-ChildItem data/deploy/*/*.bundle.json | ForEach-Object { npm run box:import -- $_.FullName }
```

Las carpetas de paquetes deben ser nuevas. Repetir una importación no sobrescribe ventas ni credenciales. Los comandos insertan sucursales, cajas y reservas iniciales en la central; no generan ventas. Las existencias ya existentes nunca se reponen automáticamente por repetir configuración.

```powershell
npm run central
```

En otra terminal:

```powershell
npm run demo:chain
```

Abrir http://127.0.0.1:3201 hasta http://127.0.0.1:3210. Las diez instancias son procesos y bases diferentes. Las cuentas iniciales son las académicas admin/Admin2026! y cajero/Caja2026!, autorizadas localmente. Para evaluar diez cajeros reales, cada uno debe utilizar su estación; varias pestañas de la misma URL comparten una caja, no crean nuevas cajas. La demostración usa diez procesos en un solo equipo, no acredita diez equipos físicos.

Detener únicamente la terminal de la central, registrar ventas en varias cajas, reiniciar una caja y comprobar su historial pendiente. Restaurar central y observar recepción. No cerrar demo:chain si se desea que sigan atendiendo; Ctrl+C en esa terminal cierra las diez cajas de demostración.

## Instalación en diez equipos físicos

Elegir dirección estable del servidor, por ejemplo 192.168.1.50. **Sustituir ese ejemplo por la dirección real.** En central:

```powershell
npm run secure:setup -- --dir data/tls-red --hosts localhost,127.0.0.1,192.168.1.50
$env:POS_TLS_CERT='data/tls-red/central.crt'
$env:POS_TLS_KEY='data/tls-red/central.key'
$env:CENTRAL_HOST='0.0.0.0'
npm run central
```

0.0.0.0 es la dirección de escucha, no una URL para las cajas. El certificado debe incluir exactamente el DNS o IP que utilizarán. No se modifican automáticamente firewall, router ni la confianza global de Windows. Autorizar el puerto 4100 únicamente para las redes previstas y emplear conectividad privada apropiada entre sucursales; la configuración de la red real depende de esa infraestructura.

Antes de instalar paquetes en equipos nuevos, provisionar las diez cajas con el destino real y la CA correcta. En otra terminal del servidor:

```powershell
npm run chain:prepare -- --branch tienda-sur --name "Tienda Sur" --count 10 --central https://192.168.1.50:4100 --ca data/tls-red/ca.crt --output data/deploy/tienda-sur
```

Transferir de forma privada **un paquete distinto por equipo**. En cada equipo instalar Node 24 y el proyecto (sin data del servidor), ejecutar npm ci y después, por ejemplo:

```powershell
npm run box:import -- C:/ruta/tienda-sur-caja-01.bundle.json
npm run caja -- --config config/cajas/tienda-sur-caja-01.json --port 3100
```

Abrir http://127.0.0.1:3100 en ese equipo. Repetir en otros equipos con sus paquetes 02 a 10. Todos pueden usar puerto 3100 porque son equipos diferentes. No ejecutar el mismo paquete en dos estaciones a la vez: comparten identidad/reserva y causarán conflictos; asignar siempre un ID único por instalación. La central debe estar inicialmente provisionada y el paquete instalado antes de desconectar la tienda.

Cada nueva sucursal se agrega con otro identificador --branch. El stock inicial --stock es una reserva académica por producto y caja (1000 por defecto), no una importación de existencias físicas verificadas. La central y el paquete registran la misma asignación inicial. Reposición, distribución posterior de catálogo, revocación remota durante desconexión y reconciliación avanzada no son un ERP nacional implementado.

## Evidencia ejecutada

`node --test tests/chain.test.js` inicia **diez procesos Node**, cada uno con archivo cifrado y credencial diferentes, en dos sucursales. Registra diez ventas conectadas, detiene realmente la central, espera detección offline en todas las cajas y registra cien ventas offline concurrentemente. Reinicia un proceso de caja, comprueba conservación de sus once ventas y diez pendientes; restaura central y espera recuperación automática HTTPS.

Se verifican 110 ventas centrales, 110 UUID únicos, cero pendientes, descuentos de stock correctos, reenvío idempotente, rechazo de credencial cruzada, rechazo de sucursal falsa y consulta de recepción limitada a su propia caja. Resultado y tiempo exacto: docs/evidencia-cadena.json. La prueba fue ejecutada en **una máquina física** con diez procesos, no en diez computadoras conectadas por una LAN/WAN real. No se ha validado escala nacional ni el ensayo de ocho horas ni el éxito de participantes humanos.

Resultado de la última prueba multicaja: recuperación automática en 4 818.61 ms. La regresión completa aprobó 21 casos; una prueba adicional verificó TLS obligatorio al escuchar en 0.0.0.0 y el rechazo de reutilización de identidad local (evidencia-red-cadena.json), sin modificar firewall ni probar una LAN física. `node scripts/check-demo-chain.js` comprueba que las diez cajas preparadas responden, tienen la identidad esperada, su base cifrada y conexión central, sin crear ventas; evidencia-demo-cadena.json.

## Esquema

```mermaid
flowchart TD
  C[Central HTTPS de la cadena] --> DB[(Central cifrada)]
  L[Sucursal Lima Norte] --> L1[Cajas 01 a 05]
  A[Sucursal Arequipa] --> A1[Cajas 01 a 05]
  L1 --> LD[(Una base cifrada y cola por caja)]
  A1 --> AD[(Una base cifrada y cola por caja)]
  L1 -. Sincronizar al recuperar Internet .-> C
  A1 -. Sincronizar al recuperar Internet .-> C
```
