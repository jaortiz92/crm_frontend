<script setup>
import { ref, onMounted } from 'vue'
import { useColorStore } from '@/stores/colorStore'
import { alertService } from '@/services/alertService'

const colorStore = useColorStore()

const newColor = ref({ color_code: '', color_name: '' })
const editingId = ref(null)
const editDraft = ref({ color_code: '', color_name: '' })

const startEdit = (color) => {
  editingId.value = color.id_color
  editDraft.value = { color_code: color.color_code, color_name: color.color_name }
}

const cancelEdit = () => {
  editingId.value = null
}

const addColor = async () => {
  const colorCode = newColor.value.color_code.trim()
  const colorName = newColor.value.color_name.trim()
  if (!colorCode || !colorName) {
    alertService.generalError('El código y el nombre del color son requeridos')
    return
  }
  const confirmation = await alertService.createElement('Color')
  if (confirmation.isConfirmed !== true) return
  try {
    await colorStore.createColor({
      color_code: colorCode,
      color_name: colorName,
      is_active: true
    })
    alertService.generalSucces('Color creado correctamente')
    newColor.value = { color_code: '', color_name: '' }
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalError(error.response?.data?.detail || 'Ya existe un color con ese código')
    } else {
      alertService.generalError(error.response?.data?.detail || 'El color no pudo crearse')
    }
  }
}

const saveEdit = async (color) => {
  const colorCode = editDraft.value.color_code.trim()
  const colorName = editDraft.value.color_name.trim()
  if (!colorCode || !colorName) {
    alertService.generalError('El código y el nombre del color son requeridos')
    return
  }
  try {
    await colorStore.updateColor(color.id_color, {
      color_code: colorCode,
      color_name: colorName,
      is_active: color.is_active
    })
    editingId.value = null
    alertService.generalSucces('Color actualizado correctamente')
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalError(error.response?.data?.detail || 'Ya existe un color con ese código')
    } else {
      alertService.generalError(error.response?.data?.detail || 'El color no pudo actualizarse')
    }
  }
}

const toggleColor = async (color) => {
  try {
    await colorStore.toggleActive(color)
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'No se pudo cambiar el estado')
    await colorStore.fetchColors()
  }
}

const removeColor = async (color) => {
  const confirmation = await alertService.deleteElement(color.id_color, 'Color')
  if (confirmation.isConfirmed !== true) return
  try {
    await colorStore.deleteColor(color.id_color)
    alertService.generalSucces('Color eliminado correctamente')
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalWarning(
        'Color en uso',
        'El color está asociado a referencias y no puede eliminarse. Desactive la casilla "Activo" para retirarlo de los formularios.'
      )
    } else {
      alertService.generalError(error.response?.data?.detail || 'El color no pudo eliminarse')
    }
  }
}

onMounted(() => {
  colorStore.fetchColors().catch(() => {
    alertService.generalError('Los colores no se pudieron cargar')
  })
})
</script>

<template>
  <div class="manager-page">
    <header class="page-header">
      <h1 class="page-title">Catálogo de Colores</h1>
      <p class="page-subtitle">
        El <strong>código</strong> es único en el sistema; el <strong>nombre</strong> es informativo
        y puede repetirse (ej. varios códigos llamados "NEGRO").
      </p>
    </header>

    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Crear Color</h2>
      </div>
      <form class="add-form" @submit.prevent="addColor">
        <div class="form-row">
          <div class="form-field">
            <label class="field-label" for="new-color-code">Código</label>
            <input
              id="new-color-code"
              v-model="newColor.color_code"
              class="control-input"
              placeholder="Ej: 1000 o 123EEE"
              maxlength="30"
            />
          </div>
          <div class="form-field">
            <label class="field-label" for="new-color-name">Nombre</label>
            <input
              id="new-color-name"
              v-model="newColor.color_name"
              class="control-input"
              placeholder="Ej: NEGRO"
              maxlength="100"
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
        <h2 class="section-title">Colores</h2>
        <span class="panel-count">{{ colorStore.colors.length }} colores</span>
      </div>

      <div v-if="colorStore.colors.length > 0" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Código</th>
              <th>Nombre</th>
              <th>Activo</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="color in colorStore.colors" :key="color.id_color">
              <template v-if="editingId !== color.id_color">
                <td>{{ color.color_code }}</td>
                <td>{{ color.color_name }}</td>
                <td>
                  <input
                    type="checkbox"
                    :checked="color.is_active"
                    @change="toggleColor(color)"
                    title="Activar/Inactivar color"
                  />
                </td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-secondary" @click="startEdit(color)">Editar</button>
                  <button class="btn btn-sm btn-danger" @click="removeColor(color)">
                    Eliminar
                  </button>
                </td>
              </template>
              <template v-else>
                <td>
                  <input v-model="editDraft.color_code" class="edit-input" maxlength="30" />
                </td>
                <td>
                  <input v-model="editDraft.color_name" class="edit-input" maxlength="100" />
                </td>
                <td>
                  <input type="checkbox" :checked="color.is_active" disabled />
                </td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-primary" @click="saveEdit(color)">Guardar</button>
                  <button class="btn btn-sm btn-secondary" @click="cancelEdit">Cancelar</button>
                </td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="empty-state">No hay colores configurados.</p>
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
   el contenedor flex ni se monte sobre los controles vecinos (el input global
   es content-box con margin 5px). */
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
