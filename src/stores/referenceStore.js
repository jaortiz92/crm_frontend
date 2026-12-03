import { defineStore } from 'pinia'
import axiosInstance from '@/plugins/axios'

/**
 * Store de referencias (spec: referencias-colores-tallas-precios-frontend.md §5).
 * El detalle trae colors[] y sizes[] anidados; las asignaciones se reemplazan
 * con PUT /reference/{id}/colors { id_colors } y PUT /reference/{id}/sizes
 * { id_sizes }. `value_base` está deprecado (BR-13): no se pide en el
 * formulario y se envía 0 por compatibilidad.
 */
export const useReferenceStore = defineStore('referenceStore', {
  state: () => ({
    references: [],
    reference: null,
    loading: false
  }),
  actions: {
    async fetchReferences(skip = 0, limit = 100) {
      this.loading = true
      try {
        const response = await axiosInstance.get(`/reference/?skip=${skip}&limit=${limit}`)
        this.references = response.data
        return this.references
      } finally {
        this.loading = false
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
