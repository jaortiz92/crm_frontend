<script setup>
import { reactive, ref, watch } from 'vue'
import { useCostCenterStore } from '@/stores/costCenterStore.js'
import { alertService } from '@/services/alertService.js'

/**
 * CostCenterFormModal — creación/edición de CECO (Especificación 08 §4.4;
 * padre 06 FE-CC-06). Patrón del hermano `FinancingCreditFormModal.vue`.
 *
 * Campos (BR-CC-02): código (req, max 20), nombre (req, max 120), zona/
 * área/línea (selects OPCIONALES con "— Sin asignar —" = null, labels
 * `zone_name`/`area_name`/`line_name`), activo (default true) y
 * descripción opcional. Validación 100 % cliente (requeridos + longitudes
 * + trim) antes de enviar; sin llamadas al BE para validar.
 *
 * Mapeo de errores de guardado por CONTEXTO (spec 08 §5): 400 (FK inválida)
 * y 409 (código duplicado — texto legado "already registered") se muestran
 * DENTRO del modal sin cerrarlo (AC-08); 403 → toast de permisos; 404 →
 * toast + refetch del listado. El modo edit precarga la fila y el código
 * sigue editable (BR-CC-01 con autoexclusión en el BE).
 */
const props = defineProps({
  visible: { type: Boolean, default: false },
  mode: { type: String, default: 'create' },
  costCenter: { type: Object, default: null },
  catalogs: {
    type: Object,
    default: () => ({ zones: [], areas: [], lines: [] })
  }
})
const emit = defineEmits(['close', 'saved'])

const store = useCostCenterStore()

const blankForm = () => ({
  cost_center_code: '',
  cost_center_name: '',
  id_zone: null,
  id_area: null,
  id_line: null,
  is_active: true,
  description: ''
})

const form = reactive(blankForm())
const saving = ref(false)
const errorMessage = ref('')
const fieldErrors = ref({})

const isEdit = () => props.mode === 'edit' && props.costCenter

watch(
  () => [props.visible, props.costCenter],
  ([open]) => {
    if (!open) return
    Object.assign(form, blankForm())
    errorMessage.value = ''
    fieldErrors.value = {}
    if (isEdit()) {
      form.cost_center_code = props.costCenter.cost_center_code ?? ''
      form.cost_center_name = props.costCenter.cost_center_name ?? ''
      form.id_zone = props.costCenter.id_zone ?? null
      form.id_area = props.costCenter.id_area ?? null
      form.id_line = props.costCenter.id_line ?? null
      form.is_active = props.costCenter.is_active !== false
      form.description = props.costCenter.description ?? ''
    }
  },
  { immediate: true }
)

function close() {
  if (saving.value) return
  emit('close')
}

/**
 * Validación cliente (BR-CC-02): requeridos + longitudes. El trim del
 * código/nombre ocurre aquí y en `makePayload`.
 * @returns {boolean}
 */
function validate() {
  const errors = {}
  const code = form.cost_center_code.trim()
  const name = form.cost_center_name.trim()
  if (!code) errors.cost_center_code = 'El código es obligatorio.'
  else if (code.length > 20) errors.cost_center_code = 'El código no puede superar 20 caracteres.'
  if (!name) errors.cost_center_name = 'El nombre es obligatorio.'
  else if (name.length > 120) errors.cost_center_name = 'El nombre no puede superar 120 caracteres.'
  if (Object.keys(errors).length) {
    fieldErrors.value = errors
    errorMessage.value = 'Revise los campos obligatorios antes de continuar.'
    return false
  }
  fieldErrors.value = {}
  return true
}

/** Payload `CostCenterCreate` (snake_case, spec 07 §4). */
function makePayload() {
  return {
    cost_center_code: form.cost_center_code.trim(),
    cost_center_name: form.cost_center_name.trim(),
    id_zone: form.id_zone == null ? null : Number(form.id_zone),
    id_area: form.id_area == null ? null : Number(form.id_area),
    id_line: form.id_line == null ? null : Number(form.id_line),
    is_active: form.is_active === true,
    description: form.description.trim() || null
  }
}

/**
 * Mapeo por contexto del error de guardado (spec 08 §5): el 409 legado
 * ("already registered") se traduce a duplicado legible; el 400 muestra el
 * `detail` del BE; el 403/404 se tuestean (permisos / dato ya no existe).
 * @param {import('axios').AxiosError} err
 * @returns {void}
 */
function handleSaveError(err) {
  const status = err?.response?.status
  const detail = err?.response?.data?.detail
  const detailText = typeof detail === 'string' ? detail : ''
  if (status === 409) {
    errorMessage.value = /already registered/i.test(detailText)
      ? 'Ya existe un centro de costo con ese código.'
      : detailText || 'Conflicto al guardar el centro de costo.'
    return
  }
  if (status === 400) {
    errorMessage.value = detailText || 'Datos inválidos: revise los valores enviados.'
    return
  }
  if (status === 403) {
    alertService.generalError('No tiene permisos para gestionar centros de costo.')
    return
  }
  if (status === 404) {
    alertService.generalError('El centro de costo ya no existe.')
    void store.fetchCostCenters()
    emit('close')
    return
  }
  if (!err?.response) {
    errorMessage.value = 'Sin conexión con el servidor. Reintente.'
    return
  }
  errorMessage.value = 'No se pudo guardar el centro de costo. Reintente.'
}

async function submit() {
  if (saving.value || !validate()) return
  saving.value = true
  errorMessage.value = ''
  try {
    const payload = makePayload()
    if (isEdit()) {
      await store.update(props.costCenter.id_cost_center, payload)
    } else {
      await store.create(payload)
    }
    emit('saved')
  } catch (err) {
    handleSaveError(err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="visible" class="cc-overlay" @mousedown.self="close">
    <section class="cc-dialog" role="dialog" aria-modal="true" aria-labelledby="cc-form-title">
      <header class="cc-header">
        <div>
          <h2 id="cc-form-title">
            {{ isEdit() ? 'Editar Centro de Costo' : 'Nuevo Centro de Costo' }}
          </h2>
          <p>Catálogo maestro CECO — la validación final la hace el backend.</p>
        </div>
        <button type="button" class="cc-close" aria-label="Cerrar" :disabled="saving" @click="close">
          ×
        </button>
      </header>

      <div class="cc-body">
        <fieldset class="cc-grid" :disabled="saving">
          <label class="cc-field">
            <span>Código *</span>
            <input
              v-model="form.cost_center_code"
              type="text"
              maxlength="20"
              autocomplete="off"
              :aria-invalid="Boolean(fieldErrors.cost_center_code)"
            />
            <small v-if="fieldErrors.cost_center_code">{{ fieldErrors.cost_center_code }}</small>
            <small v-else>Código único alineado al sistema contable (máx. 20).</small>
          </label>

          <label class="cc-field">
            <span>Nombre *</span>
            <input
              v-model="form.cost_center_name"
              type="text"
              maxlength="120"
              autocomplete="off"
              :aria-invalid="Boolean(fieldErrors.cost_center_name)"
            />
            <small v-if="fieldErrors.cost_center_name">{{ fieldErrors.cost_center_name }}</small>
            <small v-else>Nombre descriptivo del centro (máx. 120).</small>
          </label>

          <label class="cc-field">
            <span>Zona</span>
            <select v-model="form.id_zone">
              <option :value="null">— Sin asignar —</option>
              <option v-for="zone in catalogs.zones" :key="zone.id_zone" :value="zone.id_zone">
                {{ zone.zone_name }}
              </option>
            </select>
          </label>

          <label class="cc-field">
            <span>Área</span>
            <select v-model="form.id_area">
              <option :value="null">— Sin asignar —</option>
              <option v-for="area in catalogs.areas" :key="area.id_area" :value="area.id_area">
                {{ area.area_name }}
              </option>
            </select>
          </label>

          <label class="cc-field">
            <span>Línea</span>
            <select v-model="form.id_line">
              <option :value="null">— Sin asignar —</option>
              <option v-for="line in catalogs.lines" :key="line.id_line" :value="line.id_line">
                {{ line.line_name }}
              </option>
            </select>
          </label>

          <label class="cc-field cc-field-check">
            <span>Activo</span>
            <input v-model="form.is_active" type="checkbox" />
            <small>Desactivado sigue resolviendo etiquetas, solo deja de listar en nuevos usos.</small>
          </label>

          <label class="cc-field cc-field-wide">
            <span>Descripción</span>
            <textarea v-model="form.description" rows="3" placeholder="Notas internas (opcional)" />
          </label>
        </fieldset>

        <p v-if="errorMessage" class="cc-error" role="alert" aria-live="polite">
          {{ errorMessage }}
        </p>
      </div>

      <footer class="cc-footer">
        <button type="button" class="btn btn-secondary" :disabled="saving" @click="close">
          Cancelar
        </button>
        <button type="button" class="btn btn-primary" :disabled="saving" @click="submit">
          <span v-if="saving" class="cc-spinner" aria-hidden="true"></span>
          {{ saving ? 'Guardando…' : isEdit() ? 'Guardar cambios' : 'Crear centro de costo' }}
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.cc-overlay {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: var(--background-transparency, rgba(7, 7, 7, 0.58));
}
.cc-dialog {
  display: flex;
  flex-direction: column;
  width: min(640px, 96vw);
  max-height: min(88vh, 760px);
  overflow: hidden;
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.2));
  border-radius: 10px;
  background: var(--color-surface-card, #fff);
  color: var(--color-text-primary, #111);
  box-shadow: 0 12px 32px #0003;
}
.cc-header,
.cc-footer {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  border-bottom: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
}
.cc-header h2 {
  margin: 0;
  font-size: 1.05rem;
}
.cc-header p {
  margin: 4px 0 0;
  color: var(--color-text-secondary, #555);
  font-size: 0.78rem;
}
.cc-close {
  border: 0;
  background: none;
  color: inherit;
  font-size: 1.5rem;
  cursor: pointer;
}
.cc-body {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 20px;
}
.cc-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  border: 0;
}
.cc-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  font-size: 0.78rem;
}
.cc-field > span {
  font-weight: 600;
  color: var(--color-text-secondary, #555);
}
.cc-field input,
.cc-field select,
.cc-field textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 9px;
  border: 1px solid var(--color-border-strong, rgba(97, 97, 97, 0.3));
  border-radius: 6px;
  background: var(--color-surface, #f7f7f7);
  color: var(--color-text-primary, #111);
  font: inherit;
}
.cc-field textarea {
  resize: vertical;
}
.cc-field [aria-invalid='true'] {
  border-color: #c53030;
}
.cc-field small {
  font-size: 0.69rem;
  line-height: 1.4;
  color: var(--color-text-muted, #777);
}
.cc-field-check input {
  width: auto;
  align-self: flex-start;
}
.cc-field-wide {
  grid-column: 1 / -1;
}
.cc-error {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid rgba(197, 48, 48, 0.35);
  border-left: 4px solid #c53030;
  border-radius: 7px;
  background: rgba(197, 48, 48, 0.08);
  font-size: 0.78rem;
  line-height: 1.5;
  color: #9b2222;
  overflow-wrap: anywhere;
}
.cc-footer {
  justify-content: flex-end;
  border-top: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-bottom: 0;
  background: var(--color-surface, #f7f7f7);
}
.cc-spinner {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 2px solid #8884;
  border-top-color: currentcolor;
  border-radius: 50%;
  animation: cc-spin 0.8s linear infinite;
}
@keyframes cc-spin {
  to {
    transform: rotate(360deg);
  }
}
:global(:root[data-theme='dark']) .cc-error {
  color: #ffb3b3;
}
@media (max-width: 640px) {
  .cc-grid {
    grid-template-columns: 1fr;
  }
}
</style>
