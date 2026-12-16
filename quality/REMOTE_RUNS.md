# Ejecuciones reales de GitHub Actions

## Primera corrida publicada

- Commit: cfeb4ba199c025f8acc8e5d01b144e50bfaa2b61.
- Evento: push a quality/ci, modo parcial.
- Ejecución: https://github.com/Blaiser0/sist-ventas/actions/runs/49394449971
- Resultado: failure. Fiabilidad y seguridad encontraron `no such table: account_profiles`; rendimiento no pudo preparar el laboratorio. El gate rechazó los resultados y los artefactos se conservaron.
- Causa confirmada: se publicaron quality/ y el workflow sin los módulos funcionales locales que añaden perfiles, inventario independiente y catálogo sincronizado. No era la misma versión de la aplicación evaluada localmente.

## Corrección

- Commit 61b4f44: incluye el código funcional ya existente localmente y sus dependencias. No contiene bases, configuraciones de cajas, certificados privados ni credenciales.
- Workflow: permite corrida completa desde un PR cuyo cuerpo contenga `[quality:full]`. Esto evita fusionar el workflow a main para poder ejecutar los16 casos. Usa pull_request con permisos contents:read, sin pull_request_target.
- Push/PR normal conservan modo parcial. Manual/nocturno y PR marcado ejecutan modo completo.
- Imagen ZAP2.16.1 verificada en el registro oficial y fijada además por digest SHA256.

La validación final y los enlaces de la nueva corrida se registrarán aquí después de obtener resultados reales. Publicar código o crear un PR no equivale a aprobar las pruebas.

## Primer PR completo y corrección del arnés ZAP

- PR en borrador: https://github.com/Blaiser0/sist-ventas/pull/1
- Corrida completa inicial: https://github.com/Blaiser0/sist-ventas/actions/runs/49703655975
- Fiabilidad aprobada en Linux. SEG-02/03/04/05/06 aprobados en los artefactos reales de seguridad.
- SEG-01 se detuvo con `ZAP API setContextInScope: Missing Parameter`.
- Corrección verificada contra la API oficial de ZAP2.16.1: el parámetro es `booleanInScope`, no `boolean`. El escaneo comienza por el contexto sembrado, sin usar /api como URL fuera de alcance.
- Referencias primarias: https://www.zaproxy.org/docs/api/ y https://github.com/zaproxy/zaproxy/blob/v2.16.1/zap/src/main/java/org/zaproxy/zap/extension/ascan/ActiveScanAPI.java
- Las corridas reemplazadas por esta corrección pueden cancelarse para no consumir el ensayo de treinta minutos con seguridad ya fallida; no se consideran aprobadas y su evidencia se conserva.

## Seguridad real verificada y reportes de CI

- Ejecución con corrección ZAP: https://github.com/Blaiser0/sist-ventas/actions/runs/49704876163
- Artefactos reales: FIA-01–05 y SEG-01–06 aprobados. SEG-01 registra15 respuestas activas autenticadas y0 altas sin resolver. No se ocultan alertas bajas del escáner.
- El generador de informes ahora toma commit, runner y enlaces de las evidencias de Actions. Distingue cobertura parcial/completa y no conserva afirmaciones antiguas de que GitHub no estaba conectado.
- La corrida final se inicia con estos cambios de documentación/reportes para que todos los jobs y su gate correspondan al mismo commit de ejecución. Los reportes descargados y el resumen final se conservan en quality/reports/ (ignorado en Git; los artefactos de Actions son la evidencia remota).
