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
