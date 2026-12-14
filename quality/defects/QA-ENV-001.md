# QA-ENV-001: cierre del proceso de laboratorio durante REN-01

- Caso: REN-01.
- Commit de producto:22762092e1046fa2ffdc3a44c409f4effaf434b8, árbol local con cambios previos sin commit.
- Categoría: arnés/entorno; no defecto confirmado del producto.
- Severidad: media, bloquea evidencia válida de rendimiento.
- Responsable propuesto: QA/CI.
- Estado: intermitente, causa pendiente de determinar; repetición posterior completa y aprobada, sin modificación del producto.
- Pasos: npm ci; configurar Java21/JMeter5.6.3; ejecutar `node quality/performance/run.mjs REN-01` con reportes nuevos en Windows; observar el primer intento en baseline/performance.
- Esperado:20s calentamiento y120s medidos, proceso de aplicación disponible durante toda la carga.
- Observado: proceso dejó de responder antes de completar la ventana. El gate lo rechazó por ausencia de muestras válidas; no se atribuyó una p95 de una ventana incompleta al requisito.
- Evidencia inicial: `quality/reports/baseline/performance/REN-01.json`, `REN-01/users-10/samples.jtl` y `execution.log`.
- Repetición diagnóstica: `quality/reports/harness-validation/performance` y `harness-debug/performance`. El arnés se instrumentó para registrar stderr, código de salida y falta de disponibilidad. Esto no modificó criterios ni producto.
- Resultado de la repetición completa: REN-01 duró120s medidos y completó sin errores. No se declara la causa corregida por una repetición exitosa.
- Corrección de producto/PR/issue remoto: no aplica/no publicados. Tiempo medio de corrección: no calculable sin causa y cierre verificado.
