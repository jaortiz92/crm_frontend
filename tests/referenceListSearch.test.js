/**
 * Tests de spec/05 — búsqueda, filtros y orden de la tabla de Referencias
 * (secciones 4/5/7.3-7.5 y criterios §9).
 *
 *  1. `fetchReferences` NO envía search/catalog_search vacíos ni selects null (BR-8).
 *  2. `sort_by` + `sort_order` viajan solo con columna activa (RF-4/BR-8).
 *  3. `onSort`/`nextSortState`: misma columna alterna asc → desc; columna
 *     nueva arranca asc (RF-4/AC-6).
 *  4. Cambiar búsqueda/filtro/orden reinicia `skip` a 0 (RF-5/AC-8).
 *  5. Guard de carrera: la respuesta de una petición anterior NO sobreescribe
 *     `references` (BR-6/AC-13).
 *  6. `hasActiveFilters` discrimina el mensaje de vacío y la visibilidad de
 *     "Limpiar filtros" (RF-6/AC-9).
 *
 * Estilo de la carpeta tests/: mock del plugin axios (todas las llamadas del
 * view/store pasan por él, precedente `bulkUploadReferencesView.test.js`)
 * + mock de router/alertService + Pinia real, y pruebas directas de las
 * utilidades puras (precedente `linePriceList.test.js`).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() })
}))

vi.mock('@/plugins/axios.js', () => ({
  default: {
    get: vi.fn(async () => ({ data: [] }))
  }
}))

vi.mock('@/services/brandService.js', () => ({
  brandService: {
    getBrands: vi.fn(async () => ({
      data: [
        { id_brand: 7, brand_name: 'CAPRA' },
        { id_brand: 9, brand_name: 'NIKE' }
      ]
    }))
  }
}))

vi.mock('@/services/collectionService.js', () => ({
  collectionService: {
    getCollections: vi.fn(async () => ({
      data: [{ id_collection: 3, short_collection_name: 'KI27' }]
    }))
  }
}))

vi.mock('@/services/alertService.js', () => ({
  alertService: {
    generalError: vi.fn(),
    generalSucces: vi.fn(),
    generalWarning: vi.fn(),
    generalInformation: vi.fn()
  }
}))

import ReferenceView from '@/views/reference/ReferenceView.vue'
import { useReferenceStore } from '@/stores/referenceStore'
import {
  REFERENCE_SEARCH_DEBOUNCE_MS,
  nextSortState,
  hasActiveReferenceFilters
} from '@/utils/referenceListControls'
import axiosInstance from '@/plugins/axios.js'

/** Página de 50 referencias de ejemplo (mismo shape que GET /reference/). */
const makeReferences = (count, seed = 1) =>
  Array.from({ length: count }, (_, i) => ({
    id_reference: seed + i,
    reference: `REF-${seed + i}`,
    description: 'Camisa manga larga',
    id_brand: 7,
    id_collection: 3,
    gender: 1,
    colors: [],
    sizes: []
  }))

/** Params de la última llamada al GET /reference/. */
const lastParams = () => axiosInstance.get.mock.calls.at(-1)[1].params

/** Monta la vista con Pinia fresca y espera la carga inicial. */
const mountView = async () => {
  const wrapper = mount(ReferenceView, { global: { plugins: [createPinia()] } })
  await flushPromises()
  return wrapper
}

describe('caso 1: fetchReferences — params del GET /reference/ (BR-8, spec §6)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    axiosInstance.get.mockReset()
    axiosInstance.get.mockResolvedValue({ data: [] })
  })

  it('sin filtros solo viajan skip y limit (nada vacío ni null)', async () => {
    const store = useReferenceStore()
    await store.fetchReferences()

    expect(axiosInstance.get).toHaveBeenCalledTimes(1)
    const [url, config] = axiosInstance.get.mock.calls[0]
    expect(url).toBe('/reference/')
    expect(config.params).toEqual({ skip: 0, limit: 50 })
  })

  it('search/catalog_search vacíos o de espacios NO viajan; los selects null tampoco', async () => {
    const store = useReferenceStore()
    await store.fetchReferences({ search: '   ', catalogSearch: '' })

    expect(lastParams()).toEqual({ skip: 0, limit: 50 })
  })

  it('con texto viaja recortado y con selects viajan id_brand, id_collection y gender', async () => {
    const store = useReferenceStore()
    await store.fetchReferences({
      skip: 50,
      search: '  manga  ',
      catalogSearch: 'nike',
      idBrand: 7,
      idCollection: 3,
      gender: 0
    })

    expect(lastParams()).toEqual({
      skip: 50,
      limit: 50,
      search: 'manga',
      catalog_search: 'nike',
      id_brand: 7,
      id_collection: 3,
      gender: 0 // Unisex=0 SÍ viaja (no es falsy-descartable)
    })
  })

  it('caso 2: sort_by + sort_order viajan SOLO con columna activa (RF-4)', async () => {
    const store = useReferenceStore()
    await store.fetchReferences({})
    expect(lastParams()).not.toHaveProperty('sort_by')
    expect(lastParams()).not.toHaveProperty('sort_order')

    await store.fetchReferences({ sortBy: 'brand' }) // sort_order default 'asc'
    expect(lastParams()).toMatchObject({ sort_by: 'brand', sort_order: 'asc' })

    await store.fetchReferences({ sortBy: 'gender', sortOrder: 'desc' })
    expect(lastParams()).toMatchObject({ sort_by: 'gender', sort_order: 'desc' })
  })

  it('llena references con response.data y apaga loading (regresión firma nueva)', async () => {
    const refs = makeReferences(2)
    axiosInstance.get.mockResolvedValueOnce({ data: refs })
    const store = useReferenceStore()

    const result = await store.fetchReferences({ skip: 0, limit: 50 })

    expect(store.references).toEqual(refs)
    expect(result).toEqual(refs)
    expect(store.loading).toBe(false)
  })
})

describe('caso 5: fetchReferences — guard de carrera (BR-6/AC-13)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    axiosInstance.get.mockReset()
  })

  it('la respuesta de una petición anterior NO sobreescribe references', async () => {
    let call = 0
    let resolveStale
    axiosInstance.get.mockImplementation(() => {
      call += 1
      if (call === 1) {
        return new Promise((resolve) => {
          resolveStale = () => resolve({ data: [{ id_reference: 1, reference: 'OBSOLETA' }] })
        })
      }
      return Promise.resolve({ data: [{ id_reference: 2, reference: 'NUEVA' }] })
    })

    const store = useReferenceStore()
    const stale = store.fetchReferences({ search: 'a' })
    await store.fetchReferences({ search: 'ab' })
    expect(store.references).toEqual([{ id_reference: 2, reference: 'NUEVA' }])

    // La respuesta obsoleta llega tarde: no debe commitearse ni reencender loading.
    resolveStale()
    await stale
    expect(store.references).toEqual([{ id_reference: 2, reference: 'NUEVA' }])
    expect(store.loading).toBe(false)
  })
})

describe('caso 3: nextSortState — orden por columna (RF-4/AC-6)', () => {
  it('columna nueva arranca asc (también desde sin orden)', () => {
    expect(nextSortState(null, 'asc', 'brand')).toEqual({ sortBy: 'brand', sortOrder: 'asc' })
    expect(nextSortState('brand', 'desc', 'gender')).toEqual({ sortBy: 'gender', sortOrder: 'asc' })
  })

  it('misma columna alterna asc → desc → asc', () => {
    expect(nextSortState('brand', 'asc', 'brand')).toEqual({ sortBy: 'brand', sortOrder: 'desc' })
    expect(nextSortState('brand', 'desc', 'brand')).toEqual({ sortBy: 'brand', sortOrder: 'asc' })
  })
})

describe('caso 6 (parte 1): hasActiveReferenceFilters (RF-6)', () => {
  it('sin nada activo es false; los espacios no cuentan (BR-8)', () => {
    expect(hasActiveReferenceFilters({})).toBe(false)
    expect(hasActiveReferenceFilters({ search: '   ', catalogSearch: '' })).toBe(false)
  })

  it('texto, select != null (género 0 incluido) u orden activo → true', () => {
    expect(hasActiveReferenceFilters({ search: 'manga' })).toBe(true)
    expect(hasActiveReferenceFilters({ catalogSearch: 'nike' })).toBe(true)
    expect(hasActiveReferenceFilters({ idBrand: 7 })).toBe(true)
    expect(hasActiveReferenceFilters({ idCollection: 3 })).toBe(true)
    expect(hasActiveReferenceFilters({ gender: 0 })).toBe(true)
    expect(hasActiveReferenceFilters({ sortBy: 'collection' })).toBe(true)
  })
})

describe('ReferenceView — tabla renderizada desde el servidor (RF-1/RF-5)', () => {
  beforeEach(() => {
    axiosInstance.get.mockReset()
    axiosInstance.get.mockResolvedValue({ data: makeReferences(50) })
  })

  it('la tabla pinta referenceStore.references directo (sin filtro local)', async () => {
    axiosInstance.get.mockResolvedValue({ data: makeReferences(3) })
    const wrapper = await mountView()

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(3)
    expect(rows[0].text()).toContain('REF-1')
  })

  it('caso 3 (parte 2): clic en Marca ordena asc y el segundo clic desc (RF-4/AC-6)', async () => {
    const wrapper = await mountView()
    const brandTh = wrapper.find('th.th-sort-brand')
    expect(brandTh.attributes('aria-sort')).toBe('none')

    await brandTh.trigger('click')
    await flushPromises()
    expect(lastParams()).toMatchObject({ skip: 0, sort_by: 'brand', sort_order: 'asc' })
    expect(brandTh.attributes('aria-sort')).toBe('ascending')
    expect(brandTh.text()).toContain('▲')

    await brandTh.trigger('click')
    await flushPromises()
    expect(lastParams()).toMatchObject({ skip: 0, sort_by: 'brand', sort_order: 'desc' })
    expect(brandTh.attributes('aria-sort')).toBe('descending')
    expect(brandTh.text()).toContain('▼')
  })

  it('"# Colores" y "# Tallas" NO son ordenables (RF-4)', async () => {
    const wrapper = await mountView()
    const headers = wrapper.findAll('thead th')

    expect(headers[4].classes()).not.toContain('th-sortable')
    expect(headers[5].classes()).not.toContain('th-sortable')

    await headers[4].trigger('click')
    await headers[5].trigger('click')
    await flushPromises()

    // Solo la carga inicial: los clics en columnas no ordenables no recargan.
    expect(axiosInstance.get).toHaveBeenCalledTimes(1)
  })

  it('caso 4: cambiar un select reinicia a la página 1 (RF-5/AC-8)', async () => {
    const wrapper = await mountView()

    // Avanza a la página 2.
    await wrapper.findAll('.pagination-bar button')[1].trigger('click')
    await flushPromises()
    expect(lastParams().skip).toBe(50)

    // Cambia la marca: vuelve a la página 1 con el filtro aplicado.
    await wrapper.findAll('.filter-select')[0].setValue('7')
    await flushPromises()
    expect(lastParams()).toMatchObject({ skip: 0, id_brand: 7 })
  })

  it('caso 4: cambiar el orden reinicia a la página 1 (RF-5/AC-8)', async () => {
    const wrapper = await mountView()

    await wrapper.findAll('.pagination-bar button')[1].trigger('click')
    await flushPromises()
    expect(lastParams().skip).toBe(50)

    await wrapper.find('th.th-sort-gender').trigger('click')
    await flushPromises()
    expect(lastParams()).toMatchObject({ skip: 0, sort_by: 'gender', sort_order: 'asc' })
  })

  it('caso 4: escribir en el buscador recarga tras el debounce de 400 ms y reinicia skip (RF-1/RF-5)', async () => {
    const wrapper = await mountView()

    await wrapper.findAll('.pagination-bar button')[1].trigger('click')
    await flushPromises()

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      await wrapper.findAll('.search-input')[0].setValue('camisa')
      // Antes de los 400 ms no se lanzó ninguna petición nueva.
      expect(axiosInstance.get).toHaveBeenCalledTimes(2)

      await vi.advanceTimersByTimeAsync(REFERENCE_SEARCH_DEBOUNCE_MS)
    } finally {
      vi.useRealTimers()
    }
    await flushPromises()

    expect(lastParams()).toMatchObject({ skip: 0, search: 'camisa' })
  })

  it('el segundo buscador envía catalog_search recortado, sin search (RF-2/BR-8)', async () => {
    const wrapper = await mountView()

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      await wrapper.findAll('.search-input')[1].setValue('  nike ')
      await vi.advanceTimersByTimeAsync(REFERENCE_SEARCH_DEBOUNCE_MS)
    } finally {
      vi.useRealTimers()
    }
    await flushPromises()

    expect(lastParams()).toMatchObject({ skip: 0, catalog_search: 'nike' })
    expect(lastParams()).not.toHaveProperty('search')
  })
})

describe('caso 6 (parte 2): ReferenceView — vacío y "Limpiar filtros" (RF-6/AC-9)', () => {
  beforeEach(() => {
    axiosInstance.get.mockReset()
    axiosInstance.get.mockResolvedValue({ data: [] })
  })

  it('vacío sin filtros: "No hay referencias para mostrar." y sin botón de limpiar', async () => {
    const wrapper = await mountView()

    expect(wrapper.find('.empty-state').text()).toBe('No hay referencias para mostrar.')
    expect(wrapper.find('.clear-filters-btn').exists()).toBe(false)
  })

  it('vacío con filtro: "Sin resultados...", botón visible y al limpiar restaura todo', async () => {
    const wrapper = await mountView()

    await wrapper.findAll('.filter-select')[0].setValue('7')
    await flushPromises()
    expect(wrapper.find('.empty-state').text()).toBe('Sin resultados para los filtros aplicados.')
    expect(wrapper.find('.clear-filters-btn').exists()).toBe(true)

    await wrapper.find('.clear-filters-btn').trigger('click')
    await flushPromises()

    expect(wrapper.find('.empty-state').text()).toBe('No hay referencias para mostrar.')
    expect(wrapper.find('.clear-filters-btn').exists()).toBe(false)
    // La recarga tras limpiar viaja sin ningún parámetro de filtro (BR-8)
    // y sin recargas duplicadas por los watchers de selects/buscadores.
    expect(axiosInstance.get).toHaveBeenCalledTimes(3)
    expect(lastParams()).toEqual({ skip: 0, limit: 50 })
  })

  it('vacío con búsqueda: mismo mensaje y botón que restaura', async () => {
    const wrapper = await mountView()

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      await wrapper.findAll('.search-input')[0].setValue('zzz-inexistente')
      await vi.advanceTimersByTimeAsync(REFERENCE_SEARCH_DEBOUNCE_MS)
    } finally {
      vi.useRealTimers()
    }
    await flushPromises()

    expect(wrapper.find('.empty-state').text()).toBe('Sin resultados para los filtros aplicados.')
    expect(wrapper.find('.clear-filters-btn').exists()).toBe(true)

    await wrapper.find('.clear-filters-btn').trigger('click')
    await flushPromises()

    expect(wrapper.find('.empty-state').text()).toBe('No hay referencias para mostrar.')
    expect(lastParams()).toEqual({ skip: 0, limit: 50 })
  })
})
