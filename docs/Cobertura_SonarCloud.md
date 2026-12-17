# Cobertura real de pruebas en GitHub Actions

El workflow existente `.github/workflows/sonarcloud.yml` instala Node 24.15.0 y las dependencias fijadas, ejecuta `node quality/coverage/run.mjs` y entrega su LCOV al scanner mediante `sonar.javascript.lcov.reportPaths`. El proyecto, su historial, las exclusiones y el requisito del gate permanecen iguales. **El criterio de SonarCloud sigue siendo al menos 80 % de cobertura de código nuevo**.

## Medición

El runner usa el Test Runner de Node y su instrumentación V8, con un reporter de resultados y el reporter LCOV nativo. Ejecuta las pruebas de `tests/*.test.js` y los casos Node de calidad (autoevaluación, fiabilidad y seguridad). Las bases y certificados de las pruebas son de ensayo; no se inicia ni cambia una caja de producción.

La instrumentación recoge también los workers y los subprocesos Node mediante `NODE_V8_COVERAGE`. Se usa un directorio de perfiles nuevo en cada ejecución. No se añaden aciertos manuales, no se sustituyen porcentajes ni se reutilizan perfiles de otros commits.

Node excluye por defecto los archivos de pruebas de su reporte. El alcance existente de SonarCloud considera los evaluadores `.test.mjs` de `quality` como fuente. Para medir ese mismo alcance se incluye su ejecución real, sin cambiar la clasificación ni las exclusiones de SonarCloud. Solo se excluyen las dependencias de `node_modules` de la instrumentación. Los archivos que SonarCloud indexa y no aparecen en LCOV siguen contando sin cobertura.

## Pruebas adicionales

- `tests/sonarcloud-cli.test.js`: paginación, redacción de datos privados, fallos HTTP, límite de páginas, revisión sin mutaciones, restricciones de main, validación de identidad y hashes, idempotencia, confirmación de comentarios y transición de estado. Utiliza un doble HTTP de pruebas que no abre conexiones; sus archivos se escriben en una carpeta temporal aislada, nunca sobre las evidencias reales de SonarCloud.
- `tests/quality-reports.test.js`: contratos de JMX, UUID de ventas, autenticación temporal, evidencias dañadas, persistencia faltante y duplicada, recursos CPU/RAM, rechazo de resultados incompletos, resumen local/remoto, regresiones y reparación de informes con conservación del respaldo.

Las aserciones comprueban resultados y fallos concretos. El workflow de las 16 pruebas conserva sus escenarios, cargas, duraciones y umbrales. La medición de cobertura es una ejecución instrumentada independiente de los benchmarks de JMeter.

## Evidencia y verificación

En Actions, abrir **NEXO SonarCloud** del commit evaluado. El paso **Ejecutar pruebas y medir cobertura real** debe aprobar antes de que el scanner lea el informe. El artefacto `sonarcloud-coverage-<run>-<intento>` contiene:

- `lcov.info`: líneas y ramas medidas realmente.
- `tests.log`: pruebas ejecutadas y sus resultados.
- `coverage-summary.json`: commit, hash del código, entorno y métricas por archivo. El runner rechaza cambios del código de la aplicación ocurridos durante la medición.
- Perfiles V8 y evidencia de los casos Node de calidad, para diagnóstico.

El artefacto `sonarcloud-evidence-<run>-<intento>` conserva las métricas anteriores/posteriores, las condiciones del gate y `coverage-files.json`, con el alcance y los archivos que SonarCloud cuenta. En SonarCloud revisar **Measures → Coverage** y la condición **Coverage on New Code** del gate; los porcentajes de líneas de Node y la métrica combinada de SonarCloud no son intercambiables.

En Ubuntu con Node 24, OpenSSL, Chrome y las dependencias instaladas se puede reproducir con `node quality/coverage/run.mjs`. Los resultados se generan bajo `quality/reports/coverage/`, sin versionar las mediciones.
