<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useCollectionStore } from '@/stores/collectionStore'
import { usePriceStore } from '@/stores/priceStore'
import { usePriceTypeStore } from '@/stores/priceTypeStore'
import { alertService } from '@/services/alertService'
import { formatPrice } from '@/utils/referencePricing.js'
import {
  filterCollectionsByLine,
  seasonOptionLabel,
  buildPriceListParams
} from './linePriceListOptions.js'

/** Tope de filas por página (BR-LP-06: nunca confiar en defaults de listado). */
const PAGE_LIMIT = 500

const collectionStore = useCollectionStore()
const priceStore = usePriceStore()
const priceTypeStore = usePriceTypeStore()

const selectedLine = ref('')
const selectedCollection = ref('')
const selectedPriceType = ref('')
const skip = ref(0)

/** Temporadas de la línea seleccionada (RF-03; el select previene BR-LP-01). */
const lineCollections = computed(() =>
  filterCollectionsByLine(collectionStore.collections, selectedLine.value)
)

/** Última respuesta LinePriceList (contrato backend.06 sección 4.2). */
const results = computed(() => priceStore.linePriceList)
const hasResults = computed(
  () => results.value && results.value.prices && results.value.prices.length > 0
)

/** Rango visible "Mostrando X-Y de Z" (RF-04, solo con resultados). */
const fromItem = computed(() => (hasResults.value ? skip.value + 1 : 0))
const toItem = computed(() =>
  hasResults.value ? Math.min(skip.value + PAGE_LIMIT, results.value.total) : 0
)

/**
 * Consulta automática contra GET /price/line/{id_line} (RF-03, sin botón
 * "Buscar"). `resetSkip` en false mantiene la página (paginación, RF-04).
 */
const runQuery = async (resetSkip = true) => {
  if (!selectedLine.value || !selectedCollection.value) return
  if (resetSkip) skip.value = 0
  const params = buildPriceListParams({
    idCollection: selectedCollection.value,
    idPriceType: selectedPriceType.value,
    skip: skip.value,
    limit: PAGE_LIMIT
  })
  try {
    await priceStore.fetchLinePriceList(Number(selectedLine.value), params)
  } catch (error) {
    if (error.response?.status === 400 || error.response?.status === 404) {
      alertService.generalError(error.response?.data?.detail || 'La consulta no pudo completarse')
    } else {
      alertService.generalError('La lista de precios no pudo cargarse')
    }
  }
}

/** Cambiar de línea limpia temporada, tipo y resultados (RF-03). */
watch(selectedLine, () => {
  selectedCollection.value = ''
  selectedPriceType.value = ''
  priceStore.linePriceList = null
})

/** Temporada seleccionada -> consulta automática (RF-03). */
watch(selectedCollection, (value) => {
  if (value) runQuery(true)
})

/** Filtro opcional de tipo -> re-consulta conservando la temporada (RF-03). */
watch(selectedPriceType, () => {
  if (selectedCollection.value) runQuery(true)
})

/** "Limpiar": selectores a vacío y resultados fuera (RF-03). */
const clearAll = () => {
  selectedLine.value = ''
  selectedCollection.value = ''
  selectedPriceType.value = ''
  skip.value = 0
  priceStore.linePriceList = null
}

/** Paginación simple en pasos de PAGE_LIMIT sin perder filtros (RF-04). */
const changePage = (delta) => {
  skip.value += delta * PAGE_LIMIT
  runQuery(false)
}

/** Catálogos en paralelo con toast por carga fallida (RF-02). */
onMounted(async () => {
  const [linesResult, collectionsResult, priceTypesResult] = await Promise.allSettled([
    collectionStore.fetchLines(),
    collectionStore.fetchCollections(),
    priceTypeStore.fetchPriceTypes()
  ])
  if (linesResult.status === 'rejected') {
    alertService.generalError('Las líneas no se pudieron cargar')
  }
  if (collectionsResult.status === 'rejected') {
    alertService.generalError('Las colecciones no se pudieron cargar')
  }
  if (priceTypesResult.status === 'rejected') {
    alertService.generalError('Los tipos de precio no se pudieron cargar')
  }
})
</script>

<template>
  <div class="manager-page">
    <header class="page-header">
      <h1 class="page-title">Lista de Precios</h1>
      <p class="page-subtitle">
        Consulta de todos los precios de una temporada (colección) de una línea: incluye precios
        generales (talla GENERAL) y por talla, de todos los tipos de precio activos.
      </p>
    </header>

    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Filtros</h2>
      </div>
      <div class="form-row">
        <div class="form-field">
          <label class="field-label" for="price-list-line">Línea</label>
          <select
            id="price-list-line"
            v-model="selectedLine"
            class="control-input"
            :disabled="priceStore.loading"
          >
            <option value="">Seleccione una línea</option>
            <option v-for="line in collectionStore.lines" :key="line.id_line" :value="line.id_line">
              {{ line.line_name }}
            </option>
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="price-list-season">Temporada</label>
          <select
            id="price-list-season"
            v-model="selectedCollection"
            class="control-input"
            :disabled="!selectedLine || priceStore.loading"
          >
            <option value="" disabled>Seleccione una temporada</option>
            <option
              v-for="collection in lineCollections"
              :key="collection.id_collection"
              :value="collection.id_collection"
            >
              {{ seasonOptionLabel(collection) }}
            </option>
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="price-list-type">Tipo de precio</label>
          <select
            id="price-list-type"
            v-model="selectedPriceType"
            class="control-input"
            :disabled="priceStore.loading"
          >
            <option value="">Todos los tipos activos</option>
            <option
              v-for="type in priceTypeStore.activePriceTypes"
              :key="type.id_price_type"
              :value="type.id_price_type"
            >
              {{ type.type_name }}
            </option>
          </select>
        </div>
        <div class="form-field form-submit">
          <button class="btn btn-outline" :disabled="priceStore.loading" @click="clearAll">
            Limpiar
          </button>
        </div>
      </div>
    </section>

    <p v-if="priceStore.loading" class="loading-hint">Cargando la lista de precios...</p>

    <section v-if="results" class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">{{ results.line_name }}</h2>
        <span class="season-info">
          {{ results.short_collection_name }} - {{ results.year }}-T{{ results.quarter }}
        </span>
        <span class="panel-count">{{ results.total }} precios</span>
      </div>

      <div v-if="hasResults" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Referencia</th>
              <th>Marca</th>
              <th>Talla</th>
              <th>Tipo de precio</th>
              <th>Valor</th>
              <th>Moneda</th>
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
      </div>
      <p v-else-if="results && !hasResults" class="empty-state">
        La temporada seleccionada no tiene precios definidos.
      </p>

      <div v-if="hasResults && results.total > PAGE_LIMIT" class="pagination-bar">
        <button
          class="btn btn-sm btn-secondary"
          :disabled="skip === 0 || priceStore.loading"
          @click="changePage(-1)"
        >
          Anterior
        </button>
        <span class="pagination-info">
          Mostrando {{ fromItem }}-{{ toItem }} de {{ results.total }} precios
        </span>
        <button
          class="btn btn-sm btn-secondary"
          :disabled="toItem >= results.total || priceStore.loading"
          @click="changePage(1)"
        >
          Siguiente
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.manager-page {
  max-width: 960px;
  margin: 0 auto;
  padding: 32px 24px;
}

.page-header {
  margin-bottom: 32px;
}

.page-title {
  font-size: 28px;
  font-weight: 600;
  color: var(--color-text-primary, #070707);
  margin: 0 0 8px 0;
  letter-spacing: -0.02em;
}

.page-subtitle {
  font-size: 14px;
  color: var(--color-text-secondary, #616161);
  margin: 0;
}

.panel {
  background: var(--color-surface-card, #ffffff);
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-radius: 12px;
  padding: 24px;
  margin-bottom: 24px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
}

.panel-count {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-secondary, #616161);
  background: var(--color-surface, #f9f9f9);
  padding: 4px 12px;
  border-radius: 16px;
}

.season-info {
  font-size: 14px;
  color: var(--color-text-secondary, #616161);
}

.form-row {
  display: flex;
  align-items: flex-end;
  gap: 16px;
  flex-wrap: wrap;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 200px;
  min-width: 0;
}

.form-submit {
  flex: 0 0 auto;
}

.field-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-secondary, #616161);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  min-width: 0;
}

/* Control normalizado: box-sizing + margin 0 para que width: 100% no rebase
   el contenedor flex (el input global es content-box con margin 5px). */
.control-input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  max-width: none;
  margin: 0;
  padding: 10px 14px;
  font-size: 14px;
  border: 1px solid var(--color-border-strong, rgba(97, 97, 97, 0.25));
  border-radius: 6px;
  background: var(--color-surface-card, #ffffff);
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.control-input:focus {
  outline: none;
  border-color: var(--color-brand, #03658c);
  box-shadow: 0 0 0 3px rgba(3, 101, 140, 0.12);
}

/* Tablas anchas: scroll horizontal contenido, nunca desborda el panel. */
.table-wrap {
  overflow-x: auto;
  width: 100%;
}

.loading-hint {
  text-align: center;
  margin: 0 0 8px;
  color: var(--color-text-secondary, #616161);
  font-size: 14px;
}

.pagination-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 16px;
}

.pagination-info {
  font-size: 13px;
  color: var(--color-text-secondary, #616161);
}

.empty-state {
  text-align: center;
  padding: 32px 16px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
  font-size: 14px;
}

@media (max-width: 768px) {
  .manager-page {
    padding: 20px 16px;
  }
}
</style>
