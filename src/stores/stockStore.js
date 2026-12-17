import { defineStore } from 'pinia'
import axiosInstance from '@/plugins/axios'

/**
 * Store de stock (spec: crm_frontend/docs/specs/stock-prendas-inventario-frontend.md §2 ·
 * funcional: docs/specs/stock-prendas-inventario.md RF-02..RF-05, BR-05..BR-09).
 *
 * Contrato (spec funcional §7 / backend §4-6):
 * - GET /stock/ → filas por combo {id_warehouse, warehouse_name, id_reference,
 *   reference, id_brand, id_collection, gender, id_color, color_code, color_name,
 *   id_size, size_name, existencias, reservado, disponible} (RF-03).
 * - GET /stock/summary → {total_existencias, total_reservado, total_disponible,
 *   referencias_con_stock, combos_negativos} con los mismos filtros.
 * - GET /stock/matrix/{id_reference}?id_warehouse= → {colors[], rows[{id_size,
 *   size_name, cells[{id_color, color_code, color_name, E/R/D}]}]} (AC-17).
 * - POST/GET /stock/movement (kardex, movement_date desc, paginado).
 * - GET /stock/template (blob) y POST /stock/upload (multipart file +
 *   id_warehouse + id_collection opcional → InventoryUploadResult).
 * - GET /stock/reservations y DELETE /stock/reservation/{id} (liberar).
 */

/**
 * Params del GET /stock/ y /stock/summary (RF-03). Patrón BR-8 del módulo de
 * referencias: los parámetros vacíos (cadena vacía o null) NO viajan en el
 * query string; `only_negative` solo viaja en true (filtro AND del backend);
 * `search` viaja recortado a 100 caracteres.
 */
export function buildStockQueryParams({
  skip = 0,
  limit = 50,
  search = '',
  idBrand = null,
  idCollection = null,
  idWarehouse = null,
  gender = null,
  onlyNegative = false,
  sortBy = null,
  sortOrder = 'asc'
} = {}) {
  const params = { skip, limit }
  if (search && search.trim()) params.search = search.trim().slice(0, 100)
  if (idBrand !== null && idBrand !== undefined) params.id_brand = idBrand
  if (idCollection !== null && idCollection !== undefined) params.id_collection = idCollection
  if (idWarehouse !== null && idWarehouse !== undefined) params.id_warehouse = idWarehouse
  if (gender !== null && gender !== undefined) params.gender = gender
  if (onlyNegative) params.only_negative = true
  if (sortBy) {
    params.sort_by = sortBy
    params.sort_order = sortOrder
  }
  return params
}

/**
 * Params del GET /stock/movement (kardex, RF-03): filtros por combo y rango
 * de fechas; mismos criterios de omisión que buildStockQueryParams.
 */
export function buildMovementQueryParams({
  skip = 0,
  limit = 20,
  idReference = null,
  idColor = null,
  idSize = null,
  idWarehouse = null,
  movementType = null,
  dateFrom = null,
  dateTo = null
} = {}) {
  const params = { skip, limit }
  if (idReference !== null && idReference !== undefined) params.id_reference = idReference
  if (idColor !== null && idColor !== undefined) params.id_color = idColor
  if (idSize !== null && idSize !== undefined) params.id_size = idSize
  if (idWarehouse !== null && idWarehouse !== undefined) params.id_warehouse = idWarehouse
  if (movementType) params.movement_type = movementType
  if (dateFrom) params.date_from = dateFrom
  if (dateTo) params.date_to = dateTo
  return params
}

/**
 * Params del GET /stock/reservations (RF-05).
 */
export function buildReservationQueryParams({
  skip = 0,
  limit = 100,
  idOrder = null,
  status = null,
  idReference = null,
  idWarehouse = null
} = {}) {
  const params = { skip, limit }
  if (idOrder !== null && idOrder !== undefined) params.id_order = idOrder
  if (status) params.status = status
  if (idReference !== null && idReference !== undefined) params.id_reference = idReference
  if (idWarehouse !== null && idWarehouse !== undefined) params.id_warehouse = idWarehouse
  return params
}

export const useStockStore = defineStore('stockStore', {
  state: () => ({
    rows: [],
    summary: null,
    filters: {},
    matrix: null,
    movements: [],
    reservations: [],
    lastUploadResult: null,
    loadingStock: false,
    loadingSummary: false,
    loadingMatrix: false,
    loadingMovements: false,
    loadingReservations: false,
    uploading: false,
    error: null
  }),
  actions: {
    /**
     * Inventario global por combo. `append` habilita el "cargar más" de la
     * tabla: el skip se calcula sobre las filas ya cargadas.
     */
    async fetchStock({ skip = 0, limit = 50, append = false, ...filters } = {}) {
      this.loadingStock = true
      this.error = null
      try {
        const params = buildStockQueryParams({
          skip: append ? this.rows.length : skip,
          limit,
          ...filters
        })
        const response = await axiosInstance.get('/stock/', { params })
        this.rows = append ? [...this.rows, ...response.data] : response.data
        this.filters = { ...filters }
        return response.data
      } catch (error) {
        this.error = error
        throw error
      } finally {
        this.loadingStock = false
      }
    },
    /** Totales con los mismos filtros de fetchStock (tarjetas de resumen). */
    async fetchSummary(params = {}) {
      this.loadingSummary = true
      this.error = null
      try {
        const response = await axiosInstance.get('/stock/summary', {
          params: buildStockQueryParams(params)
        })
        this.summary = response.data
        return this.summary
      } catch (error) {
        this.error = error
        throw error
      } finally {
        this.loadingSummary = false
      }
    },
    /**
     * Matriz tallas × colores de una referencia (AC-17). `idWarehouse` null =
     * consolidado de todas las bodegas.
     */
    async fetchMatrix(idReference, idWarehouse = null) {
      this.loadingMatrix = true
      this.error = null
      try {
        const params = {}
        if (idWarehouse !== null && idWarehouse !== undefined && idWarehouse !== '') {
          params.id_warehouse = idWarehouse
        }
        const response = await axiosInstance.get(`/stock/matrix/${idReference}`, { params })
        this.matrix = response.data
        return this.matrix
      } catch (error) {
        this.error = error
        throw error
      } finally {
        this.loadingMatrix = false
      }
    },
    /**
     * Kardex del combo (movement_date desc). `append` habilita el
     * "cargar más" del drawer.
     */
    async fetchMovements({ skip = 0, limit = 20, append = false, ...filters } = {}) {
      this.loadingMovements = true
      try {
        const params = buildMovementQueryParams({
          skip: append ? this.movements.length : skip,
          limit,
          ...filters
        })
        const response = await axiosInstance.get('/stock/movement', { params })
        this.movements = append ? [...this.movements, ...response.data] : response.data
        return response.data
      } catch (error) {
        this.error = error
        throw error
      } finally {
        this.loadingMovements = false
      }
    },
    /** Movimiento manual (BR-05/06/07: el backend valida y responde 400/422). */
    async createMovement(payload) {
      const response = await axiosInstance.post('/stock/movement', payload)
      return response.data
    },
    async fetchReservations(params = {}) {
      this.loadingReservations = true
      this.error = null
      try {
        const response = await axiosInstance.get('/stock/reservations', {
          params: buildReservationQueryParams(params)
        })
        this.reservations = response.data
        return this.reservations
      } catch (error) {
        this.error = error
        throw error
      } finally {
        this.loadingReservations = false
      }
    },
    /** Libera manualmente una reserva activa (estado → LIBERADA, nunca borra). */
    async releaseReservation(idStockReservation) {
      const response = await axiosInstance.delete(`/stock/reservation/${idStockReservation}`)
      return response.data
    },
    /**
     * Cargue de Inventario.xlsx (RF-04): multipart con `file` +
     * `id_warehouse` (obligatorio) + `id_collection` SOLO si viene (si se
     * omite, el backend resuelve la temporada de bodega por línea, BR-20).
     * El resultado (InventoryUploadResult) queda en `lastUploadResult`.
     */
    async uploadInventory({ file, idWarehouse, idCollection = null }) {
      this.uploading = true
      this.error = null
      try {
        const formData = new FormData()
        formData.append('file', file)
        formData.append('id_warehouse', idWarehouse)
        if (idCollection !== null && idCollection !== undefined && idCollection !== '') {
          formData.append('id_collection', idCollection)
        }
        const response = await axiosInstance.post('/stock/upload', formData, {
          headers: {
            'Content-Type': 'multipart/form-data'
          }
        })
        this.lastUploadResult = response.data
        return this.lastUploadResult
      } catch (error) {
        this.error = error
        throw error
      } finally {
        this.uploading = false
      }
    },
    /** Plantilla Excel de 15 columnas (AC-6): la vista la descarga como blob. */
    async downloadStockTemplate() {
      const response = await axiosInstance.get('/stock/template', { responseType: 'blob' })
      return response
    },
    /**
     * Colores asignados a una referencia (GET /reference/{id}/colors), para
     * poblar el combo del modal "Registrar movimiento" (BR-07 cliente).
     */
    async fetchReferenceColors(idReference) {
      const response = await axiosInstance.get(`/reference/${idReference}/colors`)
      return response.data
    },
    /** Tallas asignadas a una referencia (GET /reference/{id}/sizes), en orden de escala. */
    async fetchReferenceSizes(idReference) {
      const response = await axiosInstance.get(`/reference/${idReference}/sizes`)
      return response.data
    }
  }
})
