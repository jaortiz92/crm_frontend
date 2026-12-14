import { defineStore } from 'pinia'
import axiosInstance from '@/plugins/axios'

/**
 * Store de colores (spec: referencias-colores-tallas-precios-frontend.md §5;
 * buscador: frontend.09 — FE-COLORS-SEARCH).
 * Contrato: { id_color, color_code, color_name, is_active } — el código es
 * único en el sistema; el nombre es informativo y repetible (BR-01).
 *
 * `fetchColors` (spec/09 §7.3): búsqueda por código o nombre EN SERVIDOR.
 * BR-2: el término se recorta; uno vacío (o de solo espacios) NO viaja en
 * el query string. BR-4: sin paginación visible — se fija skip=0/limit=5000
 * (tope de seguridad validado por el backend). BR-5: guard de carrera con
 * `_requestSeq`; la respuesta de una petición obsoleta (se lanzó otra más
 * reciente) NO se commitea ni apaga el loading de la última. BR-6: la carga
 * SIN término fija `totalColors` (la "Y" del contador del panel).
 */
export const useColorStore = defineStore('colorStore', {
  state: () => ({
    colors: [],
    loading: false,
    totalColors: 0,
    searchTerm: '',
    _requestSeq: 0
  }),
  getters: {
    activeColors: (state) => state.colors.filter((color) => color.is_active)
  },
  actions: {
    async fetchColors({ search = '' } = {}) {
      const term = search.trim()
      this.searchTerm = term
      this.loading = true
      const requestId = ++this._requestSeq
      try {
        const params = { skip: 0, limit: 5000 }
        if (term) params.search = term
        const response = await axiosInstance.get('/color/', { params })
        if (requestId !== this._requestSeq) return this.colors // obsoleta (BR-5)
        this.colors = response.data
        if (!term) this.totalColors = response.data.length
        return this.colors
      } finally {
        if (requestId === this._requestSeq) this.loading = false
      }
    },
    async createColor(payload) {
      const response = await axiosInstance.post('/color/', payload)
      await this._refreshAfterMutation()
      return response.data
    },
    async updateColor(idColor, payload) {
      const response = await axiosInstance.put(`/color/${idColor}`, payload)
      await this._refreshAfterMutation()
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
      await this._refreshAfterMutation()
      return response.data
    },
    /**
     * Recarga tras una mutación (BR-6/BR-8): con búsqueda activa se piden
     * EN PARALELO el listado filtrado (this.colors) y el total sin filtro
     * (this.totalColors); sin término, una sola recarga actualiza lista y
     * total. Ambos caminos respetan el guard de carrera de `_requestSeq`.
     */
    async _refreshAfterMutation() {
      if (!this.searchTerm) {
        await this.fetchColors({ search: '' })
        return
      }
      const requestId = ++this._requestSeq
      this.loading = true
      try {
        const [filtered, total] = await Promise.all([
          axiosInstance.get('/color/', {
            params: { skip: 0, limit: 5000, search: this.searchTerm }
          }),
          axiosInstance.get('/color/', { params: { skip: 0, limit: 5000 } })
        ])
        if (requestId !== this._requestSeq) return
        this.colors = filtered.data
        this.totalColors = total.data.length
      } finally {
        if (requestId === this._requestSeq) this.loading = false
      }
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
