<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useReferenceStore } from '@/stores/referenceStore'
import { brandService } from '@/services/brandService'
import { collectionService } from '@/services/collectionService'
import { alertService } from '@/services/alertService'
import { formatters } from '@/plugins/formatters'
import {
  REFERENCE_SEARCH_DEBOUNCE_MS,
  REFERENCE_GENDER_OPTIONS,
  nextSortState,
  sortAriaValue,
  sortIndicator,
  hasActiveReferenceFilters
} from '@/utils/referenceListControls'

const router = useRouter()
const referenceStore = useReferenceStore()

const brands = ref([])
const collections = ref([])
const search = ref('')
const catalogSearch = ref('')
const idBrand = ref(null)
const idCollection = ref(null)
const gender = ref(null)
const sortBy = ref(null)
const sortOrder = ref('asc')
const skip = ref(0)
const limit = ref(50)
const hasMore = ref(false)
const loadingData = ref(false)

// Guard de carrera de la vista (BR-6): la respuesta de una petición que ya
// no es la última se descarta (no actualiza hasMore ni loadingData).
let requestSeq = 0
let searchDebounce = null
// Última combinación de controles ya aplicada en una carga: evita recargas
// duplicadas cuando clearFilters() vacía valores que los watchers vigilan.
let lastLoadedControls = null

const controlsKey = () =>
  [
    search.value.trim(),
    catalogSearch.value.trim(),
    idBrand.value,
    idCollection.value,
    gender.value,
    sortBy.value,
    sortOrder.value
  ].join('|')

const hasActiveFilters = computed(() =>
  hasActiveReferenceFilters({
    search: search.value,
    catalogSearch: catalogSearch.value,
    idBrand: idBrand.value,
    idCollection: idCollection.value,
    gender: gender.value,
    sortBy: sortBy.value
  })
)

const emptyMessage = computed(() => {
  if (loadingData.value) return 'Cargando referencias...'
  return hasActiveFilters.value
    ? 'Sin resultados para los filtros aplicados.'
    : 'No hay referencias para mostrar.'
})

const brandName = (brandId) => {
  const brand = brands.value.find((b) => b.id_brand === brandId)
  return brand ? brand.brand_name : `Marca ${brandId}`
}

const collectionName = (collectionId) => {
  if (!collectionId) return '—'
  const collection = collections.value.find((c) => c.id_collection === collectionId)
  return collection ? collection.short_collection_name : `Colección ${collectionId}`
}

const countColors = (reference) => (reference.colors || []).length
const countSizes = (reference) => (reference.sizes || []).length

const loadReferences = async () => {
  lastLoadedControls = controlsKey()
  const seq = ++requestSeq
  loadingData.value = true
  try {
    const references = await referenceStore.fetchReferences({
      skip: skip.value,
      limit: limit.value,
      search: search.value,
      catalogSearch: catalogSearch.value,
      idBrand: idBrand.value,
      idCollection: idCollection.value,
      gender: gender.value,
      sortBy: sortBy.value,
      sortOrder: sortOrder.value
    })
    if (seq !== requestSeq) return
    hasMore.value = (references || []).length === limit.value
  } catch {
    if (seq === requestSeq) {
      alertService.generalError('Las referencias no se pudieron cargar')
    }
  } finally {
    if (seq === requestSeq) {
      loadingData.value = false
    }
  }
}

const reloadFromFirstPage = () => {
  if (lastLoadedControls === controlsKey()) return
  skip.value = 0
  loadReferences()
}

const loadCatalogs = async () => {
  try {
    const [brandsResponse, collectionsResponse] = await Promise.all([
      brandService.getBrands(),
      collectionService.getCollections()
    ])
    brands.value = brandsResponse.data
    collections.value = collectionsResponse.data
  } catch {
    alertService.generalError('Las marcas y colecciones no se pudieron cargar')
  }
}

// Búsqueda por código/descripción y por marca/línea/género: debounce de 400 ms
// (RF-1/RF-2, BR-6); cada cambio reinicia a la página 1 (RF-5).
watch([search, catalogSearch], () => {
  clearTimeout(searchDebounce)
  searchDebounce = setTimeout(() => {
    searchDebounce = null
    reloadFromFirstPage()
  }, REFERENCE_SEARCH_DEBOUNCE_MS)
})

// Selects de marca/colección/género: recarga inmediata (RF-3, RF-5).
watch([idBrand, idCollection, gender], () => {
  reloadFromFirstPage()
})

const onSort = (column) => {
  const next = nextSortState(sortBy.value, sortOrder.value, column)
  sortBy.value = next.sortBy
  sortOrder.value = next.sortOrder
  skip.value = 0
  loadReferences()
}

const clearFilters = () => {
  search.value = ''
  catalogSearch.value = ''
  idBrand.value = null
  idCollection.value = null
  gender.value = null
  sortBy.value = null
  sortOrder.value = 'asc'
  clearTimeout(searchDebounce)
  searchDebounce = null
  skip.value = 0
  loadReferences()
}

const prevPage = () => {
  skip.value = Math.max(0, skip.value - limit.value)
  loadReferences()
}

const nextPage = () => {
  skip.value = skip.value + limit.value
  loadReferences()
}

const goToCreate = () => {
  router.push('/referenceForm')
}

const goToBulkUpload = () => {
  router.push('/bulkUpload/references')
}

const goToDetail = (idReference) => {
  router.push(`/reference/${idReference}`)
}

const goToEdit = (idReference) => {
  router.push(`/referenceForm/${idReference}`)
}

onBeforeUnmount(() => {
  clearTimeout(searchDebounce)
  searchDebounce = null
})

onMounted(() => {
  loadReferences()
  loadCatalogs()
})
</script>

<template>
  <div class="list-page">
    <div class="page-header">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Referencias</h2>
      </div>
      <div class="actions-bar">
        <button class="btn btn-secondary" @click="goToBulkUpload">Carga masiva</button>
        <button class="btn btn-primary" @click="goToCreate">Nueva referencia</button>
      </div>
    </div>

    <div class="filters-bar">
      <input
        v-model="search"
        class="search-input"
        type="text"
        placeholder="Buscar por código o descripción..."
      />
      <input
        v-model="catalogSearch"
        class="search-input"
        type="text"
        placeholder="Buscar por marca, línea o género..."
      />
      <select v-model="idBrand" class="filter-select">
        <option :value="null">Todas</option>
        <option v-for="brand in brands" :key="brand.id_brand" :value="brand.id_brand">
          {{ brand.brand_name }}
        </option>
      </select>
      <select v-model="idCollection" class="filter-select">
        <option :value="null">Todas</option>
        <option
          v-for="collection in collections"
          :key="collection.id_collection"
          :value="collection.id_collection"
        >
          {{ collection.short_collection_name }}
        </option>
      </select>
      <select v-model="gender" class="filter-select">
        <option :value="null">Todos</option>
        <option
          v-for="option in REFERENCE_GENDER_OPTIONS"
          :key="option.value"
          :value="option.value"
        >
          {{ option.label }}
        </option>
      </select>
      <button
        v-if="hasActiveFilters"
        class="btn btn-sm btn-secondary clear-filters-btn"
        @click="clearFilters"
      >
        Limpiar filtros
      </button>
    </div>

    <div v-if="referenceStore.references.length > 0" class="table-wrap">
      <table>
        <thead>
          <tr>
            <th
              class="th-sortable th-sort-reference"
              :class="{ 'th-sorted': sortBy === 'reference' }"
              :aria-sort="sortAriaValue(sortBy, sortOrder, 'reference')"
              @click="onSort('reference')"
            >
              Referencia
              <span v-if="sortBy === 'reference'" class="sort-arrow">
                {{ sortIndicator(sortBy, sortOrder, 'reference') }}
              </span>
            </th>
            <th
              class="th-sortable th-sort-brand"
              :class="{ 'th-sorted': sortBy === 'brand' }"
              :aria-sort="sortAriaValue(sortBy, sortOrder, 'brand')"
              @click="onSort('brand')"
            >
              Marca
              <span v-if="sortBy === 'brand'" class="sort-arrow">
                {{ sortIndicator(sortBy, sortOrder, 'brand') }}
              </span>
            </th>
            <th
              class="th-sortable th-sort-gender"
              :class="{ 'th-sorted': sortBy === 'gender' }"
              :aria-sort="sortAriaValue(sortBy, sortOrder, 'gender')"
              @click="onSort('gender')"
            >
              Género
              <span v-if="sortBy === 'gender'" class="sort-arrow">
                {{ sortIndicator(sortBy, sortOrder, 'gender') }}
              </span>
            </th>
            <th
              class="th-sortable th-sort-collection"
              :class="{ 'th-sorted': sortBy === 'collection' }"
              :aria-sort="sortAriaValue(sortBy, sortOrder, 'collection')"
              @click="onSort('collection')"
            >
              Colección
              <span v-if="sortBy === 'collection'" class="sort-arrow">
                {{ sortIndicator(sortBy, sortOrder, 'collection') }}
              </span>
            </th>
            <th># Colores</th>
            <th># Tallas</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="reference in referenceStore.references" :key="reference.id_reference">
            <td>{{ reference.reference }}</td>
            <td>{{ brandName(reference.id_brand) }}</td>
            <td>{{ formatters.formatterGender(reference.gender) }}</td>
            <td>{{ collectionName(reference.id_collection) }}</td>
            <td>{{ countColors(reference) }}</td>
            <td>{{ countSizes(reference) }}</td>
            <td class="actions-cell">
              <button class="btn btn-sm btn-secondary" @click="goToDetail(reference.id_reference)">
                Ver
              </button>
              <button class="btn btn-sm btn-secondary" @click="goToEdit(reference.id_reference)">
                Editar
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="empty-state">{{ emptyMessage }}</p>

    <div class="pagination-bar">
      <button class="btn btn-sm btn-secondary" :disabled="skip === 0" @click="prevPage">
        Anterior
      </button>
      <span class="pagination-info">Página {{ skip / limit + 1 }}</span>
      <button class="btn btn-sm btn-secondary" :disabled="!hasMore" @click="nextPage">
        Siguiente
      </button>
    </div>
  </div>
</template>

<style scoped>
.list-page {
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
  padding: 24px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 24px;
}

.actions-bar {
  padding: 0;
}

/* Fila de filtros (RF-1/RF-2/RF-3): 2 buscadores + 3 selects + limpiar,
   con flex-wrap para que en móvil caigan a la siguiente línea. */
.filters-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

/* Búsqueda normalizada: sin el margin global del input ni el rebote del
   content-box, para que no invada el título ni los botones vecinos. */
.search-input {
  box-sizing: border-box;
  flex: 1 1 240px;
  max-width: 360px;
  min-width: 0;
  margin: 0;
}

/* Selects de filtro: mismo ajuste que los buscadores (sin margin global). */
.filter-select {
  box-sizing: border-box;
  flex: 0 1 160px;
  min-width: 140px;
  margin: 0;
}

.clear-filters-btn {
  margin: 0;
}

/* Encabezados ordenables (RF-4): clicables solo en Referencia, Marca, Género
   y Colección; cursor pointer y flecha ▲/▼ en la columna activa. */
.th-sortable {
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}

.th-sorted {
  font-weight: 600;
}

.sort-arrow {
  margin-left: 4px;
  font-size: 11px;
}

/* Tabla de 7 columnas: scroll horizontal contenido, nunca desborda la página. */
.table-wrap {
  overflow-x: auto;
  width: 100%;
}

.actions-cell {
  white-space: nowrap;
}

.pagination-bar {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
  padding: 16px 0;
}

.pagination-info {
  font-size: 14px;
  color: var(--color-text-secondary, #616161);
}

.empty-state {
  text-align: center;
  padding: 32px 16px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
  font-size: 14px;
}

@media (max-width: 768px) {
  .list-page {
    padding: 20px;
  }

  .page-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }

  .search-input {
    flex-basis: 100%;
  }
}
</style>
