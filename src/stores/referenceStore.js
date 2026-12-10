import { defineStore } from 'pinia'
import axiosInstance from '@/plugins/axios'
import { buildReferenceQueryParams } from '@/utils/referenceListControls'

/**
 * Store de referencias (spec: referencias-colores-tallas-precios-frontend.md §5).
 * El detalle trae colors[] y sizes[] anidados; las asignaciones se reemplazan
 * con PUT /reference/{id}/colors { id_colors } y PUT /reference/{id}/sizes
 * { id_sizes }. `value_base` está deprecado (BR-13): no se pide en el
 * formulario y se envía 0 por compatibilidad.
 *
 * `fetchReferences` (spec/05): búsqueda, filtros y orden en servidor. BR-8:
 * los parámetros vacíos (cadena vacía o null) no viajan en el query string.
 * BR-6: guard de carrera con `requestSeq`; la respuesta de una petición
 * obsoleta (se lanzó otra más reciente) NO se commitea y no apaga el loading
 * de la última.
 */
export const useReferenceStore = defineStore('referenceStore', {
  state: () => ({
    references: [],
    reference: null,
    loading: false,
    requestSeq: 0
  }),
  actions: {
    async fetchReferences({
      skip = 0,
      limit = 50,
      search = '',
      catalogSearch = '',
      idBrand = null,
      idCollection = null,
      gender = null,
      sortBy = null,
      sortOrder = 'asc'
    } = {}) {
      const seq = ++this.requestSeq
      this.loading = true
      try {
        const params = buildReferenceQueryParams({
          skip,
          limit,
          search,
          catalogSearch,
          idBrand,
          idCollection,
          gender,
          sortBy,
          sortOrder
        })
        const response = await axiosInstance.get('/reference/', { params })
        if (seq === this.requestSeq) {
          this.references = response.data
        }
        return this.references
      } finally {
        if (seq === this.requestSeq) {
          this.loading = false
        }
      }
    },
    async fetchReference(idReference) {
      this.loading = true
      try {
        const response = await axiosInstance.get(`/reference/${idReference}`)
        this.reference = response.data
        return this.reference
      } finally {
        this.loading = false
      }
    },
    async createReference(payload) {
      const response = await axiosInstance.post('/reference/', payload)
      return response.data
    },
    async updateReference(idReference, payload) {
      const response = await axiosInstance.put(`/reference/${idReference}`, payload)
      this.reference = response.data
      return response.data
    },
    async assignColors(idReference, idColors) {
      const response = await axiosInstance.put(`/reference/${idReference}/colors`, {
        id_colors: idColors
      })
      return response.data
    },
    async assignSizes(idReference, idSizes) {
      const response = await axiosInstance.put(`/reference/${idReference}/sizes`, {
        id_sizes: idSizes
      })
      return response.data
    },
    async downloadTemplate() {
      const response = await axiosInstance.get('/reference/template', { responseType: 'blob' })
      return response
    },
    async uploadReferences(formData) {
      const response = await axiosInstance.post('/reference/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      })
      return response.data
    }
  }
})
