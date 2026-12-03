import { defineStore } from 'pinia'
import axiosInstance from '@/plugins/axios'

/**
 * Store de precios por temporada (spec: referencias-colores-tallas-precios-frontend.md §5).
 * Matriz: GET /reference/{id}/prices?id_collection= →
 * { id_reference, id_collection, rows: [{ id_size, size_name ("GENERAL" para
 * la fila general), cells: [{ id_price, id_price_type, type_name, price_value,
 * currency }] }] }. POST /price: { id_reference, id_size (null = general),
 * id_collection, id_price_type, price_value, currency }. PUT /price/{id} solo
 * actualiza { price_value, currency }.
 */
export const usePriceStore = defineStore('priceStore', {
  state: () => ({
    matrix: null,
    loading: false
  }),
  actions: {
    async fetchPriceMatrix(idReference, idCollection) {
      this.loading = true
      try {
        const response = await axiosInstance.get(`/reference/${idReference}/prices`, {
          params: { id_collection: idCollection }
        })
        this.matrix = response.data
        return this.matrix
      } finally {
        this.loading = false
      }
    },
    async createPrice(payload) {
      const response = await axiosInstance.post('/price/', payload)
      return response.data
    },
    async updatePrice(idPrice, priceValue, currency) {
      const response = await axiosInstance.put(`/price/${idPrice}`, {
        price_value: priceValue,
        currency: currency
      })
      return response.data
    },
    async deletePrice(idPrice) {
      const response = await axiosInstance.delete(`/price/${idPrice}`)
      return response.data
    },
    async resolvePrice(params) {
      const response = await axiosInstance.get('/price/resolve', { params })
      return response.data
    }
  }
})
