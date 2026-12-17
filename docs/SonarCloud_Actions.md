# SonarCloud: ejecucion automatica y comparacion

## Diagnostico verificado

El push de main `72e8fa0795d4138cccb624e4be9ec4ea14512d71` disparo un check de la aplicacion SonarQube Cloud, pero termino `cancelled`, con titulo `SonarQube Cloud analysis failed`. SonarCloud muestra el motivo: **Organization is suspended**. Indica una suspension de la organizacion, probablemente relacionada con suscripcion/facturacion. Eso no puede resolverse editando el YAML.

El ultimo analisis valido que muestra el panel es del 24/11/2026, 17:57 (hora mostrada por la interfaz), con unas 1,4 mil lineas y 15 issues abiertos/confirmados. Es una referencia historica observada, no una medicion nueva.

Ademas, el repo no tenia ningun paso SonarScanner ni `sonar-project.properties`, y `gh secret list` no mostraba `SONAR_TOKEN`. El workflow existente ejecuta las pruebas de calidad; un resultado verde de esas pruebas no significa que SonarCloud analizara el mismo commit.

## Configuracion agregada

- `.github/workflows/sonarcloud.yml`: workflow independiente, con `push` sin filtros de rama/ruta y `workflow_dispatch` para ejecucion manual. No modifica los jobs ni el gate de `quality-pipeline.yml`.
- Historial Git completo (`fetch-depth: 0`), acciones fijadas por SHA, solo `contents: read` y sin persistir credenciales Git.
- No usa grupos de concurrencia que sustituyan ejecuciones pendientes: cada push dispara su propio workflow y no cancela el anterior. Para comparar commits en orden, esperar a que termine el analisis antes de enviar la siguiente mejora; SonarCloud puede rechazar reportes antiguos que lleguen despues de otros mas nuevos.
- Scanner oficial de SonarSource v9.0.0. Espera hasta 300 segundos el quality gate de SonarCloud. Un gate rechazado falla este workflow y conserva la referencia; no cancela ni cambia las otras pruebas.
- `SONAR_TOKEN` se lee solo del secreto de Actions, sin imprimirlo. Si falta, el job falla con una explicacion, en lugar de simular un analisis.
- Evidencia: resumen de Actions y `.scannerwork/report-task.txt` cuando existe. Un archivo enviado no garantiza que el servidor lo haya procesado correctamente: comprobar Background Tasks y Activity.

## Pasos del administrador que aun son necesarios

1. En la MISMA organizacion `blaiser0`, resolver la suspension desde su administracion de suscripcion/facturacion. No crear otro proyecto ni hacer publico el repositorio para eludirla. No se han cambiado planes ni datos de pago.
2. En el proyecto existente, Administration > Analysis Method: seleccionar analisis con GitHub Actions y desactivar Automatic Analysis. SonarCloud no admite ambos metodos a la vez. No se ha cambiado este ajuste automaticamente mientras faltan los requisitos de acceso.
3. Crear un token de SonarCloud con permiso de analisis sobre este proyecto y guardarlo directamente en GitHub: repositorio > Settings > Secrets and variables > Actions > New repository secret, nombre `SONAR_TOKEN`. No pegarlo en chats, archivos ni comandos registrados. Un token de GitHub no sustituye al de SonarCloud.
4. El workflow debe estar en la rama predeterminada `main` para que GitHub ofrezca el boton **Run workflow**. Una rama/PR con el archivo permite comprobar `push`, pero no basta para habilitar el boton manual si `main` no contiene ese workflow.
5. Las ramas adicionales requieren que el plan de SonarCloud las admita. No se fuerzan los analisis de otras ramas como `main`, porque eso contaminaria la comparacion. Verificar el segundo analisis en la misma rama que la referencia historica.

## Verificar el segundo analisis

1. Una vez resueltos los requisitos, publicar un commit con este workflow en `main` (por integracion del PR revisado). Eso genera automaticamente **NEXO SonarCloud**.
2. Alternativamente, Actions > NEXO SonarCloud > Run workflow > `main` > Run workflow, sin volver a ejecutar las pruebas largas del otro workflow.
3. Abrir el paso **Analizar el proyecto existente y esperar su quality gate**. Confirmar el envio y el resultado de procesamiento. Si falla, distinguir autenticacion, organizacion suspendida, Automatic Analysis activo, restricciones del plan y quality gate rechazado.
4. Abrir https://sonarcloud.io/dashboard?id=Blaiser0_sist-ventas y elegir la rama `main`. En Activity debe aparecer un analisis con fecha nueva y revision igual al SHA de Actions. En Background Tasks la tarea debe terminar correctamente. El analisis del 24/11 debe seguir disponible.
5. Comparar en la misma rama y con los mismos filtros: codigo total/nuevo, issues, duplicacion y cobertura cuando exista. Un segundo analisis del mismo codigo comprueba automatizacion, no una mejora de calidad.

## Conservacion del historial y limites de comparacion

Se mantienen `sonar.projectKey=Blaiser0_sist-ventas`, `sonar.organization=blaiser0` y el servidor europeo `https://sonarcloud.io`. No se crean, eliminan ni reinician proyectos, ramas, fechas de analisis, periodos de nuevo codigo ni perfiles de calidad.

El nuevo scanner analiza `src`, `public`, `scripts` y `.github`; distingue tests en `tests` y `quality`. No incluye copias de entrega, bases ni reportes. La configuracion de alcance del analisis automatico anterior no se ha podido exportar; si era distinta, la variacion del conteo de issues/lineas puede deberse al alcance. Para atribuir mejoras al codigo, conservar un analisis de referencia CI con este mismo alcance antes de corregir el producto. El historial anterior se conserva, pero no se presenta como comparacion equivalente sin comprobarlo.

No se genera cobertura LCOV ni se declara 100 % de cobertura a partir de 16 casos aprobados. Las pruebas de fiabilidad/rendimiento/seguridad conservan su workflow independiente.

## Comprobacion publicada

El push de la correccion disparo [NEXO SonarCloud, corrida 49964526501](https://github.com/Blaiser0/sist-ventas/actions/runs/49964526501), evento `push`. El job rechazo la configuracion incompleta con **Falta SONAR_TOKEN**, como se esperaba. Esto confirma el disparador y el diagnostico de credenciales; NO es un segundo analisis exitoso. La suspension de la organizacion es un bloqueo adicional confirmado en la interfaz de SonarCloud.

Correccion revisable: [PR 2 en borrador](https://github.com/Blaiser0/sist-ventas/pull/2). El workflow de las otras pruebas queda sin cambios.

Referencias oficiales: [GitHub Actions y SonarQube Cloud](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/ci-based-analysis/github-actions-for-sonarcloud), [organizacion suspendida](https://docs.sonarsource.com/sonarqube-cloud/appendices/troubleshooting/#organization-is-suspended), [incompatibilidad entre Automatic Analysis y CI](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/ci-based-analysis/overview-of-integrated-cis).
