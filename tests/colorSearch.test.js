/**
 * Tests de spec/09 — buscador del catálogo de colores (FE-COLORS-SEARCH,
 * secciones 4/5/7.3-7.5 y criterios §9).
 *
 *  1. `fetchColors` NO envía `search` vacío ni de solo espacios (BR-2) y
 *     fija skip=0/limit=5000 (BR-4); el término viaja recortado.
 *  2. Guard de carrera: la respuesta de una petición anterior NO
 *     sobreescribe `colors` ni revive el loading (BR-5/AC-6).
 *  3. Con término activo, una mutación refresca EN PARALELO la lista
 *     filtrada (`colors`) y el total sin filtro (`totalColors`) (BR-6/BR-8);
 *     sin término, una sola recarga actualiza lista y total.
 *  4. La vista recarga tras el debounce de 400 ms, el contador pasa a
 *     "X de Y colores" (RF-3) y cambiar el término cancela la edición en
 *     línea (BR-7); el error del toggle recarga con el término vigente.
 *  5. Estados vacíos: "No hay colores configurados." vs "No se
 *     encontraron..." + botón "Limpiar búsqueda" que restaura (RF-4).
 *
 * Estilo de la carpeta tests/: mock del plugin axios (todas las llamadas
 * del view/store pasan por él, precedente `referenceListSearch.test.js`)
 * + mock de alertService + Pinia real.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/plugins/axios.js', () => ({
  default: {
    get: vi.fn(async () => ({ data: [] })),
    post: vi.fn(async () => ({ data: {} })),
    put: vi.fn(async () => ({ data: {} })),
    delete: vi.fn(async () => ({ data: {} }))
  }
}))

vi.mock('@/services/alertService.js', () => ({
  alertService: {
    generalError: vi.fn(),
    generalSucces: vi.fn(),
    generalWarning: vi.fn(),
    generalInformation: vi.fn(),
    createElement: vi.fn(async () => ({ isConfirmed: true })),
    deleteElement: vi.fn(async () => ({ isConfirmed: true }))
  }
}))

import ColorManagerView from '@/views/catalog/ColorManagerView.vue'
import { useColorStore } from '@/stores/colorStore'
import axiosInstance from '@/plugins/axios.js'
import { alertService } from '@/services/alertService.js'

/** Debounce del buscador (BR-5): espejo del constante de ColorManagerView. */
const COLOR_SEARCH_DEBOUNCE_MS = 400

/** Colores de ejemplo (mismo shape que GET /color/). */
const makeColors = (count) =>
  Array.from({ length: count }, (_, i) => ({
    id_color: i + 1,
    color_code: `100${i}`,
    color_name: 'NEGRO',
    is_active: true
  }))

/** Colores literales del test del guard de carrera. */
const STALE_COLOR = { id_color: 1, color_code: 'OBSOLETA', color_name: 'VIEJO', is_active: true }
const FRESH_COLOR = { id_color: 2, color_code: 'NUEVA', color_name: 'NEGRO', is_active: true }

/** Params de la última llamada al GET /color/. */
const lastParams = () => axiosInstance.get.mock.calls.at(-1)[1].params

/** Servidor fake: con search devuelve `filtered`, sin él devuelve `all`. */
const mockColorServer = (all, filtered) => {
  axiosInstance.get.mockImplementation((url, config) =>
    Promise.resolve({ data: config?.params?.search ? filtered : all })
  )
}

/** Monta la vista con Pinia fresca y espera la carga inicial. */
const mountView = async () => {
  const wrapper = mount(ColorManagerView, { global: { plugins: [createPinia()] } })
  await flushPromises()
  return wrapper
}

/** Escribe en el buscador y avanza el debounce de 400 ms (BR-5). */
const typeSearch = async (wrapper, text) => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    await wrapper.find('.color-search-input').setValue(text)
    await vi.advanceTimersByTimeAsync(COLOR_SEARCH_DEBOUNCE_MS)
  } finally {
    vi.useRealTimers()
  }
  await flushPromises()
}

describe('caso 1: fetchColors — params del GET /color/ (BR-2/BR-4/BR-6)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    axiosInstance.get.mockReset()
    axiosInstance.get.mockResolvedValue({ data: [] })
  })

  it('sin término viajan solo skip y limit (nada vacío)', async () => {
    const store = useColorStore()
    await store.fetchColors()

    expect(axiosInstance.get).toHaveBeenCalledTimes(1)
    const [url, config] = axiosInstance.get.mock.calls[0]
    expect(url).toBe('/color/')
    expect(config.params).toEqual({ skip: 0, limit: 5000 })
  })

  it('search vacío o de solo espacios NO viaja y searchTerm queda limpio (BR-2)', async () => {
    const store = useColorStore()
    await store.fetchColors({ search: '   ' })

    expect(lastParams()).toEqual({ skip: 0, limit: 5000 })
    expect(store.searchTerm).toBe('')
  })

  it('con texto viaja recortado; con término NO se toca totalColors (BR-2/BR-6)', async () => {
    const store = useColorStore()
    await store.fetchColors({ search: '  neg  ' })

    expect(lastParams()).toEqual({ skip: 0, limit: 5000, search: 'neg' })
    expect(store.searchTerm).toBe('neg')
    expect(store.totalColors).toBe(0)
  })

  it('sin término llena colors, fija totalColors y apaga loading', async () => {
    const colors = makeColors(3)
    axiosInstance.get.mockResolvedValueOnce({ data: colors })
    const store = useColorStore()

    const result = await store.fetchColors()

    expect(store.colors).toEqual(colors)
    expect(result).toEqual(colors)
    expect(store.totalColors).toBe(3)
    expect(store.loading).toBe(false)
  })
})

describe('caso 2: fetchColors — guard de carrera (BR-5/AC-6)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    axiosInstance.get.mockReset()
  })

  it('la respuesta de una petición anterior NO sobreescribe colors', async () => {
    let call = 0
    let resolveStale
    axiosInstance.get.mockImplementation(() => {
      call += 1
      if (call === 1) {
        return new Promise((resolve) => {
          resolveStale = () => resolve({ data: [STALE_COLOR] })
        })
      }
      return Promise.resolve({ data: [FRESH_COLOR] })
    })

    const store = useColorStore()
    const stale = store.fetchColors({ search: 'a' })
    await store.fetchColors({ search: 'ab' })
    expect(store.colors).toEqual([FRESH_COLOR])
    expect(store.searchTerm).toBe('ab')

    // La respuesta obsoleta llega tarde: no debe commitearse ni reencender loading.
    resolveStale()
    await stale
    expect(store.colors).toEqual([FRESH_COLOR])
    expect(store.loading).toBe(false)
  })
})

describe('caso 3: mutaciones — refresco con/sin búsqueda activa (BR-6/BR-8)', () => {
  const ALL = makeColors(3)
  const FILTERED = [ALL[0]]

  beforeEach(() => {
    setActivePinia(createPinia())
    // clearAllMocks: limpia el historial de llamadas pero conserva las
    // implementaciones del factory para put/post/delete.
    vi.clearAllMocks()
    mockColorServer(ALL, FILTERED)
  })

  it('con término activo, updateColor refresca lista filtrada y total en paralelo', async () => {
    const store = useColorStore()
    await store.fetchColors({ search: 'neg' })

    const payload = { color_code: '1000', color_name: 'NEGRO EDITADO', is_active: false }
    await store.updateColor(1, payload)

    expect(axiosInstance.put).toHaveBeenCalledWith('/color/1', payload)
    // Doble GET en paralelo: uno con search (lista filtrada) y otro sin él (total).
    expect(axiosInstance.get).toHaveBeenCalledTimes(3)
    expect(axiosInstance.get.mock.calls[1][1].params).toEqual({
      skip: 0,
      limit: 5000,
      search: 'neg'
    })
    expect(axiosInstance.get.mock.calls[2][1].params).toEqual({ skip: 0, limit: 5000 })
    expect(store.colors).toEqual(FILTERED)
    expect(store.totalColors).toBe(3)
  })

  it('toggleActive delega en updateColor y hereda el doble refresco', async () => {
    const store = useColorStore()
    await store.fetchColors({ search: 'neg' })

    await store.toggleActive({
      id_color: 1,
      color_code: '1000',
      color_name: 'NEGRO',
      is_active: true
    })

    expect(axiosInstance.put).toHaveBeenCalledWith('/color/1', {
      color_code: '1000',
      color_name: 'NEGRO',
      is_active: false
    })
    expect(axiosInstance.get).toHaveBeenCalledTimes(3)
    expect(store.colors).toEqual(FILTERED)
    expect(store.totalColors).toBe(3)
  })

  it('con término activo, deleteColor y createColor también hacen la doble petición', async () => {
    const store = useColorStore()
    await store.fetchColors({ search: 'neg' })

    await store.deleteColor(1)
    expect(axiosInstance.delete).toHaveBeenCalledWith('/color/1')
    expect(axiosInstance.get).toHaveBeenCalledTimes(3)
    expect(store.colors).toEqual(FILTERED)
    expect(store.totalColors).toBe(3)

    const payload = { color_code: '9999', color_name: 'NUEVO', is_active: true }
    await store.createColor(payload)
    expect(axiosInstance.post).toHaveBeenCalledWith('/color/', payload)
    expect(axiosInstance.get).toHaveBeenCalledTimes(5)
    expect(store.colors).toEqual(FILTERED)
    expect(store.totalColors).toBe(3)
  })

  it('sin término, una mutación hace UNA sola recarga que actualiza lista y total', async () => {
    const store = useColorStore()
    await store.fetchColors()

    await store.updateColor(1, {
      color_code: '1000',
      color_name: 'NEGRO EDITADO',
      is_active: false
    })

    expect(axiosInstance.get).toHaveBeenCalledTimes(2)
    expect(store.colors).toEqual(ALL)
    expect(store.totalColors).toBe(3)
  })
})

describe('caso 4: ColorManagerView — buscador con debounce (RF-1/RF-3/BR-5/BR-7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockColorServer(makeColors(3), [makeColors(3)[0]])
  })

  it('monta con la tabla completa y el contador "Y colores" (RF-3/AC-4)', async () => {
    const wrapper = await mountView()

    expect(wrapper.findAll('tbody tr')).toHaveLength(3)
    expect(wrapper.find('.panel-count').text()).toBe('3 colores')
  })

  it('escribir recarga tras el debounce con el término recortado (BR-5/BR-2)', async () => {
    const wrapper = await mountView()

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      await wrapper.find('.color-search-input').setValue('  neg ')
      // Antes de los 400 ms no se lanzó ninguna petición nueva.
      expect(axiosInstance.get).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(COLOR_SEARCH_DEBOUNCE_MS)
    } finally {
      vi.useRealTimers()
    }
    await flushPromises()

    expect(axiosInstance.get).toHaveBeenCalledTimes(2)
    expect(lastParams()).toEqual({ skip: 0, limit: 5000, search: 'neg' })
  })

  it('con búsqueda activa el contador pasa a "X de Y colores" (RF-3/AC-4)', async () => {
    const wrapper = await mountView()
    expect(wrapper.find('.panel-count').text()).toBe('3 colores')

    await typeSearch(wrapper, 'neg')

    expect(wrapper.find('.panel-count').text()).toBe('1 de 3 colores')
  })

  it('cambiar el término cancela la edición en línea en curso (BR-7)', async () => {
    const wrapper = await mountView()

    await wrapper.findAll('tbody .actions-cell button')[0].trigger('click')
    expect(wrapper.findAll('.edit-input')).toHaveLength(2)

    await typeSearch(wrapper, 'neg')

    expect(wrapper.find('.edit-input').exists()).toBe(false)
  })

  it('el error del toggle recarga manteniendo el término activo (RF-5/BR-8)', async () => {
    axiosInstance.put.mockRejectedValueOnce({
      response: { status: 400, data: { detail: 'fallo del servidor' } }
    })
    const wrapper = await mountView()

    await typeSearch(wrapper, 'neg')

    await wrapper.find('tbody input[type="checkbox"]').trigger('change')
    await flushPromises()

    expect(alertService.generalError).toHaveBeenCalledWith('fallo del servidor')
    expect(lastParams()).toEqual({ skip: 0, limit: 5000, search: 'neg' })
  })
})

describe('caso 5: estados vacíos y "Limpiar búsqueda" (RF-4/AC-5/AC-10)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    axiosInstance.get.mockReset()
    axiosInstance.get.mockResolvedValue({ data: [] })
  })

  it('catálogo vacío sin búsqueda: "No hay colores configurados." y sin botón', async () => {
    const wrapper = await mountView()

    expect(wrapper.find('.empty-state').text()).toBe('No hay colores configurados.')
    expect(wrapper.find('.clear-search-btn').exists()).toBe(false)
  })

  it('búsqueda sin resultados: mensaje con término + "Limpiar búsqueda" restaura', async () => {
    const wrapper = await mountView()

    await typeSearch(wrapper, 'zzz')

    expect(wrapper.find('.empty-state').text()).toContain(
      'No se encontraron colores que coincidan con «zzz».'
    )
    expect(wrapper.find('.clear-search-btn').exists()).toBe(true)

    // Limpiar vacía el input; el watcher dispara la recarga completa (AC-11).
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      await wrapper.find('.clear-search-btn').trigger('click')
      await vi.advanceTimersByTimeAsync(COLOR_SEARCH_DEBOUNCE_MS)
    } finally {
      vi.useRealTimers()
    }
    await flushPromises()

    expect(wrapper.find('.empty-state').text()).toBe('No hay colores configurados.')
    expect(wrapper.find('.clear-search-btn').exists()).toBe(false)
    // Carga inicial + búsqueda + limpieza: sin recargas extra (BR-2).
    expect(axiosInstance.get).toHaveBeenCalledTimes(3)
    expect(lastParams()).toEqual({ skip: 0, limit: 5000 })
  })
})
