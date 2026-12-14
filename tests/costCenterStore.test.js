/**
 * Especificación 08 — Frontend: gestión de Centros de Costo (CECO).
 * Suite del servicio + store (`costCenterService` / `costCenterStore`).
 *
 * Casos de la spec 08 §6:
 *  1. Construcción de params de `getCostCenters` (q recortado/omitido,
 *     is_active solo true/false, siempre skip=0&limit=500).
 *  2. Retrocompatibilidad: `getCostCenters()` SIN argumentos (la llamada
 *     exacta de `budgetScenarioStore.ensureCatalogs()`) → URL idéntica a
 *     la histórica `/budget/cost-center/?skip=0&limit=500`.
 *  3. Resolvers de catálogo con fallbacks ('—' y 'CECO #<id>').
 *  4. 409 de eliminación: `remove` rechaza exponiendo `response.data`
 *     (detail del BE) para el diálogo de desactivación.
 *  5. Éxito: create/update/remove resueltos retornan la respuesta (la
 *     vista refresca el listado sobre el mismo store).
 *  + Enmienda A-01 (spec 08 §10, BR-CC-11): `id_zone`/`id_area`/`id_line`
 *    presentes cuando seteados, omitidos cuando null; combinables (AND)
 *    con q/isActive; retrocompatibilidad del llamado sin argumentos
 *    intacta.
 *  + Enmienda A-02 (spec 08 §11, FE-CC-11): `hasActiveFilters` (false con
 *    query vacío; true con solo q/una dimensión/estado) y `resetFilters()`
 *    (restaura el query completo y dispara el refetch).
 *
 * Estilo de los tests existentes (`budgetPlanningStores.test.js`): mock
 * del plugin axios (cero HTTP), Pinia real por test, sin red.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/plugins/axios', () => ({
  default: {
    get: vi.fn(async () => ({ data: [] })),
    post: vi.fn(async () => ({ data: {} })),
    put: vi.fn(async () => ({ data: {} })),
    delete: vi.fn(async () => ({ data: {} }))
  }
}))

import axiosInstance from '@/plugins/axios'
import { costCenterService } from '@/services/costCenterService.js'
import { useCostCenterStore } from '@/stores/costCenterStore.js'

const BASE_URL = '/budget/cost-center/?skip=0&limit=500'

/** Error de Axios con la forma que inspeccionan vista/store (`response`). */
function axiosError(status, data) {
  const err = new Error(`Request failed with status code ${status}`)
  err.response = { status, data }
  return err
}

beforeEach(() => {
  setActivePinia(createPinia())
  axiosInstance.get.mockReset().mockResolvedValue({ data: [] })
  axiosInstance.post.mockReset().mockResolvedValue({ data: {} })
  axiosInstance.put.mockReset().mockResolvedValue({ data: {} })
  axiosInstance.delete.mockReset().mockResolvedValue({ data: {} })
})

/* ── 1. Params de getCostCenters (spec 08 §6.1) ── */

describe('costCenterService.getCostCenters — construcción de params', () => {
  it('q=" adm " se recorta a q=adm; siempre skip=0&limit=500', async () => {
    await costCenterService.getCostCenters({ q: ' adm ' })
    expect(axiosInstance.get).toHaveBeenCalledWith(`${BASE_URL}&q=adm`)
  })

  it('q vacío se omite por completo', async () => {
    await costCenterService.getCostCenters({ q: '' })
    expect(axiosInstance.get).toHaveBeenCalledWith(BASE_URL)
  })

  it('isActive true/false viaja como is_active; null se omite', async () => {
    await costCenterService.getCostCenters({ isActive: true })
    expect(axiosInstance.get).toHaveBeenCalledWith(`${BASE_URL}&is_active=true`)

    await costCenterService.getCostCenters({ isActive: false })
    expect(axiosInstance.get).toHaveBeenCalledWith(`${BASE_URL}&is_active=false`)

    await costCenterService.getCostCenters({ isActive: null })
    expect(axiosInstance.get).toHaveBeenLastCalledWith(BASE_URL)
  })

  it('q e is_active se combinan (orden skip, limit, q, is_active)', async () => {
    await costCenterService.getCostCenters({ q: '310', isActive: true })
    expect(axiosInstance.get).toHaveBeenCalledWith(`${BASE_URL}&q=310&is_active=true`)
  })

  it('catálogos base: /zone/, /area/, /line/ con skip=0&limit=500 (patrón A6)', async () => {
    await costCenterService.getZones()
    await costCenterService.getAreas()
    await costCenterService.getLines()
    expect(axiosInstance.get).toHaveBeenCalledWith('/zone/?skip=0&limit=500')
    expect(axiosInstance.get).toHaveBeenCalledWith('/area/?skip=0&limit=500')
    expect(axiosInstance.get).toHaveBeenCalledWith('/line/?skip=0&limit=500')
  })

  it('escrituras: POST/PUT/DELETE con slash final solo en colecciones', async () => {
    const payload = {
      cost_center_code: '998750',
      cost_center_name: 'CECO de prueba',
      id_zone: null,
      id_area: null,
      id_line: null,
      is_active: true,
      description: null
    }
    await costCenterService.createCostCenter(payload)
    expect(axiosInstance.post).toHaveBeenCalledWith('/budget/cost-center/', payload)

    await costCenterService.updateCostCenter(7, payload)
    expect(axiosInstance.put).toHaveBeenCalledWith('/budget/cost-center/7', payload)

    await costCenterService.deleteCostCenter(7)
    expect(axiosInstance.delete).toHaveBeenCalledWith('/budget/cost-center/7')
  })
})

/* ── A-01: filtros por dimensión id_zone/id_area/id_line (spec 08 §10, BR-CC-11) ── */

describe('A-01 — getCostCenters: id_zone/id_area/id_line (BR-CC-11)', () => {
  it('seteados viajan como id_zone/id_area/id_line; null/undefined se omiten', async () => {
    await costCenterService.getCostCenters({ idZone: 3, idArea: 5, idLine: 7 })
    expect(axiosInstance.get).toHaveBeenCalledWith(`${BASE_URL}&id_zone=3&id_area=5&id_line=7`)

    await costCenterService.getCostCenters({ idZone: null, idArea: undefined, idLine: null })
    expect(axiosInstance.get).toHaveBeenLastCalledWith(BASE_URL)
  })

  it('combinables (AND) con q e is_active; "Todas las ..." = sin filtro (AC-17/18)', async () => {
    await costCenterService.getCostCenters({ q: ' adm ', isActive: true, idZone: 3, idLine: 7 })
    expect(axiosInstance.get).toHaveBeenCalledWith(
      `${BASE_URL}&q=adm&is_active=true&id_zone=3&id_line=7`
    )

    // id_area en null aunque las demás dimensiones vengan: se omite solo esa.
    await costCenterService.getCostCenters({ idZone: 3, idArea: null, idLine: 7 })
    expect(axiosInstance.get).toHaveBeenLastCalledWith(`${BASE_URL}&id_zone=3&id_line=7`)
  })

  it('el store pasa las dimensiones vigentes desde query al servicio', async () => {
    const store = useCostCenterStore()
    store.query.q = 'adm'
    store.query.isActive = false
    store.query.idZone = 1
    store.query.idArea = 2
    store.query.idLine = 3
    await store.fetchCostCenters()
    expect(axiosInstance.get).toHaveBeenCalledWith(
      `${BASE_URL}&q=adm&is_active=false&id_zone=1&id_area=2&id_line=3`
    )
  })

  it('dimensiones en null (default del store) ⇒ URL sin id_* (retrocompatible)', async () => {
    const store = useCostCenterStore()
    await store.fetchCostCenters()
    expect(axiosInstance.get).toHaveBeenCalledWith(BASE_URL)
  })
})

/* ── A-02: hasActiveFilters / resetFilters (spec 08 §11, AC-19) ── */

describe('A-02 — hasActiveFilters / resetFilters', () => {
  it('hasActiveFilters: false con el query vacío (por defecto)', () => {
    const store = useCostCenterStore()
    expect(store.hasActiveFilters).toBe(false)
  })

  it('hasActiveFilters: true con solo q (q de puros espacios = inactivo)', () => {
    const store = useCostCenterStore()
    store.query.q = '   '
    expect(store.hasActiveFilters).toBe(false)
    store.query.q = ' adm '
    expect(store.hasActiveFilters).toBe(true)
  })

  it('hasActiveFilters: true con solo UNA dimensión (zona, área o línea)', () => {
    const store = useCostCenterStore() // misma instancia: se resetea entre sub-casos
    store.query.idZone = 1
    expect(store.hasActiveFilters).toBe(true)

    store.query = { q: '', isActive: null, idZone: null, idArea: 2, idLine: null }
    expect(store.hasActiveFilters).toBe(true)

    store.query = { q: '', isActive: null, idZone: null, idArea: null, idLine: 3 }
    expect(store.hasActiveFilters).toBe(true)
  })

  it('hasActiveFilters: true con solo isActive', () => {
    const store = useCostCenterStore()
    store.query.isActive = false
    expect(store.hasActiveFilters).toBe(true)
  })

  it('resetFilters restaura el query completo y dispara el refetch sin filtros', async () => {
    const store = useCostCenterStore()
    store.query.q = 'adm'
    store.query.isActive = true
    store.query.idZone = 1
    store.query.idArea = 2
    store.query.idLine = 3

    await store.resetFilters()

    expect(store.query).toEqual({
      q: '',
      isActive: null,
      idZone: null,
      idArea: null,
      idLine: null
    })
    expect(store.hasActiveFilters).toBe(false)
    expect(axiosInstance.get).toHaveBeenCalledTimes(1)
    expect(axiosInstance.get).toHaveBeenCalledWith(BASE_URL)
  })
})

/* ── 2. Retrocompatibilidad del llamado sin argumentos (spec 08 §6.2) ── */

describe('getCostCenters() sin argumentos — retrocompatibilidad', () => {
  it('produce la URL histórica exacta (contrato de budgetScenarioStore.ensureCatalogs)', async () => {
    // `budgetScenarioStore.ensureCatalogs()` llama `costCenterService.getCostCenters()`
    // SIN argumentos: firma y resultado NO pueden cambiar.
    await costCenterService.getCostCenters()
    expect(axiosInstance.get).toHaveBeenCalledTimes(1)
    expect(axiosInstance.get).toHaveBeenCalledWith(BASE_URL)
  })
})

/* ── 3. Resolvers con fallbacks (spec 08 §6.3; AC-03/AC-06) ── */

describe('costCenterStore — resolvers zoneName/areaName/lineName/costCenterLabel', () => {
  it('resuelven por id contra los catálogos zone_name/area_name/line_name', () => {
    const store = useCostCenterStore()
    store.catalogs = {
      zones: [{ id_zone: 1, zone_name: 'Zona Norte' }],
      areas: [{ id_area: 2, area_name: 'Área Textil' }],
      lines: [{ id_line: 3, line_name: 'Línea Hogar' }]
    }
    expect(store.zoneName(1)).toBe('Zona Norte')
    expect(store.areaName(2)).toBe('Área Textil')
    expect(store.lineName(3)).toBe('Línea Hogar')
  })

  it("fallback '—': null, undefined, 0 y catálogo fallido (AC-06)", () => {
    const store = useCostCenterStore()
    expect(store.zoneName(null)).toBe('—')
    expect(store.areaName(undefined)).toBe('—')
    expect(store.lineName(0)).toBe('—')
    // Catálogo caído (vacío): id válido pero sin opciones cargadas.
    expect(store.zoneName(999)).toBe('—')
    expect(store.areaName(999)).toBe('—')
    expect(store.lineName(999)).toBe('—')
  })

  it("costCenterLabel: 'código — nombre' del ítem o fallback 'CECO #<id>'", () => {
    const store = useCostCenterStore()
    store.items = [
      { id_cost_center: 7, cost_center_code: '310100', cost_center_name: 'Administración' }
    ]
    expect(store.costCenterLabel(7)).toBe('310100 — Administración')
    // Catálogo/listado fallido: la etiqueta degrada igual que budgetScenarioStore.
    expect(store.costCenterLabel(55)).toBe('CECO #55')
    expect(store.costCenterLabel(null)).toBe('—')
  })

  it('fetchCatalogs es tolerante: un catálogo fallido no bloquea los demás ni reintenta', async () => {
    axiosInstance.get.mockImplementation((url) => {
      if (String(url).startsWith('/zone/')) return Promise.reject(new Error('zone caído'))
      if (String(url).startsWith('/area/'))
        return Promise.resolve({ data: [{ id_area: 2, area_name: 'Área Textil' }] })
      return Promise.resolve({ data: [{ id_line: 3, line_name: 'Línea Hogar' }] })
    })
    const store = useCostCenterStore()
    await store.fetchCatalogs()

    expect(store.catalogs.zones).toEqual([]) // fallido ⇒ queda vacío (fallback '—')
    expect(store.areaName(2)).toBe('Área Textil') // los demás cargaron
    expect(store.lineName(3)).toBe('Línea Hogar')
    expect(store.catalogsLoaded).toBe(true) // una vez por sesión, aunque algo falle

    await store.fetchCatalogs() // segunda llamada ⇒ no-op (sin reintento en bucle)
    expect(axiosInstance.get).toHaveBeenCalledTimes(3)
  })
})

/* ── 4. 409 de eliminación expuesto tal cual (spec 08 §6.4; BR-CC-05) ── */

describe('costCenterStore.remove — 409 de referenciado para el diálogo', () => {
  it('rechaza con response.data.detail expuesto (payload que consume la vista)', async () => {
    const detail =
      "El centro de costo '310100 — Administración' está referenciado por 12 registro(s) " +
      '(budget_lines: 10, actual_expenses: 2). Desactívelo (is_active = false) en lugar de eliminarlo.'
    axiosInstance.delete.mockRejectedValue(axiosError(409, { detail }))

    const store = useCostCenterStore()
    await expect(store.remove(7)).rejects.toMatchObject({
      response: {
        status: 409,
        data: { detail: expect.stringContaining('Desactívelo') }
      }
    })
  })
})

/* ── 5. Éxito: retorno del action + refresco del listado (spec 08 §6.5) ── */

describe('costCenterStore — éxito de create/update/remove y refetch', () => {
  it('create resuelto retorna la respuesta del POST', async () => {
    axiosInstance.post.mockResolvedValue({ data: { id_cost_center: 10, cost_center_code: '99' } })
    const store = useCostCenterStore()
    const response = await store.create({
      cost_center_code: '99',
      cost_center_name: 'Nuevo',
      id_zone: null,
      id_area: null,
      id_line: null,
      is_active: true,
      description: null
    })
    expect(response.data.id_cost_center).toBe(10)
  })

  it('update resuelto retorna la respuesta del PUT (flujo "Desactivar en su lugar")', async () => {
    axiosInstance.put.mockResolvedValue({ data: { id_cost_center: 10, is_active: false } })
    const store = useCostCenterStore()
    const row = { id_cost_center: 10, cost_center_code: '310100', is_active: true }
    const response = await store.update(10, { ...row, is_active: false })
    expect(response.data.is_active).toBe(false)
    // Payload de desactivación: la fila con is_active sobrescrito.
    expect(axiosInstance.put).toHaveBeenCalledWith('/budget/cost-center/10', {
      id_cost_center: 10,
      cost_center_code: '310100',
      is_active: false
    })
  })

  it('remove resuelto retorna la respuesta del DELETE; el refetch de la vista repuebla items', async () => {
    axiosInstance.delete.mockResolvedValue({ data: { message: 'Cost center deleted successfully' } })
    const store = useCostCenterStore()
    const response = await store.remove(10)
    expect(response.data.message).toBe('Cost center deleted successfully')

    // La vista refresca con los filtros vigentes sobre el MISMO store.
    store.query.q = 'adm'
    store.query.isActive = true
    axiosInstance.get.mockResolvedValue({
      data: [{ id_cost_center: 2, cost_center_code: '310', cost_center_name: 'Admon' }]
    })
    await store.fetchCostCenters()
    expect(axiosInstance.get).toHaveBeenCalledWith(`${BASE_URL}&q=adm&is_active=true`)
    expect(store.items).toHaveLength(1)
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('fetchCostCenters fallido ⇒ error seteado y items vacíos (estado de UI "Reintentar")', async () => {
    axiosInstance.get.mockRejectedValue(axiosError(500, { detail: 'boom' }))
    const store = useCostCenterStore()
    store.items = [{ id_cost_center: 1 }]
    await store.fetchCostCenters()
    expect(store.items).toEqual([])
    expect(store.error?.response?.status).toBe(500)
    expect(store.loading).toBe(false)
  })
})
