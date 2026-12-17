<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useStockStore } from '@/stores/stockStore'
import { useWarehouseStore } from '@/stores/warehouseStore'
import { brandService } from '@/services/brandService'
import { collectionService } from '@/services/collectionService'
import { alertService } from '@/services/alertService'
import StockKardexDrawer from '@/components/stock/StockKardexDrawer.vue'
import StockMovementModal from '@/components/stock/StockMovementModal.vue'
import {
  REFERENCE_GENDER_OPTIONS,
  REFERENCE_SEARCH_DEBOUNCE_MS
} from '@/utils/referenceListControls'

/**
 * Inventario global por combo (spec frontend §5 · funcional RF-03):
 * filtros servidor (búsqueda, marca, temporada, bodega, género y "solo
 * disponibles negativos"), tarjetas de totales (GET /stock/summary),
 * tabla por combo con E/R/D — disponible < 0 en rojo (BR-09) — y acciones
 * "Kardex" (drawer) y "Movimiento" (modal, validación cliente BR-05/06/07).
 */
const stockStore = useStockStore()
const warehouseStore = useWarehouseStore()

const TABLE_PAGE_SIZE = 50

const brands = ref([])
const collections = ref([])
const lastRowsCount = ref(0)

const filters = ref({
  search: '',
  idBrand: null,
  idCollection: null,
  idWarehouse: null,
  gender: null,
  onlyNegative: false
})

const rows = computed(() => stockStore.rows)
const summary = computed(() => stockStore.summary)
const loading = computed(() => stockStore.loadingStock || stockStore.loadingSummary)
const activeWarehouses = computed(() => warehouseStore.warehouses.filter((w) => w.is_active))
const hasMoreRows = computed(() => lastRowsCount.value === TABLE_PAGE_SIZE)
const hasActiveFilters = computed(
  () =>
    filters.value.search.trim() !== '' ||
    filters.value.idBrand !== null ||
    filters.value.idCollection !== null ||
    filters.value.idWarehouse !== null ||
    filters.value.gender !== null ||
    filters.value.onlyNegative
)

let searchDebounce = null

const brandName = (idBrand) => {
  const brand = brands.value.find((item) => item.id_brand === idBrand)
  return brand ? brand.brand_name : `Marca ${idBrand}`
}

const applyFilters = async ({ append = false } = {}) => {
  const params = {
    search: filters.value.search,
    idBrand: filters.value.idBrand,
    idCollection: filters.value.idCollection,
    idWarehouse: filters.value.idWarehouse,
    gender: filters.value.gender,
    onlyNegative: filters.value.onlyNegative
  }
  try {
    const [page] = await Promise.all([
      stockStore.fetchStock({ ...params, limit: TABLE_PAGE_SIZE, append }),
      stockStore.fetchSummary(params)
    ])
    lastRowsCount.value = page.length
  } catch {
    alertService.generalError('El stock no se pudo cargar')
  }
}

// Búsqueda de texto con debounce (patrón del módulo de referencias, BR-6).
watch(
  () => filters.value.search,
  () => {
    clearTimeout(searchDebounce)
    searchDebounce = setTimeout(() => {
      searchDebounce = null
      applyFilters()
    }, REFERENCE_SEARCH_DEBOUNCE_MS)
  }
)

// Los selects y el checkbox aplican de inmediato.
watch(
  () => [
    filters.value.idBrand,
    filters.value.idCollection,
    filters.value.idWarehouse,
    filters.value.gender,
    filters.value.onlyNegative
  ],
  () => {
    applyFilters()
  }
)

const clearFilters = () => {
  filters.value = {
    search: '',
    idBrand: null,
    idCollection: null,
    idWarehouse: null,
    gender: null,
    onlyNegative: false
  }
  // El watcher de búsqueda dispara la recarga (término vacío).
}

/** Combo prefiltrado para drawer/modal a partir de una fila de inventario. */
const comboFromRow = (row) => ({
  id_warehouse: row.id_warehouse,
  warehouse_name: row.warehouse_name,
  id_reference: row.id_reference,
  reference: row.reference,
  id_color: row.id_color,
  color_code: row.color_code,
  color_name: row.color_name,
  id_size: row.id_size,
  size_name: row.size_name
})

const drawerOpen = ref(false)
const drawerCombo = ref(null)
const drawerReloadToken = ref(0)

const openKardex = (row) => {
  drawerCombo.value = comboFromRow(row)
  drawerOpen.value = true
}

const movementModalOpen = ref(false)
const movementPrefill = ref({})

/** Sin fila → modal vacío (búsqueda libre de referencia). */
const openMovementModal = (row = null) => {
  movementPrefill.value = row ? comboFromRow(row) : {}
  movementModalOpen.value = true
}

// "Registrar movimiento" desde el drawer → modal prellenado con el combo.
const onDrawerRegister = (combo) => {
  movementPrefill.value = combo
  movementModalOpen.value = true
}

const onMovementSaved = async () => {
  await applyFilters()
  if (drawerOpen.value) drawerReloadToken.value++
}

onMounted(() => {
  applyFilters()
  warehouseStore.fetchWarehouses().catch(() => {
    alertService.generalError('Las bodegas no se pudieron cargar')
  })
  Promise.all([brandService.getBrands(), collectionService.getCollections()])
    .then(([brandsResponse, collectionsResponse]) => {
      brands.value = brandsResponse.data
      collections.value = collectionsResponse.data
    })
    .catch(() => {
      alertService.generalError('Las marcas y colecciones no se pudieron cargar')
    })
})

onBeforeUnmount(() => {
  clearTimeout(searchDebounce)
  searchDebounce = null
})
</script>

<template>
  <div class="stock-page">
    <header class="page-header">
      <h1 class="page-title">Stock de Prendas</h1>
      <p class="page-subtitle">
        Inventario por combo (bodega · referencia · color · talla). Disponible = existencias −
        reservado; el <strong>disponible negativo se marca en rojo</strong> (BR-09).
      </p>
    </header>

    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Filtros</h2>
      </div>
      <div class="filters-grid">
        <div class="form-field field-wide">
          <label class="field-label" for="stock-search">Búsqueda (referencia / descripción)</label>
          <input
            id="stock-search"
            v-model="filters.search"
            class="control-input"
            type="search"
            maxlength="100"
            placeholder="Ej: 1000008 o BODY FEMENINO..."
          />
        </div>
        <div class="form-field">
          <label class="field-label" for="stock-brand">Marca</label>
          <select id="stock-brand" v-model="filters.idBrand" class="control-input">
            <option :value="null">Todas</option>
            <option v-for="brand in brands" :key="brand.id_brand" :value="brand.id_brand">
              {{ brand.brand_name }}
            </option>
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="stock-collection">Temporada</label>
          <select id="stock-collection" v-model="filters.idCollection" class="control-input">
            <option :value="null">Todas</option>
            <option
              v-for="collection in collections"
              :key="collection.id_collection"
              :value="collection.id_collection"
            >
              {{ collection.short_collection_name }} - {{ collection.year }}
            </option>
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="stock-warehouse">Bodega</label>
          <select id="stock-warehouse" v-model="filters.idWarehouse" class="control-input">
            <option :value="null">Todas</option>
            <option
              v-for="warehouse in warehouseStore.warehouses"
              :key="warehouse.id_warehouse"
              :value="warehouse.id_warehouse"
            >
              {{ warehouse.warehouse_name }}{{ warehouse.is_default ? ' (principal)' : '' }}
            </option>
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="stock-gender">Género</label>
          <select id="stock-gender" v-model="filters.gender" class="control-input">
            <option :value="null">Todos</option>
            <option
              v-for="option in REFERENCE_GENDER_OPTIONS"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </option>
          </select>
        </div>
        <div class="form-field checkbox-field">
          <label class="checkbox-label">
            <input v-model="filters.onlyNegative" type="checkbox" />
            Solo disponibles negativos
          </label>
        </div>
        <div class="form-field form-submit">
          <button v-if="hasActiveFilters" class="btn btn-outline" @click="clearFilters">
            Limpiar filtros
          </button>
        </div>
      </div>
    </section>

    <section v-if="summary" class="summary-cards">
      <div class="summary-card">
        <span class="summary-label">Existencias</span>
        <strong class="summary-value">{{ summary.total_existencias }}</strong>
      </div>
      <div class="summary-card">
        <span class="summary-label">Reservado</span>
        <strong class="summary-value">{{ summary.total_reservado }}</strong>
      </div>
      <div class="summary-card">
        <span class="summary-label">Disponible</span>
        <strong class="summary-value" :class="{ negative: summary.total_disponible < 0 }">
          {{ summary.total_disponible }}
        </strong>
      </div>
      <div class="summary-card">
        <span class="summary-label">Combos negativos</span>
        <strong class="summary-value" :class="{ negative: summary.combos_negativos > 0 }">
          {{ summary.combos_negativos }}
        </strong>
      </div>
      <p class="summary-hint">{{ summary.referencias_con_stock }} referencias con stock</p>
    </section>

    <section class="panel">
      <div class="section-header table-header">
        <div class="panel-title-group">
          <div class="section-accent"></div>
          <h2 class="section-title">Inventario por combo</h2>
          <span v-if="rows.length > 0" class="panel-count">{{ rows.length }} combos</span>
        </div>
        <div class="table-actions">
          <RouterLink to="/bulkUpload/stock" class="btn btn-sm btn-outline">
            Carga masiva de inventario
          </RouterLink>
          <button class="btn btn-sm btn-primary" @click="openMovementModal(null)">
            Registrar movimiento
          </button>
        </div>
      </div>

      <p v-if="loading && rows.length === 0" class="empty-state">Cargando el inventario...</p>

      <div v-else-if="rows.length > 0" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Referencia</th>
              <th>Marca</th>
              <th>Color</th>
              <th>Talla</th>
              <th>Bodega</th>
              <th class="num-col">E</th>
              <th class="num-col">R</th>
              <th class="num-col">D</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in rows"
              :key="`${row.id_warehouse}-${row.id_reference}-${row.id_color}-${row.id_size}`"
            >
              <td class="mono">{{ row.reference }}</td>
              <td>{{ brandName(row.id_brand) }}</td>
              <td>{{ row.color_code }} · {{ row.color_name }}</td>
              <td>{{ row.size_name }}</td>
              <td>{{ row.warehouse_name }}</td>
              <td class="num-col">{{ row.existencias }}</td>
              <td class="num-col">{{ row.reservado }}</td>
              <td class="num-col" :class="{ negative: row.disponible < 0 }">
                {{ row.disponible }}
              </td>
              <td class="actions-cell">
                <button class="btn btn-sm btn-secondary" @click="openKardex(row)">Kardex</button>
                <button class="btn btn-sm btn-primary" @click="openMovementModal(row)">
                  Movimiento
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <div v-if="hasMoreRows" class="load-more">
          <button
            class="btn btn-sm btn-secondary"
            :disabled="loading"
            @click="applyFilters({ append: true })"
          >
            {{ loading ? 'Cargando...' : 'Cargar más' }}
          </button>
        </div>
      </div>

      <p v-else-if="hasActiveFilters" class="empty-state">
        No hay combos que coincidan con los filtros.
      </p>
      <div v-else class="empty-state">
        <p class="empty-message">
          No hay stock registrado todavía. Cargue el inventario desde la carga masiva o registre un
          primer movimiento.
        </p>
        <RouterLink to="/bulkUpload/stock" class="btn btn-sm btn-outline">
          Carga masiva de inventario
        </RouterLink>
      </div>
    </section>

    <StockKardexDrawer
      :isVisible="drawerOpen"
      :combo="drawerCombo"
      :reloadToken="drawerReloadToken"
      @close="drawerOpen = false"
      @register="onDrawerRegister"
    />
    <StockMovementModal
      :isVisible="movementModalOpen"
      :warehouses="activeWarehouses"
      :prefill="movementPrefill"
      @close="movementModalOpen = false"
      @saved="onMovementSaved"
    />
  </div>
</template>

<style scoped>
.stock-page {
  width: 100%;
  max-width: 1400px;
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

.panel-title-group {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.table-header {
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.table-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

/* Grid de filtros: filas elásticas con piso para que los controles no se
   monten entre sí (los selects sin margin global). */
.filters-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
  align-items: end;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.field-wide {
  grid-column: span 2;
}

@media (max-width: 767px) {
  .field-wide {
    grid-column: span 1;
  }
}

.form-submit {
  justify-self: end;
  align-self: end;
}

.field-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-secondary, #616161);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

/* Control normalizado (patrón ColorManagerView): box-sizing + margin 0. */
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
  color: var(--color-text-primary, #070707);
}

.control-input:focus {
  outline: none;
  border-color: var(--color-brand, #03658c);
  box-shadow: 0 0 0 3px rgba(3, 101, 140, 0.12);
}

.checkbox-field {
  justify-content: center;
}

.checkbox-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--color-text-primary, #070707);
  cursor: pointer;
  padding: 10px 0;
}

.checkbox-label input {
  box-sizing: border-box;
  width: 16px;
  height: 16px;
  min-width: 16px;
  max-width: none;
  margin: 0;
  accent-color: var(--color-brand, #03658c);
  cursor: pointer;
}

/* Tarjetas de totales (GET /stock/summary). */
.summary-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 16px;
  margin-bottom: 24px;
}

.summary-card {
  background: var(--color-surface-card, #ffffff);
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-radius: 12px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
}

.summary-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-secondary, #616161);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.summary-value {
  font-size: 24px;
  font-weight: 700;
  color: var(--color-text-primary, #070707);
}

/* BR-09: disponible negativo (o combos negativos > 0) en rojo. */
.negative {
  color: var(--color-danger, #c21a1a);
}

.summary-hint {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 13px;
  color: var(--color-text-secondary, #616161);
}

.table-wrap {
  overflow-x: auto;
  width: 100%;
}

.num-col {
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.mono {
  font-family: var(--font-mono, monospace);
  font-weight: 600;
  white-space: nowrap;
}

.actions-cell {
  white-space: nowrap;
}

.load-more {
  display: flex;
  justify-content: center;
  padding-top: 12px;
}

.empty-state {
  text-align: center;
  padding: 32px 16px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
  font-size: 14px;
}

.empty-message {
  margin: 0 0 12px 0;
}

@media (max-width: 768px) {
  .stock-page {
    padding: 20px 16px;
  }
}
</style>
