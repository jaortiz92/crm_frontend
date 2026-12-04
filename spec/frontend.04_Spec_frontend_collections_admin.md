# Especificación Frontend: Administración de Colecciones (Vista Manager)

**ID de funcionalidad:** FE-COLLECTIONS-ADMIN
**Versión:** 1.1 · **Fecha:** 2026-12-04
**Historial:** v1.0 (2026-12-04) entrega inicial implementada · v1.1 (2026-12-04) agrega RF-06: búsqueda de colecciones en el listado (filtro en cliente), para localizar y validar su existencia antes de crear otra.
**Contraparte backend:** `crm_backend/spec/backend.05_Spec_Backend_collections_admin.md` (BE-1: 409 por nombre corto duplicado/conflicto · BE-2: 409 por colección en uso). Este spec puede implementarse EN PARALELO programando contra ese contrato.
**Historia de usuario:** "Como usuario quiero que en el módulo de administración del frontend pueda crear colecciones."
**Complejidad estimada:** MEDIA (2-3 días incluyendo pruebas Vitest)
**Convenciones obligatorias:** `AGENTS.md` - Vue 3 `<script setup>` sin TypeScript, alias `@` -> `src/`, Pinia, Axios con JWT auto-inyectado (`src/plugins/axios.js`), ESLint `plugin:vue/vue3-essential` + Prettier (skip-formatting).

> Supuestos aprobados por el usuario (2026-12-04): entidad `Collection` existente; listado + CRUD completo; item "Colecciones" en Administración con ruta `/catalog/collections`; permiso `mediumHigh` (solo navegación); campos y defaults según RF-03; unicidad del nombre corto; confirmaciones con `alertService`; ajuste backend mínimo (spec backend.05); estructura de código según sección 6.
> Delta v1.1 (2026-12-04): búsqueda de colecciones en el listado del Manager para validar su existencia/datos (RF-06, filtro en cliente).

---

## 1. Objetivo

Agregar al módulo **Administración** una vista "Colecciones" con patrón *Manager* (estructura y UX idénticos a `ColorManagerView`) que permita **listar, crear, editar y eliminar** colecciones de temporada (línea + año + trimestre) consumiendo la API `/collection/` ya existente.

## 2. Contexto y estado actual del código (verificado 2026-12-04)

| Archivo | Estado actual |
|---|---|
| `src/services/collectionService.js` | Solo lectura: `getCollections` (`GET /collection/?skip=0&limit=100`) y `getCollectionSummary` (`GET /query/collection_summary`) |
| `src/stores/collectionStore.js` | No existe |
| Vista de colecciones | No existe |
| `src/components/NavBar.vue` | Grupo `admin` ("Administración"): Cargas Masivas, Consultas, Eliminaciones, Catálogo de Colores, Catálogo de Tallas, Tipos de Precio - escala `mediumHigh` (Eliminaciones usa `high`) |
| `src/router/index.js` | Rutas hermanas `/catalog/colors`, `/catalog/sizes`, `/catalog/priceTypes`: import estático arriba + `meta: { requiresAuth: true }` y SIN `beforeEnter` de permisos (la visibilidad la resuelve el NavBar) |

**Patrón Manager de referencia:** `src/views/catalog/ColorManagerView.vue` + `src/stores/colorStore.js`.

- Crear: validación cliente -> confirmación `alertService.createElement('...')` -> POST -> toast de éxito -> limpiar formulario -> refetch.
- Editar: edición EN LÍNEA en la fila (borrador local), guardar SIN confirmación -> PUT -> toast -> refetch.
- Eliminar: confirmación `alertService.deleteElement(id, '...')` -> DELETE -> toast -> refetch.

**Entidad `collections` (ya existe en BD; NO se modifica):**

`id_collection` (PK) · `id_line` (FK a `lines`) · `collection_name` (max 30) · `short_collection_name` (max 10, ÚNICO) · `year` (>= 2018) · `quarter` (1-4). Relaciones `references` y `customer_trips` (impiden el borrado físico -> BE-2).

## 3. Alcance

| Dentro | Fuera |
|---|---|
| Vista Manager completa (listar/crear/editar/eliminar) | Cambios de modelo/esquemas/migraciones (no se requieren) |
| Store Pinia `collectionStore` | Gate de rol backend (control queda solo en navegación UI, igual que las rutas hermanas) |
| Extensión de `collectionService` (create/update/delete/full/lines) | Carga masiva de colecciones |
| Ruta `/catalog/collections` + item "Colecciones" en NavBar | Paginación o filtros avanzados por columna (el buscador simple quedó DENTRO desde v1.1) |
| Módulo de validación pura + pruebas Vitest | Flag `is_active` (la entidad no lo tiene) |

## 4. Requisitos funcionales

### RF-01 - Acceso y navegación

El NavBar muestra "Colecciones" en el grupo **Administración**, visible para escala `mediumHigh`+ (`userStore.hasPermission`). Ruta `/catalog/collections`, nombre `CollectionManager`, `meta: { requiresAuth: true }`, SIN `beforeEnter` (idéntico a las rutas hermanas de catálogo).

### RF-02 - Listado de colecciones

Al montar la vista se cargan EN PARALELO las colecciones (`GET /collection/full/?skip=0&limit=500`, incluye `line.line_name`) y las líneas (`GET /line/?skip=0&limit=500`). Tabla con columnas: **Nombre corto · Nombre · Línea · Año · Trimestre · Acciones**. Orden: el que devuelve el backend (nombre corto asc). Si falla una carga -> toast de error.

### RF-03 - Creación de colecciones (núcleo de la historia)

Formulario "Crear Colección" con 5 campos:

| Campo | Control | Validación cliente (antes del diálogo de confirmación) |
|---|---|---|
| Línea | `<select>` obligatorio; opciones `line_name` de `collectionStore.lines` | requerido (entero > 0) |
| Nombre | texto, `maxlength="30"` | requerido, trim, max 30 |
| Nombre corto | texto, `maxlength="10"` | requerido, trim, max 10, aviso si ya existe en el listado cargado |
| Año | `type="number"` `min="2018"` | requerido, entero >= 2018; defecto = año en curso |
| Trimestre | `<select>` 1-4 | requerido; defecto = trimestre en curso (`ceil((mes+1)/3)`) |

Flujo: validar -> confirmación `alertService.createElement('Colección')` -> `POST /collection/` -> toast de éxito -> limpiar formulario -> refetch de la tabla. Errores: `409` -> toast con el `detail` del backend; `422` -> "Datos inválidos: revise los campos"; otro -> error genérico.

### RF-04 - Edición en línea

Al pulsar "Editar", la fila pasa a modo edición con borradores (los 5 campos). "Guardar" valida (excluyendo la propia fila del chequeo de duplicado), hace `PUT /collection/{id}` y muestra toast; "Cancelar" restaura. `409` si el nuevo nombre corto pertenece a otra colección; `404` (eliminación concurrente) -> toast de error + refetch.

### RF-05 - Eliminación

Confirmación `alertService.deleteElement(id, 'Colección')` -> `DELETE /collection/{id}` -> toast de éxito + refetch. Si la colección tiene referencias o viajes de cliente asociados -> backend `409` -> advertencia "Colección en uso" (la fila permanece). `404` -> toast de error + refetch.

### RF-06 - Búsqueda de colecciones (v1.1)

Panel "Colecciones Existentes": input de búsqueda que filtra EN CLIENTE la tabla ya cargada (tope 500, L-02), para localizar y validar una colección antes de crear otra:

- Filtro libre, insensible a mayúsculas, con trim; coincide contra `short_collection_name`, `collection_name`, `line?.line_name`, `year` y `quarter` (números como texto).
- Filtrado vivo (computed), sin botón "Buscar" ni debounce (<= 500 filas). Vacío o solo espacios -> muestra todo.
- Contador tipo chip (patrón de Colores/Tallas): "M colecciones" sin búsqueda; "N de M colecciones" con búsqueda activa (N = filtradas, M = total).
- Botón "Limpiar" visible SOLO con búsqueda activa.
- Estados vacíos diferenciados: sin datos -> "No hay colecciones registradas"; sin coincidencias -> "No hay colecciones que coincidan con la búsqueda".
- La edición en línea funciona igual con filtro activo (`editingId` es independiente del filtrado).
- Sin llamadas API ni cambios de backend: RF-06 solo refina el listado de RF-02.

### Reglas de negocio (BR)

| ID | Regla | Autoridad |
|---|---|---|
| BR-01 | `short_collection_name` único en el sistema | Índice único BD + BE-1 (409) + aviso preventivo en UI (6.3) |
| BR-02 | `year >= 2018` | Pydantic `ge=2018` + validación cliente |
| BR-03 | `quarter` en {1,2,3,4} | Pydantic `ge=1 le=4` + select |
| BR-04 | `id_line` debe existir | FK BD; el select solo ofrece líneas válidas |
| BR-05 | Colección con referencias o viajes NO eliminable | BE-2 (409 "en uso") |
| BR-06 | `collection_name` max 30; `short` max 10; trim obligatorio | Pydantic + validación cliente |
| BR-07 | Visibilidad del menú: escala >= `mediumHigh` | NavBar (solo UI; ver L-01) |

## 5. Contrato de API consumido

| Método y ruta | Uso | Éxito | Errores a manejar |
|---|---|---|---|
| `GET /collection/full/?skip=0&limit=500` | Listado (incluye `line.line_name`) | 200 `List[CollectionFull]` | Red -> toast de error |
| `GET /line/?skip=0&limit=500` | Opciones del select Línea | 200 `List[Line]` | Red -> toast de error |
| `POST /collection/` | Crear | 200 `Collection` | 409 (BE-1a), 422, otro |
| `PUT /collection/{id_collection}` | Editar | 200 `Collection` | 404, 409 (BE-1b), 422, otro |
| `DELETE /collection/{id_collection}` | Eliminar | 200 `{"message": "Collection deleted successfully"}` | 404, 409 (BE-2), otro |

Nota A6: el `limit` por defecto de estos listados es 10 -> enviar SIEMPRE `skip=0&limit=500` (misma convención de `budgetRulesService.fetchLines`).

**Payload POST/PUT (`CollectionCreate`):**

```json
{
  "id_line": 3,
  "collection_name": "VERANO 2027",
  "short_collection_name": "V27-1",
  "year": 2027,
  "quarter": 1
}
```

**Formas de respuesta:**

- `Collection`: `{ id_collection, id_line, collection_name, short_collection_name, year, quarter }`
- `CollectionFull`: lo anterior + `line: { line_name }`
- `Line`: `{ id_line, line_name }`

**Mensajes `detail` del backend (mostrar tal cual):**

| Caso | Status | `detail` |
|---|---|---|
| Duplicado en POST | 409 | `Collection with reference '<short>' already registered` |
| Conflicto en PUT | 409 | `Collection with reference '<short>' does not allow transaction` |
| En uso en DELETE | 409 | `Collection with reference '<id>' can not be deleted` |
| No existe (GET/PUT/DELETE) | 404 | `Collection with reference '<id>' does not exist` |

## 6. Cambios requeridos

### 6.1 `src/services/collectionService.js` - MODIFICAR

Conservar `getCollections` y `getCollectionSummary`; agregar:

```javascript
getCollectionsFull: function () {
  return axiosInstance.get(`/collection/full/?skip=0&limit=500`)
},
getLines: function () {
  return axiosInstance.get('/line/?skip=0&limit=500')
},
createCollection: function (payload) {
  return axiosInstance.post('/collection/', payload)
},
updateCollection: function (idCollection, payload) {
  return axiosInstance.put(`/collection/${idCollection}`, payload)
},
deleteCollection: function (idCollection) {
  return axiosInstance.delete(`/collection/${idCollection}`)
}
```

(Adaptar el estilo al Prettier del proyecto: sin punto y coma si así lo exige `npm run lint`.)

### 6.2 `src/stores/collectionStore.js` - CREAR

Mismo estilo (options API de Pinia) que `colorStore.js`. Los errores NO se capturan aquí: se propagan a la vista (patrón `colorStore`).

```javascript
import { defineStore } from 'pinia'
import { collectionService } from '@/services/collectionService'

/**
 * Store de colecciones (spec: frontend.04_Spec_frontend_collections_admin.md).
 * Contrato CollectionFull: { id_collection, id_line, collection_name,
 * short_collection_name, year, quarter, line: { line_name } }.
 */
export const useCollectionStore = defineStore('collectionStore', {
  state: () => ({
    collections: [],
    lines: [],
    loading: false
  }),
  actions: {
    async fetchCollections() {
      this.loading = true
      try {
        const response = await collectionService.getCollectionsFull()
        this.collections = response.data
        return this.collections
      } finally {
        this.loading = false
      }
    },
    async fetchLines() {
      const response = await collectionService.getLines()
      this.lines = response.data
      return this.lines
    },
    async createCollection(payload) {
      const response = await collectionService.createCollection(payload)
      await this.fetchCollections()
      return response.data
    },
    async updateCollection(idCollection, payload) {
      const response = await collectionService.updateCollection(idCollection, payload)
      await this.fetchCollections()
      return response.data
    },
    async deleteCollection(idCollection) {
      const response = await collectionService.deleteCollection(idCollection)
      await this.fetchCollections()
      return response.data
    }
  }
})
```

Regla: cada mutación (create/update/delete) finaliza con `await this.fetchCollections()` (tabla siempre sincronizada).

### 6.3 `src/views/catalog/collectionValidation.js` - CREAR (módulo puro, testeable)

Tres exports puros, sin dependencias (patrón de `lineFormValidation`):

```javascript
/** Formulario vacío con defaults: año en curso y trimestre en curso. */
export function defaultCollectionForm() {
  const now = new Date()
  return {
    id_line: '',
    collection_name: '',
    short_collection_name: '',
    year: now.getFullYear(),
    quarter: Math.ceil((now.getMonth() + 1) / 3)
  }
}

/** Payload listo para POST/PUT: aplica trim a los textos y fuerza números. */
export function normalizeCollectionForm(form) {
  return {
    id_line: Number(form.id_line),
    collection_name: String(form.collection_name || '').trim(),
    short_collection_name: String(form.short_collection_name || '').trim(),
    year: Number(form.year),
    quarter: Number(form.quarter)
  }
}

/**
 * Valida el formulario. `existing` es la lista de colecciones cargadas
 * ({ id_collection, short_collection_name }) y `editingId` la fila en edición
 * (null en creación): una fila puede conservar su propio nombre corto.
 * Retorna objeto de errores; vacío ({}) = válido.
 */
export function validateCollectionForm(form, existing = [], editingId = null) {
  const errors = {}
  const name = String(form.collection_name || '').trim()
  const short = String(form.short_collection_name || '').trim()

  if (!form.id_line) errors.id_line = 'La línea es requerida'
  if (!name) errors.collection_name = 'El nombre es requerido'
  else if (name.length > 30) errors.collection_name = 'Máximo 30 caracteres'

  if (!short) errors.short_collection_name = 'El nombre corto es requerido'
  else if (short.length > 10) errors.short_collection_name = 'Máximo 10 caracteres'
  else if (
    existing.some(
      (c) => c.short_collection_name === short && c.id_collection !== editingId
    )
  )
    errors.short_collection_name = 'Ya existe una colección con ese nombre corto'

  const year = Number(form.year)
  if (!form.year) errors.year = 'El año es requerido'
  else if (!Number.isInteger(year) || year < 2018)
    errors.year = 'El año debe ser un entero mayor o igual a 2018'

  const quarter = Number(form.quarter)
  if (!form.quarter) errors.quarter = 'El trimestre es requerido'
  else if (![1, 2, 3, 4].includes(quarter)) errors.quarter = 'Trimestre inválido (1 a 4)'

  return errors
}
```

Además, agrega el filtro puro de búsqueda (RF-06, v1.1):

```javascript
/**
 * Filtro de búsqueda (RF-06): true si la colección coincide con el texto
 * libre (insensible a mayúsculas, con trim). Vacío/solo espacios -> true.
 * Tokens buscables: nombre corto, nombre, línea, año y trimestre.
 */
export function matchesCollectionSearch(collection, query) {
  const text = String(query || '').trim().toLowerCase()
  if (!text) return true
  const haystack = [
    collection.short_collection_name,
    collection.collection_name,
    collection.line?.line_name,
    String(collection.year ?? ''),
    String(collection.quarter ?? '')
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(text)
}
```

### 6.4 `src/views/catalog/CollectionManagerView.vue` - CREAR

`<script setup>` (sin TS) - lógica obligatoria:

- Imports: `ref, onMounted` de 'vue'; `useCollectionStore`; `alertService`; y desde `./collectionValidation.js` las tres funciones puras.
- Estado: `newCollection = ref(defaultCollectionForm())`; `errors = ref({})`; `editingId = ref(null)`; `editDraft = ref(defaultCollectionForm())`; `editErrors = ref({})`.
- Búsqueda (v1.1): `searchQuery = ref('')`; computed `filteredCollections` que aplica `matchesCollectionSearch(c, searchQuery.value)` sobre `store.collections`; `clearSearch()` limpia el query. Importar `computed` de 'vue' y `matchesCollectionSearch` desde `./collectionValidation.js`.
- `onMounted`: `Promise.allSettled([store.fetchCollections(), store.fetchLines()])`; si el primer resultado quedó `rejected` -> `alertService.generalError('Las colecciones no se pudieron cargar')`; si el segundo -> `('Las líneas no se pudieron cargar')`.

- `addCollection()`:
  1. `errors.value = validateCollectionForm(newCollection.value, store.collections, null)`
  2. Si hay errores -> `alertService.generalError(Object.values(errors.value)[0])` y return (SIN diálogo).
  3. `const confirmation = await alertService.createElement('Colección')`; si `confirmation.isConfirmed !== true` -> return.
  4. `await store.createCollection(normalizeCollectionForm(newCollection.value))`
  5. `alertService.generalSucces('Colección creada correctamente')`; `newCollection.value = defaultCollectionForm()`.
  6. `catch (error)`: `409` -> `generalError(error.response?.data?.detail || 'Ya existe una colección con ese nombre corto')`; `422` -> `generalError('Datos inválidos: revise los campos')`; otro -> `generalError('La colección no pudo crearse')`.

- `startEdit(collection)`: `editingId.value = collection.id_collection`; `editErrors.value = {}`; `editDraft.value = { id_line: collection.id_line, collection_name: collection.collection_name, short_collection_name: collection.short_collection_name, year: collection.year, quarter: collection.quarter }`.
- `cancelEdit()`: `editingId.value = null`; `editErrors.value = {}`.
- `saveEdit(collection)`:
  1. `editErrors.value = validateCollectionForm(editDraft.value, store.collections, collection.id_collection)`; si hay errores -> toast con el primero y return.
  2. `await store.updateCollection(collection.id_collection, normalizeCollectionForm(editDraft.value))` -> `editingId.value = null`; toast `'Colección actualizada correctamente'`.
  3. `catch`: `409` -> `generalError(detail || 'Ya existe una colección con ese nombre corto')`; `404` -> `generalError('La colección ya no existe')` + `await store.fetchCollections()`; otro -> `('La colección no pudo actualizarse')`.

- `removeCollection(collection)`:
  1. `const confirmation = await alertService.deleteElement(collection.id_collection, 'Colección')`; si no confirmado -> return.
  2. `await store.deleteCollection(collection.id_collection)` -> toast `'Colección eliminada correctamente'`.
  3. `catch`: `409` -> `generalWarning('Colección en uso', 'La colección está asociada a referencias o viajes de cliente y no puede eliminarse.')`; `404` -> `generalError('La colección ya no existe')` + refetch; otro -> `('La colección no pudo eliminarse')`.

Template (reutilizar clases/estilos scoped de `ColorManagerView.vue`: `.manager-page`, `.page-header`, `.page-title`, `.page-subtitle`, `.panel`, `.section-header`, `.section-accent`, `.section-title`, `.add-form`, tabla):

- Header: `h1` "Colecciones" + subtítulo: "El **nombre corto** es único en el sistema (máx. 10 caracteres); el nombre es informativo (máx. 30). Cada colección pertenece a una línea, un año y un trimestre."
- Panel "Crear Colección": `form.add-form` con `@submit.prevent="addCollection"`:
  - `<select v-model="newCollection.id_line">` + `<option value="">Seleccione una línea</option>` + `v-for` en `store.lines` (`:value="line.id_line"`, texto `line.line_name`)
  - `<input type="text" maxlength="30" v-model="newCollection.collection_name" placeholder="Nombre (máx. 30)">`
  - `<input type="text" maxlength="10" v-model="newCollection.short_collection_name" placeholder="Nombre corto (máx. 10)">`
  - `<input type="number" min="2018" v-model="newCollection.year">`
  - `<select v-model="newCollection.quarter">` con `<option v-for="q in [1,2,3,4]" :key="q" :value="q">Trimestre {{ q }}</option>`
  - `<button type="submit">Crear</button>` (deshabilitado si `store.loading`)
- Panel "Colecciones Existentes": fila de búsqueda (input `v-model="searchQuery"` placeholder "Buscar por nombre corto, nombre, línea, año o trimestre..." + botón "Limpiar" `v-if="searchQuery.trim()"` `@click="clearSearch"`), chip de contador según búsqueda, y tabla con cabeceras **Nombre corto · Nombre · Línea · Año · Trimestre · Acciones** que itera `filteredCollections`:
  - Fila normal: `{{ collection.short_collection_name }}`, `{{ collection.collection_name }}`, `{{ collection.line?.line_name }}`, `{{ collection.year }}`, `{{ collection.quarter }}`, botones "Editar" (`@click="startEdit(collection)"`) y "Eliminar" (`@click="removeCollection(collection)"`).
  - Fila en edición (`v-if="editingId === collection.id_collection"`): los mismos 5 campos inline con `v-model="editDraft..."` (select Línea con `store.lines`, select Trimestre, inputs con maxlength) y botones "Guardar" (`@click="saveEdit(collection)"`) / "Cancelar" (`@click="cancelEdit"`).
  - Estado vacío: `store.collections.length === 0` -> "No hay colecciones registradas"; con búsqueda activa y `filteredCollections.length === 0` -> "No hay colecciones que coincidan con la búsqueda".
- `store.loading` -> indicador o deshabilitar botones (recomendado).
- Contador tipo chip (patrón de Colores/Tallas): "M colecciones" sin búsqueda; "N de M colecciones" con búsqueda activa (N = filtradas, M = total).

### 6.5 `src/router/index.js` - MODIFICAR

Import junto a los demás views (después de `PriceTypeManagerView`):

```javascript
import CollectionManagerView from '@/views/catalog/CollectionManagerView.vue'
```

Ruta junto a las hermanas de catálogo (después de `/catalog/priceTypes`):

```javascript
{
  // Colecciones de temporada por línea (FE-COLLECTIONS-ADMIN).
  path: '/catalog/collections',
  name: 'CollectionManager',
  component: CollectionManagerView,
  meta: { requiresAuth: true }
},
```

### 6.6 `src/components/NavBar.vue` - MODIFICAR

En el array `items` del grupo `admin` ("Administración"), al final (después de "Tipos de Precio"):

```javascript
{
  // Colecciones de temporada por línea (FE-COLLECTIONS-ADMIN §RF-01).
  label: 'Colecciones',
  to: '/catalog/collections',
  permission: 'mediumHigh'
}
```

## 7. Requisitos no funcionales

| ID | Requisito |
|---|---|
| NFR-01 | Rendimiento: carga inicial < 1 s con ~100 colecciones (dos GET en paralelo; `limit=500` explícito A6) |
| NFR-02 | Seguridad: JWT auto-inyectado por `plugins/axios.js`; control de acceso solo de navegación (L-01) |
| NFR-03 | UX: español, consistente con vistas hermanas; tema oscuro y menú móvil funcionales |
| NFR-04 | Compatibilidad: sin cambios en dev (:5173 -> :8003) ni prod (nginx :80) |
| NFR-05 | Mantenibilidad: sin TypeScript, `<script setup>`, alias `@`, cero dependencias nuevas |

## 8. Criterios de aceptación

| ID | Criterio (Given/When/Then) |
|---|---|
| AC-01 | Given usuario con escala >= `mediumHigh` -> ve el item "Colecciones" en Administración y la ruta carga la vista; con escala menor el item está oculto. |
| AC-02 | Given la vista montada -> la tabla muestra todas las colecciones con línea, año y trimestre; si falla un GET -> toast de error. |
| AC-03 | Given formulario completo y válido -> al confirmar se crea la colección: toast de éxito, formulario limpio y nueva fila visible. |
| AC-04 | Given nombre corto ya existente -> backend 409 -> toast con el `detail`; no se crea la fila. |
| AC-05 | Given campo vacío o fuera de límite (nombre > 30, corto > 10, año < 2018, trimestre inválido) -> se bloquea el envío con mensaje ANTES del diálogo. |
| AC-06 | Given edición guardada con datos válidos -> PUT exitoso y fila actualizada; si el nombre corto choca con otra colección -> 409 y la fila conserva los valores previos. |
| AC-07 | Given eliminación confirmada -> la fila desaparece con toast de éxito; si la colección está en uso -> advertencia "Colección en uso" y la fila permanece. |
| AC-08 | Given 404 en PUT/DELETE (eliminación concurrente) -> toast de error y refresco del listado. |
| AC-09 | Given tema oscuro o vista móvil -> la página es usable y consistente con Colores/Tallas. |
| AC-11 | Given búsqueda con texto que coincide ("V27", "verano", "2027") -> la tabla muestra solo coincidencias y el chip refleja "N de M"; texto sin coincidencias -> estado vacío específico; "Limpiar" -> tabla completa; edición en línea con filtro activo -> guardar/cancelar funcionan igual. |
| AC-10 | `npm run lint` y `npm test` pasan; verificación manual de AC-01..AC-09 + AC-11 contra el backend con backend.05 aplicado. |

## 9. Estrategia de pruebas (Vitest)

**Obligatorio - `tests/collectionManager.test.js`** (importa el módulo puro de 6.3):

1. Happy path -> `{}` (sin errores).
2. Cada campo requerido (5 casos: sin línea, sin nombre, sin corto, sin año, sin trimestre).
3. Longitudes: nombre 31 -> error; corto 11 -> error; límites exactos 30/10 -> sin error.
4. Año: 2017 -> error; 2018 -> sin error (borde); 2018.5 (no entero) -> error.
5. Trimestre: 0 y 5 -> error; 1..4 -> sin error.
6. Trim: `'  V27  '` -> `normalizeCollectionForm` devuelve `V27` y valida sin error.
7. Duplicado local: `existing = [{ id_collection: 9, short_collection_name: 'V27' }]`, form corto `V27` -> error; con `editingId = 9` -> SIN error (exclusión de la propia fila).
8. `defaultCollectionForm()` -> `year` = año en curso y `quarter` en 1..4.

**Recomendado - store:** mock de `collectionService` (patrón `tests/budgetPlanningStores.test.js`): fetch llena `collections`; create -> POST + refetch; rechazo (409) se propaga.

9. `matchesCollectionSearch`: query vacío, null o solo espacios -> `true`.
10. Coincidencias insensibles a mayúsculas: "v27" contra short "V27-1" -> `true`; "verano" contra nombre "VERANO 2027" o línea "Línea Verano" -> `true`; "2027" contra `year: 2027` -> `true`; "4" contra `quarter: 4` -> `true`.
11. Sin coincidencias: "XYZ" -> `false`; colección con `line` indefinido no lanza error y solo coincide por sus propios campos.

**Manual (checklist):** AC-01..AC-09 y AC-11 en entorno dev.

## 10. Limitaciones conocidas (aceptadas por el usuario)

- L-01: `/collection/` no exige autenticación ni rol (diferencia con `/color/`). Control solo UI. Recomendación futura: alinear con colores (`get_current_user`).
- L-02: listado tope 500 filas; el buscador (RF-06, v1.1) facilita localizar dentro del tope; si crece, agregar paginación backend.
- L-03: `POST /collection/` responde 200 (no 201); se conserva para no romper clientes existentes (bulk de colaboradores).
- L-04: sin validación backend de `id_line` inexistente; el select lo previene en la UI.
- L-05: sin `is_active` en la entidad; "retirar" una colección en uso no es posible (solo se impide su eliminación).

## 11. Trazabilidad

| Historia | RF | Archivos (sección 6) | AC |
|---|---|---|---|
| Crear colecciones | RF-01, RF-02, RF-03 | 6.1, 6.2, 6.3, 6.4, 6.5, 6.6 | AC-01..AC-05 |
| Editar | RF-04 | 6.2, 6.3, 6.4 | AC-06, AC-08 |
| Eliminar | RF-05 | 6.2, 6.4 | AC-07, AC-08 |
| Búsqueda/validación (v1.1) | RF-06 | 6.3, 6.4 | AC-11 |
| Calidad | NFR-01..05 | tests (sección 9) | AC-09, AC-10 |