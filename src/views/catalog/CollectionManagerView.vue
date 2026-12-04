<script setup>
import { ref, computed, onMounted } from 'vue'
import { useCollectionStore } from '@/stores/collectionStore'
import { alertService } from '@/services/alertService'
import {
  defaultCollectionForm,
  matchesCollectionSearch,
  normalizeCollectionForm,
  validateCollectionForm
} from './collectionValidation.js'

const store = useCollectionStore()

const newCollection = ref(defaultCollectionForm())
const errors = ref({})
const editingId = ref(null)
const editDraft = ref(defaultCollectionForm())
const editErrors = ref({})
const searchQuery = ref('')

/** Listado filtrado EN CLIENTE por el buscador del panel (RF-06, v1.1). */
const filteredCollections = computed(() =>
  store.collections.filter((collection) => matchesCollectionSearch(collection, searchQuery.value))
)

const clearSearch = () => {
  searchQuery.value = ''
}

const addCollection = async () => {
  errors.value = validateCollectionForm(newCollection.value, store.collections, null)
  if (Object.keys(errors.value).length > 0) {
    alertService.generalError(Object.values(errors.value)[0])
    return
  }
  const confirmation = await alertService.createElement('Colección')
  if (confirmation.isConfirmed !== true) return
  try {
    await store.createCollection(normalizeCollectionForm(newCollection.value))
    alertService.generalSucces('Colección creada correctamente')
    newCollection.value = defaultCollectionForm()
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalError(
        error.response?.data?.detail || 'Ya existe una colección con ese nombre corto'
      )
    } else if (error.response?.status === 422) {
      alertService.generalError('Datos inválidos: revise los campos')
    } else {
      alertService.generalError('La colección no pudo crearse')
    }
  }
}

const startEdit = (collection) => {
  editingId.value = collection.id_collection
  editErrors.value = {}
  editDraft.value = {
    id_line: collection.id_line,
    collection_name: collection.collection_name,
    short_collection_name: collection.short_collection_name,
    year: collection.year,
    quarter: collection.quarter
  }
}

const cancelEdit = () => {
  editingId.value = null
  editErrors.value = {}
}

const saveEdit = async (collection) => {
  editErrors.value = validateCollectionForm(
    editDraft.value,
    store.collections,
    collection.id_collection
  )
  if (Object.keys(editErrors.value).length > 0) {
    alertService.generalError(Object.values(editErrors.value)[0])
    return
  }
  try {
    await store.updateCollection(collection.id_collection, normalizeCollectionForm(editDraft.value))
    editingId.value = null
    alertService.generalSucces('Colección actualizada correctamente')
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalError(
        error.response?.data?.detail || 'Ya existe una colección con ese nombre corto'
      )
    } else if (error.response?.status === 404) {
      alertService.generalError('La colección ya no existe')
      await store.fetchCollections()
    } else {
      alertService.generalError('La colección no pudo actualizarse')
    }
  }
}

const removeCollection = async (collection) => {
  const confirmation = await alertService.deleteElement(collection.id_collection, 'Colección')
  if (confirmation.isConfirmed !== true) return
  try {
    await store.deleteCollection(collection.id_collection)
    alertService.generalSucces('Colección eliminada correctamente')
  } catch (error) {
    if (error.response?.status === 409) {
      alertService.generalWarning(
        'Colección en uso',
        'La colección está asociada a referencias o viajes de cliente y no puede eliminarse.'
      )
    } else if (error.response?.status === 404) {
      alertService.generalError('La colección ya no existe')
      await store.fetchCollections()
    } else {
      alertService.generalError('La colección no pudo eliminarse')
    }
  }
}

onMounted(async () => {
  const [collectionsResult, linesResult] = await Promise.allSettled([
    store.fetchCollections(),
    store.fetchLines()
  ])
  if (collectionsResult.status === 'rejected') {
    alertService.generalError('Las colecciones no se pudieron cargar')
  }
  if (linesResult.status === 'rejected') {
    alertService.generalError('Las líneas no se pudieron cargar')
  }
})
</script>

<template>
  <div class="manager-page">
    <header class="page-header">
      <h1 class="page-title">Colecciones</h1>
      <p class="page-subtitle">
        El <strong>nombre corto</strong> es único en el sistema (máx. 10 caracteres); el nombre es
        informativo (máx. 30). Cada colección pertenece a una línea, un año y un trimestre.
      </p>
    </header>

    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Crear Colección</h2>
      </div>
      <form class="add-form" @submit.prevent="addCollection">
        <div class="form-row">
          <div class="form-field">
            <label class="field-label" for="new-collection-line">Línea</label>
            <select id="new-collection-line" v-model="newCollection.id_line" class="control-input">
              <option value="">Seleccione una línea</option>
              <option v-for="line in store.lines" :key="line.id_line" :value="line.id_line">
                {{ line.line_name }}
              </option>
            </select>
          </div>
          <div class="form-field">
            <label class="field-label" for="new-collection-name">Nombre</label>
            <input
              id="new-collection-name"
              v-model="newCollection.collection_name"
              class="control-input"
              placeholder="Nombre (máx. 30)"
              maxlength="30"
            />
          </div>
          <div class="form-field">
            <label class="field-label" for="new-collection-short">Nombre corto</label>
            <input
              id="new-collection-short"
              v-model="newCollection.short_collection_name"
              class="control-input"
              placeholder="Nombre corto (máx. 10)"
              maxlength="10"
            />
          </div>
          <div class="form-field">
            <label class="field-label" for="new-collection-year">Año</label>
            <input
              id="new-collection-year"
              v-model="newCollection.year"
              class="control-input"
              type="number"
              min="2018"
            />
          </div>
          <div class="form-field">
            <label class="field-label" for="new-collection-quarter">Trimestre</label>
            <select
              id="new-collection-quarter"
              v-model="newCollection.quarter"
              class="control-input"
            >
              <option v-for="q in [1, 2, 3, 4]" :key="q" :value="q">Trimestre {{ q }}</option>
            </select>
          </div>
          <div class="form-field form-submit">
            <button type="submit" class="btn btn-primary" :disabled="store.loading">Crear</button>
          </div>
        </div>
      </form>
    </section>

    <section class="panel">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Colecciones Existentes</h2>
        <span class="panel-count">
          <template v-if="searchQuery.trim()">
            {{ filteredCollections.length }} de {{ store.collections.length }} colecciones
          </template>
          <template v-else>{{ store.collections.length }} colecciones</template>
        </span>
      </div>

      <div class="form-row search-row">
        <div class="form-field">
          <label class="field-label" for="collection-search">Buscar</label>
          <input
            id="collection-search"
            v-model="searchQuery"
            class="control-input"
            placeholder="Buscar por nombre corto, nombre, línea, año o trimestre..."
          />
        </div>
        <div class="form-field form-submit">
          <button v-if="searchQuery.trim()" class="btn btn-outline" @click="clearSearch">
            Limpiar
          </button>
        </div>
      </div>

      <div v-if="filteredCollections.length > 0" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nombre corto</th>
              <th>Nombre</th>
              <th>Línea</th>
              <th>Año</th>
              <th>Trimestre</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="collection in filteredCollections" :key="collection.id_collection">
              <template v-if="editingId !== collection.id_collection">
                <td>{{ collection.short_collection_name }}</td>
                <td>{{ collection.collection_name }}</td>
                <td>{{ collection.line?.line_name }}</td>
                <td>{{ collection.year }}</td>
                <td>{{ collection.quarter }}</td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-secondary" @click="startEdit(collection)">
                    Editar
                  </button>
                  <button class="btn btn-sm btn-danger" @click="removeCollection(collection)">
                    Eliminar
                  </button>
                </td>
              </template>
              <template v-else>
                <td>
                  <input
                    v-model="editDraft.short_collection_name"
                    class="edit-input"
                    maxlength="10"
                  />
                </td>
                <td>
                  <input v-model="editDraft.collection_name" class="edit-input" maxlength="30" />
                </td>
                <td>
                  <select v-model="editDraft.id_line" class="edit-input">
                    <option v-for="line in store.lines" :key="line.id_line" :value="line.id_line">
                      {{ line.line_name }}
                    </option>
                  </select>
                </td>
                <td>
                  <input v-model="editDraft.year" class="edit-input" type="number" min="2018" />
                </td>
                <td>
                  <select v-model="editDraft.quarter" class="edit-input">
                    <option v-for="q in [1, 2, 3, 4]" :key="q" :value="q">Trimestre {{ q }}</option>
                  </select>
                </td>
                <td class="actions-cell">
                  <button
                    class="btn btn-sm btn-primary"
                    :disabled="store.loading"
                    @click="saveEdit(collection)"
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
      <p v-else-if="store.collections.length === 0" class="empty-state">
        No hay colecciones registradas.
      </p>
      <p v-else class="empty-state">No hay colecciones que coincidan con la búsqueda.</p>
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

/* Fila de búsqueda (RF-06): respira antes del listado. */
.search-row {
  margin-bottom: 16px;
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
