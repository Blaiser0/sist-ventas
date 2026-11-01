# Análisis de requisitos no funcionales

> Estado vigente del 29/10/2026: las cinco propuestas tienen implementación vinculada en [Arquitectura.md](Arquitectura.md). RNF-03 ahora separa gateway y worker; evidencia en evidencia-arquitectura-asincrona.json. 23 pruebas aprobadas. Las métricas completas de 8 horas, navegador y participantes siguen pendientes; las tablas históricas siguientes no reemplazan esa distinción.


> **Estado actual (15/10/2026): bases cifradas y sincronización HTTPS implementadas y probadas.** Ver [Seguridad_Cifrado_TLS.md](Seguridad_Cifrado_TLS.md) para instalación actual (`npm ci` y configuración de certificados), migración y evidencias. Los párrafos anteriores a esta actualización sobre SQLite sin cifrado/TLS pendiente describen la versión histórica.


> Actualización del 15/10/2026: ver [Correcciones_RNF.md](Correcciones_RNF.md). Incluye idempotencia local, conectividad en vivo, validación de integridad, protección DPAPI/ACL y 17 pruebas aprobadas. Las cifras y hallazgos anteriores se conservan como antecedentes; SQLite sigue sin cifrado de contenido.


Categorías según el enunciado académico. Evidencia ejecutada: evidencia-tests.json, Node 24.15.0, 14 de octubre de 2026 en Perú. No es certificación ISO.

| RNF | Característica | Subcaracterística | Descripción / métrica | Estrategia | Validación | Resultado y evidencia |
|---|---|---|---|---|---|---|
| RNF-01 | Fiabilidad | Disponibilidad | Seguir vendiendo al menos 8 h sin Internet | SQLite local FULL/WAL, catálogo y cuentas locales | Detener central, vender, reiniciar; prueba de 8 h reales | **Pendiente** 8 h. Persistencia y venta sin central aprobadas en tests |
| RNF-02 | Fiabilidad | Capacidad de recuperación | Sincronizar 100% de pendientes en ≤ 5 min salvo conflictos | Outbox persistente, reintentos, acuse por UUID | 100 ventas sin central; reinicio local; restaurar y esperar motor | **Aprobado en escenario probado**: 100/100, 100 UUID únicos, 322.77 ms. No extrapolar a cargas ilimitadas |
| RNF-03 | Eficiencia de desempeño | Comportamiento temporal | p95 de registro/escaneo ≤ 1 s; cierre ≤ 3 s | Índices, enteros en céntimos, red asíncrona | 100 búsquedas y 30 cierres | **Pendiente evaluación completa**. Dominio aprobado: p95 0.023 ms, máximo cierre 1.565 ms; catálogo 12 productos. Sin medición UI integral |
| RNF-04 | Seguridad | Integridad | Cero duplicados, UUID y validación por transacción | HMAC-SHA256, UNIQUE, ACID, auditoría, TLS remoto obligatorio | Doble envío, pérdida de respuesta, manipulación, rollback | **Pendiente evaluación completa**. Nueve tests técnicos aprobados, sin duplicados; SQLite no cifrado, claves locales expuestas a administrador del equipo |
| RNF-05 | Usabilidad | Operabilidad | ≥95% de cajeros capacitados completan venta de 10 productos sin ayuda ni errores | Formularios etiquetados, F2/F8, validaciones, comprobante | Participantes y formulario de Pruebas_RNF.md | **Pendiente**, sin participantes ni resultados inventados |

La evidencia JSON se actualiza con cada ejecución. Los números de esta tabla corresponden a la primera ejecución aprobada y pueden variar con el hardware. Reportes presenta los resultados técnicos del JSON y mantiene pendientes las evaluaciones completas sin evidencia suficiente.
