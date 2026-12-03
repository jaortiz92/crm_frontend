import { defineStore } from 'pinia'
import axiosInstance from '@/plugins/axios'

/**
 * Store de tipos de precio (spec: referencias-colores-tallas-precios-frontend.md §5).
 * Contrato: { id_price_type, type_name, description, is_active } — catálogo
 * extensible: tipos futuros (mayorista, etc.) se agregan como registros.
 */
export const usePriceTypeStore = defineStore('priceTypeStore', {
  state: () => ({
    priceTypes: [],
    loading: false
  }),
  getters: {
    activePriceTypes: (state) => state.priceTypes.filter((type) => type.is_active)
  },
  actions: {
    async fetchPriceTypes(skip = 0, limit = 500) {
      this.loading = true
      try {
        const response = await axiosInstance.get(`/priceType/?skip=${skip}&limit=${limit}`)
        this.priceTypes = response.data
        return this.priceTypes
      } finally {
        this.loading = false
      }
    },
    async createPriceType(payload) {
      const response = await axiosInstance.post('/priceType/', payload)
      await this.fetchPriceTypes()
      return response.data
    },
    async updatePriceType(idPriceType, payload) {
      const response = await axiosInstance.put(`/priceType/${idPriceType}`, payload)
      await this.fetchPriceTypes()
      return response.data
    },
    async toggleActive(priceType) {
      return this.updatePriceType(priceType.id_price_type, {
        type_name: priceType.type_name,
        description: priceType.description,
        is_active: !priceType.is_active
      })
    },
    async deletePriceType(idPriceType) {
      const response = await axiosInstance.delete(`/priceType/${idPriceType}`)
      await this.fetchPriceTypes()
      return response.data
    }
  }
})
