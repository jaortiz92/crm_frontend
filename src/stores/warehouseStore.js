import { defineStore } from 'pinia'
import axiosInstance from '@/plugins/axios'

/**
 * Store de bodegas (spec: crm_frontend/docs/specs/stock-prendas-inventario-frontend.md §2 ·
 * funcional: docs/specs/stock-prendas-inventario.md RF-01, BR-01..BR-04).
 *
 * `GET /warehouse/` sin paginación (son pocas). El DELETE propaga el 400 de
 * BR-02 (bodega con movimientos o reservas activas) para que la vista
 * muestre el detalle en el toast; la baja operativa es `is_active=false`
 * vía PUT (BR-02/BR-03). `is_default` es máx. una y el backend retira la
 * marca de las demás al activar otra (BR-04).
 */
export const useWarehouseStore = defineStore('warehouseStore', {
  state: () => ({
    warehouses: [],
    loading: false,
    error: null
  }),
  actions: {
    async fetchWarehouses() {
      this.loading = true
      this.error = null
      try {
        const response = await axiosInstance.get('/warehouse/')
        this.warehouses = response.data
        return this.warehouses
      } catch (error) {
        this.error = error
        throw error
      } finally {
        this.loading = false
      }
    },
    async createWarehouse(payload) {
      const response = await axiosInstance.post('/warehouse/', payload)
      return response.data
    },
    /**
     * PUT completo (el backend reemplaza los campos del WarehouseCreate):
     * la vista arma el payload con los valores vigentes + el cambio.
     */
    async updateWarehouse(idWarehouse, payload) {
      const response = await axiosInstance.put(`/warehouse/${idWarehouse}`, payload)
      return response.data
    },
    /**
     * BR-04: marca esta bodega como principal; el backend quita `is_default`
     * de las demás. `payload` = campos vigentes de la fila (PUT completo).
     */
    async setDefault(idWarehouse, payload) {
      return this.updateWarehouse(idWarehouse, { ...payload, is_default: true })
    },
    async removeWarehouse(idWarehouse) {
      const response = await axiosInstance.delete(`/warehouse/${idWarehouse}`)
      return response.data
    }
  }
})
