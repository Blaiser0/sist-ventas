# Evaluación independiente de NEXO

Implementación del Anexo A de `doc.docx`. Solo fiabilidad, eficiencia de rendimiento y seguridad del modelo ISO/IEC 25010:2011. No es una certificación ISO. No importa pruebas, fixtures, informes o métricas históricas; solo importa módulos del producto en `src/`. Las pruebas anteriores siguen intactas y fuera del workflow nuevo.

## Preparación en Ubuntu / GitHub Actions

Requisitos: Node 24.15.0, npm, OpenSSL, Java 17 o superior, Chrome/Chromium y Docker Linux para ZAP. El módulo nativo SQLite se instala mediante el lockfile. Si requiere compilar: instalar `python3 make g++`. Ejecutar desde la raíz del repositorio:

```bash
npm ci
export QUALITY_REPORT_DIR="$PWD/quality/reports/local"
node quality/run-tests.mjs self
node quality/run-tests.mjs reliability
node quality/run-tests.mjs security
node quality/security/audit.mjs
node quality/security/zap.mjs
```

No se usa `npm test`: ese comando incluye la suite histórica. Cada comando conserva su código de salida. Para ejecutar todo aun si un área falla, usar pasos independientes del workflow, no encadenar con `&&` ni ocultar fallos.

Para JMeter:

```bash
bash quality/install-jmeter.sh
export QUALITY_JMETER_JAR="${RUNNER_TEMP:-/tmp}/nexo-quality-tools/apache-jmeter-5.6.3/bin/ApacheJMeter.jar"
node quality/performance/run.mjs          # REN-01 y REN-05
node quality/performance/run.mjs --full   # REN-01 a REN-05, unos 43 minutos
node quality/summary.mjs "$QUALITY_REPORT_DIR"
node quality/gate.mjs "$QUALITY_REPORT_DIR"        # corrida parcial: 13 casos
node quality/gate.mjs "$QUALITY_REPORT_DIR" --full # corrida completa: 16 casos
```

Usar un directorio de reportes **nuevo por corrida**: no combinar evidencias de distintos commits o repetir sobre el HTML de JMeter existente. Seleccionar un caso de rendimiento con `node quality/performance/run.mjs REN-04`. La duración de resistencia no está abreviada: son 1800 segundos medidos más calentamiento y preparación. No cancelar una corrida y declararla aprobada.

Después de instalar las herramientas, `node quality/run-all.mjs` ejecuta toda la corrida parcial de13 casos; `node quality/run-all.mjs --full` ejecuta los16. Conserva códigos de salida y reportes aun si un área falla, y termina con error si el gate no aprueba. Si no se fija QUALITY_REPORT_DIR, crea una carpeta nueva fechada en quality/reports/runs.

En Windows se pueden ejecutar fiabilidad, controles Node/Chromium y JMeter. Configurar `QUALITY_JAVA` a `java.exe`, `QUALITY_JMETER_JAR` al JAR y, opcionalmente, `QUALITY_OPENSSL` y `QUALITY_BROWSER`. ZAP en este arnés requiere Linux/Docker y queda pendiente con código no cero en Windows. No se desactiva TLS para resolver incompatibilidades.

## Casos y criterios

| ID | Factor / herramienta | Criterio y evidencia |
|---|---|---|
| FIA-01 | Fiabilidad / Node | 20 UUID distintos, 20 ventas locales con central detenida |
| FIA-02 | Fiabilidad / Node | 20 ventas confirmadas y pendientes tras reiniciar el worker de caja |
| FIA-03 | Fiabilidad / Node | 20/20 UUID presentes en central, cero pendientes, ≤120 s |
| FIA-04 | Fiabilidad / Node | Mismo requestId repetido: un UUID y una venta local |
| FIA-05 | Fiabilidad / Node | Pérdida de ACK después de commit, caída central y reenvío: cero pérdidas/duplicados |
| REN-01 | Rendimiento / JMeter | 10 VU, 120 s; estado y producto por separado; p95≤2000 ms, errores≤1 % |
| REN-02 | Rendimiento / JMeter | 10/20/40 VU, 60 s por nivel; primer nivel que excede REN-01, diagnóstico |
| REN-03 | Rendimiento / JMeter | Base5 +25 VU en10 s, retorno a5; percentiles, errores y recuperación por fase, diagnóstico |
| REN-04 | Rendimiento / JMeter | 10 VU,1800 s; p95≤2000 ms,errores≤1 %, CPU/RSS del proceso de aplicación |
| REN-05 | Rendimiento / JMeter | 5 VU,120 s; ventas con requestId UUID; p95≤3000 ms,errores≤1 % |
| SEG-01 | Seguridad / ZAP | Activo, autenticado, scope loopback; prueba de acceso protegido durante escaneo; toda alta sin revisar bloquea |
| SEG-02 | Seguridad / Node y Chromium | SQL en login/búsqueda; producto XSS almacenado se muestra como texto sin ejecutar ni insertar img |
| SEG-03 | Seguridad / Node | /api/state devuelve401 sin sesión o cookie inválida |
| SEG-04 | Seguridad / Node | Cajero no modifica usuarios/productos; códigos4xx y DB intacta |
| SEG-05 | Seguridad / npm audit | Salida0,0 vulnerabilidades altas/críticas; JSON y exit code |
| SEG-06 | Seguridad / Node | Logout y replay cookie anterior:401 |

Los planes tienen 20 segundos de calentamiento con etiquetas `WARM_*`, excluidas del evaluador. Se excluye también LOGIN de los percentiles de negocio, pero cualquier error de autenticación bloquea. Las cargas usan pausas de100 ms por operación. Las consultas REST se hacen por loopback a la caja real con worker; la sincronización caja-central usa HTTPS con una CA efímera confiada explícitamente. No se fuerza un tick de sincronización en los casos FIA: se espera el motor real y su backoff.

En REN-05 un postprocesador valida el UUID devuelto por la API y lo registra como `SALE_UUID:...` en responseMessage del JTL, sin guardar cookies ni cuerpos de solicitud. `persistence.json` conserva los UUID locales/centrales y pendientes antes de cerrar las bases sintéticas. El gate contrasta cada venta HTTP confirmada contra los UUID persistidos, además de rechazar UUID duplicados. La comprobación de integridad incluye el calentamiento; los percentiles siguen excluyéndolo. `performance/smoke.mjs` es una comprobación auxiliar de compilación/correlación, no un caso REN ni evidencia de sus duraciones.

La medición valida muestras de cada operación y un intervalo observado de al menos la duración configurada menos dos segundos (margen para arranque de hilos y última solicitud). No reduce la duración programada del ensayo. Un archivo sin muestras, inválido o incompleto no aprueba. REN-03 mantiene5VU durante90s; añade25 entre los segundos20–50, con ramp10s. Reporta base/subida/pico/recuperación. Los VU son simulados en un runner; no representan laptops físicas ni capacidad nacional.

## Aislamiento y secretos

`quality/lib/lab.mjs` crea directorios nuevos `nexo-quality-*` en el temporal del sistema, usuarios/contraseñas aleatorios, stock sintético y CA/servidor temporales. No lee `config/`, `data/` ni credenciales de producción. La fixture invoca el mismo backend con parámetros explícitos; respeta el cifrado SQLite, la jerarquía de usuarios y la autenticación real. Las bases se eliminan al cerrar el laboratorio, conservando IDs/conteos en JSON. El motor y el gateway de caja se cierran en `finally`; el hijo se detiene también si pierde al padre.

ZAP usa la sesión sintética de administrador, inyectada como Cookie únicamente en `127.0.0.1:puerto`. Es el mecanismo de autenticación gestionada por el arnés documentado por ZAP. Red `host` solo en Linux, API ZAP en loopback con clave aleatoria, alcance `/api/state` y `/api/products...`; no incluye login/logout, otros hosts ni producción. No publica sesiones, contraseñas, cabeceras o mensajes HTTP completos. Su configuración se encuentra en `security/zap.mjs`. Se conservan alertas sanitizadas y triage. Cualquier alta pendiente bloquea hasta revisión; no se marcan falsos positivos automáticamente. El análisis tiene alcance limitado, no equivale a ausencia universal de vulnerabilidades.

## Pipeline y protección de rama

`.github/workflows/quality-pipeline.yml`: push/PR ejecutan13 casos; manual/nocturno16. Cron07:00UTC =02:00Lima. Los jobs usan datos independientes; `always()` conserva artefactos. `quality-gate` verifica estados de jobs y vuelve a validar campos y métricas, no solo un booleano de aprobación. Acciones fijadas por SHA comprobado con `git ls-remote`; JMeter5.6.3 con checksum SHA512 oficial, ZAP2.16.1 y Node24.15.0 fijados. El workflow fue validado localmente con actionlint1.7.7 y checksum SHA256 oficial. La ejecución real en GitHub sigue siendo una comprobación distinta.

No se publicaron cambios, issues, PR ni se modificó protección de rama. Para exigir el gate después de revisar y autorizar la publicación:

El árbol de trabajo inicial ya tenía cambios funcionales y módulos sin seguimiento. Antes de publicar, revisar que el commit incluya tanto esos módulos requeridos como quality/ y el workflow; subir únicamente quality/ sobre el commit antiguo no reproduce el producto local evaluado. El manifiesto de fuentes identifica qué archivos se probaron.

1. Subir la rama revisada y crear un PR a `main`.
2. Dejar ejecutar el workflow y revisar los tres artefactos y `quality-gate`.
3. GitHub → Settings → Branches → Add branch protection rule → `main`.
4. Activar Require a pull request before merging y Require status checks to pass before merging.
5. Elegir `quality-gate`; exigir rama actualizada y aplicar la regla también a administradores según política del equipo.
6. Guardar y comprobar en un PR con fallo intencional que no permita integrar. Una regla guardada sin esta verificación no constituye evidencia de enforcement.

## Evidencia y documento académico

Ver `reports/baseline/summary.md` para los resultados iniciales nuevos, pendientes y texto de VII/VIII. Los JSON contienen fechaUTC, commit, indicador dirty, Node, SO, CPU, RAM, runner, URL real de Actions si existe y métricas. TAP conserva aserciones. `gate.json` es el resultado mecanizado. `defects/` contiene problemas reproducibles del arnés/entorno y defectos del producto confirmados si los hubiera. No hay regresión del producto si no hubo modificaciones del producto.

El índice final está en `reports/summary.md`; la primera corrida completa intentada está en `reports/evaluation`, y la repetición más reciente en `reports/regression`. `node quality/compare.mjs` regenera el índice y la comparación. La repetición local terminó con15 casos aprobados y SEG-01 pendiente: el gate completo devuelve1. No se declara aprobado el pipeline global ni ejecutado GitHub Actions.

La revisión del Word y discrepancias está en `analysis.md`. No se reemplazó el documento original ni se atribuyen resultados a su instantánea histórica: el árbol actual contiene cambios anteriores sin commit y eso consta en la evidencia. No se usa información personal real ni se extrapolan mediciones a producción.
