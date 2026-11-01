# Disponibilidad offline frente a integridad

> **Estado actual (15/10/2026): bases cifradas y sincronización HTTPS implementadas y probadas.** Ver [Seguridad_Cifrado_TLS.md](Seguridad_Cifrado_TLS.md) para instalación actual (`npm ci` y configuración de certificados), migración y evidencias. Los párrafos anteriores a esta actualización sobre SQLite sin cifrado/TLS pendiente describen la versión histórica.


> Actualización del 15/10/2026: ver [Correcciones_RNF.md](Correcciones_RNF.md). Incluye idempotencia local, conectividad en vivo, validación de integridad, protección DPAPI/ACL y 17 pruebas aprobadas. Las cifras y hallazgos anteriores se conservan como antecedentes; SQLite sigue sin cifrado de contenido.


RNF-01 favorece aceptar ventas con la central detenida. RNF-04 requiere que cada venta permanezca íntegra, no se pierda y se contabilice exactamente una vez. La disponibilidad local impide comprobar en tiempo real inventario global, revocación de cuentas y cambios centrales de catálogo.

La solución registra venta, detalles, pago, descuento de stock, movimiento, cola y auditoría en una sola transacción SQLite IMMEDIATE con WAL y synchronous FULL. El UUID y el sello temporal UTC se capturan una vez. El tiempo depende del reloj del equipo; no constituye sellado de tiempo certificado. Precios históricos y pagos quedan en la venta inmutable. Un cierre fallido revierte todas las escrituras.

Una HMAC con clave secreta protege la autenticidad del paquete frente a cambios sin acceso a la clave. La central valida firma, cantidades y relaciones monetarias, aplica su propia transacción y utiliza PK única. Reintentar tras perder la respuesta devuelve el acuse sin repetir la venta ni movimientos. Las firmas no cifran los datos ni garantizan integridad frente a un administrador que controla la clave y el archivo. El prototipo no incluye SQLCipher; esa protección queda pendiente.

Para evitar sobreventa entre cajas, se asignan reservas independientes. Esto reduce flexibilidad: una caja puede rechazar una venta aunque otra tenga stock. Las diferencias centrales producen conflicto explícito y permanecen en la cola. No se sobrescriben inventarios ni se descartan ventas. Reponer existencias y distribuir productos requiere intervención técnica; no hay reconciliación automática de catálogo.

La auditoría registra inicios de sesión, ventas, cambios de catálogo, altas de usuarios, recepciones y rechazos. Es persistente pero no un registro externo inalterable. Las cuentas locales permiten trabajar 12 h por sesión sin central; la revocación central inmediata y la resistencia a un administrador del equipo se sacrifican en este alcance académico.

Pruebas prácticas: persistencia al reabrir SQLite, rollback, rechazo de firma alterada, dos cajas independientes, pérdida real del socket después del commit, reenvío idempotente y conflicto de stock sin pérdida de cola. Ver evidencia-tests.json. El ensayo de 8 h y cifrado verificable siguen pendientes.
