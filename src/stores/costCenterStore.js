import { defineStore } from 'pinia'
import { costCenterService } from '@/services/costCenterService.js'

/**
 * Store del catálogo de Centros de Costo (Especificación 08 §4.2; padre 06
 * FE-CC-02). Dueño del listado de la vista de gestión `/budget/cost-centers`
 * y de los catálogos base (zonas/áreas/líneas) para selects y resolvers.
 *
 * Convenciones del módulo (D6/BR-CC-09): la LECTURA del catálogo sigue
 * disponible para cualquier usuario autenticado; la autoridad de las
 * escrituras es el backend (403 — patrón FE-S15-COLLAB), por eso los
 * actions de escritura NO tuestean ni clasifican: retornan el resultado en
 * éxito y dejan pasar el error de Axios tal cual para que la VISTA mapee
 * por contexto (§5): guardado 400/409 → alerta del modal; eliminación 409
 * → diálogo de desactivación con `response.data.detail`; 403 → toast;
 * 404 → toast + refetch.
 *
 * Catálogos A5 (una vez por sesión): si alguno falla, el store sigue
 * funcional con catálogos vacíos (los getters caen al fallback '—',
 * AC-06) y `catalogsLoaded` queda en `true` para no reintentar en bucle.
 */
export const useCostCenterStore = defineStore('costCenter', {
  state: () => ({
    /** @type {Array<object>} filas `CostCenter` (orden BE: código asc). */
    items: [],
    /** GET del listado en vuelo. */
    loading: false,
    /** @type {object|null} último error de `fetchCostCenters` (Axios crudo). */
    error: null,
    /**
     * Filtros vigentes del listado (BR-CC-06: q opcional + estado;
     * Enmienda A-01, BR-CC-11: dimensiones zona/área/línea opcionales,
     * null = sin filtro — AC-18).
     */
    query: { q: '', isActive: null, idZone: null, idArea: null, idLine: null },
    /** Catálogos base para selects y resolvers de la tabla. */
    catalogs: { zones: [], areas: [], lines: [] },
    /** Catálogos ya intentados en esta sesión (éxito o fallo). */
    catalogsLoaded: false
  }),

  getters: {
    /**
     * Nombre de la zona por id (AC-03): '—' si el id es null/undefined/0
     * o si el catálogo falló/no lo trae (AC-06).
     * @returns {(id: number|null) => string}
     */
    zoneName: (state) => (id) => {
      if (id === null || id === undefined || id === 0) return '—'
      const zone = state.catalogs.zones.find((item) => item.id_zone === id)
      return zone?.zone_name ?? '—'
    },

    /**
     * Nombre del área por id (AC-03/AC-06).
     * @returns {(id: number|null) => string}
     */
    areaName: (state) => (id) => {
      if (id === null || id === undefined || id === 0) return '—'
      const area = state.catalogs.areas.find((item) => item.id_area === id)
      return area?.area_name ?? '—'
    },

    /**
     * Nombre de la línea por id (AC-03/AC-06).
     * @returns {(id: number|null) => string}
     */
    lineName: (state) => (id) => {
      if (id === null || id === undefined || id === 0) return '—'
      const line = state.catalogs.lines.find((item) => item.id_line === id)
      return line?.line_name ?? '—'
    },

    /**
     * Etiqueta legible `código — nombre` de un CECO del listado cacheado;
     * fallback `CECO #<id>` si el catálogo falló (mismo patrón que
     * `budgetScenarioStore.costCenterLabel`).
     * @returns {(id: number|null) => string}
     */
    costCenterLabel: (state) => (id) => {
      if (id === null || id === undefined) return '—'
      const cc = state.items.find((item) => item.id_cost_center === id)
      return cc ? `${cc.cost_center_code} — ${cc.cost_center_name}` : `CECO #${id}`
    },

    /**
     * Enmienda A-02 (spec 08 §11, FE-CC-11/AC-19): true cuando hay algún
     * filtro activo — `q` no vacío tras trim, estado elegido o alguna
     * dimensión zona/área/línea seteada. Controla la visibilidad del botón
     * "Limpiar filtros" de la vista.
     * @returns {boolean}
     */
    hasActiveFilters: (state) =>
      String(state.query.q ?? '').trim() !== '' ||
      state.query.isActive !== null ||
      state.query.idZone !== null ||
      state.query.idArea !== null ||
      state.query.idLine !== null
  },

  actions: {
    /**
     * Catálogos de zonas/áreas/líneas, UNA vez por sesión (A5). Cada GET es
     * independiente (`Promise.allSettled`): si uno falla, los demás cargan y
     * el store sigue con fallbacks '—' (AC-06); `catalogsLoaded` se marca en
     * `true` SIEMPRE para no reintentar en bucle (la vista solo lo llama en
     * el montaje).
     * @returns {Promise<void>}
     */
    async fetchCatalogs() {
      if (this.catalogsLoaded) return
      const [zones, areas, lines] = await Promise.allSettled([
        costCenterService.getZones(),
        costCenterService.getAreas(),
        costCenterService.getLines()
      ])
      if (zones.status === 'fulfilled') {
        this.catalogs.zones = Array.isArray(zones.value?.data) ? zones.value.data : []
      }
      if (areas.status === 'fulfilled') {
        this.catalogs.areas = Array.isArray(areas.value?.data) ? areas.value.data : []
      }
      if (lines.status === 'fulfilled') {
        this.catalogs.lines = Array.isArray(lines.value?.data) ? lines.value.data : []
      }
      this.catalogsLoaded = true
    },

    /**
     * Listado con los filtros vigentes (`query`): q recortado por el
     * servicio, `is_active` solo cuando es true/false y las dimensiones
     * `idZone`/`idArea`/`idLine` solo cuando vienen seteadas (BR-CC-06/07
     * + BR-CC-11: AND en el backend, null = omitido). Setea
     * `items`/`loading`/`error` (error crudo de Axios: la vista decide el
     * mensaje y el botón Reintentar).
     * @returns {Promise<void>}
     */
    async fetchCostCenters() {
      this.loading = true
      this.error = null
      try {
        const response = await costCenterService.getCostCenters({
          q: this.query.q,
          isActive: this.query.isActive,
          idZone: this.query.idZone,
          idArea: this.query.idArea,
          idLine: this.query.idLine
        })
        this.items = Array.isArray(response?.data) ? response.data : []
      } catch (err) {
        this.items = []
        this.error = err
      } finally {
        this.loading = false
      }
    },

    /**
     * Enmienda A-02 (spec 08 §11, AC-19): restaura el query vacío y
     * refresca el listado completo en un solo movimiento (la vista lo
     * dispara desde "Limpiar filtros").
     * @returns {Promise<void>}
     */
    async resetFilters() {
      this.query = { q: '', isActive: null, idZone: null, idArea: null, idLine: null }
      await this.fetchCostCenters()
    },

    /**
     * POST (BR-CC-08/09). SIN toasts internos: en éxito retorna la respuesta
     * para que la vista decida toast/cierre/refetch; el error de Axios pasa
     * tal cual (la vista lo mapea por contexto, §5).
     * @param {object} payload `CostCenterCreate` (snake_case) ya validado.
     * @returns {Promise<import('axios').AxiosResponse<object>>}
     */
    async create(payload) {
      return await costCenterService.createCostCenter(payload)
    },

    /**
     * PUT (BR-CC-08/09). Misma convención que `create`.
     * @param {number} id `id_cost_center`
     * @param {object} payload `CostCenterCreate` (snake_case).
     * @returns {Promise<import('axios').AxiosResponse<object>>}
     */
    async update(id, payload) {
      return await costCenterService.updateCostCenter(id, payload)
    },

    /**
     * DELETE (BR-CC-10 confirma en la vista ANTES de llamar aquí). SIN
     * toasts internos: en éxito retorna la respuesta; el error de Axios
     * pasa TAL CUAL para que la vista inspeccione `response.status` y
     * `response.data.detail` — el 409 de referenciado alimenta el diálogo
     * "Desactivar en su lugar" (BR-CC-05, AC-14).
     * @param {number} id `id_cost_center`
     * @returns {Promise<import('axios').AxiosResponse<{message: string}>>}
     */
    async remove(id) {
      return await costCenterService.deleteCostCenter(id)
    }
  }
})
