# QA-HARNESS-003: conexión HTTP no declarada explícitamente en los planes

- Casos relacionados:REN-01–05; errores observados especialmente REN-04/05.
- Categoría: arnés, no modificación del producto.
- Severidad: media.
- Responsable: QA/CI.
- Estado: ajuste implementado y regresión del arnés verificada en REN-01–05, incluido el ensayo completo de treinta minutos. No se atribuye automáticamente la causa del cierre nativo al mismo defecto.
- Observado: JTL de la corrida inicial contiene `java.net.BindException: Address already in use: getsockopt`. El generador de JMX omitía HTTPSampler.use_keepalive. La configuración debía reflejar sesiones HTTP persistentes como en el navegador.
- Esperado: reutilización de conexiones declarada de forma reproducible, sin confundir agotamiento de sockets del generador con tiempos de la API.
- Cambio: añadir HTTPSampler.use_keepalive=true. No se alteran VU, duración, pausas, autenticación ni umbrales.
- Evidencia antes: quality/reports/evaluation/performance, planes originales en evaluation/plans.
- Evidencia después: quality/reports/regression/performance.
- Relación con QA-WIN-002: no se afirma que explique el exit nativo3221226505; la causa de ese cierre continúa abierta hasta aislarla.
- Resultado posterior: los cinco escenarios completaron sus cargas y duraciones sin errores. REN-05 confirmó6214 UUID distintos persistidos. El producto no cambió.
- PR/issue remoto: no publicados. Tiempo de corrección del producto: no aplica.
