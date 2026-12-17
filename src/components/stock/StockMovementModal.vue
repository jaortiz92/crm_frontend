<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useStockStore } from '@/stores/stockStore'
import { useReferenceStore } from '@/stores/referenceStore'
import { alertService } from '@/services/alertService'
import { MOVEMENT_TYPES, validateMovementDraft } from '@/utils/stockFormatting'

/**
 * Modal "Registrar movimiento" (spec frontend §5/§6): bodega (solo activas,
 * BR-03), tipo ENTRADA/SALIDA/AJUSTE, cantidad (cliente espejo de BR-05:
 * E/S > 0, AJUSTE ≠ 0 con concepto obligatorio) y combo válido (BR-07:
 * color/talla de los asignados a la referencia).
 *
 * Dos modos:
 * - libre (StockView): búsqueda de referencia (código/descripción) y luego
 *   colores/tallas desde GET /reference/{id}/colors y /sizes.
 * - combo fijo (panel Stock de ReferenceDetailView): referencia/color/talla
 *   bloqueados y precargados desde la celda de la matriz.
 */
const REFERENCE_SEARCH_DEBOUNCE_MS = 400

const props = defineProps({
  isVisible: { type: Boolean, default: false },
  // Bodegas ACTIVAS para el select (BR-03: las inactivas no reciben movimientos).
  warehouses: { type: Array, default: () => [] },
  // Prefill del combo: { id_warehouse, reference, id_reference, id_color, color_code, color_name, id_size, size_name }
  prefill: { type: Object, default: () => ({}) },
  // Modo combo fijo: bloquea referencia/color/talla (detalle de referencia).
  fixedCombo: { type: Boolean, default: false },
  // Opciones de color/talla del modo fijo (colors/sizes de la referencia ya cargada).
  fixedColors: { type: Array, default: () => [] },
  fixedSizes: { type: Array, default: () => [] }
})
const emit = defineEmits(['close', 'saved'])

const stockStore = useStockStore()
const referenceStore = useReferenceStore()

const draft = ref(defaultDraft())
const saving = ref(false)
const colorOptions = ref([])
const sizeOptions = ref([])
const loadingCombo = ref(false)
const referenceSearch = ref('')
const referenceResults = ref([])
const searchingReferences = ref(false)
let searchDebounce = null

function defaultDraft() {
  return {
    id_warehouse: null,
    id_reference: null,
    reference_label: '',
    id_color: null,
    id_size: null,
    movement_type: 'ENTRADA',
    quantity: '',
    concept: ''
  }
}

const isAdjustment = computed(() => draft.value.movement_type === 'AJUSTE')

const applyPrefill = () => {
  const prefill = props.prefill || {}
  draft.value = {
    ...defaultDraft(),
    id_warehouse: prefill.id_warehouse ?? null,
    id_reference: prefill.id_reference ?? null,
    reference_label: prefill.reference || '',
    id_color: prefill.id_color ?? null,
    id_size: prefill.id_size ?? null
  }
  referenceSearch.value = ''
  referenceResults.value = []
  if (props.fixedCombo) {
    colorOptions.value = [...props.fixedColors]
    sizeOptions.value = [...props.fixedSizes]
  } else if (draft.value.id_reference) {
    // Combo prellenado desde una fila de inventario: carga sus colores/tallas.
    loadComboOptions(draft.value.id_reference)
  } else {
    colorOptions.value = []
    sizeOptions.value = []
  }
}

watch(
  () => props.isVisible,
  (visible) => {
    if (visible) applyPrefill()
  }
)

const loadComboOptions = async (idReference) => {
  loadingCombo.value = true
  try {
    const [colors, sizes] = await Promise.all([
      stockStore.fetchReferenceColors(idReference),
      stockStore.fetchReferenceSizes(idReference)
    ])
    colorOptions.value = colors
    sizeOptions.value = sizes
  } catch {
    colorOptions.value = []
    sizeOptions.value = []
    alertService.generalError('Los colores y tallas de la referencia no se pudieron cargar')
  } finally {
    loadingCombo.value = false
  }
}

const onSearchInput = () => {
  clearTimeout(searchDebounce)
  searchDebounce = setTimeout(() => {
    searchDebounce = null
    searchReferences()
  }, REFERENCE_SEARCH_DEBOUNCE_MS)
}

const searchReferences = async () => {
  const term = referenceSearch.value.trim()
  if (!term) {
    referenceResults.value = []
    return
  }
  searchingReferences.value = true
  try {
    referenceResults.value = await referenceStore.fetchReferences({ search: term, limit: 20 })
  } catch {
    referenceResults.value = []
  } finally {
    searchingReferences.value = false
  }
}

const selectReference = (referenceItem) => {
  draft.value.id_reference = referenceItem.id_reference
  draft.value.reference_label = referenceItem.reference
  draft.value.id_color = null
  draft.value.id_size = null
  referenceResults.value = []
  referenceSearch.value = ''
  loadComboOptions(referenceItem.id_reference)
}

const clearReference = () => {
  draft.value.id_reference = null
  draft.value.reference_label = ''
  draft.value.id_color = null
  draft.value.id_size = null
  colorOptions.value = []
  sizeOptions.value = []
}

const submit = async () => {
  const validationError = validateMovementDraft({
    id_warehouse: draft.value.id_warehouse,
    id_reference: draft.value.id_reference,
    id_color: draft.value.id_color,
    id_size: draft.value.id_size,
    movement_type: draft.value.movement_type,
    quantity: draft.value.quantity,
    concept: draft.value.concept
  })
  if (validationError) {
    alertService.generalError(validationError)
    return
  }
  const concept = draft.value.concept.trim()
  saving.value = true
  try {
    await stockStore.createMovement({
      id_warehouse: draft.value.id_warehouse,
      id_reference: draft.value.id_reference,
      id_color: draft.value.id_color,
      id_size: draft.value.id_size,
      movement_type: draft.value.movement_type,
      quantity: Number(draft.value.quantity),
      concept: concept ? concept : null
    })
    alertService.generalSucces('Movimiento registrado correctamente')
    emit('saved')
    emit('close')
  } catch (error) {
    // BR-06 (no negatividad) y BR-07 (combo inválido) llegan como 400 con
    // el detalle del backend; el AJUSTE sin concepto como 422 de FastAPI.
    const detail = error?.response?.data?.detail
    if (typeof detail === 'string') {
      alertService.generalError(detail)
    } else if (Array.isArray(detail)) {
      const lines = detail
        .map(
          (item) => `- ${Array.isArray(item.loc) ? item.loc.join(' > ') : item.loc}: ${item.msg}`
        )
        .join('\n')
      alertService.generalError(`Error ${error.response.status} — ${lines}`)
    } else {
      alertService.generalError('El movimiento no pudo registrarse')
    }
  } finally {
    saving.value = false
  }
}

onBeforeUnmount(() => {
  clearTimeout(searchDebounce)
  searchDebounce = null
})
</script>

<template>
  <div v-if="isVisible" class="modal-overlay" @click.self="emit('close')">
    <div class="movement-modal">
      <header class="modal-head">
        <h3 class="modal-title">Registrar movimiento de stock</h3>
        <button class="btn btn-sm btn-secondary" title="Cerrar" @click="emit('close')">✕</button>
      </header>

      <div class="modal-body">
        <div class="form-field">
          <label class="field-label" for="movement-warehouse">Bodega *</label>
          <select id="movement-warehouse" v-model="draft.id_warehouse" class="control-input">
            <option :value="null" disabled>Seleccione la bodega (solo activas)</option>
            <option
              v-for="warehouse in warehouses"
              :key="warehouse.id_warehouse"
              :value="warehouse.id_warehouse"
            >
              {{ warehouse.warehouse_name }}{{ warehouse.is_default ? ' (principal)' : '' }}
            </option>
          </select>
        </div>

        <div class="form-field">
          <label class="field-label" for="movement-reference">Referencia *</label>
          <div v-if="fixedCombo || draft.id_reference" class="reference-selected">
            <select
              id="movement-reference"
              v-model="draft.id_reference"
              class="control-input"
              disabled
              :title="
                fixedCombo ? 'Combo fijo (celda de la matriz de stock)' : 'Referencia seleccionada'
              "
            >
              <option :value="draft.id_reference">{{ draft.reference_label }}</option>
            </select>
            <button
              v-if="!fixedCombo"
              type="button"
              class="btn btn-sm btn-secondary change-btn"
              @click="clearReference"
            >
              Cambiar
            </button>
          </div>
          <template v-else>
            <input
              v-model="referenceSearch"
              class="control-input"
              type="search"
              maxlength="100"
              placeholder="Buscar por código o descripción..."
              @input="onSearchInput"
            />
            <p v-if="searchingReferences" class="field-hint">Buscando referencias...</p>
            <ul v-else-if="referenceResults.length > 0" class="reference-results">
              <li v-for="item in referenceResults" :key="item.id_reference">
                <button type="button" class="reference-option" @click="selectReference(item)">
                  <strong>{{ item.reference }}</strong>
                  <span>{{ item.description || 'Sin descripción' }}</span>
                </button>
              </li>
            </ul>
          </template>
        </div>

        <div class="form-row">
          <div class="form-field">
            <label class="field-label" for="movement-color">Color *</label>
            <select
              id="movement-color"
              v-model="draft.id_color"
              class="control-input"
              :disabled="fixedCombo || !draft.id_reference"
            >
              <option :value="null" disabled>
                {{ draft.id_reference ? 'Seleccione el color' : 'Primero la referencia' }}
              </option>
              <option v-for="color in colorOptions" :key="color.id_color" :value="color.id_color">
                {{ color.color_code }} · {{ color.color_name }}
              </option>
            </select>
          </div>
          <div class="form-field">
            <label class="field-label" for="movement-size">Talla *</label>
            <select
              id="movement-size"
              v-model="draft.id_size"
              class="control-input"
              :disabled="fixedCombo || !draft.id_reference"
            >
              <option :value="null" disabled>
                {{ draft.id_reference ? 'Seleccione la talla' : 'Primero la referencia' }}
              </option>
              <option v-for="size in sizeOptions" :key="size.id_size" :value="size.id_size">
                {{ size.size_name }}
              </option>
            </select>
          </div>
        </div>

        <div class="form-row">
          <div class="form-field">
            <label class="field-label" for="movement-type">Tipo *</label>
            <select id="movement-type" v-model="draft.movement_type" class="control-input">
              <option v-for="type in MOVEMENT_TYPES" :key="type" :value="type">{{ type }}</option>
            </select>
          </div>
          <div class="form-field">
            <label class="field-label" for="movement-quantity">Cantidad *</label>
            <input
              id="movement-quantity"
              v-model="draft.quantity"
              class="control-input"
              type="number"
              step="1"
              placeholder="Ej: 10"
            />
          </div>
        </div>

        <div class="form-field">
          <label class="field-label" for="movement-concept">
            Concepto {{ isAdjustment ? '* (obligatorio para AJUSTE)' : '(opcional)' }}
          </label>
          <input
            id="movement-concept"
            v-model="draft.concept"
            class="control-input"
            maxlength="200"
            placeholder="Ej: Recepción de mercancía, corrección de conteo..."
          />
        </div>

        <p class="modal-note">
          ENTRADA/SALIDA reciben cantidades positivas (la SALIDA resta); AJUSTE admite enteros con
          signo (negativo resta) y exige concepto. El kardex es inmutable: las correcciones se hacen
          con AJUSTE (BR-05).
        </p>
      </div>

      <footer class="modal-foot">
        <button class="btn btn-secondary" :disabled="saving" @click="emit('close')">
          Cancelar
        </button>
        <button class="btn btn-primary" :disabled="saving || loadingCombo" @click="submit">
          {{ saving ? 'Registrando...' : 'Registrar' }}
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background-color: var(--background-transparency, rgba(0, 0, 0, 0.5));
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1200;
}

.movement-modal {
  background-color: var(--color-surface-card, #ffffff);
  color: var(--color-text-primary, #070707);
  border-radius: 10px;
  width: min(560px, 92vw);
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 10px 30px var(--shadow, rgba(0, 0, 0, 0.25));
  animation: modal-fade 0.2s ease-out;
}

@keyframes modal-fade {
  from {
    opacity: 0;
    transform: scale(0.97);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
}

.modal-title {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  text-align: left;
}

.modal-body {
  padding: 16px 20px;
  overflow-y: auto;
}

.form-row {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}

.form-row .form-field {
  flex: 1 1 180px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 14px;
  min-width: 0;
}

.field-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-secondary, #616161);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.field-hint {
  margin: 0;
  font-size: 12px;
  color: var(--color-text-secondary, #616161);
  text-align: left;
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

.control-input:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.reference-selected {
  display: flex;
  align-items: center;
  gap: 8px;
}

.reference-selected .control-input {
  flex: 1 1 auto;
}

.change-btn {
  flex: 0 0 auto;
}

.reference-results {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-radius: 6px;
  max-height: 180px;
  overflow-y: auto;
}

.reference-option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  box-sizing: border-box;
  text-align: left;
  background: transparent;
  color: var(--color-text-primary, #070707);
  border: none;
  border-bottom: 1px solid var(--color-border, rgba(97, 97, 97, 0.1));
  border-radius: 0;
  padding: 8px 12px;
  font-size: 13px;
  cursor: pointer;
}

.reference-option:hover {
  background: var(--color-brand-light, rgba(3, 101, 140, 0.08));
}

.reference-option span {
  font-weight: normal;
  color: var(--color-text-secondary, #616161);
}

.modal-note {
  margin: 4px 0 0 0;
  font-size: 12px;
  color: var(--color-text-secondary, #616161);
  text-align: left;
  background: var(--color-surface, #f9f9f9);
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-radius: 6px;
  padding: 8px 10px;
}

.modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px 16px 20px;
  border-top: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
}
</style>
