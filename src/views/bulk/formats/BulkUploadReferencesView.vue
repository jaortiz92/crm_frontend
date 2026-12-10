<script setup>
import { ref, computed, onMounted } from 'vue'
import { useReferenceStore } from '@/stores/referenceStore'
import { collectionService } from '@/services/collectionService'
import { alertService } from '@/services/alertService'

const referenceStore = useReferenceStore()

const collections = ref([])
const idCollection = ref('')
const file = ref(null)
const uploading = ref(false)
const downloading = ref(false)
const isLoading = ref(false)
const results = ref(null)
const uploadError = ref(null)

const seasonSelected = computed(() => idCollection.value !== '' && idCollection.value !== null)

/**
 * Construye el mensaje de error persistente para la caja de la vista:
 * - detail string (400 con mensaje del backend, p. ej. headers inválidos) →
 *   completo, sin truncar.
 * - detail array (422 de FastAPI) → una línea "- loc: msg" por item.
 * - sin `err.response` (conexión cortada, backend reiniciándose/hot-reload,
 *   red) → mensaje explícito para el usuario.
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
  if (!seasonSelected.value) {
    alertService.generalError('Seleccione la temporada antes de descargar la plantilla.')
    return
  }
  downloading.value = true
  isLoading.value = true
  try {
    const response = await referenceStore.downloadTemplate()
    const url = window.URL.createObjectURL(new Blob([response.data]))
    const link = document.createElement('a')
    link.href = url
    link.download = 'reference_upload_template.xlsx'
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
  if (!seasonSelected.value || !file.value) {
    alertService.generalError('Seleccione la temporada y el archivo antes de cargar.')
    return
  }

  uploading.value = true
  isLoading.value = true
  results.value = null
  uploadError.value = null

  try {
    const formData = new FormData()
    formData.append('file', file.value)
    formData.append('id_collection', idCollection.value)

    const response = await referenceStore.uploadReferences(formData)
    results.value = response

    if (response.errores && response.errores.length > 0) {
      alertService.generalWarning(
        'Carga con errores',
        'Hubo errores y TODAS las filas fueron revertidas. Revise el detalle.'
      )
    } else {
      alertService.generalSucces('Carga masiva de referencias completada.')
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

    <div class="form-upload-references">
      <h2>Carga Masiva - <strong>Referencias (colores, tallas y precios)</strong></h2>

      <label class="field-label" for="season-select">Temporada (obligatoria)</label>
      <select id="season-select" v-model="idCollection" class="season-select">
        <option value="" disabled>Seleccione la temporada de la carga</option>
        <option
          v-for="collection in collections"
          :key="collection.id_collection"
          :value="collection.id_collection"
        >
          {{ collection.short_collection_name }} - {{ collection.year }}
        </option>
      </select>

      <div class="actions-bar">
        <button
          class="btn btn-secondary"
          :disabled="!seasonSelected || downloading"
          @click="downloadTemplate"
        >
          Descargar Plantilla
        </button>
      </div>

      <input
        type="file"
        class="file-input"
        :disabled="!seasonSelected"
        @change="handleFileUpload"
        accept=".xlsx,.xlsm"
      />
      <div>
        <button
          class="upload-btn"
          :disabled="uploading || !file || !seasonSelected"
          @click="uploadFile"
        >
          Cargar
        </button>
      </div>

      <p class="note">
        La plantilla trae una columna de precio y una de moneda por cada tipo de precio ACTIVO (ej.
        PRECIO_VENTA, COSTO_PROVEEDOR); si crea un tipo nuevo en Catálogos → Tipos de Precio, vuelva
        a descargar la plantilla y su columna aparecerá automáticamente. Los headers antiguos
        ("Precio Venta" y "Costo Proveedor") siguen funcionando. Si una referencia aparece una sola
        vez, su precio es GENERAL para la temporada; si aparece en varias filas, cada fila grava
        solo sus tallas. Rangos: numéricos con guion o 'a' (ej. 16 - 22, 36 A 54 — solo tallas
        simples, sin combinadas) y de letras por escala (ej. XS-XXL, Z27/28 - Z35/36) — siempre usan
        solo tallas existentes de la escala de la línea de la marca.
      </p>

      <div v-if="uploadError" class="upload-error-box">
        <h4>La carga no se completó:</h4>
        <pre class="upload-error-text">{{ uploadError }}</pre>
      </div>

      <div v-if="results" class="results-container">
        <h3>Resultados del Procesamiento</h3>
        <div class="summary-grid">
          <div class="summary-item">
            <span>Total filas:</span>
            <strong>{{ results.total_filas }}</strong>
          </div>
          <div class="summary-item">
            <span>Insertadas:</span>
            <strong class="success">{{ results.insertadas }}</strong>
          </div>
          <div class="summary-item">
            <span>Actualizadas:</span>
            <strong class="success">{{ results.actualizadas }}</strong>
          </div>
          <div class="summary-item">
            <span>Errores:</span>
            <strong class="error">{{ (results.errores || []).length }}</strong>
          </div>
        </div>
        <p class="results-message">{{ results.message }}</p>

        <div v-if="results.errores && results.errores.length > 0" class="errors-list">
          <h4>Errores por fila (la carga fue revertida por completo):</h4>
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
.form-upload-references {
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

/* Select normalizado: box-sizing + margin 0 (el select global es content-box
   con margin 5px y rebasa su columna tocando los vecinos). */
.season-select {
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

.results-container {
  margin-top: 2rem;
  padding-top: 1rem;
  border-top: 2px solid var(--gray-border);
}

/* Items con min-width explícito: el texto de las métricas nunca se desborda
   sobre los items vecinos (columnas elásticas con piso). */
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

.results-message {
  font-size: 0.9rem;
  color: var(--color-text-secondary, #616161);
}

/* Caja de error PERSISTENTE de la carga (fuente de verdad cuando el POST
   falla): mismo tono rojo translúcido normalizado para tema claro y oscuro. */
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
  /* Detalles largos (headers válidos, 422 multi-línea): se envuelven y con
     scroll propio, sin desbordar la tarjeta. */
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 300px;
  overflow-y: auto;
}

/* Caja de errores: tono rojo translúcido (funciona en tema claro y oscuro,
   sin fondos claros hardcodeados). */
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
