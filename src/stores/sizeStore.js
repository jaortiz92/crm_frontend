import { defineStore } from 'pinia'
import axiosInstance from '@/plugins/axios'

/**
 * Store de tallas (spec: referencias-colores-tallas-precios-frontend.md §5).
 * Contrato Size: { id_size, size_name, numeric_value, position, is_active }.
 * Escala por línea (lineSize): la PUT reemplaza la escala completa con el
 * orden del array (position = índice + 1); el resolve expande rangos contra
 * tallas existentes de la escala (BR-10, nunca crea tallas).
 */
export const useSizeStore = defineStore('sizeStore', {
  state: () => ({
    sizes: [],
    loading: false,
    lineScale: null,
    rangePreview: null
  }),
  getters: {
    activeSizes: (state) => state.sizes.filter((size) => size.is_active)
  },
  actions: {
    async fetchSizes(skip = 0, limit = 500) {
      this.loading = true
      try {
        const response = await axiosInstance.get(`/size/?skip=${skip}&limit=${limit}`)
        this.sizes = response.data
        return this.sizes
      } finally {
        this.loading = false
      }
    },
    async createSize(payload) {
      const response = await axiosInstance.post('/size/', payload)
      await this.fetchSizes()
      return response.data
    },
    async updateSize(idSize, payload) {
      const response = await axiosInstance.put(`/size/${idSize}`, payload)
      await this.fetchSizes()
      return response.data
    },
    async deleteSize(idSize) {
      const response = await axiosInstance.delete(`/size/${idSize}`)
      await this.fetchSizes()
      return response.data
    },
    async fetchLineScale(idLine) {
      this.loading = true
      try {
        const response = await axiosInstance.get(`/lineSize/line/${idLine}`)
        this.lineScale = response.data
        return this.lineScale
      } finally {
        this.loading = false
      }
    },
    async setLineScale(idLine, idSizes) {
      const response = await axiosInstance.put(`/lineSize/line/${idLine}`, { id_sizes: idSizes })
      this.lineScale = response.data
      return this.lineScale
    },
    async resolveRange(idLine, valueFrom, valueTo) {
      this.loading = true
      try {
        const response = await axiosInstance.get(`/lineSize/line/${idLine}/resolve`, {
          params: { value_from: valueFrom, value_to: valueTo }
        })
        this.rangePreview = response.data
        return this.rangePreview
      } finally {
        this.loading = false
      }
    }
  }
})
