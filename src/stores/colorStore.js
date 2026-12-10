import { defineStore } from 'pinia'
import axiosInstance from '@/plugins/axios'

/**
 * Store de colores (spec: referencias-colores-tallas-precios-frontend.md §5).
 * Contrato: { id_color, color_code, color_name, is_active } — el código es
 * único en el sistema; el nombre es informativo y repetible (BR-01).
 */
export const useColorStore = defineStore('colorStore', {
  state: () => ({
    colors: [],
    loading: false
  }),
  getters: {
    activeColors: (state) => state.colors.filter((color) => color.is_active)
  },
  actions: {
    async fetchColors(skip = 0, limit = 500) {
      this.loading = true
      try {
        const response = await axiosInstance.get(`/color/?skip=${skip}&limit=${limit}`)
        this.colors = response.data
        return this.colors
      } finally {
        this.loading = false
      }
    },
    async createColor(payload) {
      const response = await axiosInstance.post('/color/', payload)
      await this.fetchColors()
      return response.data
    },
    async updateColor(idColor, payload) {
      const response = await axiosInstance.put(`/color/${idColor}`, payload)
      await this.fetchColors()
      return response.data
    },
    async toggleActive(color) {
      return this.updateColor(color.id_color, {
        color_code: color.color_code,
        color_name: color.color_name,
        is_active: !color.is_active
      })
    },
    async deleteColor(idColor) {
      const response = await axiosInstance.delete(`/color/${idColor}`)
      await this.fetchColors()
      return response.data
    },
    async fetchColorReferences(idColor) {
      const response = await axiosInstance.get(`/color/${idColor}/references`)
      return response.data
    },
    /**
     * Plantilla de carga masiva de colores (spec: frontend.06).
     * Devuelve el response completo (blob en response.data).
     */
    async downloadColorTemplate() {
      const response = await axiosInstance.get('/color/template', { responseType: 'blob' })
      return response
    },
    /**
     * Carga masiva upsert de colores (spec: frontend.06).
     * Devuelve BulkUploadResult { message, total_filas, insertadas,
     * actualizadas, errores }.
     */
    async uploadColors(formData) {
      const response = await axiosInstance.post('/color/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      return response.data
    }
  }
})
