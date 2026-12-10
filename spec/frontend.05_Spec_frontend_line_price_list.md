# Especificacion Frontend: Lista de Precios por Linea y Temporada (Vista de consulta)

**ID de funcionalidad:** FE-LINE-PRICES
**Version:** 1.0 - **Fecha:** 2026-12-04
**Contraparte backend:** `crm_backend/spec/backend.06_Spec_Backend_line_price_list.md` (BE-LINE-PRICES: `GET /price/line/{id_line}` -> `LinePriceList`). Este spec puede implementarse EN PARALELO programando contra ese contrato (backend.06 seccion 4).
**Historia de usuario:** "Como usuario quiero una consulta que me saque toda la lista de precios de una linea especifica y de una temporada."
**Complejidad estimada:** MEDIA (1-2 dias incluyendo pruebas Vitest)
**Convenciones obligatorias:** `AGENTS.md` - Vue 3 `<script setup>` sin TypeScript, alias `@` -> `src/`, Pinia, Axios con JWT auto-inyectado (`src/plugins/axios.js`), ESLint `plugin:vue/vue3-essential` + Prettier (skip-formatting).

> Supuestos aprobados por el usuario (2026-12-04, spec interactivo): consulta de solo lectura (sin edicion en esta vista); temporada = coleccion de la linea (el filtro de linea opera a traves de la temporada); tipos de precio activos por defecto con filtro opcional; lista enriquecida ordenada por el backend; "toda la lista" via `limit=500`; sin exportacion en v1; disponible para escala `mediumHigh`+; endpoint nuevo dedicado `GET /price/line/{id_line}`.

---

## 1. Objetivo

Vista "Lista de Precios" en el modulo Administracion: el usuario elige **linea -> temporada** (y opcionalmente un tipo de precio) y obtiene la **lista completa de precios** de esa temporada en una tabla con Referencia - Marca - Talla - Tipo de precio - Valor - Moneda, con paginacion simple y estados de carga/vacio/error.

## 2. Contexto y estado actual del codigo (verificado 2026-12-04)

| Archivo | Estado actual |
|---|---|
| `src/stores/priceStore.js` | Matriz por referencia (`fetchPriceMatrix`), create/update/delete/resolve; llama `axiosInstance` directamente (NO existe `priceService`) |
| `src/stores/collectionStore.js` | YA EXPONE `fetchCollections()` (`GET /collection/full/?skip=0&limit=500`, incluye `id_line` y `line.line_name`) y `fetchLines()` (`GET /line/?skip=0&limit=500`) - REUTILIZAR |
| `src/stores/priceTypeStore.js` | `fetchPriceTypes()` + getter `activePriceTypes` - REUTILIZAR para el filtro opcional |
| `src/utils/referencePricing.js` | `formatPrice(value, currency)` estilo es-CO - REUTILIZAR |
| `src/services/alertService.js` | `generalError` / `generalSucces` / `generalWarning` / `deleteElement` / `createElement` |
| Vistas de consulta | NO existe una vista de lista de precios por linea/temporada |
| `src/router/index.js` | Rutas hermanas `/catalog/colors` / `/catalog/sizes` / `/catalog/priceTypes` / `/catalog/collections` con `meta: { requiresAuth: true }` y SIN `beforeEnter` |
| `src/components/NavBar.vue` | Grupo "Administracion": ..., "Tipos de Precio", "Colecciones" (escala `mediumHigh`) |
| `tests/bulkUploadReferencesView.test.js` | Precedente de mock directo de `'@/plugins/axios.js'` con `vi.mock` |

**Patron visual de referencia:** `src/views/catalog/CollectionManagerView.vue` (clases `.manager-page`, `.page-header`, `.page-title`, `.page-subtitle`, `.panel`, `.section-header`, `.section-title`, `.table-wrap`, chip de contador).

## 3. Alcance

| Dentro | Fuera |
|---|---|
| Vista de consulta completa (selectores + tabla + paginacion simple) | Edicion/creacion de precios desde esta vista (sigue en `ReferenceDetailView`) |
| Action `fetchLinePriceList` en `priceStore` (llamada directa a axiosInstance, patron del store) | Exportacion Excel/CSV/PDF |
| Modulo puro `linePriceListOptions.js` + pruebas Vitest | Filtros por marca/genero |
| Ruta `/catalog/priceList` + item "Lista de Precios" en NavBar | Cambios de backend (spec backend.06) |

## 4. Requisitos funcionales

### RF-01 - Acceso y navegacion

NavBar: "Lista de Precios" en el grupo **Administracion**, al final (despues de "Colecciones"), visible para escala `mediumHigh`+ (`userStore.hasPermission`). Ruta `/catalog/priceList`, nombre `LinePriceList`, `meta: { requiresAuth: true }`, SIN `beforeEnter` (identico a las rutas hermanas de catalogo).

### RF-02 - Carga de catalogos

Al montar la vista: `Promise.allSettled([collectionStore.fetchLines(), collectionStore.fetchCollections(), priceTypeStore.fetchPriceTypes()])`. Si `fetchLines` rechaza -> toast `alertService.generalError('Las lineas no se pudieron cargar')`; si `fetchCollections` rechaza -> `('Las colecciones no se pudieron cargar')`; si `fetchPriceTypes` rechaza -> `('Los tipos de precio no se pudieron cargar')`.

### RF-03 - Seleccion y consulta

1. Select **Linea**: opciones de `collectionStore.lines` (`:value="line.id_line"`, texto `line.line_name`).
2. Al cambiar la linea: limpia la temporada seleccionada y los resultados; el select **Temporada** se habilita y muestra SOLO las colecciones de esa linea (`filterCollectionsByLine`, etiqueta `seasonOptionLabel`).
3. Al seleccionar temporada: **consulta automatica** `runQuery()` (sin boton "Buscar").
4. Select opcional **Tipo de precio** (default "Todos los tipos activos"; opciones de `priceTypeStore.activePriceTypes`): al cambiarlo re-consulta si hay temporada seleccionada.
5. Boton **"Limpiar"**: restablece los tres selectores y vacia los resultados.

### RF-04 - Tabla de resultados

- Cabecera informativa: `line_price_list.line_name` + `short_collection_name - anio - trimestre` + chip "`total` precios".
- Columnas: **Referencia - Marca - Talla - Tipo de precio - Valor - Moneda**. Valor con `formatPrice(price.price_value)` (sin moneda, va en columna propia).
- Talla: `price.size_name` ("GENERAL" para precios generales, BR-LP-04).
- Paginacion simple: botones "Anterior"/"Siguiente" que mueven `skip` en pasos de `PAGE_LIMIT` (500); visibles SOLO si `total > PAGE_LIMIT`; texto "Mostrando X-Y de Z precios".
- Estados: `priceStore.loading` -> indicador y controles deshabilitados; `prices.length === 0` -> "La temporada seleccionada no tiene precios definidos."; errores HTTP -> toast con el `detail` del backend (fallback generico).

### Reglas de negocio (autoridad: backend.06 seccion 3)

| ID | Regla |
|---|---|
| BR-LP-01 | Temporada debe pertenecer a la linea (backend 400 si se fuerza; el select lo previene en UI) |
| BR-LP-02 | Se listan todas las filas de la temporada |
| BR-LP-03 | Default: tipos activos; el select envia `id_price_type` SOLO cuando se elige uno explicito |
| BR-LP-04 | Talla "GENERAL" para `id_size: null` |
| BR-LP-05 | Orden garantizado por el backend (referencia -> GENERAL -> tallas -> tipo) |
| BR-LP-06 | `limit=500` explicito en cada consulta (A6: nunca confiar en defaults de listado) |
| BR-LP-07 | Temporada vacia -> estado vacio, NO error |

## 5. Contrato de API consumido

| Metodo y ruta | Uso | Exito | Errores a manejar |
|---|---|---|---|
| `GET /line/?skip=0&limit=500` (via `collectionStore.fetchLines()`) | Select Linea | 200 `List[Line]` | toast de error (RF-02) |
| `GET /collection/full/?skip=0&limit=500` (via `collectionStore.fetchCollections()`) | Select Temporada | 200 `List[CollectionFull]` | toast de error (RF-02) |
| `GET /priceType/?skip=0&limit=500` (via `priceTypeStore.fetchPriceTypes()`) | Select Tipo | 200 `List[PriceType]` | toast de error (RF-02) |
| **`GET /price/line/{id_line}?id_collection=&id_price_type=&skip=&limit=500`** (NUEVO) | Consulta | 200 `LinePriceList` | 400/404 -> toast con `detail`; red -> toast generico |

**Respuesta `LinePriceList`** (contrato exacto: backend.06 seccion 4.2):

```json
{
  "id_line": 3, "line_name": "KIDS",
  "id_collection": 12, "collection_name": "PRIMAVERA VERANO",
  "short_collection_name": "KI27", "year": 2027, "quarter": 1,
  "total": 1,
  "prices": [
    { "id_price": 101, "id_reference": 55, "reference": "REF-1002",
      "id_brand": 8, "brand_name": "CAPRA KIDS", "id_size": null,
      "size_name": "GENERAL", "id_price_type": 1, "type_name": "PRECIO_VENTA",
      "price_value": 40400.0, "currency": "COP", "id_user": 2,
      "created_at": "...", "updated_at": "..." }
  ]
}
```

## 6. Cambios requeridos

### 6.1 `src/stores/priceStore.js` - MODIFICAR

Agregar al `state` la clave `linePriceList: null` y al bloque de `actions` (mismo estilo del store: llamada directa a `axiosInstance`, errores propagados a la vista):

```javascript
/**
 * Lista de precios de una linea por temporada (spec: frontend.05).
 * Contrato LinePriceList (backend.06 seccion 4.2). Solo lectura.
 */
async fetchLinePriceList(idLine, params = {}) {
  this.loading = true
  try {
    const response = await axiosInstance.get(`/price/line/${idLine}`, { params })
    this.linePriceList = response.data
    return this.linePriceList
  } finally {
    this.loading = false
  }
}
```

### 6.2 `src/views/catalog/linePriceListOptions.js` - CREAR (modulo puro, testeable)

```javascript
/**
 * Helpers puros de la vista Lista de Precios (FE-LINE-PRICES).
 * Sin dependencias; testeables con Vitest.
 */

/** Colecciones de una linea (RF-03). idLine vacio/null -> []. */
export function filterCollectionsByLine(collections, idLine) {
  const lineId = Number(idLine)
  if (!lineId) return []
  return (collections || []).filter((c) => c && c.id_line === lineId)
}

/** Etiqueta de la opcion de temporada (RF-03): "KI27 - PRIMAVERA VERANO (2027-T1)". */
export function seasonOptionLabel(collection) {
  if (!collection) return ''
  return `${collection.short_collection_name} - ${collection.collection_name} (${collection.year}-T${collection.quarter})`
}

/** Params del GET /price/line/{id} (RF-03/BR-LP-06). idPriceType vacio -> se omite. */
export function buildPriceListParams({ idCollection, idPriceType = '', skip = 0, limit = 500 }) {
  const params = {
    id_collection: Number(idCollection),
    skip: Number(skip) || 0,
    limit: Number(limit) || 500
  }
  const type = Number(idPriceType)
  if (type) params.id_price_type = type
  return params
}
```

### 6.3 `src/views/catalog/LinePriceListView.vue` - CREAR

`<script setup>` (sin TS) - logica obligatoria:

- Imports: `ref, computed, watch, onMounted` de 'vue'; `useCollectionStore`, `usePriceStore`, `usePriceTypeStore`; `alertService`; `formatPrice` de '@/utils/referencePricing.js'; y las tres funciones puras de `./linePriceListOptions.js`.
- Constante `const PAGE_LIMIT = 500`.
- Estado: `selectedLine = ref('')`, `selectedCollection = ref('')`, `selectedPriceType = ref('')`, `skip = ref(0)`.
- Computed `lineCollections = filterCollectionsByLine(collectionStore.collections, selectedLine.value)`.
- Computed `results = priceStore.linePriceList`; computed `hasResults = results && results.prices && results.prices.length > 0`.
- Computed `fromItem`/`toItem`: `skip + 1` a `Math.min(skip + PAGE_LIMIT, results.total)` (solo con resultados).
- `runQuery(resetSkip = true)`:
  1. Guardas: sin linea o sin temporada -> return.
  2. Si `resetSkip` -> `skip.value = 0`.
  3. `const params = buildPriceListParams({ idCollection: selectedCollection.value, idPriceType: selectedPriceType.value, skip: skip.value, limit: PAGE_LIMIT })`.
  4. `await priceStore.fetchLinePriceList(Number(selectedLine.value), params)`.
  5. `catch (error)`: `400`/`404` -> `alertService.generalError(error.response?.data?.detail || 'La consulta no pudo completarse')`; otro -> `alertService.generalError('La lista de precios no pudo cargarse')`.
- Watchers: `selectedLine` -> (`selectedCollection.value = ''`; `selectedPriceType.value = ''`; `priceStore.linePriceList = null`); `selectedCollection` -> si hay valor, `runQuery(true)`; `selectedPriceType` -> si hay temporada seleccionada, `runQuery(true)`.
- `clearAll()`: selectores a `''`, `skip.value = 0`, `priceStore.linePriceList = null`.
- `changePage(delta)`: `skip.value += delta * PAGE_LIMIT` -> `runQuery(false)` (mantiene filtros y skip).
- `onMounted`: cargas de RF-02 con `Promise.allSettled` + toasts por carga fallida.

Template (reutilizar clases scoped del patron de `CollectionManagerView.vue`):

- Header: `h1` "Lista de Precios" + subtitulo: "Consulta de todos los precios de una temporada (coleccion) de una linea: incluye precios generales (talla GENERAL) y por talla, de todos los tipos de precio activos."
- Panel "Filtros": tres selects (Linea; Temporada `:disabled="!selectedLine"` con opcion deshabilitada "Seleccione una temporada"; Tipo de precio con opcion "Todos los tipos activos") + boton "Limpiar" (`@click="clearAll"`, deshabilitado con `priceStore.loading`).
- Panel "Resultados" (`v-if="results"`): cabecera con `{{ results.line_name }}`, `{{ results.short_collection_name }} - {{ results.year }}-T{{ results.quarter }}` y chip "`{{ results.total }}` precios"; tabla:

```html
<table>
  <thead>
    <tr>
      <th>Referencia</th><th>Marca</th><th>Talla</th>
      <th>Tipo de precio</th><th>Valor</th><th>Moneda</th>
    </tr>
  </thead>
  <tbody>
    <tr v-for="price in results.prices" :key="price.id_price">
      <td>{{ price.reference }}</td>
      <td>{{ price.brand_name || 'Sin marca' }}</td>
      <td>{{ price.size_name }}</td>
      <td>{{ price.type_name }}</td>
      <td>{{ formatPrice(price.price_value) }}</td>
      <td>{{ price.currency }}</td>
    </tr>
  </tbody>
</table>
```

- Estado vacio (`v-else-if="results && !hasResults"`): "La temporada seleccionada no tiene precios definidos."
- Paginacion (`v-if="hasResults && results.total > PAGE_LIMIT"`): boton "Anterior" (`:disabled="skip === 0 || priceStore.loading"`, `@click="changePage(-1)"`) - texto "Mostrando {{ fromItem }}-{{ toItem }} de {{ results.total }} precios" - boton "Siguiente" (`:disabled="toItem >= results.total || priceStore.loading"`, `@click="changePage(1)"`).
- `priceStore.loading` -> indicador visual y controles deshabilitados.

### 6.4 `src/router/index.js` - MODIFICAR

Import junto a los demas views (despues de `CollectionManagerView`):

```javascript
import LinePriceListView from '@/views/catalog/LinePriceListView.vue'
```

Ruta despues de `/catalog/collections`:

```javascript
{
  // Consulta de lista de precios por linea y temporada (FE-LINE-PRICES).
  path: '/catalog/priceList',
  name: 'LinePriceList',
  component: LinePriceListView,
  meta: { requiresAuth: true }
},
```

### 6.5 `src/components/NavBar.vue` - MODIFICAR

En el array `items` del grupo "Administracion", al final (despues de "Colecciones"):

```javascript
{
  // Consulta de lista de precios por linea y temporada (FE-LINE-PRICES RF-01).
  label: 'Lista de Precios',
  to: '/catalog/priceList',
  permission: 'mediumHigh'
}
```

## 7. Requisitos no funcionales

| ID | Requisito |
|---|---|
| NFR-01 | Rendimiento: carga inicial < 1 s (tres GET en paralelo); consulta renderiza <= 500 filas sin congelar la UI |
| NFR-02 | Seguridad: JWT auto-inyectado por `plugins/axios.js`; control de acceso solo de navegacion |
| NFR-03 | UX: espanol, consistente con vistas de catalogo; tema oscuro y menu movil funcionales |
| NFR-04 | Compatibilidad: sin cambios en dev (:5173 -> :8003) ni prod (nginx :80) |
| NFR-05 | Mantenibilidad: sin TypeScript, `<script setup>`, alias `@`, cero dependencias nuevas |

## 8. Criterios de aceptacion

| ID | Criterio (Given/When/Then) |
|---|---|
| AC-01 | Given usuario con escala >= mediumHigh -> ve "Lista de Precios" en Administracion y la ruta carga la vista; con escala menor el item esta oculto |
| AC-02 | Given la vista montada -> lineas, colecciones y tipos cargan en paralelo; si falla un GET -> toast de error |
| AC-03 | Given linea seleccionada -> el select Temporada SOLO ofrece colecciones de esa linea (etiqueta "SHORT - NOMBRE (anio-Tq)") |
| AC-04 | Given temporada seleccionada -> consulta automatica y tabla con todas las filas en orden referencia -> GENERAL -> tallas -> tipo |
| AC-05 | Given temporada sin precios -> estado vacio especifico, SIN toast de error |
| AC-06 | Given filtro de tipo elegido -> la tabla muestra solo ese tipo de precio |
| AC-07 | Given "Limpiar" -> selectores vacios y resultados limpiados |
| AC-08 | Given total > 500 -> paginacion navega sin perder filtros; texto "Mostrando X-Y de Z precios" correcto |
| AC-09 | Given backend responde 400/404 -> toast con el `detail` del backend (fallback generico si no hay detail) |
| AC-10 | Given tema oscuro o vista movil -> la pagina es usable y consistente con Colecciones |
| AC-11 | `npm run lint` y `npm test` pasan; verificacion manual de AC-01..AC-10 contra el backend con backend.06 aplicado |

## 9. Estrategia de pruebas (Vitest)

**Obligatorio - `tests/linePriceList.test.js`:**

Modulo puro (6.2), sin mocks:

1. `filterCollectionsByLine`: filtra por `id_line`; `idLine` vacio/0/null -> `[]`; coleccion sin `id_line` no lanza error.
2. `seasonOptionLabel`: `"KI27 - PRIMAVERA VERANO (2027-T1)"`; coleccion null/undefined -> `''`.
3. `buildPriceListParams`: sin tipo -> `{ id_collection, skip, limit }` SIN `id_price_type`; con tipo -> incluye `id_price_type`; `skip`/`limit` no numericos -> `0`/`500`.

Store (mock de `'@/plugins/axios.js'`, precedente `tests/bulkUploadReferencesView.test.js`):

4. `fetchLinePriceList(3, { id_collection: 12 })` llama `GET /price/line/3` con esos params y llena `linePriceList` con `response.data`.
5. Con `id_price_type` en params -> viaja en el query string.
6. Con reject de axios -> el error se propaga y `loading` vuelve a `false` (finally).

**Manual (checklist):** AC-01..AC-10 en entorno dev.

## 10. Limitaciones conocidas (aceptadas por el usuario)

- L-01: sin exportacion (Excel/CSV/PDF) en v1.
- L-02: tope 1000 filas por pagina del backend (BR-LP-06); temporadas con mas filas requieren paginar.
- L-03: la vista no valida en cliente que la temporada pertenezca a la linea (el select lo previene; el backend responde 400 como red de seguridad).
- L-04: la edicion de precios sigue en la matriz por referencia (`ReferenceDetailView`).

## 11. Trazabilidad

| Historia | RF | Archivos (seccion 6) | AC |
|---|---|---|---|
| Consultar lista de precios | RF-01, RF-02, RF-03, RF-04 | 6.1, 6.2, 6.3, 6.4, 6.5 | AC-01..AC-10 |
| Calidad | NFR-01..05 | tests (seccion 9) | AC-11 |
