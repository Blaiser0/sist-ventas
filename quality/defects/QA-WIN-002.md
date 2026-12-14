# QA-WIN-002: terminación nativa del proceso durante carga concurrente

- Caso: REN-02, segundo nivel20VU, tras completar10VU.
- Commit:22762092e1046fa2ffdc3a44c409f4effaf434b8, árbol dirty; ver source-manifest.json para los archivos probados.
- Fecha del registro:14 de diciembre de2026, America/Lima.
- Severidad: alta para el entorno ensayado; impide comprobar continuidad bajo carga.
- Responsable propuesto: desarrollo/QA, investigar runtime y módulo nativo en Windows.
- Estado: abierto. No se atribuye sin evidencia al módulo SQLite, al motor o a Windows.
- Pasos: Windows x64, Node24.15.0, Java21, JMeter5.6.3; npm ci; `node quality/performance/run.mjs --full`; observar REN-02 en niveles10 y20.
- Esperado: proceso disponible durante20s de calentamiento y60s por nivel; muestras suficientes y diagnóstico de umbral.
- Observado: nivel10 completado, proceso de laboratorio terminado con exit3221226505 (0xC0000409), sin stderr explicativo, antes de completar20VU. No se obtuvieron muestras suficientes para medir el umbral.
- Evidencia: `quality/reports/evaluation/performance/REN-02.json`, `REN-02/users-10`, `REN-02/users-20`, `REN-02/resources.json`, `REN-02/fixture-stderr.log`.
- Alcance confirmado: proceso de laboratorio que ejecuta servidor central y caja con worker; no se reprodujo en producción ni en Linux. No se sostiene que la causa sea un defecto concreto del producto hasta aislarla.
- Siguiente paso reproducible: ejecutar mismo caso en runner Linux; repetir en Windows con diagnóstico nativo y comparar Node/módulo nativo sin modificar criterios. Preservar datos sintéticos y evitar dumps con credenciales en artefactos.
- Corrección y regresión: pendientes de causa confirmada. No se alteran aserciones ni se omite el nivel para aprobar. Sin PR ni issue remoto, sin tiempo de corrección inventado.
