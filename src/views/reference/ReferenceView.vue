<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useReferenceStore } from '@/stores/referenceStore'
import { brandService } from '@/services/brandService'
import { collectionService } from '@/services/collectionService'
import { alertService } from '@/services/alertService'
import { formatters } from '@/plugins/formatters'

const router = useRouter()
const referenceStore = useReferenceStore()

const brands = ref([])
const collections = ref([])
const search = ref('')
const skip = ref(0)
const limit = ref(50)
const hasMore = ref(false)
const loadingData = ref(false)

const filteredReferences = computed(() => {
  const term = search.value.trim().toLowerCase()
  if (!term) return referenceStore.references
  return referenceStore.references.filter((reference) =>
    (reference.reference || '').toLowerCase().includes(term)
  )
})

const brandName = (idBrand) => {
  const brand = brands.value.find((b) => b.id_brand === idBrand)
  return brand ? brand.brand_name : `Marca ${idBrand}`
}

const collectionName = (idCollection) => {
  if (!idCollection) return '—'
  const collection = collections.value.find((c) => c.id_collection === idCollection)
  return collection ? collection.short_collection_name : `Colección ${idCollection}`
}

const countColors = (reference) => (reference.colors || []).length
const countSizes = (reference) => (reference.sizes || []).length

const loadReferences = async () => {
  loadingData.value = true
  try {
    const references = await referenceStore.fetchReferences(skip.value, limit.value)
    hasMore.value = (references || []).length === limit.value
  } catch {
    alertService.generalError('Las referencias no se pudieron cargar')
  } finally {
    loadingData.value = false
  }
}

const loadCatalogs = async () => {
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
}

const prevPage = () => {
  skip.value = Math.max(0, skip.value - limit.value)
  loadReferences()
}

const nextPage = () => {
  skip.value = skip.value + limit.value
  loadReferences()
}

const goToCreate = () => {
  router.push('/referenceForm')
}

const goToBulkUpload = () => {
  router.push('/bulkUpload/references')
}

const goToDetail = (idReference) => {
  router.push(`/reference/${idReference}`)
}

const goToEdit = (idReference) => {
  router.push(`/referenceForm/${idReference}`)
}

onMounted(() => {
  loadReferences()
  loadCatalogs()
})
</script>

<template>
  <div class="list-page">
    <div class="page-header">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Referencias</h2>
      </div>
      <div class="actions-bar">
        <button class="btn btn-secondary" @click="goToBulkUpload">Carga masiva</button>
        <button class="btn btn-primary" @click="goToCreate">Nueva referencia</button>
      </div>
    </div>

    <div class="filters-bar">
      <input
        v-model="search"
        class="search-input"
        placeholder="Buscar por código de referencia..."
      />
    </div>

    <div v-if="filteredReferences.length > 0" class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Referencia</th>
            <th>Marca</th>
            <th>Género</th>
            <th>Colección</th>
            <th># Colores</th>
            <th># Tallas</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="reference in filteredReferences" :key="reference.id_reference">
            <td>{{ reference.reference }}</td>
            <td>{{ brandName(reference.id_brand) }}</td>
            <td>{{ formatters.formatterGender(reference.gender) }}</td>
            <td>{{ collectionName(reference.id_collection) }}</td>
            <td>{{ countColors(reference) }}</td>
            <td>{{ countSizes(reference) }}</td>
            <td class="actions-cell">
              <button class="btn btn-sm btn-secondary" @click="goToDetail(reference.id_reference)">
                Ver
              </button>
              <button class="btn btn-sm btn-secondary" @click="goToEdit(reference.id_reference)">
                Editar
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="empty-state">
      {{ loadingData ? 'Cargando referencias...' : 'No hay referencias para mostrar.' }}
    </p>

    <div class="pagination-bar">
      <button class="btn btn-sm btn-secondary" :disabled="skip === 0" @click="prevPage">
        Anterior
      </button>
      <span class="pagination-info">Página {{ skip / limit + 1 }}</span>
      <button class="btn btn-sm btn-secondary" :disabled="!hasMore" @click="nextPage">
        Siguiente
      </button>
    </div>
  </div>
</template>

<style scoped>
.list-page {
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
  padding: 24px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 24px;
}

.actions-bar {
  padding: 0;
}

.filters-bar {
  margin-bottom: 16px;
}

/* Búsqueda normalizada: sin el margin global del input ni el rebote del
   content-box, para que no invada el título ni los botones vecinos. */
.search-input {
  box-sizing: border-box;
  width: 100%;
  max-width: 360px;
  min-width: 0;
  margin: 0;
}

/* Tabla de 7 columnas: scroll horizontal contenido, nunca desborda la página. */
.table-wrap {
  overflow-x: auto;
  width: 100%;
}

.actions-cell {
  white-space: nowrap;
}

.pagination-bar {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
  padding: 16px 0;
}

.pagination-info {
  font-size: 14px;
  color: var(--color-text-secondary, #616161);
}

.empty-state {
  text-align: center;
  padding: 32px 16px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
  font-size: 14px;
}

@media (max-width: 768px) {
  .list-page {
    padding: 20px;
  }

  .page-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }
}
</style>
