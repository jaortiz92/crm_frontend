# Spec de Implementación Frontend — Referencias: Colores, Tallas y Precios por Temporada

**Especificación maestra:** `docs/specs/referencias-colores-tallas-precios.md` (v1.1). En caso de conflicto, manda la maestra.
**Contratos JSON:** idénticos a la spec backend (`crm_backend/docs/specs/referencias-colores-tallas-precios-backend.md` §4 y §6). El backend se implementa EN PARALELO por otro agente: construir contra esos contratos documentados, no contra un backend vivo.
**Fecha:** 2026-12-03 · **Stack:** Vue 3 (Vite) + Composition API (`<script setup>`) + Pinia + Axios · Sin TypeScript.

---

## 1. Alcance frontend

1. Nuevas vistas de gestión de referencias: lista, formulario (con colores/tallas) y detalle con matriz de precios por temporada.
2. Vistas administradoras de catálogos: colores, tallas (+ escala por línea) y tipos de precio.
3. Carga masiva de referencias con selector de temporada.
4. Stores Pinia nuevos + utilidades compartidas.
5. Rutas nuevas + entradas de navegación + opción en el selector de cargas masivas.
6. Tests Vitest.

**Hoy NO existe ninguna vista de referencias** (solo carga masiva): las vistas de referencia son NUEVAS.

---

## 2. Convenciones y patrones a seguir

- Alias `@` → `src/`. Axios de `@/plugins/axios.js` (JWT auto-inyectado desde userStore).
- Patrón de catálogo/manager: `views/activity/ActivityTypeManagerView.vue`.
- Patrón de carga masiva: `views/bulk/BulkUploadView.vue` (selector de formatos) + `views/bulk/formats/*.vue`.
- Router: `src/router/index.js` — rutas nombradas + `meta: { requiresAuth: true }`.
- ESLint `plugin:vue/vue3-essential` + Prettier; `npm run lint`, `npm test` (Vitest, tests en `tests/`).
- Nombres de vistas en español, estilo visual de las vistas existentes (clases `.section-header`, `.btn`, `.actions-bar`, tablas actuales).

---

## 3. Contrato de API consumido (resumen)

| Endpoint | Uso |
|---|---|
| `GET /color/` · `POST /color/` · `PUT /color/{id}` · `DELETE /color/{id}` · `GET /color/{id}/references` | CRUD colores |
| `GET /size/` · `POST /size/` · `PUT /size/{id}` · `DELETE /size/{id}` | CRUD tallas |
| `GET /lineSize/line/{id_line}` · `PUT /lineSize/line/{id_line}` | Escala por línea (body: `{"id_sizes": [...]}` en orden) |
| `GET /lineSize/line/{id_line}/resolve?value_from=16&value_to=22` | Preview de rango |
| `GET /priceType/` · `POST /priceType/` · `PUT /priceType/{id}` · `DELETE /priceType/{id}` | CRUD tipos de precio |
| `GET /price/?id_reference=&id_collection=` · `POST /price/` · `PUT /price/{id_price}` · `DELETE /price/{id_price}` | CRUD precios |
| `GET /price/resolve?id_reference=&id_size=&id_collection=&id_price_type=` | Resolución (específica > general) |
| `GET /reference/` · `GET /reference/{id}` · `POST /reference/` · `PUT /reference/{id}` | Referencias (el detalle trae `colors[]` y `sizes[]` anidados) |
| `GET/PUT /reference/{id}/colors` · `GET/PUT /reference/{id}/sizes` | Asignaciones (body `{"id_colors": [...]}` / `{"id_sizes": [...]}`) |
| `GET /reference/{id}/prices?id_collection=` | Matriz de precios de la temporada |
| `GET /reference/template` | Descarga de plantilla (xlsx) — columnas de precio/moneda dinámicas por tipo activo (headers = `type_name` y `Moneda {type_name}`, ej. `PRECIO_VENTA`, `Moneda PRECIO_VENTA`, `COSTO_PROVEEDOR`, `Moneda COSTO_PROVEEDOR`, y automáticamente las de tipos nuevos como `PRECIO_MAYORISTA`); headers legados "Precio Venta"/"Costo Proveedor" aceptados como alias |
| `POST /reference/upload` | multipart `file` + `id_collection` → `BulkUploadResult` |
| `GET /collection/` (endpoint existente de colecciones) | Selector de temporada — explorar su forma actual y reutilizar el patrón |

**Shapes clave:**

```jsonc
// Color
{ "id_color": 1, "color_code": "1000", "color_name": "NEGRO", "is_active": true }
// Size
{ "id_size": 53, "size_name": "Z16", "numeric_value": 16, "position": 50, "is_active": true }
// PriceType
{ "id_price_type": 1, "type_name": "PRECIO_VENTA", "description": "Precio de venta", "is_active": true }
// Price (POST)
{ "id_reference": 10, "id_size": null, "id_collection": 3, "id_price_type": 1, "price_value": 350, "currency": "COP" }
// PriceMatrix (GET /reference/{id}/prices?id_collection=3)
{
  "id_reference": 10, "id_collection": 3,
  "rows": [
    { "id_size": 53, "size_name": "Z16", "cells": [
      { "id_price": 5, "id_price_type": 1, "type_name": "PRECIO_VENTA", "price_value": 400.0, "currency": "COP" }
    ]},
    { "id_size": null, "size_name": "GENERAL", "cells": [
      { "id_price": null, "id_price_type": 1, "type_name": "PRECIO_VENTA", "price_value": null, "currency": null }
    ]}
  ]
}
// LineScaleOut
{ "id_line": 1, "line_name": "ZAPATERÍA", "sizes": [ { "id_size": 53, "size_name": "Z16", "numeric_value": 16, "position": 1 } ] }
// BulkUploadResult
{ "message": "...", "total_filas": 3, "insertadas": 2, "actualizadas": 1, "errores": [] }
```

---

## 4. Rutas nuevas (`src/router/index.js`)

| Ruta | Nombre | Componente |
|---|---|---|
| `/reference` | `Reference` | `views/reference/ReferenceView.vue` |
| `/reference/:id` | `ReferenceDetail` | `views/reference/ReferenceDetailView.vue` |
| `/referenceForm/:id?` | `ReferenceForm` | `views/reference/ReferenceFormView.vue` |
| `/catalog/colors` | `ColorManager` | `views/catalog/ColorManagerView.vue` |
| `/catalog/sizes` | `SizeManager` | `views/catalog/SizeManagerView.vue` |
| `/catalog/priceTypes` | `PriceTypeManager` | `views/catalog/PriceTypeManagerView.vue` |
| `/bulkUpload/references` | `BulkUploadReferences` | `views/bulk/formats/BulkUploadReferencesView.vue` |

Todas con `meta: { requiresAuth: true }`. Además:

- Agregar la opción **"Carga Masiva Referencias (colores, tallas y precios)"** al array `options` de `BulkUploadView.vue` → route `BulkUploadReferences`.
- Agregar enlaces de navegación (explorar dónde viven hoy los accesos: `HomeView`/`App.vue`) siguiendo el patrón existente: Referencias + Catálogos (colores, tallas, tipos de precio).

---

## 5. Stores Pinia (`src/stores/`)

| Store | Estado | Actions principales |
|---|---|---|
| `colorStore` | `colors[]`, `loading` | `fetchColors`, `createColor`, `updateColor`, `toggleActive`, `deleteColor` (maneja 409 → error visible) |
| `sizeStore` | `sizes[]` | `fetchSizes`, `createSize`, `updateSize`, `deleteSize`, `fetchLineScale(idLine)`, `setLineScale(idLine, idSizes)`, `resolveRange(idLine, from, to)` |
| `priceTypeStore` | `priceTypes[]` | CRUD estándar |
| `priceStore` | `matrix`, `loading` | `fetchPriceMatrix(idReference, idCollection)`, `createPrice(payload)`, `updatePrice(idPrice, value, currency)`, `deletePrice(idPrice)`, `resolvePrice(params)` |
| `referenceStore` | `references[]` | `fetchReferences`, `fetchReference(id)`, `createReference`, `updateReference`, `assignColors(id, idColors)`, `assignSizes(id, idSizes)` |

Todas vía `@/plugins/axios.js`. Si existe algún store/API de colecciones, reutilizar; si no, cargar colecciones con axios directo desde las vistas que las necesiten.

---

## 6. Vistas — detalle funcional

### 6.1 `ReferenceView` (lista)

- Tabla: Referencia, Marca, Género, Colección, **# Colores**, **# Tallas** (de los arrays anidados del detalle o de `GET /reference/`), acciones Ver/Editar.
- Botones: "Nueva referencia" → `ReferenceForm`; "Carga masiva" → `BulkUploadReferences`.
- Paginación skip/limit y búsqueda por código, siguiendo el patrón de otras listas.

### 6.2 `ReferenceFormView` (`/referenceForm/:id?` — sin id = crear)

- Campos actuales: referencia (código), marca (select), descripción, género (U/M/F), colección (select opcional). `value_base` NO se pide (deprecado; el backend acepta default 0).
- **Colores**: lista de checkboxes (código + nombre) cargada de `colorStore` (solo activos), con buscador por código/nombre.
- **Tallas**: al elegir marca → obtener su línea y cargar `GET /lineSize/line/{id_line}`; mostrar checkboxes SOLO de esa escala (ordenadas). Si la línea no tiene escala, mostrar aviso "Configure la escala en Catálogos → Tallas".
- Guardar: POST/PUT referencia → luego `PUT /reference/{id}/colors` y `PUT /reference/{id}/sizes` con los seleccionados → redirigir al detalle.
- En edición (`:id`), precargar referencia (con `colors[]`/`sizes[]` anidados) y marcar los seleccionados.

### 6.3 `ReferenceDetailView` (`/reference/:id`)

- Información general + **chips** de colores (código · nombre) y tallas (orden posición).
- **Matriz de precios**:
  - Selector de temporada (colecciones) arriba — obligatorio para pintar la matriz; default: ninguna hasta elegir.
  - Filas: tallas de la referencia + fila **GENERAL** al final. Columnas: tipos de precio activos.
  - Celda vacía → botón "+": pide valor (+ moneda, default COP) → `POST /price` con `(id_reference, id_size de la fila, temporada, tipo de la columna)`.
  - Celda con valor → click para editar inline → `PUT /price/{id_price}`; icono papelera → `DELETE /price/{id_price}` (con confirmación).
  - Marcar visualmente (estilo tenue + tooltip "hereda de GENERAL") las celdas de talla que quedan vacías PERO tienen fallback general (`GET /price/resolve` por celda o helper local `resolveMatrixCell`).
  - Botón refrescar; moneda visible junto a cada valor.

### 6.4 `ColorManagerView` (`/catalog/colors`)

- Tabla: Código, Nombre, Activo (toggle → PUT), acciones Editar/Eliminar.
- Crear/editar con modal o fila inline (patrón `ActivityTypeManagerView`): `color_code` + `color_name` (aclarar en la UI: el código es único; el nombre puede repetirse).
- DELETE con 409 → toast/mensaje "Color en uso: inactívelo" (patrón de manejo de errores existente).

### 6.5 `SizeManagerView` (`/catalog/sizes`)

- Sección A: tabla de tallas (Nombre, Valor numérico, Posición, Activo) con CRUD.
- Sección B **Escala por línea**: select de línea → lista ordenada (GET escala) con botones ↑/↓ (reordenar), "+" (agregar desde dropdown de tallas activas) y "×" (quitar); "Guardar escala" → `PUT /lineSize/line/{id_line}` con el orden actual.
- Sección C **Preview de rango**: inputs desde/hasta → `GET /lineSize/line/{id_line}/resolve` → muestra las tallas que asignaría un Excel con ese rango (validación pre-carga).

### 6.6 `PriceTypeManagerView` (`/catalog/priceTypes`)

CRUD simple (type_name, description, is_active). Aclarar: tipos futuros (mayorista, etc.) se agregan aquí sin cambios del sistema.

### 6.7 `BulkUploadReferencesView` (`/bulkUpload/references`)

Flujo (patrón de los formatos existentes):

1. **Selector de temporada** (colecciones) — obligatorio para habilitar el resto.
2. Botón **Descargar plantilla** → `GET /reference/template` como blob → descarga `reference_upload_template.xlsx` — columnas de precio/moneda **dinámicas por tipo de precio activo** (una columna `type_name` + una `Moneda {type_name}` por tipo: `PRECIO_VENTA`, `Moneda PRECIO_VENTA`, `COSTO_PROVEEDOR`, `Moneda COSTO_PROVEEDOR`… y automáticamente las de tipos nuevos creados en Catálogos → Tipos de Precio); los headers legados "Precio Venta"/"Costo Proveedor" se aceptan como alias.
3. Input de archivo + botón **Cargar** → `FormData { file, id_collection }` → `POST /reference/upload`.
4. Resultado: mensaje, `total_filas`, `insertadas`, `actualizadas` y lista scrolleable de `errores[]`.
5. Nota informativa: "La plantilla trae una columna de precio y una de moneda por cada tipo de precio ACTIVO (ej. PRECIO_VENTA, COSTO_PROVEEDOR); si crea un tipo nuevo en Catálogos → Tipos de Precio, vuelva a descargar la plantilla y su columna aparecerá automáticamente. Los headers antiguos ('Precio Venta'/'Costo Proveedor') siguen funcionando. Si una referencia aparece una sola vez, su precio es GENERAL para la temporada; si aparece en varias filas, cada fila grava solo sus tallas. Rangos: numéricos con guion o 'a' (ej. 16 - 22, 36 A 54 — solo tallas simples, sin combinadas) y de letras por escala (ej. XS-XXL, Z27/28 - Z35/36) — siempre usan solo tallas existentes de la escala de la línea."

---

## 7. Utilidades compartidas (`src/utils/referencePricing.js` o similar)

- `resolveMatrixCell(rows, idSize, idPriceType)` → `{ cell, isFallback }`: exacta primero; si no, la celda de la fila GENERAL del mismo tipo (`isFallback: true`); si no hay → `{ cell: null, isFallback: false }`.
- `formatPrice(value, currency)` → `"400,00 COP"` estilo actual de la app.

---

## 8. Tests Vitest (`crm_frontend/tests/`)

1. `resolveMatrixCell`: talla específica manda sobre general; sin específica devuelve general con `isFallback: true`; sin general → null; fila GENERAL se resuelve directamente.
2. `BulkUploadReferencesView`: no habilita "Cargar" sin temporada seleccionada; arma `FormData` con `id_collection` correcto (mock de axios).

---

## 9. Criterios de aceptación frontend

| ID | Criterio |
|---|---|
| ACF-01 | `/reference` lista referencias con contadores de colores y tallas; botones a formulario y carga masiva funcionan |
| ACF-02 | En el formulario, al elegir marca solo se ofrecen las tallas de la escala de su línea; aviso si la línea no tiene escala |
| ACF-03 | Matriz: cambiar temporada refresca precios; celda vacía crea (POST), editar actualiza (PUT), papelera elimina (DELETE) |
| ACF-04 | Celdas de talla sin precio propio muestran indicación de que heredan de GENERAL |
| ACF-05 | ColorManager: borrado en uso muestra el bloqueo (409) y permite inactivar; código único validado |
| ACF-06 | SizeManager: guarda orden de la escala (↑/↓) y el preview de rango muestra solo tallas existentes |
| ACF-07 | Carga masiva exige temporada; descarga plantilla y muestra errores por fila |
| ACF-08 | `npm run lint` y `npm test` pasan (tests nuevos incluidos) |

---

## 10. Orden sugerido de implementación

1. Stores + utilidades (`resolveMatrixCell`, `formatPrice`).
2. Managers de catálogo (colores, tallas+escala, tipos de precio).
3. Vistas de referencia (lista, formulario, detalle + matriz).
4. Carga masiva de referencias + opción en `BulkUploadView`.
5. Router + navegación.
6. Tests Vitest.
7. `npm run lint` + `npm test` en verde.