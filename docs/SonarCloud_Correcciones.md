# Revisión de seguridad y fiabilidad de SonarCloud

Proyecto conservado: `Blaiser0_sist-ventas`, organización `blaiser0`, rama `main`.

## Referencia anterior

Se exportaron los hallazgos reales mediante la API autenticada de SonarCloud, sin exportar el token, las contraseñas ni el código fuente. La referencia corresponde a `1c66edcde22118d20ec833fd44511b4da9ba2e2b`: **36 avisos de seguridad, 6 de fiabilidad y 5 de mantenibilidad**. La evidencia inicial está en el artefacto `sonarcloud-evidence-49979271740-1` de [esta ejecución](https://github.com/Blaiser0/sist-ventas/actions/runs/49979271740).

No se ha cambiado la clave del proyecto, las exclusiones, el perfil de reglas ni los umbrales del quality gate. Tampoco se han cerrado hallazgos mediante la API ni se han añadido supresiones `NOSONAR`. Los avisos pendientes permanecen visibles hasta su revisión en SonarCloud.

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
| S2068, 1 | jmeter-lab.js | Credencial sintética y pública del laboratorio aislado, utilizada por sus pruebas y JMX. No es una credencial de producción ni accede a las bases de las cajas. No se cambia unilateralmente porque rompería esos clientes de prueba. |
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
