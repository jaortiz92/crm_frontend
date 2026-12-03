<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useReferenceStore } from '@/stores/referenceStore'
import { useColorStore } from '@/stores/colorStore'
import { useSizeStore } from '@/stores/sizeStore'
import { brandService } from '@/services/brandService'
import { collectionService } from '@/services/collectionService'
import { alertService } from '@/services/alertService'

const route = useRoute()
const router = useRouter()
const referenceStore = useReferenceStore()
const colorStore = useColorStore()
const sizeStore = useSizeStore()

const idReference = route.params.id ? Number(route.params.id) : null
const isEdit = idReference !== null

const form = ref({
  reference: '',
  id_brand: null,
  description: '',
  gender: '',
  id_collection: null
})
const brands = ref([])
const collections = ref([])
const selectedColors = ref([])
const selectedSizes = ref([])
const colorSearch = ref('')
const lineScale = ref([])
const lineScaleName = ref('')
const scaleLoaded = ref(false)
const saving = ref(false)

const genderOptions = [
  { value: 0, label: 'U - Unisex' },
  { value: 1, label: 'M - Masculino' },
  { value: 2, label: 'F - Femenino' }
]

const filteredColors = computed(() => {
  const term = colorSearch.value.trim().toLowerCase()
  if (!term) return colorStore.activeColors
  return colorStore.activeColors.filter(
    (color) =>
      color.color_code.toLowerCase().includes(term) || color.color_name.toLowerCase().includes(term)
  )
})

const selectedBrand = computed(() =>
  brands.value.find((brand) => brand.id_brand === form.value.id_brand)
)

const loadScaleForBrand = async () => {
  scaleLoaded.value = false
  lineScale.value = []
  lineScaleName.value = ''
  const idLine = selectedBrand.value?.id_line
  if (!form.value.id_brand || !idLine) {
    scaleLoaded.value = true
    return
  }
  try {
    const scale = await sizeStore.fetchLineScale(idLine)
    lineScale.value = scale?.sizes || []
    lineScaleName.value = scale?.line_name || ''
    // Al cambiar de marca solo se permiten las tallas de la escala de su línea
    // (BR-03): se descartan selecciones fuera de la nueva escala.
    selectedSizes.value = selectedSizes.value.filter((idSize) =>
      lineScale.value.some((size) => size.id_size === idSize)
    )
  } catch (error) {
    alertService.generalError(
      error.response?.data?.detail || 'La escala de la línea no se pudo cargar'
    )
  } finally {
    scaleLoaded.value = true
  }
}

watch(
  () => form.value.id_brand,
  () => {
    loadScaleForBrand()
  }
)

const save = async () => {
  const referenceCode = form.value.reference.trim()
  if (!referenceCode) {
    alertService.generalError('El código de la referencia es requerido')
    return
  }
  if (!form.value.id_brand) {
    alertService.generalError('La marca es requerida')
    return
  }
  if (form.value.gender === '' || form.value.gender === null) {
    alertService.generalError('El género es requerido (U/M/F)')
    return
  }

  const confirmation = isEdit
    ? await alertService.updateElement(idReference, 'Referencia')
    : await alertService.createElement('Referencia')
  if (confirmation.isConfirmed !== true) return

  saving.value = true
  const payload = {
    reference: referenceCode,
    id_brand: form.value.id_brand,
    description: form.value.description.trim() || null,
    gender: form.value.gender,
    // value_base deprecado (BR-13): no se pide; se envía 0 por compatibilidad.
    value_base: 0,
    id_collection: form.value.id_collection || null
  }

  try {
    const savedReference = isEdit
      ? await referenceStore.updateReference(idReference, payload)
      : await referenceStore.createReference(payload)
    const idSaved = savedReference.id_reference

    await referenceStore.assignColors(idSaved, selectedColors.value)
    await referenceStore.assignSizes(idSaved, selectedSizes.value)

    alertService.generalSucces(
      isEdit
        ? `La referencia fue actualizada exitosamente`
        : `La referencia fue creada exitosamente con el ID ${idSaved}`
    )
    router.push(`/reference/${idSaved}`)
  } catch (error) {
    const detail = error.response?.data?.detail
    if (Array.isArray(detail)) {
      alertService.generalError('Datos inválidos: revise los campos del formulario')
    } else {
      alertService.generalError(detail || 'La referencia no pudo guardarse')
    }
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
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

  colorStore.fetchColors().catch(() => {
    alertService.generalError('Los colores no se pudieron cargar')
  })

  if (isEdit) {
    try {
      const reference = await referenceStore.fetchReference(idReference)
      form.value = {
        reference: reference.reference,
        id_brand: reference.id_brand,
        description: reference.description || '',
        gender: reference.gender,
        id_collection: reference.id_collection
      }
      selectedColors.value = (reference.colors || []).map((color) => color.id_color)
      selectedSizes.value = (reference.sizes || []).map((size) => size.id_size)
    } catch {
      alertService.generalError('La referencia no se pudo cargar')
      router.push('/reference')
    }
  }
})
</script>

<template>
  <div class="form-page">
    <div class="section-header">
      <div class="section-accent"></div>
      <h2 class="section-title">
        {{ isEdit ? `Actualizar Referencia: ID ${idReference}` : 'Crear Referencia' }}
      </h2>
    </div>

    <form class="reference-form" @submit.prevent="save">
      <div class="form-grid">
        <div class="form-field">
          <label for="reference-code">Referencia (código) *</label>
          <input
            id="reference-code"
            v-model="form.reference"
            placeholder="Ej: 123"
            maxlength="100"
            required
          />
        </div>
        <div class="form-field">
          <label for="reference-brand">Marca *</label>
          <select id="reference-brand" v-model="form.id_brand" required>
            <option :value="null" disabled>Seleccione una marca</option>
            <option v-for="brand in brands" :key="brand.id_brand" :value="brand.id_brand">
              {{ brand.brand_name }}
            </option>
          </select>
        </div>
        <div class="form-field">
          <label for="reference-gender">Género *</label>
          <select id="reference-gender" v-model="form.gender" required>
            <option :value="''" disabled>Seleccione el género</option>
            <option v-for="option in genderOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </div>
        <div class="form-field">
          <label for="reference-collection">Colección (temporada base)</label>
          <select id="reference-collection" v-model="form.id_collection">
            <option :value="null">Sin colección</option>
            <option
              v-for="collection in collections"
              :key="collection.id_collection"
              :value="collection.id_collection"
            >
              {{ collection.short_collection_name }} - {{ collection.year }}
            </option>
          </select>
        </div>
      </div>
      <div class="form-field">
        <label for="reference-description">Descripción</label>
        <textarea
          id="reference-description"
          v-model="form.description"
          placeholder="Descripción de la referencia (opcional)"
          maxlength="500"
        ></textarea>
      </div>

      <div class="assignments-header">
        <div class="section-header">
          <div class="section-accent"></div>
          <h3 class="section-subtitle">Colores</h3>
        </div>
        <p class="hint">
          El <strong>código</strong> identifica el color (único); el nombre es informativo.
        </p>
        <input
          v-model="colorSearch"
          class="color-search"
          placeholder="Buscar color por código o nombre..."
        />
        <div class="checkbox-grid">
          <label v-for="color in filteredColors" :key="color.id_color" class="checkbox-item">
            <input type="checkbox" :value="color.id_color" v-model="selectedColors" />
            <span class="checkbox-label">{{ color.color_code }} · {{ color.color_name }}</span>
          </label>
        </div>
        <p v-if="filteredColors.length === 0" class="empty-state">
          No hay colores activos que coincidan con la búsqueda.
        </p>
      </div>

      <div class="assignments-header">
        <div class="section-header">
          <div class="section-accent"></div>
          <h3 class="section-subtitle">Tallas</h3>
        </div>
        <p v-if="!form.id_brand" class="hint">
          Seleccione una marca para cargar las tallas de su línea.
        </p>
        <template v-else-if="!scaleLoaded">
          <p class="hint">Cargando la escala de la línea...</p>
        </template>
        <template v-else>
          <p v-if="lineScale.length === 0" class="scale-warning">
            La línea <strong>{{ lineScaleName || 'de esta marca' }}</strong>
            no tiene escala configurada. Configure la escala en Catálogos → Tallas antes de asignar
            tallas a las referencias de esta marca.
          </p>
          <div v-else class="checkbox-grid">
            <label v-for="size in lineScale" :key="size.id_size" class="checkbox-item">
              <input type="checkbox" :value="size.id_size" v-model="selectedSizes" />
              <span class="checkbox-label">{{ size.size_name }}</span>
            </label>
          </div>
          <p class="hint">
            Solo se ofrecen las tallas de la escala de la línea de la marca
            {{ selectedBrand ? `(${selectedBrand.brand_name})` : '' }}.
          </p>
        </template>
      </div>

      <div class="actions-bar">
        <button type="button" class="btn btn-secondary" @click="router.push('/reference')">
          Cancelar
        </button>
        <button type="submit" class="btn btn-primary" :disabled="saving">Guardar</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.form-page {
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
  padding: 24px;
}

.section-subtitle {
  font-size: 17px;
  font-weight: 600;
  color: var(--color-text-primary, #070707);
  margin: 0;
  text-align: left;
}

.reference-form {
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0;
}

/* Normalización de controles del formulario: el input/select/textarea global
   es content-box con width: 100% y margin 5px, lo que hace que cada control
   rebase su celda del grid y roce/monte los vecinos. Con border-box y margin 0
   el gutter de 16px del grid queda limpio en todos los tamaños. */
.reference-form input,
.reference-form select,
.reference-form textarea {
  box-sizing: border-box;
  margin: 0;
  max-width: none;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  margin-bottom: 16px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  text-align: left;
}

.form-field label {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-secondary, #616161);
  min-width: 0;
}

.assignments-header {
  margin: 24px 0 12px 0;
  padding-top: 16px;
  border-top: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
}

.hint {
  font-size: 13px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
  margin: 0 0 10px 0;
  text-align: left;
}

.scale-warning {
  padding: 12px 14px;
  border: 1px solid rgba(226, 165, 13, 0.4);
  border-radius: 8px;
  background: rgba(226, 165, 13, 0.08);
  color: var(--color-text-secondary, #616161);
  font-size: 14px;
  margin: 0 0 10px 0;
}

.color-search {
  box-sizing: border-box;
  width: 100%;
  max-width: 360px;
  min-width: 0;
  margin: 0 0 12px 0;
}

.checkbox-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  /* Catálogos masivos (cientos de colores): la lista queda contenida con
     scroll propio en lugar de estirar el formulario indefinidamente. */
  max-height: 240px;
  overflow-y: auto;
  padding: 2px;
}

.checkbox-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.2));
  border-radius: 16px;
  cursor: pointer;
  width: auto;
  min-width: 0;
}

.checkbox-item:hover {
  border-color: var(--color-brand, #03658c);
}

.checkbox-item input[type='checkbox'] {
  box-sizing: border-box;
  width: 16px;
  height: 16px;
  min-width: 16px;
  max-width: none;
  margin: 0;
  accent-color: var(--color-brand, #03658c);
  cursor: pointer;
}

.checkbox-label {
  font-size: 13px;
  color: var(--color-text-primary, #070707);
  white-space: nowrap;
}

.empty-state {
  font-size: 14px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
  padding: 12px 0;
}

.actions-bar {
  padding: 16px 0 0 0;
}

@media (max-width: 768px) {
  .form-page {
    padding: 20px;
  }
}
</style>
