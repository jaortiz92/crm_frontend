<script setup>
import { ref, computed, onMounted } from 'vue'
import { useStockStore } from '@/stores/stockStore'
import { useWarehouseStore } from '@/stores/warehouseStore'
import { collectionService } from '@/services/collectionService'
import { alertService } from '@/services/alertService'

/**
 * Cargue de Inventario.xlsx (spec frontend §5 · funcional RF-04, D4/D5/D6,
 * BR-18..BR-28): plantilla de 15 columnas, bodega destino obligatoria
 * (solo activas, BR-03) y temporada opcional ("Automática — temporada de
 * bodega", BR-20/D6/D7). El archivo representa TODO el stock de la bodega
 * destino (D4): combos ausentes → SALIDA a 0; otras bodegas intactas.
 */
const stockStore = useStockStore()
const warehouseStore = useWarehouseStore()

const collections = ref([])
const idWarehouse = ref('')
const idCollection = ref('')
const file = ref(null)
const uploading = ref(false)
const downloading = ref(false)
const isLoading = ref(false)
const results = ref(null)
const uploadError = ref(null)

// BR-03: una bodega inactiva no puede recibir el cargue (el backend valida).
const activeWarehouses = computed(() => warehouseStore.warehouses.filter((w) => w.is_active))
const warehouseSelected = computed(() => idWarehouse.value !== '' && idWarehouse.value !== null)
// Temporada explícita: solo se envía si el usuario elige una (BR-20).
const seasonSelected = computed(() => idCollection.value !== '' && idCollection.value !== null)

/**
 * Mensaje de error persistente (patrón BulkUploadReferencesView): detail
 * string (400 del backend, p. ej. cabeceras inválidas o fail-fast BR-28)
 * completo; detail array (422) como líneas "loc: msg"; sin respuesta →
 * mensaje explícito de red/hot-reload.
 */
const formatUploadError = (err) => {
  if (!err.response) {
    return 'No hubo respuesta del servidor. Si el backend se está reiniciando (hot-reload) o tardó demasiado, espera unos segundos y vuelve a intentar. Verifica que el backend esté corriendo.'
  }
  const detail = err.response.data?.detail
  if (typeof detail === 'string') {
    return `Error ${err.response.status} — ${detail}`
  }
  if (Array.isArray(detail)) {
    const lines = detail
      .map((item) => {
        const loc = Array.isArray(item.loc) ? item.loc.join(' > ') : item.loc
        return `- ${loc}: ${item.msg}`
      })
      .join('\n')
    return `Error ${err.response.status} — ${lines}`
  }
  return `Error ${err.response.status} — Error inesperado al subir el archivo.`
}

const handleFileUpload = (event) => {
  file.value = event.target.files[0]
  if (!file.value) return

  const validTypes = ['xlsx', 'xlsm']
  const extension = file.value.name.split('.').pop().toLowerCase()

  if (!validTypes.includes(extension)) {
    alertService.generalError('Solo se permiten archivos xlsx o xlsm')
    file.value = null
  }
}

const downloadTemplate = async () => {
  downloading.value = true
  isLoading.value = true
  try {
    const response = await stockStore.downloadStockTemplate()
    const url = window.URL.createObjectURL(new Blob([response.data]))
    const link = document.createElement('a')
    link.href = url
    link.download = 'stock_upload_template.xlsx'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
  } catch {
    alertService.generalError('No se pudo descargar la plantilla.')
  } finally {
    downloading.value = false
    isLoading.value = false
  }
}

const uploadFile = async () => {
  if (!warehouseSelected.value || !file.value) {
    alertService.generalError('Seleccione la bodega destino y el archivo antes de cargar.')
    return
  }

  uploading.value = true
  isLoading.value = true
  results.value = null
  uploadError.value = null

  try {
    const response = await stockStore.uploadInventory({
      file: file.value,
      idWarehouse: idWarehouse.value,
      idCollection: seasonSelected.value ? idCollection.value : null
    })
    results.value = response

    if (response.errores && response.errores.length > 0) {
      // BR-25: con errores de fila las filas válidas SÍ se aplican pero el
      // barrido a cero se omite y la respuesta lo advierte.
      alertService.generalWarning(
        'Carga con errores',
        'Algunas filas fallaron: las filas válidas SÍ se aplicaron y el barrido a cero se omitió. Revise el detalle.'
      )
    } else {
      alertService.generalSucces('Carga de inventario completada.')
      file.value = null
    }
  } catch (err) {
    // La caja persistente es la fuente de verdad; el toast es solo aviso.
    uploadError.value = formatUploadError(err)
    alertService.generalError(uploadError.value)
  } finally {
    uploading.value = false
    isLoading.value = false
  }
}

onMounted(async () => {
  warehouseStore.fetchWarehouses().catch(() => {
    alertService.generalError('Las bodegas no se pudieron cargar')
  })
  try {
    const response = await collectionService.getCollections()
    collections.value = response.data
  } catch {
    alertService.generalError('Las colecciones no se pudieron cargar')
  }
})
</script>

<template>
  <div>
    <div v-if="isLoading" class="global-loading-overlay">
      <p>Procesando, por favor espere...</p>
      <div class="spinner"></div>
    </div>

    <div class="form-upload-stock">
      <h2>Carga Masiva - <strong>Inventario (stock)</strong></h2>

      <label class="field-label" for="warehouse-select">Bodega destino (obligatoria)</label>
      <select id="warehouse-select" v-model="idWarehouse" class="target-select">
        <option value="" disabled>Seleccione la bodega destino (solo activas)</option>
        <option
          v-for="warehouse in activeWarehouses"
          :key="warehouse.id_warehouse"
          :value="warehouse.id_warehouse"
        >
          {{ warehouse.warehouse_name }}{{ warehouse.is_default ? ' (principal)' : '' }}
        </option>
      </select>

      <label class="field-label" for="season-select">Temporada destino (opcional)</label>
      <select id="season-select" v-model="idCollection" class="target-select">
        <option value="">Automática — temporada de bodega (ej. KBodega)</option>
        <option
          v-for="collection in collections"
          :key="collection.id_collection"
          :value="collection.id_collection"
        >
          {{ collection.short_collection_name }} - {{ collection.year }}
        </option>
      </select>

      <div class="actions-bar">
        <button class="btn btn-secondary" :disabled="downloading" @click="downloadTemplate">
          Descargar Plantilla
        </button>
      </div>

      <input
        type="file"
        class="file-input"
        :disabled="!warehouseSelected"
        @change="handleFileUpload"
        accept=".xlsx,.xlsm"
      />
      <div>
        <button
          class="upload-btn"
          :disabled="uploading || !file || !warehouseSelected"
          @click="uploadFile"
        >
          Cargar
        </button>
      </div>

      <p class="note">
        La plantilla tiene 15 columnas fijas (REFERENCIA, TALLA, COLOR, GENERO, MARCA, COLECCION,
        DESCRIPCION, CANTIDAD, PRECIO LISTA, COSTO REAL, COSTO ESTIMADO, COSTO WO, COSTO, PRECIO,
        CURVA). El archivo representa <strong>TODO el stock de la bodega destino</strong>: los
        combos de esa bodega que no aparezcan quedan en 0 (SALIDA total) y las demás bodegas no se
        tocan. Las referencias nuevas se crean con la temporada de bodega de la línea de su marca
        (columnas COLECCION/CURVA y costos informativos se ignoran). Si alguna fila falla, las filas
        válidas SÍ se aplican pero el barrido a cero se omite.
      </p>

      <div v-if="uploadError" class="upload-error-box">
        <h4>La carga no se completó:</h4>
        <pre class="upload-error-text">{{ uploadError }}</pre>
      </div>

      <div v-if="results" class="results-container">
        <h3>Resultados del Procesamiento</h3>

        <div v-if="results.destinos_resueltos" class="destinos-row">
          <span v-if="results.destinos_resueltos.temporada_bodega" class="destino-chip">
            Temporada: {{ results.destinos_resueltos.temporada_bodega.short_collection_name }} (id
            {{ results.destinos_resueltos.temporada_bodega.id_collection }})
          </span>
          <span v-if="results.destinos_resueltos.tipos_precio?.PRECIO_VENTA" class="destino-chip">
            PRECIO_VENTA (id
            {{ results.destinos_resueltos.tipos_precio.PRECIO_VENTA.id_price_type }})
          </span>
          <span v-if="results.destinos_resueltos.tipos_precio?.COSTO" class="destino-chip">
            COSTO (id {{ results.destinos_resueltos.tipos_precio.COSTO.id_price_type }})
          </span>
        </div>

        <div class="summary-grid">
          <div class="summary-item">
            <span>Total filas:</span>
            <strong>{{ results.total_filas }}</strong>
          </div>
          <div class="summary-item">
            <span>Referencias nuevas:</span>
            <strong class="success">{{ results.referencias_nuevas }}</strong>
          </div>
          <div class="summary-item">
            <span>Referencias existentes:</span>
            <strong>{{ results.referencias_existentes }}</strong>
          </div>
          <div class="summary-item">
            <span>Combos autoasignados:</span>
            <strong>{{ results.combos_autoasignados }}</strong>
          </div>
          <div class="summary-item">
            <span>Precios actualizados:</span>
            <strong>{{ results.precios_actualizados }}</strong>
          </div>
          <div class="summary-item">
            <span>Entradas (unidades):</span>
            <strong class="success">{{ results.entradas_generadas }}</strong>
          </div>
          <div class="summary-item">
            <span>Salidas (unidades):</span>
            <strong class="error">{{ results.salidas_generadas }}</strong>
          </div>
          <div class="summary-item">
            <span>Combos a cero:</span>
            <strong>{{ results.combos_a_cero }}</strong>
          </div>
          <div class="summary-item">
            <span>Barrido a cero:</span>
            <strong :class="results.barrido_cero_aplicado ? 'success' : 'warn'">
              {{ results.barrido_cero_aplicado ? '✓ Aplicado' : '✗ Omitido' }}
            </strong>
          </div>
          <div class="summary-item">
            <span>Errores:</span>
            <strong class="error">{{ (results.errores || []).length }}</strong>
          </div>
        </div>
        <p class="results-message">{{ results.message }}</p>

        <div v-if="results.advertencias && results.advertencias.length > 0" class="warnings-list">
          <h4>Advertencias (no bloqueantes):</h4>
          <ul>
            <li v-for="(warning, index) in results.advertencias" :key="index">
              {{ warning }}
            </li>
          </ul>
        </div>

        <div v-if="results.errores && results.errores.length > 0" class="errors-list">
          <h4>Errores por fila (las filas válidas SÍ se aplicaron; el barrido se omitió):</h4>
          <ul>
            <li v-for="(error, index) in results.errores" :key="index">
              {{ error }}
            </li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.form-upload-stock {
  max-width: 600px;
  margin: 0 auto;
  padding: 20px;
  border: 1px solid var(--gray-border);
  border-radius: 8px;
  background-color: var(--background-light);
  box-shadow: 0 4px 8px var(--shadow);
}

.field-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-secondary, #616161);
  text-align: left;
  min-width: 0;
  margin: 0 0 6px 0;
}

/* Select normalizado: box-sizing + margin 0 (patrón BulkUploadReferencesView). */
.target-select {
  box-sizing: border-box;
  width: 100%;
  max-width: 360px;
  min-width: 0;
  margin: 0 0 12px 0;
}

.actions-bar {
  justify-content: flex-start;
}

.file-input {
  box-sizing: border-box;
  width: 100%;
  max-width: none;
  margin: 12px 0;
}

.note {
  font-size: 0.85rem;
  color: var(--color-text-secondary, #616161);
  background: var(--background-white, #f9f9f9);
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-radius: 6px;
  padding: 10px 12px;
  margin: 16px 0 0 0;
  text-align: left;
}

/* Chips de destinos_resueltos (AC-24): ids resueltos por claves de negocio. */
.destinos-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 1rem;
}

.destino-chip {
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  border-radius: 14px;
  font-size: 0.8rem;
  font-weight: 600;
  background: rgba(3, 101, 140, 0.08);
  color: var(--color-brand, #03658c);
  border: 1px solid rgba(3, 101, 140, 0.25);
}

.results-container {
  margin-top: 2rem;
  padding-top: 1rem;
  border-top: 2px solid var(--gray-border);
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 1rem;
  margin-bottom: 1rem;
  text-align: center;
}

.summary-item {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 10px;
  background: var(--background-white);
  border-radius: 4px;
  border: 1px solid var(--gray-border);
}

.success {
  color: var(--color-success, #499a67);
}

.error {
  color: var(--color-danger, #c21a1a);
}

.warn {
  color: #b96a1b;
}

.results-message {
  font-size: 0.9rem;
  color: var(--color-text-secondary, #616161);
}

/* Caja de error PERSISTENTE (fuente de verdad cuando el POST falla). */
.upload-error-box {
  margin-top: 1rem;
  padding: 10px 12px;
  background: rgba(194, 26, 26, 0.08);
  border: 1px solid rgba(194, 26, 26, 0.35);
  border-radius: 4px;
  text-align: left;
}

.upload-error-box h4 {
  margin: 0 0 6px 0;
  text-align: left;
  color: var(--color-danger, #c21a1a);
}

.upload-error-text {
  margin: 0;
  padding: 0;
  font-family: inherit;
  font-size: 0.85rem;
  color: var(--color-danger, #c21a1a);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 300px;
  overflow-y: auto;
}

/* Advertencias no bloqueantes: tono ámbar translúcido (claro y oscuro). */
.warnings-list {
  margin-top: 1rem;
  max-height: 220px;
  overflow-y: auto;
  background: rgba(230, 126, 34, 0.1);
  padding: 10px;
  border-radius: 4px;
  border: 1px solid rgba(230, 126, 34, 0.4);
}

.warnings-list h4 {
  margin: 0 0 8px 0;
  text-align: left;
  color: #b96a1b;
}

.warnings-list ul {
  list-style: none;
  padding: 0;
  margin: 0;
}

.warnings-list li {
  font-size: 0.85rem;
  color: #b96a1b;
  margin-bottom: 5px;
  border-bottom: 1px solid rgba(230, 126, 34, 0.2);
  padding-bottom: 2px;
  text-align: left;
}

/* Errores por fila: tono rojo translúcido (patrón BulkUploadReferencesView). */
.errors-list {
  margin-top: 1rem;
  max-height: 300px;
  overflow-y: auto;
  background: rgba(194, 26, 26, 0.08);
  padding: 10px;
  border-radius: 4px;
  border: 1px solid rgba(194, 26, 26, 0.35);
}

.errors-list h4 {
  margin: 0 0 8px 0;
  text-align: left;
  color: var(--color-danger, #c21a1a);
}

.errors-list ul {
  list-style: none;
  padding: 0;
  margin: 0;
}

.errors-list li {
  font-size: 0.85rem;
  color: var(--color-danger, #c21a1a);
  margin-bottom: 5px;
  border-bottom: 1px solid rgba(194, 26, 26, 0.15);
  padding-bottom: 2px;
  text-align: left;
}
</style>
