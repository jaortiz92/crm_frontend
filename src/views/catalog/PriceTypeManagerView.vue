<script setup>
import { ref, onMounted } from 'vue'
import { usePriceTypeStore } from '@/stores/priceTypeStore'
import { alertService } from '@/services/alertService'

const priceTypeStore = usePriceTypeStore()

const newType = ref({ type_name: '', description: '' })
const editingId = ref(null)
const editDraft = ref({ type_name: '', description: '' })

const startEdit = (type) => {
  editingId.value = type.id_price_type
  editDraft.value = { type_name: type.type_name, description: type.description || '' }
}

const cancelEdit = () => {
  editingId.value = null
}

const addType = async () => {
  const typeName = newType.value.type_name.trim()
  if (!typeName) {
    alertService.generalError('El nombre del tipo de precio es requerido')
    return
  }
  const confirmation = await alertService.createElement('Tipo de precio')
  if (confirmation.isConfirmed !== true) return
  try {
    await priceTypeStore.createPriceType({
      type_name: typeName,
      description: newType.value.description.trim() || null,
      is_active: true
    })
    alertService.generalSucces('Tipo de precio creado correctamente')
    newType.value = { type_name: '', description: '' }
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalError(
        error.response?.data?.detail || 'Ya existe un tipo de precio con ese nombre'
      )
    } else {
      alertService.generalError(error.response?.data?.detail || 'El tipo de precio no pudo crearse')
    }
  }
}

const saveEdit = async (type) => {
  const typeName = editDraft.value.type_name.trim()
  if (!typeName) {
    alertService.generalError('El nombre del tipo de precio es requerido')
    return
  }
  try {
    await priceTypeStore.updatePriceType(type.id_price_type, {
      type_name: typeName,
      description: editDraft.value.description.trim() || null,
      is_active: type.is_active
    })
    editingId.value = null
    alertService.generalSucces('Tipo de precio actualizado correctamente')
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalError(
        error.response?.data?.detail || 'Ya existe un tipo de precio con ese nombre'
      )
    } else {
      alertService.generalError(
        error.response?.data?.detail || 'El tipo de precio no pudo actualizarse'
      )
    }
  }
}

const toggleType = async (type) => {
  try {
    await priceTypeStore.toggleActive(type)
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'No se pudo cambiar el estado')
    await priceTypeStore.fetchPriceTypes()
  }
}

const removeType = async (type) => {
  const confirmation = await alertService.deleteElement(type.id_price_type, 'Tipo de precio')
  if (confirmation.isConfirmed !== true) return
  try {
    await priceTypeStore.deletePriceType(type.id_price_type)
    alertService.generalSucces('Tipo de precio eliminado correctamente')
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalWarning(
        'Tipo de precio en uso',
        'El tipo de precio tiene precios asociados y no puede eliminarse. Desactívelo para retirarlo de la matriz de precios.'
      )
    } else {
      alertService.generalError(
        error.response?.data?.detail || 'El tipo de precio no pudo eliminarse'
      )
    }
  }
}

onMounted(() => {
  priceTypeStore.fetchPriceTypes().catch(() => {
    alertService.generalError('Los tipos de precio no se pudieron cargar')
  })
})
</script>

<template>
  <div class="manager-page">
    <header class="page-header">
      <h1 class="page-title">Tipos de Precio</h1>
      <p class="page-subtitle">
        Catálogo extensible: los tipos futuros (mayorista, etc.) se agregan aquí como registros, sin
        cambios del sistema.
      </p>
    </header>

    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Crear Tipo de Precio</h2>
      </div>
      <form class="add-form" @submit.prevent="addType">
        <div class="form-row">
          <div class="form-field">
            <label class="field-label" for="new-type-name">Nombre</label>
            <input
              id="new-type-name"
              v-model="newType.type_name"
              class="control-input"
              placeholder="Ej: PRECIO_VENTA"
              maxlength="50"
            />
          </div>
          <div class="form-field description-field">
            <label class="field-label" for="new-type-description">Descripción</label>
            <input
              id="new-type-description"
              v-model="newType.description"
              class="control-input"
              placeholder="Ej: Precio de venta"
              maxlength="200"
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
        <h2 class="section-title">Tipos de Precio</h2>
        <span class="panel-count">{{ priceTypeStore.priceTypes.length }} tipos</span>
      </div>

      <div v-if="priceTypeStore.priceTypes.length > 0" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Descripción</th>
              <th>Activo</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="type in priceTypeStore.priceTypes" :key="type.id_price_type">
              <template v-if="editingId !== type.id_price_type">
                <td>{{ type.type_name }}</td>
                <td>{{ type.description }}</td>
                <td>
                  <input
                    type="checkbox"
                    :checked="type.is_active"
                    @change="toggleType(type)"
                    title="Activar/Inactivar tipo"
                  />
                </td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-secondary" @click="startEdit(type)">Editar</button>
                  <button class="btn btn-sm btn-danger" @click="removeType(type)">Eliminar</button>
                </td>
              </template>
              <template v-else>
                <td>
                  <input v-model="editDraft.type_name" class="edit-input" maxlength="50" />
                </td>
                <td>
                  <input v-model="editDraft.description" class="edit-input" maxlength="200" />
                </td>
                <td>
                  <input type="checkbox" :checked="type.is_active" disabled />
                </td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-primary" @click="saveEdit(type)">Guardar</button>
                  <button class="btn btn-sm btn-secondary" @click="cancelEdit">Cancelar</button>
                </td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="empty-state">No hay tipos de precio configurados.</p>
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

.description-field {
  flex: 1 1 240px;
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
   el contenedor flex ni se monte sobre los controles vecinos. */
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
  min-width: 120px;
  max-width: 240px;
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
