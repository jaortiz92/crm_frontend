<script setup>
import { ref, computed, onMounted } from 'vue'
import axiosInstance from '@/plugins/axios'
import { useSizeStore } from '@/stores/sizeStore'
import { alertService } from '@/services/alertService'

const sizeStore = useSizeStore()

/* ---------- Sección A: catálogo de tallas ---------- */
const newSize = ref({ size_name: '', numeric_value: '', position: 0 })
const editingId = ref(null)
const editDraft = ref({ size_name: '', numeric_value: '', position: 0 })

const startEdit = (size) => {
  editingId.value = size.id_size
  editDraft.value = {
    size_name: size.size_name,
    numeric_value: size.numeric_value === null ? '' : String(size.numeric_value),
    position: size.position
  }
}

const cancelEdit = () => {
  editingId.value = null
}

const parseNumeric = (raw) => {
  if (raw === '' || raw === null || raw === undefined) return null
  const parsed = Number(raw)
  return isNaN(parsed) ? null : parsed
}

const addSize = async () => {
  const sizeName = newSize.value.size_name.trim()
  if (!sizeName) {
    alertService.generalError('El nombre de la talla es requerido')
    return
  }
  const confirmation = await alertService.createElement('Talla')
  if (confirmation.isConfirmed !== true) return
  try {
    await sizeStore.createSize({
      size_name: sizeName,
      numeric_value: parseNumeric(newSize.value.numeric_value),
      position: Number(newSize.value.position) || 0,
      is_active: true
    })
    alertService.generalSucces('Talla creada correctamente')
    newSize.value = { size_name: '', numeric_value: '', position: 0 }
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalError(
        error.response?.data?.detail || 'Ya existe una talla con ese nombre'
      )
    } else {
      alertService.generalError(error.response?.data?.detail || 'La talla no pudo crearse')
    }
  }
}

const saveEdit = async (size) => {
  const sizeName = editDraft.value.size_name.trim()
  if (!sizeName) {
    alertService.generalError('El nombre de la talla es requerido')
    return
  }
  try {
    await sizeStore.updateSize(size.id_size, {
      size_name: sizeName,
      numeric_value: parseNumeric(editDraft.value.numeric_value),
      position: Number(editDraft.value.position) || 0,
      is_active: size.is_active
    })
    editingId.value = null
    alertService.generalSucces('Talla actualizada correctamente')
    await loadScale()
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalError(
        error.response?.data?.detail || 'Ya existe una talla con ese nombre'
      )
    } else {
      alertService.generalError(error.response?.data?.detail || 'La talla no pudo actualizarse')
    }
  }
}

const toggleSize = async (size) => {
  try {
    await sizeStore.updateSize(size.id_size, {
      size_name: size.size_name,
      numeric_value: size.numeric_value,
      position: size.position,
      is_active: !size.is_active
    })
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'No se pudo cambiar el estado')
    await sizeStore.fetchSizes()
  }
}

const removeSize = async (size) => {
  const confirmation = await alertService.deleteElement(size.id_size, 'Talla')
  if (confirmation.isConfirmed !== true) return
  try {
    await sizeStore.deleteSize(size.id_size)
    alertService.generalSucces('Talla eliminada correctamente')
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalWarning(
        'Talla en uso',
        'La talla está en escalas, referencias o precios y no puede eliminarse. Desactívela para retirarla de los formularios.'
      )
    } else {
      alertService.generalError(error.response?.data?.detail || 'La talla no pudo eliminarse')
    }
  }
}

/* ---------- Sección B: escala por línea ---------- */
const lines = ref([])
const idLine = ref('')
const scaleSizes = ref([])
const scaleDirty = ref(false)
const addSizeId = ref('')

const scaleLineName = computed(() => {
  const line = lines.value.find((l) => l.id_line === Number(idLine.value))
  return line ? line.line_name : ''
})

const addableSizes = computed(() =>
  sizeStore.activeSizes.filter(
    (size) => !scaleSizes.value.some((scaleSize) => scaleSize.id_size === size.id_size)
  )
)

const loadLines = async () => {
  try {
    const response = await axiosInstance.get('/line/?skip=0&limit=100')
    lines.value = response.data
  } catch {
    alertService.generalError('Las líneas no se pudieron cargar')
  }
}

const loadScale = async () => {
  if (!idLine.value) {
    scaleSizes.value = []
    scaleDirty.value = false
    return
  }
  try {
    const scale = await sizeStore.fetchLineScale(idLine.value)
    scaleSizes.value = (scale?.sizes || []).map((size) => ({ ...size }))
    scaleDirty.value = false
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'La escala no se pudo cargar')
    scaleSizes.value = []
  }
}

const onLineChange = () => {
  rangeSizes.value = null
  loadScale()
}

const moveItem = (index, direction) => {
  const target = index + direction
  if (target < 0 || target >= scaleSizes.value.length) return
  const list = [...scaleSizes.value]
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
  scaleSizes.value = list
  scaleDirty.value = true
}

const removeItem = (index) => {
  const list = [...scaleSizes.value]
  list.splice(index, 1)
  scaleSizes.value = list
  scaleDirty.value = true
}

const addItemToScale = () => {
  const idSize = Number(addSizeId.value)
  const size = sizeStore.activeSizes.find((s) => s.id_size === idSize)
  if (!size) return
  if (scaleSizes.value.some((scaleSize) => scaleSize.id_size === idSize)) return
  scaleSizes.value = [...scaleSizes.value, { ...size }]
  scaleDirty.value = true
  addSizeId.value = ''
}

const saveScale = async () => {
  if (!idLine.value) return
  try {
    await sizeStore.setLineScale(
      idLine.value,
      scaleSizes.value.map((size) => size.id_size)
    )
    scaleDirty.value = false
    alertService.generalSucces('Escala guardada correctamente')
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'La escala no pudo guardarse')
  }
}

/* ---------- Sección C: preview de rango ---------- */
const rangeFrom = ref('')
const rangeTo = ref('')
const rangeSizes = ref(null)
const resolving = ref(false)

const resolvePreview = async () => {
  if (!idLine.value) {
    alertService.generalError('Seleccione una línea primero')
    return
  }
  const from = parseNumeric(rangeFrom.value)
  const to = parseNumeric(rangeTo.value)
  if (from === null || to === null) {
    alertService.generalError('Indique el rango (desde/hasta) con valores numéricos')
    return
  }
  if (from > to) {
    alertService.generalError('Rango inválido: "desde" debe ser menor o igual que "hasta"')
    return
  }
  resolving.value = true
  try {
    const result = await sizeStore.resolveRange(idLine.value, from, to)
    rangeSizes.value = result?.sizes || []
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'El rango no pudo resolverse')
    rangeSizes.value = []
  } finally {
    resolving.value = false
  }
}

onMounted(() => {
  sizeStore.fetchSizes().catch(() => {
    alertService.generalError('Las tallas no se pudieron cargar')
  })
  loadLines()
})
</script>

<template>
  <div class="manager-page">
    <header class="page-header">
      <h1 class="page-title">Catálogo de Tallas</h1>
      <p class="page-subtitle">
        Las tallas son globales; la disponibilidad por línea se define con la
        <strong>escala</strong> (sección Escala por Línea).
      </p>
    </header>

    <!-- Sección A: CRUD de tallas -->
    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Crear Talla</h2>
      </div>
      <form class="add-form" @submit.prevent="addSize">
        <div class="form-row">
          <div class="form-field">
            <label class="field-label" for="new-size-name">Nombre</label>
            <input
              id="new-size-name"
              v-model="newSize.size_name"
              class="control-input"
              placeholder="Ej: Z16, 3F, MEDIO"
              maxlength="10"
            />
          </div>
          <div class="form-field">
            <label class="field-label" for="new-size-numeric">Valor numérico</label>
            <input
              id="new-size-numeric"
              v-model="newSize.numeric_value"
              class="control-input"
              type="number"
              step="any"
              placeholder="Se deriva del nombre si se deja vacío"
            />
          </div>
          <div class="form-field">
            <label class="field-label" for="new-size-position">Posición</label>
            <input
              id="new-size-position"
              v-model="newSize.position"
              class="control-input"
              type="number"
            />
          </div>
          <div class="form-field form-submit">
            <button type="submit" class="btn btn-primary">Crear</button>
          </div>
        </div>
      </form>
    </section>

    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Tallas</h2>
        <span class="panel-count">{{ sizeStore.sizes.length }} tallas</span>
      </div>

      <div v-if="sizeStore.sizes.length > 0" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Valor numérico</th>
              <th>Posición</th>
              <th>Activo</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="size in sizeStore.sizes" :key="size.id_size">
              <template v-if="editingId !== size.id_size">
                <td>{{ size.size_name }}</td>
                <td>{{ size.numeric_value }}</td>
                <td>{{ size.position }}</td>
                <td>
                  <input
                    type="checkbox"
                    :checked="size.is_active"
                    @change="toggleSize(size)"
                    title="Activar/Inactivar talla"
                  />
                </td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-secondary" @click="startEdit(size)">Editar</button>
                  <button class="btn btn-sm btn-danger" @click="removeSize(size)">Eliminar</button>
                </td>
              </template>
              <template v-else>
                <td>
                  <input v-model="editDraft.size_name" class="edit-input" maxlength="10" />
                </td>
                <td>
                  <input
                    v-model="editDraft.numeric_value"
                    class="edit-input"
                    type="number"
                    step="any"
                  />
                </td>
                <td>
                  <input v-model="editDraft.position" class="edit-input" type="number" />
                </td>
                <td>
                  <input type="checkbox" :checked="size.is_active" disabled />
                </td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-primary" @click="saveEdit(size)">Guardar</button>
                  <button class="btn btn-sm btn-secondary" @click="cancelEdit">Cancelar</button>
                </td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="empty-state">No hay tallas configuradas.</p>
    </section>

    <!-- Sección B: escala por línea -->
    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Escala por Línea</h2>
        <span class="panel-hint">El orden de la lista es la posición de la escala</span>
      </div>

      <div class="scale-controls">
        <div class="form-field">
          <label class="field-label" for="line-select">Línea</label>
          <select id="line-select" v-model="idLine" class="control-input" @change="onLineChange">
            <option value="" disabled>Seleccione una línea</option>
            <option v-for="line in lines" :key="line.id_line" :value="line.id_line">
              {{ line.line_name }}
            </option>
          </select>
        </div>
        <div class="form-field add-size-field">
          <label class="field-label" for="add-size-select">Agregar talla</label>
          <select
            id="add-size-select"
            v-model="addSizeId"
            class="control-input"
            :disabled="!idLine"
          >
            <option value="" disabled>Tallas activas disponibles</option>
            <option v-for="size in addableSizes" :key="size.id_size" :value="size.id_size">
              {{ size.size_name }}
            </option>
          </select>
        </div>
        <div class="form-field form-submit">
          <button class="btn btn-outline" :disabled="!idLine || !addSizeId" @click="addItemToScale">
            +
          </button>
        </div>
      </div>

      <template v-if="idLine">
        <p v-if="scaleSizes.length === 0" class="scale-warning">
          La línea <strong>{{ scaleLineName }}</strong> no tiene tallas asignadas. Agregue tallas y
          guarde la escala para que las referencias de sus marcas puedan usarlas.
        </p>
        <ol v-else class="scale-list">
          <li v-for="(size, index) in scaleSizes" :key="size.id_size" class="scale-item">
            <span class="scale-name">{{ size.size_name }}</span>
            <span v-if="size.numeric_value !== null" class="scale-numeric"
              >({{ size.numeric_value }})</span
            >
            <span class="scale-actions">
              <button
                class="btn btn-sm btn-secondary"
                :disabled="index === 0"
                @click="moveItem(index, -1)"
              >
                ↑
              </button>
              <button
                class="btn btn-sm btn-secondary"
                :disabled="index === scaleSizes.length - 1"
                @click="moveItem(index, 1)"
              >
                ↓
              </button>
              <button class="btn btn-sm btn-danger" @click="removeItem(index)">×</button>
            </span>
          </li>
        </ol>
        <div class="actions-bar">
          <button class="btn btn-primary" :disabled="!scaleDirty" @click="saveScale">
            Guardar escala
          </button>
        </div>
        <p v-if="scaleDirty" class="scale-dirty-hint">Hay cambios sin guardar en la escala.</p>
      </template>
      <p v-else class="empty-state">Seleccione una línea para administrar su escala.</p>
    </section>

    <!-- Sección C: preview de rango -->
    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Preview de Rango</h2>
        <span class="panel-hint"
          >Validación pre-carga: tallas que asignaría un Excel con ese rango</span
        >
      </div>

      <div class="scale-controls">
        <div class="form-field">
          <label class="field-label" for="range-from">Desde</label>
          <input
            id="range-from"
            v-model="rangeFrom"
            class="control-input"
            type="number"
            step="any"
            placeholder="Ej: 16"
          />
        </div>
        <div class="form-field">
          <label class="field-label" for="range-to">Hasta</label>
          <input
            id="range-to"
            v-model="rangeTo"
            class="control-input"
            type="number"
            step="any"
            placeholder="Ej: 22"
          />
        </div>
        <div class="form-field form-submit">
          <button class="btn btn-primary" :disabled="!idLine || resolving" @click="resolvePreview">
            Previsualizar
          </button>
        </div>
      </div>

      <template v-if="rangeSizes !== null">
        <p v-if="rangeSizes.length === 0" class="scale-warning">
          El rango no asigna ninguna talla existente de la escala de la línea.
        </p>
        <div v-else class="range-result">
          <span v-for="size in rangeSizes" :key="size.id_size" class="range-chip">
            {{ size.size_name }}
          </span>
        </div>
        <p class="panel-hint">
          Solo se usan tallas existentes de la escala (nunca se crean tallas por un rango).
        </p>
      </template>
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

.panel-hint {
  font-size: 13px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
  font-style: italic;
}

.add-form {
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0;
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
  flex: 1 1 180px;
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
   el contenedor flex ni se monte sobre los controles vecinos (el input/select
   global es content-box con margin 5px). */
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

/* Checkbox de la columna Activo: sin el width/min-width/margin del input
   global, que infla la celda y descuadra la fila. */
.table-wrap input[type='checkbox'] {
  box-sizing: border-box;
  width: 16px;
  height: 16px;
  min-width: 16px;
  max-width: none;
  margin: 0;
  accent-color: var(--color-brand, #03658c);
  cursor: pointer;
}

.edit-input {
  box-sizing: border-box;
  width: 100%;
  min-width: 110px;
  max-width: 180px;
  margin: 0;
  padding: 6px 10px;
  font-size: 14px;
  border: 1px solid var(--color-border-strong, rgba(97, 97, 97, 0.3));
  border-radius: 6px;
  background: var(--color-surface-card, #ffffff);
}

.edit-input:focus {
  outline: none;
  border-color: var(--color-brand, #03658c);
  box-shadow: 0 0 0 3px rgba(3, 101, 140, 0.12);
}

.actions-cell {
  white-space: nowrap;
}

.scale-controls {
  display: flex;
  align-items: flex-end;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.add-size-field {
  flex: 1 1 220px;
}

/* Escalas largas: alto contenido y con scroll propio, para no estirar el
   panel indefinidamente. */
.scale-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  counter-reset: scale;
  max-height: 320px;
  overflow-y: auto;
}

.scale-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  background: var(--color-surface-card, #ffffff);
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.12));
  border-radius: 8px;
}

.scale-item::before {
  counter-increment: scale;
  content: counter(scale);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--color-brand, #03658c);
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
}

.scale-name {
  font-size: 15px;
  font-weight: 500;
  color: var(--color-text-primary, #070707);
}

.scale-numeric {
  font-size: 13px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
}

.scale-actions {
  display: flex;
  gap: 6px;
  margin-left: auto;
}

.scale-warning {
  padding: 12px 14px;
  border: 1px solid rgba(226, 165, 13, 0.4);
  border-radius: 8px;
  background: rgba(226, 165, 13, 0.08);
  color: var(--color-text-secondary, #616161);
  font-size: 14px;
  margin: 0 0 12px 0;
}

.scale-dirty-hint {
  font-size: 13px;
  color: var(--color-warning, #e2a50d);
  text-align: right;
  margin: 4px 0 0 0;
}

.range-result {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.range-chip {
  display: inline-flex;
  align-items: center;
  padding: 5px 12px;
  border-radius: 16px;
  background: rgba(3, 101, 140, 0.08);
  color: var(--color-brand, #03658c);
  font-size: 14px;
  font-weight: 500;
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
