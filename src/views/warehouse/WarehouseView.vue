<script setup>
import { ref, onMounted } from 'vue'
import { useWarehouseStore } from '@/stores/warehouseStore'
import { alertService } from '@/services/alertService'

/**
 * CRUD de bodegas (spec frontend §5 · funcional RF-01, BR-01..BR-04):
 * nombre único (BR-01), badge "Principal" con acción "Marcar como
 * principal" (BR-04, el backend retira la marca de las demás), toggle de
 * activa (BR-02/BR-03: la baja operativa es is_active=false; una inactiva
 * no recibe movimientos pero su kardex sigue consultable) y DELETE con el
 * detalle del 400 en el toast (BR-02).
 */
const warehouseStore = useWarehouseStore()

const newWarehouse = ref({ warehouse_name: '', description: '' })
const editingId = ref(null)
const editDraft = ref({ warehouse_name: '', description: '' })

/** Payload completo del PUT (el backend reemplaza los campos del WarehouseCreate). */
const fullPayload = (warehouse, changes = {}) => ({
  warehouse_name: warehouse.warehouse_name,
  description: warehouse.description ?? null,
  is_default: warehouse.is_default,
  is_active: warehouse.is_active,
  ...changes
})

const addWarehouse = async () => {
  const name = newWarehouse.value.warehouse_name.trim()
  if (!name) {
    alertService.generalError('El nombre de la bodega es requerido')
    return
  }
  const confirmation = await alertService.createElement('Bodega')
  if (confirmation.isConfirmed !== true) return
  try {
    await warehouseStore.createWarehouse({
      warehouse_name: name,
      description: newWarehouse.value.description.trim() || null,
      is_default: false,
      is_active: true
    })
    alertService.generalSucces('Bodega creada correctamente')
    newWarehouse.value = { warehouse_name: '', description: '' }
    await warehouseStore.fetchWarehouses()
  } catch (error) {
    // BR-01: nombre duplicado → 400 con el detalle del backend.
    alertService.generalError(error.response?.data?.detail || 'La bodega no pudo crearse')
  }
}

const startEdit = (warehouse) => {
  editingId.value = warehouse.id_warehouse
  editDraft.value = {
    warehouse_name: warehouse.warehouse_name,
    description: warehouse.description || ''
  }
}

const cancelEdit = () => {
  editingId.value = null
}

const saveEdit = async (warehouse) => {
  const name = editDraft.value.warehouse_name.trim()
  if (!name) {
    alertService.generalError('El nombre de la bodega es requerido')
    return
  }
  try {
    await warehouseStore.updateWarehouse(warehouse.id_warehouse, {
      warehouse_name: name,
      description: editDraft.value.description.trim() || null,
      is_default: warehouse.is_default,
      is_active: warehouse.is_active
    })
    editingId.value = null
    alertService.generalSucces('Bodega actualizada correctamente')
    await warehouseStore.fetchWarehouses()
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'La bodega no pudo actualizarse')
  }
}

/** BR-04: marcar principal (el backend quita is_default de las demás). */
const markDefault = async (warehouse) => {
  const confirmation = await alertService.generalQuestion(
    '¿Marcar como principal?',
    `La bodega <strong>${warehouse.warehouse_name}</strong> quedará como principal. Las reservas automáticas de los pedidos se crean en la bodega principal y las demás pierden la marca.`
  )
  if (confirmation.isConfirmed !== true) return
  try {
    await warehouseStore.setDefault(warehouse.id_warehouse, fullPayload(warehouse))
    alertService.generalSucces('Bodega marcada como principal')
    await warehouseStore.fetchWarehouses()
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'No se pudo marcar la bodega')
  }
}

/** BR-02/BR-03: la baja operativa es is_active=false (no recibe movimientos). */
const toggleActive = async (warehouse) => {
  try {
    await warehouseStore.updateWarehouse(
      warehouse.id_warehouse,
      fullPayload(warehouse, { is_active: !warehouse.is_active })
    )
    alertService.generalSucces(
      !warehouse.is_active ? 'Bodega activada' : 'Bodega inactivada (no recibe movimientos)'
    )
    await warehouseStore.fetchWarehouses()
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'No se pudo cambiar el estado')
    await warehouseStore.fetchWarehouses()
  }
}

const removeWarehouse = async (warehouse) => {
  const confirmation = await alertService.deleteElement(warehouse.id_warehouse, 'Bodega')
  if (confirmation.isConfirmed !== true) return
  try {
    await warehouseStore.removeWarehouse(warehouse.id_warehouse)
    alertService.generalSucces('Bodega eliminada correctamente')
    await warehouseStore.fetchWarehouses()
  } catch (error) {
    // BR-02: 400 con movimientos o reservas activas → detalle en el toast.
    alertService.generalError(
      error.response?.data?.detail || 'La bodega no pudo eliminarse (¿tiene movimientos?)'
    )
  }
}

onMounted(() => {
  warehouseStore.fetchWarehouses().catch(() => {
    alertService.generalError('Las bodegas no se pudieron cargar')
  })
})
</script>

<template>
  <div class="manager-page">
    <header class="page-header">
      <h1 class="page-title">Bodegas</h1>
      <p class="page-subtitle">
        El <strong>nombre</strong> es único (BR-01). Solo puede haber una bodega
        <strong>principal</strong> (BR-04): allí se crean las reservas automáticas de los pedidos.
        Una bodega con movimientos no se elimina: inactívela (BR-02) — una bodega inactiva no recibe
        movimientos pero su kardex sigue consultable (BR-03).
      </p>
    </header>

    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Crear Bodega</h2>
      </div>
      <form class="add-form" @submit.prevent="addWarehouse">
        <div class="form-row">
          <div class="form-field">
            <label class="field-label" for="new-warehouse-name">Nombre</label>
            <input
              id="new-warehouse-name"
              v-model="newWarehouse.warehouse_name"
              class="control-input"
              placeholder="Ej: Bodega Principal Medellín"
              maxlength="100"
            />
          </div>
          <div class="form-field form-field-wide">
            <label class="field-label" for="new-warehouse-description">Descripción</label>
            <input
              id="new-warehouse-description"
              v-model="newWarehouse.description"
              class="control-input"
              placeholder="Opcional (máx. 500)"
              maxlength="500"
            />
          </div>
          <div class="form-field form-submit">
            <button type="submit" class="btn btn-primary" :disabled="warehouseStore.loading">
              Crear
            </button>
          </div>
        </div>
      </form>
    </section>

    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Bodegas Existentes</h2>
        <span class="panel-count">{{ warehouseStore.warehouses.length }} bodegas</span>
      </div>

      <div v-if="warehouseStore.warehouses.length > 0" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Descripción</th>
              <th>Principal</th>
              <th>Activa</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="warehouse in warehouseStore.warehouses" :key="warehouse.id_warehouse">
              <template v-if="editingId !== warehouse.id_warehouse">
                <td>{{ warehouse.warehouse_name }}</td>
                <td>{{ warehouse.description || '—' }}</td>
                <td>
                  <span v-if="warehouse.is_default" class="default-badge">Principal</span>
                  <button v-else class="btn btn-sm btn-outline" @click="markDefault(warehouse)">
                    Marcar como principal
                  </button>
                </td>
                <td>
                  <input
                    type="checkbox"
                    :checked="warehouse.is_active"
                    @change="toggleActive(warehouse)"
                    title="Activar/Inactivar bodega"
                  />
                </td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-secondary" @click="startEdit(warehouse)">
                    Editar
                  </button>
                  <button class="btn btn-sm btn-danger" @click="removeWarehouse(warehouse)">
                    Eliminar
                  </button>
                </td>
              </template>
              <template v-else>
                <td>
                  <input v-model="editDraft.warehouse_name" class="edit-input" maxlength="100" />
                </td>
                <td>
                  <input v-model="editDraft.description" class="edit-input" maxlength="500" />
                </td>
                <td>
                  <span v-if="warehouse.is_default" class="default-badge">Principal</span>
                  <span v-else class="no-data">—</span>
                </td>
                <td>
                  <input type="checkbox" :checked="warehouse.is_active" disabled />
                </td>
                <td class="actions-cell">
                  <button
                    class="btn btn-sm btn-primary"
                    :disabled="warehouseStore.loading"
                    @click="saveEdit(warehouse)"
                  >
                    Guardar
                  </button>
                  <button class="btn btn-sm btn-secondary" @click="cancelEdit">Cancelar</button>
                </td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="empty-state">No hay bodegas configuradas.</p>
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
  flex: 1 1 200px;
  min-width: 0;
}

.form-field-wide {
  flex: 2 1 260px;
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
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.control-input:focus {
  outline: none;
  border-color: var(--color-brand, #03658c);
  box-shadow: 0 0 0 3px rgba(3, 101, 140, 0.12);
}

.table-wrap {
  overflow-x: auto;
  width: 100%;
}

/* Checkbox de la columna Activa: sin el width/margin del input global. */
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

.default-badge {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 12px;
  font-size: 12px;
  font-weight: 700;
  background: rgba(3, 101, 140, 0.1);
  color: var(--color-brand, #03658c);
}

.edit-input {
  box-sizing: border-box;
  width: 100%;
  min-width: 120px;
  max-width: 240px;
  margin: 0;
  padding: 6px 10px;
  font-size: 14px;
  border: 1px solid var(--color-border-strong, rgba(97, 97, 97, 0.3));
  border-radius: 6px;
  background: var(--color-surface-card, #ffffff);
  color: var(--color-text-primary, #070707);
}

.edit-input:focus {
  outline: none;
  border-color: var(--color-brand, #03658c);
  box-shadow: 0 0 0 3px rgba(3, 101, 140, 0.12);
}

.actions-cell {
  white-space: nowrap;
}

.no-data {
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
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
