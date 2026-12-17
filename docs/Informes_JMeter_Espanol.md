# Informes sencillos de las cinco pruebas, en español

La nueva vista usa las mediciones y verificaciones originales de JMeter. Cambia la presentación, sin recalcular resultados favorables ni modificar los JTL/JSON de origen. Conserva el dashboard original como archivo de respaldo. No es una traducción completa del dashboard estándar ni una modificación de Apache JMeter.

## Qué muestra

1. **Búsqueda:** cien búsquedas, tiempo del 95 % (límite de 1000 ms) y errores.
2. **Cobro:** dos apartados, con y sin conexión; máximo de cobro (3000 ms), ventas realizadas y errores.
3. **Carga:** una tabla de 1, 5 y 10 cajas, búsquedas/ventas, p95, máximo de cobro, errores y resultado.
4. **Recuperación:** ventas recibidas de cien, tiempo en segundos (<300), pendientes, faltantes y duplicados locales.
5. **Ocho horas:** tiempo observado, tiempos de respuesta, ventas conservadas y errores. Si falta el informe final, no declara aprobada la duración.

Cada prueba muestra su objetivo y RNF, el resultado **Cumple / No cumple / Sin resultado final** y un botón para imprimir o guardar PDF. El resultado global conserva la decisión de la verificación original, que incluye comprobaciones adicionales de datos. Los archivos técnicos están plegados bajo «Ver archivos originales de respaldo».

## Usar los resultados ya obtenidos, sin repetir ensayos

Puedes usar únicamente el pequeño paquete `Informes-JMeter-Espanol-2026-11-03.zip` en otra carpeta de Ubuntu. No reemplaza el proyecto ni los scripts que pueda estar ejecutando una prueba de ocho horas.

Copiar ese ZIP a la carpeta personal de Ubuntu. Abrir **otra terminal**, dejando intacta la de la prueba activa, y ejecutar:

```bash
mkdir -p "$HOME/Informes-NexoPOS"
unzip "$HOME/Informes-JMeter-Espanol-2026-11-03.zip" -d "$HOME/Informes-NexoPOS"
source "$HOME/.local/nexo-jmeter/entorno.sh"
node "$HOME/Informes-NexoPOS/informes-es.mjs" "$HOME/NexoPOS-JMeter/resultados-jmeter"
xdg-open "$HOME/NexoPOS-JMeter/resultados-jmeter/inicio-es.html"
```

El generador solo lee resultados finales de las ejecuciones existentes y escribe `inicio-es.html` en la carpeta de resultados e `informe-es.html` en cada ejecución. No toca el código activo, las bases, los JTL, los JSON, los puertos ni los procesos del ensayo. Si un JSON todavía no existe o está incompleto, muestra «Sin resultado final». Es un resumen estático: cuando termine una prueba nueva, volver a ejecutar el comando `node ...informes-es.mjs ...` y actualizar la página. El botón Actualizar vista recarga el HTML; no vuelve a calcularlo.

Si se interrumpió un ensayo, no se debe declarar cumplido. Un HTML original de JMeter no sustituye el JSON final de verificación. El generador no inventa resultados ausentes ni usa tiempos de otra máquina.

## Para futuras ejecuciones

La versión completa actualizada incluye el generador y lo ejecuta automáticamente al terminar correctamente el controlador. **Actualizar esa versión completa solo cuando no haya ensayos en ejecución.** No necesitas cambiar el paquete del proyecto para convertir los resultados anteriores con el paquete pequeño.

Desde el proyecto actualizado, los comandos de ensayo siguen siendo:

```bash
bash scripts/jmeter/run.sh 1
bash scripts/jmeter/run.sh 2
bash scripts/jmeter/run.sh 3
bash scripts/jmeter/run.sh 4
bash scripts/jmeter/run.sh 5
```

No ejecutar varios ensayos simultáneamente. Si alguno falla antes de completar todos los escenarios, generar la vista manualmente para revisar la evidencia disponible:

```bash
node scripts/jmeter/informes-es.mjs resultados-jmeter
```

## JMeter como aplicación

Para abrir el plan en JMeter con el idioma español:

```bash
source "$HOME/.local/nexo-jmeter/entorno.sh"
"$JMETER_BIN" -Jlanguage=es -t "$HOME/NexoPOS-JMeter/tests/jmeter/nexo.jmx"
```

Para observar el plan no se necesitan credenciales. Para ejecutarlo contra un laboratorio iniciado, usa `bash scripts/jmeter/abrir-jmeter-es.sh /ruta/del/laboratorio`; el script carga sus cuentas temporales. Los cinco controladores `run.sh` lo hacen automáticamente. No se utiliza una contraseña fija ni se incluyen las cuentas en los informes.

JMeter tiene localización española, aunque algunos componentes o su dashboard estándar pueden conservar términos en inglés. Por eso la vista sencilla de resultados se genera por separado y tiene textos propios en español. El plan gráfico sirve para revisar la configuración; usar los controladores para preparar el laboratorio y ejecutar las cargas desde terminal.

Estas vistas describen pruebas HTTP/backend. No cambian el alcance a navegador/impresión ni sustituyen la evaluación con personas de RNF-05.
