import axiosInstance from '@/plugins/axios'

/**
 * Servicio del catálogo de Centros de Costo (CECO).
 *
 * Lectura (retrocompatible — Especificación 08 §4.1): el llamado histórico
 * `getCostCenters()` SIN argumentos (consumido por `budgetScenarioStore`
 * y las vistas hermanas) mantiene su firma y su URL exacta
 * `/budget/cost-center/?skip=0&limit=500`.
 *
 * El schema `BudgetLine` que devuelve `GET /budget/planning/{id}/detail`
 * trae `id_cost_center` SIN el objeto `cost_center`: el código/nombre se
 * resuelve en cliente contra este catálogo — mismo patrón A5 de
 * `budgetRulesStore.fetchLinesOnce()` (catálogo cacheado una vez por
 * sesión, con fallback de etiqueta `CECO #<id>` si el fetch falló).
 *
 * Escritura (Especificación 08, contrato BE spec 07 §4): payloads en
 * snake_case del schema `CostCenterCreate` — `cost_center_code`,
 * `cost_center_name`, `id_zone`, `id_area`, `id_line`, `is_active`,
 * `description`.
 *
 * Slash final obligatorio en rutas de colección (legado verificado en
 * `app/api/budget/costCenter.py`; sin él FastAPI responde 307). El `limit`
 * por defecto del endpoint es 50 → se pide 500 (patrón `/line/` A6).
 */
export const costCenterService = {
  /**
   * Catálogo con búsqueda/filtro (spec 07 §4 + Enmienda A-01 §10, BR-CC-11).
   * `q`/`isActive` vacíos y las dimensiones `idZone`/`idArea`/`idLine` en
   * null se omiten; `q` se recorta antes de enviar (BR-CC-02/06). Los tres
   * ids viajan como `id_zone`/`id_area`/`id_line` SOLO cuando vienen
   * seteados (match exacto AND en el backend; null = sin filtro, AC-18).
   * @param {{ q?: string, isActive?: boolean|null, idZone?: number|null,
   *           idArea?: number|null, idLine?: number|null }} [params]
   * @returns {Promise<import('axios').AxiosResponse<Array<object>>>}
   */
  getCostCenters({ q = '', isActive = null, idZone = null, idArea = null, idLine = null } = {}) {
    const query = new URLSearchParams({ skip: '0', limit: '500' })
    if (q && String(q).trim() !== '') query.set('q', String(q).trim())
    if (isActive === true || isActive === false) query.set('is_active', String(isActive))
    if (idZone !== null && idZone !== undefined) query.set('id_zone', String(idZone))
    if (idArea !== null && idArea !== undefined) query.set('id_area', String(idArea))
    if (idLine !== null && idLine !== undefined) query.set('id_line', String(idLine))
    return axiosInstance.get(`/budget/cost-center/?${query.toString()}`)
  },

  /** Catálogos base para los selects y resolvers (patrón A6 de /line/). */
  getZones() {
    return axiosInstance.get('/zone/?skip=0&limit=500')
  },
  getAreas() {
    return axiosInstance.get('/area/?skip=0&limit=500')
  },
  getLines() {
    return axiosInstance.get('/line/?skip=0&limit=500')
  },

  /** POST `/budget/cost-center/` — body `CostCenterCreate` (snake_case). */
  createCostCenter(payload) {
    return axiosInstance.post('/budget/cost-center/', payload)
  },
  /** PUT `/budget/cost-center/{id}` — body `CostCenterCreate` (snake_case). */
  updateCostCenter(id, payload) {
    return axiosInstance.put(`/budget/cost-center/${id}`, payload)
  },
  /** DELETE `/budget/cost-center/{id}` — 409 si está referenciado (BR-CC-05). */
  deleteCostCenter(id) {
    return axiosInstance.delete(`/budget/cost-center/${id}`)
  }
}
