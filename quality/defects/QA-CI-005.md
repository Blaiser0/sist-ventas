# QA-CI-005: contrato de la API de contexto ZAP incorrecto

- Caso: SEG-01. Severidad: media. Responsable: QA/seguridad. Categoría: arnés.
- Estado: corregido y verificado en GitHub Actions Linux.
- Evidencia del fallo: https://github.com/Blaiser0/sist-ventas/actions/runs/49703655975, artefacto quality-security/SEG-01.json.
- Observado: `ZAP API setContextInScope: Missing Parameter`.
- Esperado: contexto restringido activo y escaneo autenticado real.
- Pasos: ejecutar node quality/security/zap.mjs en Linux/Docker con el commit47d2042.
- Corrección:441c7ca usa booleanInScope y arranca el contexto sembrado sin URL fuera de alcance; mantiene las aserciones de autenticación y alertas.
- Referencia primaria: https://www.zaproxy.org/docs/api/ y ActiveScanAPI.java de la versión2.16.1.
- Verificación: https://github.com/Blaiser0/sist-ventas/actions/runs/49704876163; SEG-01 aprobado,15 respuestas activas autenticadas,0 altas sin resolver y0 altas confirmadas. Las alertas de otros niveles no se ocultan y permanecen en zap-alerts.json.
- PR: https://github.com/Blaiser0/sist-ventas/pull/1.
- Tiempo de corrección: no se calcula MTTR sin un registro temporal formal del defecto.
