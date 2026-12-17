# Revisión de seguridad y fiabilidad de SonarCloud

Proyecto conservado: `Blaiser0_sist-ventas`, organización `blaiser0`, rama `main`.

## Referencia anterior

Se exportaron los hallazgos reales mediante la API autenticada de SonarCloud, sin exportar el token, las contraseñas ni el código fuente. La referencia corresponde a `1c66edcde22118d20ec833fd44511b4da9ba2e2b`: **36 avisos de seguridad, 6 de fiabilidad y 5 de mantenibilidad**. La evidencia inicial está en el artefacto `sonarcloud-evidence-49979271740-1` de [esta ejecución](https://github.com/Blaiser0/sist-ventas/actions/runs/49979271740).

No se ha cambiado la clave del proyecto, las exclusiones, el perfil de reglas ni los umbrales del quality gate. No se añaden supresiones `NOSONAR`. La revisión individual posterior autorizada por el propietario se describe al final: distingue los avisos corregidos en código de los falsos positivos con comentario y trazabilidad en SonarCloud.

## Correcciones y revisión técnica

| Regla y avisos iniciales | Ubicación | Tratamiento |
| --- | --- | --- |
| S6506, 6 | Instaladores de JMeter/Node | Las descargas y sus redirecciones solo admiten HTTPS. Se mantienen las verificaciones SHA-256/SHA-512. |
| S6505, 3 | Workflow de calidad | `npm ci --ignore-scripts` evita ejecutar indiscriminadamente scripts de las dependencias. Se reconstruye explícitamente el módulo SQLite fijado en el lockfile, que necesita su instalación nativa. |
| S4036, 10 | BD y herramientas de calidad | Se usan rutas absolutas para PowerShell, whoami, icacls, Git y Docker. La auditoría ejecuta el CLI de npm con el mismo Node instalado, sin `cmd.exe` ni resolución de npm desde PATH. |
| S5144, S5146 y S6109, 3 | Gateway de caja | El destino continúa siendo exclusivamente el worker en `127.0.0.1`. Se valida la ruta de API y se limita el reenvío a cabeceras necesarias; se conservan JSON y cookies de sesión. No se reenvían Location ni claves arbitrarias de prototipo. El SSRF señalado no permitía elegir un servidor externo: se ha reforzado la frontera de confianza. |
| S9383, 2 | Sincronización y cierre del laboratorio | Los callbacks atienden explícitamente los rechazos de promesas. La caja registra el error de sincronización; el laboratorio informa y termina con error si no puede cerrar correctamente. |
| S2871, 4 | Gate de fiabilidad | Los UUID se siguen comparando ordenados, ahora con comparador léxico explícito. No era un error de orden numérico porque son cadenas UUID; se elimina la ambigüedad manteniendo el criterio. |
| S2068, 2 | shared-users.js y user-management.js | Falsos positivos revisados: `password=?` forma parte de SQL parametrizado; no contiene una contraseña literal. Se mantiene el hash y el enlace de parámetros. |
| S2068, 1 | jmeter-lab.js | Se sustituye la credencial sintética fija por una aleatoria por laboratorio. El plan JMX y sus controladores leen el archivo privado de cuentas de esa ejecución; no cambia ninguna cuenta real. |
| S8707, 10 | Informes, gate, servidor de pruebas e importador | Argumentos de procesos locales iniciados por el operador o el arnés, no parámetros recibidos por una API web. Elegir un archivo de importación o directorio de informes es funcionalidad intencionada. El importador valida el identificador de caja y rechaza sobrescribir una instalación. No se limita a la carpeta del repositorio porque impediría importar paquetes y consultar informes desde otras carpetas. Deben ejecutarse sin privilegios elevados y con rutas revisadas. |
| S5332, 1 | Navegador de las pruebas de seguridad | Canal HTTP local de DevTools hacia el navegador temporal, no sincronización con la central. Cambiarlo a HTTPS impediría hablar con ese servicio. La central mantiene HTTPS y validación de CA. |
| S2699, 5 de mantenibilidad | Wrappers de pruebas existentes | Las aserciones se ejecutan dentro del callback que recibe cada wrapper. Se comprueba la ejecución de las pruebas; no se añaden aserciones vacías ni se elimina el código de pruebas del análisis. |

Las cantidades de la tabla corresponden a la referencia anterior, no a una predicción de lo que aprobará el siguiente análisis. Un aviso estático no acredita por sí solo una vulnerabilidad explotable, y documentar un falso positivo no lo retira automáticamente del contador de SonarCloud.

## Protección de las ventas

No se modifican el esquema de SQLite, los algoritmos de cifrado, las claves existentes, los importes, el stock, la cola de ventas, los identificadores de transacción ni la política de conflictos. No se inicia, detiene ni migra una caja de producción. Las pruebas crean bases y certificados temporales y verifican persistencia, sesiones, cobros, reintentos sin duplicados, sincronización y TLS.

Los tres nuevos casos de `tests/security-hardening.test.js` comprueban que el gateway conserva rutas y cookies legítimas, rechaza destinos ajenos y cabeceras no autorizadas, y registra un rechazo inesperado de sincronización. Las pruebas existentes siguen usando sus aserciones originales.

El primer análisis de las correcciones, revisión `18e6aae`, confirmó 0 defectos de fiabilidad y 16 avisos de seguridad. Incluía dos avisos nuevos en el exportador de evidencias, que inicialmente aceptaba una carpeta como argumento CLI. El exportador ahora acepta únicamente las fases `before` y `after`, con directorios fijos bajo `quality/reports/sonarcloud/`; una cuarta regresión verifica que una ruta arbitraria se rechaza antes de escribir o consultar la red. Este ajuste se analiza de nuevo sin modificar la aplicación de ventas.

## Comparación reproducible

1. Abrir [Actions](https://github.com/Blaiser0/sist-ventas/actions) y seleccionar **NEXO SonarCloud** del commit integrado en `main`.
2. Descargar el artefacto `sonarcloud-evidence-<ejecución>-<intento>`: `before` captura el último análisis de main antes de enviar el nuevo y `after` recoge el resultado después.
3. Comparar `issues.json` por clave de hallazgo y regla; `measures.json` contiene los contadores y calificaciones; `quality-gate.json` explica cada condición del gate; `analyses.json` conserva las revisiones del historial.
4. En [SonarCloud](https://sonarcloud.io/dashboard?id=Blaiser0_sist-ventas), abrir **Activity**, elegir las revisiones anterior y posterior y consultar **Overall Code** para comparar el mismo alcance.

El plan Free de esta organización limita el análisis utilizable a main. El análisis de una rama de trabajo puede fallar por esa restricción; no significa que el token sea inválido. La comparación definitiva debe hacerse con el análisis nuevo de main.

La cobertura de SonarCloud permanece sin acreditar mientras no se genere y cargue un informe LCOV real. Que las pruebas pasen no equivale a 100 % de cobertura, y el gate puede seguir rojo por cobertura o por avisos que requieran revisión manual.

## Revisión individual autorizada de los avisos restantes

La revisión parte del análisis `5783394d0b94c100321051a937d611c1e9f2734d`: 14 avisos de seguridad y 0 defectos de fiabilidad. Se corrige en código la contraseña fija del laboratorio. Además, los archivos de disponibilidad del arnés se confinan a una carpeta temporal reservada, con rechazo de enlaces y creación exclusiva; DevTools valida explícitamente que ambos extremos pertenecen al mismo proceso local.

El análisis de `b1ea333d18e63efe3cb4b35b15515a34df395f19` (Actions `50179757412`) dejó 12 avisos de seguridad y 0 de fiabilidad. La contraseña fija desapareció. Los avisos originales del servidor temporal dejaron de aparecer; el analizador creó uno en su validación canonicalizada y reasignó la clave del aviso de DevTools. Se revisaron esas ubicaciones nuevas antes de actualizar la lista.

`quality/sonarcloud-reviewed-findings.json` contiene las 12 claves vigentes, su regla, archivo, justificación, evidencia y frontera de confianza. Cada archivo revisado tiene un SHA-256 del texto con finales de línea normalizados, para impedir que esta revisión se aplique silenciosamente a código cambiado. Una advertencia que el análisis ya haya corregido no se clasifica como falso positivo; el script distingue ese estado como `fixed_by_code` si se encuentra al aplicar una revisión.

La aplicación se hace **una sola vez por ejecución manual solicitada**, en `main`, mediante **NEXO SonarCloud → Run workflow → apply_review = true**. Los push normales continúan analizando, sin cerrar avisos automáticamente. El script comprueba la identidad exacta de cada aviso y prevalida la lista antes de escribir. Publica la justificación en cada aviso, confirma que el comentario existe, cambia exclusivamente ese aviso a False positive y vuelve a consultar su estado. No se utiliza Accepted, un cierre masivo por regla ni una reducción de severidad.

El artefacto de esa ejecución incluye `review/results.json`, con la revisión efectivamente aplicada, su commit y la confirmación de los comentarios. Si el token carece de **Administer Issues**, la operación falla e identifica el permiso; no se afirma que la clasificación se haya completado. Tanto las correcciones automáticas como los cambios de estado conservan el historial de SonarCloud. Los 5 avisos de mantenibilidad y la cobertura quedan fuera de esta clasificación de seguridad.
