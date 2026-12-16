# QA-CI-004: versión funcional incompleta en el commit de CI

- Caso: preparación de FIA-01–05, REN y SEG.
- Severidad: alta; categoría integración/configuración de CI, no pérdida de datos de producción.
- Responsable: integración/QA.
- Estado: corregido y verificado en fiabilidad y controles de seguridad Linux.
- Evidencia inicial: https://github.com/Blaiser0/sist-ventas/actions/runs/49394449971
- Esperado: el checkout incluye el esquema y módulos del producto evaluado localmente.
- Observado: `no such table: account_profiles`; se publicaron las pruebas sin sus dependencias funcionales.
- Reproducción: checkout cfeb4ba; npm ci; node quality/run-tests.mjs reliability.
- Corrección:61b4f44 incluye los módulos locales ya existentes, sin bases ni configuraciones reales.
- Verificación: https://github.com/Blaiser0/sist-ventas/actions/runs/49704876163, job reliability aprobado.
- PR: https://github.com/Blaiser0/sist-ventas/pull/1
- Tiempo medio de corrección: no calculado; no se inventa una fecha de registro anterior al análisis.
