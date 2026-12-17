<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useReferenceStore } from '@/stores/referenceStore'
import { usePriceStore } from '@/stores/priceStore'
import { usePriceTypeStore } from '@/stores/priceTypeStore'
import { useStockStore } from '@/stores/stockStore'
import { useWarehouseStore } from '@/stores/warehouseStore'
import { brandService } from '@/services/brandService'
import { collectionService } from '@/services/collectionService'
import { alertService } from '@/services/alertService'
import { formatters } from '@/plugins/formatters'
import { resolveMatrixCell, formatPrice } from '@/utils/referencePricing.js'
import { buildMatrixModel } from '@/utils/stockFormatting.js'
import StockKardexDrawer from '@/components/stock/StockKardexDrawer.vue'
import StockMovementModal from '@/components/stock/StockMovementModal.vue'

const route = useRoute()
const referenceStore = useReferenceStore()
const priceStore = usePriceStore()
const priceTypeStore = usePriceTypeStore()
const stockStore = useStockStore()
const warehouseStore = useWarehouseStore()

const idReference = Number(route.params.id)

const reference = ref(null)
const brands = ref([])
const collections = ref([])
const idCollection = ref(null)
const matrix = ref(null)
const loadingMatrix = ref(false)
const editing = ref(null)

const currencies = ['COP', 'USD', 'EUR']

const activePriceTypes = computed(() => priceTypeStore.activePriceTypes)

/**
 * Tallas de la referencia en el orden del backend (escala de la línea):
 * NO se re-ordena localmente — el `sizes[]` anidado ya viene ordenado por la
 * escala de la línea de la marca (fix v1.2.1; antes se re-ordenaba por
 * `position` global, rompiendo el orden configurado por línea).
 */
const sortedSizes = computed(() => reference.value?.sizes || [])

const brandName = computed(() => {
  const brand = brands.value.find((b) => b.id_brand === reference.value?.id_brand)
  return brand ? brand.brand_name : `Marca ${reference.value?.id_brand}`
})

const collectionName = computed(() => {
  const collection = collections.value.find(
    (c) => c.id_collection === reference.value?.id_collection
  )
  return collection ? collection.short_collection_name : '—'
})

/**
 * Modelo de la matriz para el template: cada fila (talla + GENERAL al final)
 * con una celda resuelta por tipo de precio activo (columna). `isFallback`
 * marca las celdas de talla vacías que heredan del GENERAL (BR-06).
 */
const matrixModel = computed(() => {
  if (!matrix.value) return []
  return (matrix.value.rows || []).map((row) => ({
    id_size: row.id_size,
    size_name: row.size_name,
    isGeneral: row.id_size === null,
    cells: activePriceTypes.value.map((type) => ({
      type,
      ...resolveMatrixCell(matrix.value.rows, row.id_size, type.id_price_type)
    }))
  }))
})

const loadReference = async () => {
  try {
    reference.value = await referenceStore.fetchReference(idReference)
  } catch {
    alertService.generalError('La referencia no se pudo cargar')
  }
}

const loadMatrix = async () => {
  if (!idCollection.value) {
    matrix.value = null
    return
  }
  loadingMatrix.value = true
  try {
    matrix.value = await priceStore.fetchPriceMatrix(idReference, idCollection.value)
  } catch (error) {
    alertService.generalError(
      error.response?.data?.detail || 'La matriz de precios no se pudo cargar'
    )
    matrix.value = null
  } finally {
    loadingMatrix.value = false
  }
}

const refreshAll = async () => {
  await loadReference()
  await loadMatrix()
}

/**
 * Panel Stock (spec frontend §6): matriz tallas × colores de esta referencia
 * (GET /stock/matrix/{id}), celdas E/R/D con BR-09; clic en celda → drawer
 * kardex del combo + "Registrar movimiento" prellenado (combo fijo).
 */
const idWarehouseStock = ref(null)
const drawerOpen = ref(false)
const drawerCombo = ref(null)
const drawerReloadToken = ref(0)
const movementModalOpen = ref(false)
const movementPrefill = ref({})

const activeWarehouses = computed(() => warehouseStore.warehouses.filter((w) => w.is_active))
const loadingStockMatrix = computed(() => stockStore.loadingMatrix)

const stockMatrixModel = computed(() => {
  const matrix = stockStore.matrix
  if (!matrix) return []
  return buildMatrixModel(matrix.colors, matrix.rows)
})

const hasAnyStockCell = computed(() =>
  stockMatrixModel.value.some((row) => row.cells.some((cell) => cell.raw))
)

const warehouseLabel = (idWarehouse) => {
  if (idWarehouse === null || idWarehouse === undefined) return null
  const warehouse = warehouseStore.warehouses.find((item) => item.id_warehouse === idWarehouse)
  return warehouse ? warehouse.warehouse_name : `Bodega ${idWarehouse}`
}

const loadStockMatrix = async () => {
  try {
    await stockStore.fetchMatrix(idReference, idWarehouseStock.value)
  } catch (error) {
    alertService.generalError(
      error.response?.data?.detail || 'La matriz de stock no se pudo cargar'
    )
  }
}

watch(idWarehouseStock, () => {
  loadStockMatrix()
})

const openCellKardex = (row, cell) => {
  drawerCombo.value = {
    id_warehouse: idWarehouseStock.value,
    warehouse_name: warehouseLabel(idWarehouseStock.value),
    id_reference: idReference,
    reference: reference.value?.reference,
    id_color: cell.id_color,
    color_code: cell.color_code,
    color_name: cell.color_name,
    id_size: row.id_size,
    size_name: row.size_name
  }
  drawerOpen.value = true
}

const onDrawerRegister = (combo) => {
  movementPrefill.value = combo
  movementModalOpen.value = true
}

const onMovementSaved = async () => {
  await loadStockMatrix()
  if (drawerOpen.value) drawerReloadToken.value++
}

watch(idCollection, () => {
  cancelEdit()
  loadMatrix()
})

const startEdit = (row, cellEntry) => {
  const cell = cellEntry.cell
  editing.value = {
    idSize: row.id_size,
    idPriceType: cellEntry.type.id_price_type,
    idPrice: cell && !cellEntry.isFallback ? cell.id_price : null,
    value: cell ? String(cell.price_value) : '',
    currency: cell?.currency || 'COP'
  }
}

const startCreate = (row, cellEntry) => {
  editing.value = {
    idSize: row.id_size,
    idPriceType: cellEntry.type.id_price_type,
    idPrice: null,
    value: '',
    currency: 'COP'
  }
}

const cancelEdit = () => {
  editing.value = null
}

const saveCell = async () => {
  if (!editing.value) return
  const numeric = Number(editing.value.value)
  if (editing.value.value === '' || isNaN(numeric) || numeric < 0) {
    alertService.generalError('El valor debe ser un número mayor o igual que 0')
    return
  }
  const currency = (editing.value.currency || 'COP').toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) {
    alertService.generalError('La moneda debe tener 3 letras (ej. COP, USD)')
    return
  }

  const cell = editing.value
  try {
    if (cell.idPrice) {
      await priceStore.updatePrice(cell.idPrice, numeric, currency)
      alertService.generalSucces('Precio actualizado correctamente')
    } else {
      await priceStore.createPrice({
        id_reference: idReference,
        id_size: cell.idSize,
        id_collection: idCollection.value,
        id_price_type: cell.idPriceType,
        price_value: numeric,
        currency: currency
      })
      alertService.generalSucces('Precio creado correctamente')
    }
    editing.value = null
    await loadMatrix()
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalWarning(
        'Precio duplicado',
        error.response?.data?.detail ||
          'Ya existe un precio para esa combinación de temporada y tipo'
      )
    } else if (error.response?.status === 400) {
      alertService.generalError(
        error.response?.data?.detail ||
          'La talla no pertenece a la escala de la línea de la referencia'
      )
    } else {
      alertService.generalError(error.response?.data?.detail || 'El precio no pudo guardarse')
    }
  }
}

const removePrice = async (cellEntry) => {
  const cell = cellEntry.cell
  const confirmation = await alertService.deleteElement(cell.id_price, 'Precio')
  if (confirmation.isConfirmed !== true) return
  try {
    await priceStore.deletePrice(cell.id_price)
    alertService.generalSucces('Precio eliminado correctamente')
    await loadMatrix()
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'El precio no pudo eliminarse')
  }
}

onMounted(async () => {
  await loadReference()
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
  priceTypeStore.fetchPriceTypes().catch(() => {
    alertService.generalError('Los tipos de precio no se pudieron cargar')
  })
  // Panel Stock: bodegas para el selector + matriz consolidada ("Todas").
  warehouseStore.fetchWarehouses().catch(() => {
    alertService.generalError('Las bodegas no se pudieron cargar')
  })
  loadStockMatrix()
})
</script>

<template>
  <div class="detail-page">
    <template v-if="reference">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Referencia: {{ reference.reference }}</h2>
      </div>

      <section class="panel">
        <div class="info-grid">
          <div class="info-item">
            <span class="info-label">Marca</span>
            <span class="info-value">{{ brandName }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">Género</span>
            <span class="info-value">{{ formatters.formatterGender(reference.gender) }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">Colección base</span>
            <span class="info-value">{{ collectionName }}</span>
          </div>
          <div class="info-item info-description">
            <span class="info-label">Descripción</span>
            <span class="info-value">{{ reference.description || '—' }}</span>
          </div>
        </div>

        <div class="chips-section">
          <span class="chips-title">Colores ({{ (reference.colors || []).length }})</span>
          <div class="chips-grid">
            <span
              v-for="color in reference.colors || []"
              :key="color.id_color"
              class="chip color-chip"
            >
              {{ color.color_code }} · {{ color.color_name }}
            </span>
            <span v-if="(reference.colors || []).length === 0" class="no-data">Sin colores</span>
          </div>
        </div>

        <div class="chips-section">
          <span class="chips-title">Tallas ({{ sortedSizes.length }})</span>
          <div class="chips-grid">
            <span v-for="size in sortedSizes" :key="size.id_size" class="chip size-chip">
              {{ size.size_name }}
            </span>
            <span v-if="sortedSizes.length === 0" class="no-data">Sin tallas</span>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="section-header matrix-header">
          <div class="panel-title-group">
            <div class="section-accent"></div>
            <h3 class="section-subtitle">Matriz de Precios por Temporada</h3>
          </div>
          <button class="btn btn-sm btn-secondary" @click="refreshAll">Refrescar</button>
        </div>

        <div class="season-bar">
          <label class="season-label" for="season-select">Temporada *</label>
          <select id="season-select" v-model="idCollection" class="season-select">
            <option :value="null" disabled>Seleccione la temporada</option>
            <option
              v-for="collection in collections"
              :key="collection.id_collection"
              :value="collection.id_collection"
            >
              {{ collection.short_collection_name }} - {{ collection.year }}
            </option>
          </select>
        </div>

        <p v-if="!idCollection" class="hint">
          Seleccione una temporada (colección) para ver y administrar los precios de la referencia.
        </p>
        <p v-else-if="loadingMatrix" class="hint">Cargando la matriz de precios...</p>

        <div v-else-if="matrix" class="matrix-wrap">
          <table class="price-matrix">
            <thead>
              <tr>
                <th>Talla</th>
                <th v-for="type in activePriceTypes" :key="type.id_price_type">
                  {{ type.type_name }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in matrixModel" :key="row.id_size === null ? 'general' : row.id_size">
                <td class="size-cell" :class="{ 'general-cell': row.isGeneral }">
                  {{ row.size_name }}
                </td>
                <td v-for="cellEntry in row.cells" :key="cellEntry.type.id_price_type">
                  <div
                    v-if="
                      editing &&
                      editing.idSize === row.id_size &&
                      editing.idPriceType === cellEntry.type.id_price_type
                    "
                    class="cell-editor"
                  >
                    <input
                      v-model="editing.value"
                      class="cell-value-input"
                      type="number"
                      min="0"
                      step="any"
                      placeholder="Valor"
                    />
                    <select v-model="editing.currency" class="cell-currency-select">
                      <option v-for="currency in currencies" :key="currency" :value="currency">
                        {{ currency }}
                      </option>
                    </select>
                    <button class="btn btn-sm btn-primary" @click="saveCell">✓</button>
                    <button class="btn btn-sm btn-secondary" @click="cancelEdit">✗</button>
                  </div>
                  <div
                    v-else-if="cellEntry.cell && !cellEntry.isFallback"
                    class="cell-value"
                    title="Click para editar el precio"
                    @click="startEdit(row, cellEntry)"
                  >
                    <span>{{
                      formatPrice(cellEntry.cell.price_value, cellEntry.cell.currency)
                    }}</span>
                    <button
                      class="icon-btn"
                      title="Eliminar precio"
                      @click.stop="removePrice(cellEntry)"
                    >
                      🗑
                    </button>
                  </div>
                  <div
                    v-else-if="cellEntry.cell && cellEntry.isFallback"
                    class="cell-value fallback"
                    title="Sin precio propio: hereda de GENERAL"
                  >
                    <button
                      class="add-btn"
                      title="Definir precio específico para esta talla"
                      @click="startCreate(row, cellEntry)"
                    >
                      +
                    </button>
                    <span>{{
                      formatPrice(cellEntry.cell.price_value, cellEntry.cell.currency)
                    }}</span>
                  </div>
                  <button
                    v-else
                    class="add-btn"
                    title="Agregar precio"
                    @click="startCreate(row, cellEntry)"
                  >
                    +
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
          <p class="hint">
            La fila <strong>GENERAL</strong> es el precio de la referencia sin talla; las celdas de
            talla sin precio propio la heredan (mostradas en tono tenue). El precio específico por
            talla siempre manda sobre el general.
          </p>
        </div>
      </section>

      <section class="panel">
        <div class="section-header matrix-header">
          <div class="panel-title-group">
            <div class="section-accent"></div>
            <h3 class="section-subtitle">Stock</h3>
          </div>
          <div class="season-bar stock-bar">
            <label class="season-label" for="stock-warehouse-select">Bodega</label>
            <select id="stock-warehouse-select" v-model="idWarehouseStock" class="season-select">
              <option :value="null">Todas</option>
              <option
                v-for="warehouse in warehouseStore.warehouses"
                :key="warehouse.id_warehouse"
                :value="warehouse.id_warehouse"
              >
                {{ warehouse.warehouse_name }}
              </option>
            </select>
          </div>
        </div>

        <p v-if="loadingStockMatrix" class="hint">Cargando el stock de la referencia...</p>

        <template v-else-if="stockMatrixModel.length > 0">
          <p v-if="!hasAnyStockCell" class="hint">Sin stock registrado.</p>
          <div v-else class="matrix-wrap">
            <table class="stock-matrix">
              <thead>
                <tr>
                  <th>Talla</th>
                  <th v-for="color in stockStore.matrix.colors" :key="color.id_color">
                    {{ color.color_code }} · {{ color.color_name }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in stockMatrixModel" :key="row.id_size">
                  <td class="size-cell">{{ row.size_name }}</td>
                  <td
                    v-for="cell in row.cells"
                    :key="cell.id_color"
                    class="stock-cell"
                    :class="{ negative: cell.negative, empty: !cell.raw }"
                    title="Clic para ver el kardex del combo y registrar movimientos"
                    @click="openCellKardex(row, cell)"
                  >
                    {{ cell.text }}
                  </td>
                </tr>
              </tbody>
            </table>
            <p class="hint">
              Celda = <strong>E / R / D</strong> (existencias / reservado / disponible); disponible
              negativo en rojo (BR-09) y «—» = sin movimientos. Clic en la celda para abrir el
              kardex del combo.
            </p>
          </div>
        </template>

        <p v-else class="hint">
          La referencia no tiene colores o tallas asignados para construir la matriz de stock.
        </p>
      </section>
    </template>
    <p v-else class="hint">Cargando la referencia...</p>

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
      :fixedCombo="true"
      :fixedColors="reference?.colors || []"
      :fixedSizes="reference?.sizes || []"
      @close="movementModalOpen = false"
      @saved="onMovementSaved"
    />
  </div>
</template>

<style scoped>
.detail-page {
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 24px;
}

.panel {
  background: var(--color-surface-card, #ffffff);
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-radius: 12px;
  padding: 24px;
  margin-bottom: 24px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
}

.panel-title-group {
  display: flex;
  align-items: center;
  gap: 12px;
}

.section-subtitle {
  font-size: 18px;
  font-weight: 600;
  color: var(--color-text-primary, #070707);
  margin: 0;
  text-align: left;
}

.matrix-header {
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--color-border, rgba(97, 97, 97, 0.1));
}

.info-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: left;
}

.info-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-secondary, #616161);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.info-value {
  font-size: 15px;
  color: var(--color-text-primary, #070707);
}

.info-description {
  grid-column: 1 / -1;
}

.chips-section {
  margin-bottom: 16px;
  text-align: left;
}

.chips-title {
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-secondary, #616161);
  margin-bottom: 8px;
}

.chips-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.chip {
  display: inline-flex;
  align-items: center;
  padding: 5px 12px;
  border-radius: 16px;
  font-size: 13px;
  font-weight: 500;
}

.color-chip {
  background: rgba(3, 101, 140, 0.08);
  color: var(--color-brand, #03658c);
}

.size-chip {
  background: rgba(73, 154, 103, 0.12);
  color: var(--color-success, #499a67);
}

.no-data {
  font-size: 13px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
}

.season-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.season-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-secondary, #616161);
  width: auto;
  min-width: 0;
}

.season-select {
  box-sizing: border-box;
  width: 260px;
  min-width: 0;
  max-width: 260px;
  margin: 0;
}

.hint {
  font-size: 13px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
  text-align: left;
}

.matrix-wrap {
  overflow-x: auto;
}

.price-matrix {
  min-width: 480px;
}

/* Celdas sin quiebre: al abrir el editor inline la tabla crece dentro del
   contenedor con scroll (matrix-wrap) en lugar de comprimir y montar el texto
   de las celdas vecinas. */
.price-matrix td {
  white-space: nowrap;
}

.size-cell {
  font-weight: 600;
  white-space: nowrap;
}

.general-cell {
  font-style: italic;
  color: var(--color-text-secondary, #616161);
}

.cell-value {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: space-between;
  min-width: 0;
  cursor: pointer;
}

.cell-value:hover {
  color: var(--color-brand, #03658c);
}

.cell-value.fallback {
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.55));
  font-style: italic;
  cursor: default;
}

/* Editor contenido dentro de la celda: controles compactos con border-box
   (el input/select global es content-box y con su padding rebasa el gap de
   6px montándose uno sobre otro). */
.cell-editor {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: nowrap;
}

.cell-editor .btn {
  flex-shrink: 0;
}

.cell-value-input {
  box-sizing: border-box;
  width: 92px;
  min-width: 92px;
  max-width: 92px;
  padding: 4px 6px;
  margin: 0;
}

.cell-currency-select {
  box-sizing: border-box;
  width: 68px;
  min-width: 68px;
  max-width: 68px;
  padding: 4px 6px;
  margin: 0;
}

.add-btn {
  box-sizing: border-box;
  flex-shrink: 0;
  padding: 4px 10px;
  font-size: 14px;
  background: transparent;
  color: var(--color-brand, #03658c);
  border: 1px solid var(--color-brand, #03658c);
  border-radius: 4px;
}

.add-btn:hover {
  background-color: rgba(3, 101, 140, 0.08);
}

.icon-btn {
  box-sizing: border-box;
  flex-shrink: 0;
  padding: 2px 6px;
  font-size: 13px;
  background: transparent;
  border: none;
  color: var(--color-danger, #c21a1a);
}

.icon-btn:hover {
  background-color: rgba(194, 26, 26, 0.08);
}

/* Panel Stock (sección aditiva del módulo stock-prendas-inventario): la
   barra de bodega usa los estilos season-* existentes; solo la matriz y sus
   celdas E/R/D necesitan estilos propios. */
.stock-bar {
  margin-bottom: 0;
}

.stock-matrix {
  min-width: 320px;
}

.stock-matrix th,
.stock-matrix td {
  text-align: center;
}

.stock-matrix .size-cell {
  text-align: left;
}

.stock-cell {
  cursor: pointer;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  white-space: nowrap;
  padding: 8px 12px;
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.1));
  border-radius: 4px;
  transition: background-color 0.15s ease;
}

.stock-cell:hover {
  background-color: var(--color-brand-light, rgba(3, 101, 140, 0.08));
}

/* BR-09: disponible negativo en rojo. */
.stock-cell.negative {
  color: var(--color-danger, #c21a1a);
}

/* Combos sin movimientos: "—" en tono tenue (siguen siendo clicables para
   registrar el primer movimiento del combo). */
.stock-cell.empty {
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.55));
  font-weight: 400;
}

@media (max-width: 768px) {
  .detail-page {
    padding: 20px;
  }
}
</style>
