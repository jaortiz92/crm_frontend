# Especificación de Implementación — Frontend · Stock de Prendas v1.1

**Fuente de verdad funcional:** `docs/specs/stock-prendas-inventario.md` (BR-01..BR-28, AC-17/AC-19 entre otros). Este documento traduce la especificación a archivos, componentes y verificación concretos para el frontend Vue 3.

## 1. Reglas duras del proyecto (obligatorias)

- Vue 3 Composition API con `<script setup>`, **JS puro (sin TypeScript)**, alias `@` → `src/`.
- Axios exclusivamente vía `@/plugins/axios.js` (JWT auto-inyectado desde Pinia `userStore`; base URL de `VITE_API_URL`).
- ESLint `plugin:vue/vue3-essential` + Prettier (skip-formatting): `npm run lint` debe pasar.
- Tests Vitest en `crm_frontend/tests/` (`npm test` desde `crm_frontend/`).
- Router: imports explícitos arriba de `src/router/index.js`; rutas con `meta: { requiresAuth: true }`.
- Menú en `src/components/NavBar.vue` (seguir su estructura actual).
- Cambios **aditivos**: no romper vistas existentes; `ReferenceDetailView.vue` y `OrderDetailView.vue` solo ganan secciones nuevas.
- No instalar dependencias nuevas; no hacer commit/push.

## 2. Stores nuevos (patrón de los stores existentes, p. ej. `referenceStore.js`, `collectionStore.js`)

### `src/stores/warehouseStore.js`
- state: `warehouses []`, `loading`, `error`
- actions: `fetchWarehouses()` (GET `/warehouse/`), `createWarehouse(payload)` (POST), `updateWarehouse(id, payload)` (PUT), `removeWarehouse(id)` (DELETE; propagar el detalle del 400 al toast), `setDefault(id)` opcional vía `updateWarehouse`.

### `src/stores/stockStore.js`
- state: `rows []`, `summary`, `filters {}`, `matrix`, `movements []`, `reservations []`, `lastUploadResult`, flags de loading/error.
- actions:
  - `fetchStock(params)` (GET `/stock/`), `fetchSummary(params)` (GET `/stock/summary`)
  - `fetchMatrix(idReference, idWarehouse)` (GET `/stock/matrix/{id}?id_warehouse=`)
  - `fetchMovements(params)` (GET `/stock/movement`)
  - `createMovement(payload)` (POST `/stock/movement`)
  - `fetchReservations(params)` (GET `/stock/reservations`)
  - `releaseReservation(id)` (DELETE `/stock/reservation/{id}`)
  - `uploadInventory({ file, idWarehouse, idCollection })` (POST `/stock/upload` multipart: `file`, `id_warehouse`, `id_collection` solo si viene) → guardar `lastUploadResult`
  - `downloadStockTemplate()` (GET `/stock/template` como blob → descarga `stock_upload_template.xlsx`, mismo patrón que la plantilla de referencias)

## 3. Rutas nuevas (`src/router/index.js`)

Importar arriba (patrón explícito) y registrar:

```js
{ path: '/stock', name: 'Stock', component: StockView, meta: { requiresAuth: true } },
{ path: '/warehouse', name: 'Warehouse', component: WarehouseView, meta: { requiresAuth: true } },
{ path: '/bulkUpload/stock', name: 'BulkUploadStock', component: BulkUploadStockView, meta: { requiresAuth: true } },
```

## 4. Menú

- `src/components/NavBar.vue`: sección "Inventario" con items **Stock** (`/stock`) y **Bodegas** (`/warehouse`), siguiendo el agrupamiento visual actual.
- `src/views/bulk/BulkUploadView.vue`: agregar la tarjeta/entrada **"Inventario (stock)"** → `/bulkUpload/stock` junto a las existentes (patrón de "Referencias").

## 5. Vistas nuevas

### `src/views/warehouse/WarehouseView.vue`
Tabla CRUD (patrón `ColorManagerView.vue`): columnas Nombre · Descripción · Principal (badge "Principal"; acción "Marcar como principal" → `updateWarehouse(id, { is_default: true })`) · Activa (toggle) · acciones Editar / Eliminar. Form en modal (reutilizar el patrón/modal existente). Al DELETE con 400 mostrar el detalle en toast (BR-02). Estado vacío y confirmaciones estándar del proyecto.

### `src/views/stock/StockView.vue`
- **Filtros** (remiten a `fetchStock` + `fetchSummary`): búsqueda texto (referencia/descripción), marca (brandStore), temporada (collectionStore), bodega (warehouseStore, opción "Todas"), género (U/M/F), checkbox "Solo disponibles negativos".
- **Tarjetas de totales** (GET `/stock/summary`): Existencias · Reservado · Disponible · Combos negativos.
- **Tabla por combo**: Referencia · Marca · Color (código + nombre) · Talla · Bodega · E · R · **D** (rojo si < 0, BR-09) · acciones: "Kardex" (drawer) y "Registrar movimiento" (modal).
- **Drawer kardex**: movimientos con badge por tipo (ENTRADA verde, SALIDA rojo, AJUSTE ámbar), cantidad con signo (+10 / −4), concepto, fecha; botón "cargar más" (paginación).
- **Modal movimiento**: bodega (activas), tipo (ENTRADA/SALIDA/AJUSTE), cantidad (validación cliente: > 0 para E/S; ≠ 0 para AJUSTE), concepto (obligatorio si AJUSTE), referencia (búsqueda, luego colores/tallas desde `GET /reference/{id}/colors` y `/sizes`). Errores 400 del backend → toast con el detalle (BR-06/BR-07).
- Botón/link "Carga masiva de inventario" → `/bulkUpload/stock`.

### `src/views/bulk/formats/BulkUploadStockView.vue` (patrón `BulkUploadReferencesView.vue`)
- Link "Descargar plantilla" (`downloadStockTemplate`).
- **Bodega destino** (select obligatorio, warehouseStore) y **Temporada destino** (select opcional; primera opción "Automática — temporada de bodega (ej. KBodega)"; solo se envía `id_collection` si el usuario elige una).
- Input file + submit → `uploadInventory`; **panel de resultados**: `message`, chips de `destinos_resueltos` (temporada + tipos con sus ids resueltos), contadores (referencias nuevas/existentes, combos autoasignados, precios actualizados, entradas, salidas, combos a cero, barrido aplicado ✓/✗), lista de `advertencias` (ámbar) y `errores` (rojo, con número de fila).

## 6. Vistas modificadas (secciones aditivas)

### `ReferenceDetailView.vue` — panel "Stock"
Debajo de "Matriz de Precios por Temporada", nuevo `<section class="panel">`:
- Selector de bodega ("Todas" por defecto) → `fetchMatrix(id, idWarehouse)`.
- Tabla matriz: filas = tallas (orden de escala que ya envía el backend), columnas = colores (código + nombre); celda compacta `E / R / D` (BR-09: D < 0 en rojo; sin movimientos → "—"). Clic en celda → drawer kardex del combo (prefiltrado) + botón "Registrar movimiento" prellenado (referencia/color/talla fijos).
- Estado vacío: "Sin stock registrado".

### `OrderDetailView.vue` — sección "Reservas de stock"
- `fetchReservations({ id_order: id })` (GET `/stock/reservations?id_order=`).
- Por reserva: chip/combo (referencia · código color · talla · bodega), cantidad y pendiente, badge de estado (PENDIENTE azul, PARCIAL ámbar, CONFIRMADA verde, LIBERADA gris) y botón "Liberar" (visible solo en activas; confirmación → `releaseReservation(id)` → refetch).
- Si `orderStore` trae `stock.advertencias` del pedido creado (campo aditivo del backend), listarlas en ámbar; opcional si el dato no está disponible aún.

## 7. Util pura + tests (AC-19)

### `src/utils/stockFormatting.js` (sin dependencias, testeable)
- `signedQuantity(type, quantity)` → "+10" / "−4" / "±n"
- `movementTypeClass(type)` → "positive" | "negative" | "neutral"
- `reservationStatusClass(status)` → "pending" | "partial" | "confirmed" | "released"
- `formatStockCell(cell)` → `{ text: "10 / 5 / 5", negative: boolean }` (BR-09)
- `buildMatrixModel(colors, rows)` → modelo de celdas para la matriz (maneja combos sin movimientos)

### `crm_frontend/tests/` (Vitest, patrón de los tests existentes)
Test de `stockFormatting.js`: signos por tipo, clases de estado, celda con disponible negativo, celda vacía, construcción de matriz con huecos. Si el proyecto ya tiene helper/mocks de axios para stores, añadir (opcional) un test básico de `stockStore` con axios mockeado; si no existe el patrón, limitarse a las util puras.

## 8. Verificación

1. `npm run lint` (desde `crm_frontend/`) — debe pasar sin errores.
2. `npm test` — debe pasar (tests nuevos + existentes en verde).
3. Servidor dev corriendo (`crm_frontend_dev`, hot-reload por volumen). Verificación manual de rutas `/stock`, `/warehouse`, `/bulkUpload/stock` y de las secciones nuevas en detalle de referencia y pedido. Si el backend aún no tiene los endpoints (agente backend en paralelo), las vistas mostrarán error de red: aceptable en build, pero dejar constancia; la verificación integrada final se hace cuando ambos agentes terminen.

## 9. Prohibiciones

- Solo trabajar dentro de `crm_frontend/`.
- Sin TypeScript, sin dependencias nuevas, sin tocar estilos globales de otras vistas.
- No hacer commit/push de git; dejar los cambios en el árbol de trabajo.

## 10. Reporte esperado del agente

Archivos creados/modificados · resultado de `npm run lint` y `npm test` · notas de integración (qué requiere backend vivo) · desviaciones de esta spec (si las hay) y por qué.

