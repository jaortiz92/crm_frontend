/**
 * Tests de FE-LINE-PRICES (spec frontend.05, sección 9).
 *
 * OBLIGATORIOS (casos 1-3) sobre el módulo puro `linePriceListOptions`,
 * sin mocks: filterCollectionsByLine (filtra por id_line; idLine
 * vacío/0/null -> []; colección sin id_line no lanza), seasonOptionLabel
 * ("KI27 - PRIMAVERA VERANO (2027-T1)"; null/undefined -> '') y
 * buildPriceListParams (sin tipo NO envía id_price_type; con tipo SÍ;
 * skip/limit no numéricos -> 0/500).
 *
 * OBLIGATORIOS (casos 4-6) sobre el store `priceStore` con mock directo de
 * '@/plugins/axios.js' (precedente tests/bulkUploadReferencesView.test.js):
 * GET /price/line/{id} con params, id_price_type viaja solo cuando se envía,
 * y el rechazo se PROPAGA a la vista con loading volviendo a false (finally).
 *
 * Estilo plano de la carpeta tests/: datos literales, cero HTTP real.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/plugins/axios.js', () => ({
  default: {
    get: vi.fn(async () => ({ data: null }))
  }
}))

import {
  filterCollectionsByLine,
  seasonOptionLabel,
  buildPriceListParams
} from '@/views/catalog/linePriceListOptions.js'
import { usePriceStore } from '@/stores/priceStore'
import axiosInstance from '@/plugins/axios.js'

/** Colecciones cargadas de ejemplo (contrato CollectionFull, sección 5). */
const COLLECTIONS = [
  {
    id_collection: 12,
    id_line: 3,
    collection_name: 'PRIMAVERA VERANO',
    short_collection_name: 'KI27',
    year: 2027,
    quarter: 1,
    line: { line_name: 'KIDS' }
  },
  {
    id_collection: 15,
    id_line: 4,
    collection_name: 'INVIERNO',
    short_collection_name: 'WO27',
    year: 2027,
    quarter: 4,
    line: { line_name: 'WOMEN' }
  }
]

/** Respuesta LinePriceList de ejemplo (contrato backend.06 sección 4.2). */
const LINE_PRICE_LIST = {
  id_line: 3,
  line_name: 'KIDS',
  id_collection: 12,
  collection_name: 'PRIMAVERA VERANO',
  short_collection_name: 'KI27',
  year: 2027,
  quarter: 1,
  total: 1,
  prices: [
    {
      id_price: 101,
      id_reference: 55,
      reference: 'REF-1002',
      id_brand: 8,
      brand_name: 'CAPRA KIDS',
      id_size: null,
      size_name: 'GENERAL',
      id_price_type: 1,
      type_name: 'PRECIO_VENTA',
      price_value: 40400.0,
      currency: 'COP',
      id_user: 2,
      created_at: '2026-12-04T10:00:00',
      updated_at: '2026-12-04T10:00:00'
    }
  ]
}

describe('caso 1: filterCollectionsByLine — temporadas de la línea', () => {
  it('filtra por id_line: solo las colecciones de esa línea', () => {
    const result = filterCollectionsByLine(COLLECTIONS, 3)
    expect(result).toHaveLength(1)
    expect(result[0].id_collection).toBe(12)
    expect(result[0].id_line).toBe(3)
  })

  it('idLine vacío/0/null -> [] (sin línea no hay temporadas)', () => {
    expect(filterCollectionsByLine(COLLECTIONS, '')).toEqual([])
    expect(filterCollectionsByLine(COLLECTIONS, 0)).toEqual([])
    expect(filterCollectionsByLine(COLLECTIONS, null)).toEqual([])
  })

  it('colección sin id_line (dato sucio) no lanza error y queda excluida', () => {
    const dirty = [...COLLECTIONS, { id_collection: 99, year: 2027, quarter: 2 }]
    expect(() => filterCollectionsByLine(dirty, 3)).not.toThrow()
    expect(filterCollectionsByLine(dirty, 3)).toHaveLength(1)
  })

  it('collections null/undefined -> [] (defensa del módulo puro)', () => {
    expect(filterCollectionsByLine(null, 3)).toEqual([])
    expect(filterCollectionsByLine(undefined, 3)).toEqual([])
  })
})

describe('caso 2: seasonOptionLabel — etiqueta de la opción de temporada', () => {
  it('"KI27 - PRIMAVERA VERANO (2027-T1)"', () => {
    expect(seasonOptionLabel(COLLECTIONS[0])).toBe('KI27 - PRIMAVERA VERANO (2027-T1)')
  })

  it('colección null/undefined -> cadena vacía', () => {
    expect(seasonOptionLabel(null)).toBe('')
    expect(seasonOptionLabel(undefined)).toBe('')
  })
})

describe('caso 3: buildPriceListParams — params del GET /price/line/{id}', () => {
  it('sin tipo -> { id_collection, skip, limit } SIN id_price_type (BR-LP-03)', () => {
    const params = buildPriceListParams({ idCollection: 12, skip: 0, limit: 500 })
    expect(params).toEqual({ id_collection: 12, skip: 0, limit: 500 })
    expect(params).not.toHaveProperty('id_price_type')
  })

  it('idPriceType vacío (default "Todos los tipos activos") -> se omite', () => {
    const params = buildPriceListParams({ idCollection: '12', idPriceType: '', skip: '0' })
    expect(params).not.toHaveProperty('id_price_type')
    expect(params.id_collection).toBe(12)
  })

  it('con tipo explícito -> incluye id_price_type en el query', () => {
    const params = buildPriceListParams({ idCollection: 12, idPriceType: 2, skip: 0, limit: 500 })
    expect(params).toEqual({ id_collection: 12, skip: 0, limit: 500, id_price_type: 2 })
  })

  it('skip/limit no numéricos -> 0/500 (BR-LP-06: limit explícito siempre)', () => {
    const params = buildPriceListParams({ idCollection: 12, skip: 'abc', limit: 'xyz' })
    expect(params.skip).toBe(0)
    expect(params.limit).toBe(500)
  })
})

describe('priceStore.fetchLinePriceList — mock de @/plugins/axios.js', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    axiosInstance.get.mockReset()
    axiosInstance.get.mockResolvedValue({ data: LINE_PRICE_LIST })
  })

  it('caso 4: GET /price/line/3 con los params y llena linePriceList con response.data', async () => {
    const store = usePriceStore()
    const result = await store.fetchLinePriceList(3, { id_collection: 12, skip: 0, limit: 500 })

    expect(axiosInstance.get).toHaveBeenCalledTimes(1)
    expect(axiosInstance.get).toHaveBeenCalledWith('/price/line/3', {
      params: { id_collection: 12, skip: 0, limit: 500 }
    })
    expect(store.linePriceList).toEqual(LINE_PRICE_LIST)
    expect(result).toEqual(LINE_PRICE_LIST)
    expect(store.loading).toBe(false)
  })

  it('caso 5: id_price_type en params -> viaja en el query string', async () => {
    const store = usePriceStore()
    await store.fetchLinePriceList(3, {
      id_collection: 12,
      id_price_type: 1,
      skip: 500,
      limit: 500
    })

    const [url, config] = axiosInstance.get.mock.calls[0]
    expect(url).toBe('/price/line/3')
    expect(config.params.id_price_type).toBe(1)
  })

  it('caso 6: el rechazo de axios se PROPAGA y loading vuelve a false (finally)', async () => {
    axiosInstance.get.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          detail: "Collection '12' does not belong to line '3' (it belongs to line '4')"
        }
      }
    })

    const store = usePriceStore()
    await expect(store.fetchLinePriceList(3, { id_collection: 12 })).rejects.toMatchObject({
      response: { status: 400 }
    })
    expect(store.loading).toBe(false)
    expect(store.linePriceList).toBeNull()
  })
})
