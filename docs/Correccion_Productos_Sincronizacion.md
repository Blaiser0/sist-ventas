# Productos nuevos y ventas en conflicto

## Causa corregida

La ruta de creación/edición de productos guardaba catálogo, stock y movimiento únicamente en SQLite de la caja. La sincronización enviaba ventas y asignaciones, pero no esos productos/ajustes. Por eso una venta válida localmente podía llegar a una central sin el identificador de producto o sin la reserva correspondiente. El receptor rechazaba el descuento con «Conflicto de inventario: stock central/local insuficiente o producto desconocido».

No era necesariamente un fallo de conexión: otros productos ya conocidos podían sincronizarse correctamente. La venta en conflicto permanecía en la caja y su cola; el rechazo no significa que se borrara.

## Comportamiento nuevo

- Crear/editar producto guarda sus cambios y un evento firmado en una sola transacción local.
- El evento tiene UUID y secuencia; incluye metadatos anteriores, metadatos nuevos y variación de stock. No envía el saldo actual de la caja para sobrescribir a ciegas el saldo central.
- La central valida firma, identidad de caja, código de barras y versión anterior. Aplica el cambio y registra un acuse idempotente: repetir el envío no vuelve a sumar stock.
- La sincronización procesa catálogo/ajustes antes de asignaciones a cajeros y ventas. Revisa también los pendientes creados mientras otro envío estaba en curso.
- Si falla un producto, sus ventas esperan; las ventas de otros productos pueden continuar. Los eventos de catálogo conservan intentos, siguiente reintento y error, con backoff persistente de hasta treinta segundos.
- La interfaz Productos muestra «Pendiente», «Revisar conflicto» o «Sin pendientes» para esos cambios.

La caja puede seguir creando productos y registrando ventas offline con su stock local. La publicación queda pendiente hasta recuperar conexión.

## Actualizar servidor y cajas

1. Detener central y las cajas que se actualizarán, usando Ctrl+C en sus terminales.
2. Extraer `Productos-Sincronizacion-2026-11-03.zip` sobre la carpeta del proyecto en **central y cajas**. Reemplazar código; conservar `data`, `config` y todas las claves existentes.
3. No repetir `npm ci`, importar paquetes de caja ni crear otra venta por el mismo cobro. No hay dependencias nuevas ni cambios de certificados.
4. Iniciar primero la central con su mismo comando y configuración HTTPS.
5. Iniciar cada caja con su mismo archivo `--config` y recargar con Ctrl+F5.

La tabla nueva `catalog_events` y su índice se crean al abrir la base con esta versión. No se eliminan ni refirman ventas, no se cambia la organización de roles y no se activa otra política de inventarios.

## Recuperar ventas anteriores

Al primer ciclo de esta versión, la caja consulta qué productos/reservas conoce la central. Para un producto anterior creado/editado administrativamente y aún desconocido por la central, prepara su publicación y reconstruye la reserva inicial usando:

```text
Reserva local actual
+ unidades de ventas pendientes que consumen la reserva de caja
+ asignaciones pendientes a cajeros
- variaciones de stock ya incluidas en cambios de catálogo pendientes
```

Las ventas y asignaciones utilizadas se verifican con sus firmas. Las ventas de stock personal no se suman de nuevo a la reserva porque están cubiertas por sus asignaciones. Si el producto se editó antes de ese primer ciclo, se publica primero su base anterior y después la edición pendiente.

La reparación es conservadora: requiere edición administrativa registrada, reserva desconocida/ausente en central y datos coherentes. No rellena una reserva central existente solo porque parezca insuficiente, no ignora asignaciones ya confirmadas y no sobrescribe versiones concurrentes. Tampoco remapea identificadores si un código de barras pertenece a otro producto.

Después de confirmar catálogo y reservas, se reenvía la venta pendiente **con su UUID, contenido y firma originales**. Al recibir el acuse pasa a «sincronizada» y sale de la cola. Los registros históricos de conflicto/auditoría se conservan.

Para solicitar otra revisión, iniciar sesión como Administrador, ir a **Productos** y pulsar **Sincronizar productos y pendientes**. Si la sincronización está pausada, reanudarla desde su pantalla. El botón solicita revisión; no declara solucionados conflictos reales automáticamente.

## Conflictos que necesitan revisión

- El código de barras ya existe en central con otro ID de producto.
- Otra caja modificó la versión del catálogo antes de recibir esta edición.
- El ajuste dejaría stock central negativo.
- La central tiene una reserva existente que difiere de la local por otra causa.
- Hay datos o firmas inconsistentes.

En esos casos se conserva el pendiente y el error para revisión. No se deben agregar unidades arbitrariamente ni repetir el cobro para quitar una marca de conflicto.

## Validación

Regresión completa: **59 pruebas aprobadas, cero fallos**. Se incluyen seis pruebas nuevas en `tests/catalog-sync.test.js`: creación por API y venta offline; pérdida de acuse sin duplicación; recuperación de conflicto anterior conservando firma/UUID; edición antes del primer ciclo y ajustes negativos; stock personal con catálogo antes de asignación; firma inválida, código duplicado y edición concurrente sin sobrescritura ni bloqueo de ventas ajenas. También pasaron cifrado, TLS, diez procesos de caja y pruebas de roles.

Las pruebas utilizan bases de ensayo. Las ventas reales de otra laptop no se han modificado desde este equipo: necesitan la versión actualizada del cliente para enviar sus datos originales y ejecutar esta recuperación.
