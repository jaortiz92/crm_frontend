/**
 * Test básico de `stockStore` con el plugin axios mockeado
 * (spec: crm_frontend/docs/specs/stock-prendas-inventario-frontend.md §7:
 * "si el proyecto ya tiene mocks de axios para stores, añadir un test básico
 * de stockStore" — patrón de tests/bulkUploadReferencesView.test.js).
 *
 * Cubre el contrato clave contra el backend (docs/specs/stock-prendas-inventario.md §7):
 * params de RF-03 (vacíos no viajan), matriz con bodega opcional, multipart
 * del cargue (file + id_warehouse + id_collection solo si viene, RF-04) y
 * liberación de reservas (RF-05).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia } from 'pinia'

vi.mock('@/plugins/axios.js', () => ({
  default: {
    get: vi.fn(async () => ({ data: [] })),
    post: vi.fn(async () => ({ data: {} })),
    put: vi.fn(async () => ({ data: {} })),
    delete: vi.fn(async () => ({ data: { detail: 'Reserva liberada' } }))
  }
}))

import {
  useStockStore,
  buildStockQueryParams,
  buildMovementQueryParams,
  buildReservationQueryParams
} from '@/stores/stockStore'
import axiosInstance from '@/plugins/axios.js'

const createStore = () => useStockStore(createPinia())

describe('buildStockQueryParams — filtros de RF-03', () => {
  it('solo viajan skip/limit cuando no hay filtros (patrón BR-8)', () => {
    expect(buildStockQueryParams()).toEqual({ skip: 0, limit: 50 })
  })

  it('search viaja recortado (trim + máx 100) y only_negative solo en true', () => {
    const params = buildStockQueryParams({
      search: `  ${'a'.repeat(150)}  `,
      onlyNegative: true
    })
    expect(params.search).toHaveLength(100)
    expect(params.only_negative).toBe(true)
    expect(buildStockQueryParams({ onlyNegative: false }).only_negative).toBeUndefined()
  })

  it('género 0 (Unisex) SÍ viaja; ids null no viajan', () => {
    const params = buildStockQueryParams({ gender: 0, idBrand: null, idWarehouse: null })
    expect(params.gender).toBe(0)
    expect(params.id_brand).toBeUndefined()
    expect(params.id_warehouse).toBeUndefined()
  })
})

describe('buildMovementQueryParams / buildReservationQueryParams', () => {
  it('kardex: filtros de combo y fechas; vacíos omitidos', () => {
    const params = buildMovementQueryParams({
      idReference: 7,
      idColor: 3,
      idSize: 4,
      idWarehouse: 1,
      movementType: 'ENTRADA',
      dateFrom: '2026-12-01'
    })
    expect(params).toEqual({
      skip: 0,
      limit: 20,
      id_reference: 7,
      id_color: 3,
      id_size: 4,
      id_warehouse: 1,
      movement_type: 'ENTRADA',
      date_from: '2026-12-01'
    })
    expect(params.date_to).toBeUndefined()
  })

  it('reservas: id_order y status viajan solo si vienen', () => {
    expect(buildReservationQueryParams({ idOrder: 12 })).toEqual({
      skip: 0,
      limit: 100,
      id_order: 12
    })
    expect(buildReservationQueryParams({ idOrder: 12, status: 'PENDIENTE' }).status).toBe(
      'PENDIENTE'
    )
  })
})

describe('stockStore — acciones contra el contrato de API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fetchStock llama GET /stock/ con los params y guarda las filas', async () => {
    const store = createStore()
    axiosInstance.get.mockResolvedValueOnce({
      data: [
        {
          id_reference: 2,
          reference: '1000008',
          existencias: 10,
          reservado: 5,
          disponible: 5
        }
      ]
    })

    const rows = await store.fetchStock({ search: 'body', idWarehouse: 1, onlyNegative: true })

    expect(axiosInstance.get).toHaveBeenCalledWith('/stock/', {
      params: expect.objectContaining({
        search: 'body',
        id_warehouse: 1,
        only_negative: true,
        limit: 50
      })
    })
    expect(rows).toHaveLength(1)
    expect(store.rows).toHaveLength(1)
    expect(store.filters).toEqual({ search: 'body', idWarehouse: 1, onlyNegative: true })
  })

  it('fetchSummary llama GET /stock/summary y guarda el resumen', async () => {
    const store = createStore()
    const summary = {
      total_existencias: 100,
      total_reservado: 20,
      total_disponible: 80,
      referencias_con_stock: 12,
      combos_negativos: 0
    }
    axiosInstance.get.mockResolvedValueOnce({ data: summary })

    await store.fetchSummary({ idBrand: 2 })

    expect(axiosInstance.get).toHaveBeenCalledWith('/stock/summary', {
      params: expect.objectContaining({ id_brand: 2 })
    })
    expect(store.summary).toEqual(summary)
  })

  it('fetchMatrix usa /stock/matrix/{id} y añade id_warehouse solo si viene', async () => {
    const store = createStore()
    axiosInstance.get.mockResolvedValue({ data: { colors: [], rows: [] } })

    await store.fetchMatrix(7, 3)
    expect(axiosInstance.get).toHaveBeenNthCalledWith(1, '/stock/matrix/7', {
      params: { id_warehouse: 3 }
    })

    await store.fetchMatrix(7, null)
    expect(axiosInstance.get).toHaveBeenNthCalledWith(2, '/stock/matrix/7', { params: {} })
  })

  it('createMovement hace POST /stock/movement con el payload del borrador', async () => {
    const store = createStore()
    const payload = {
      id_warehouse: 1,
      id_reference: 2,
      id_color: 3,
      id_size: 4,
      movement_type: 'AJUSTE',
      quantity: -4,
      concept: 'Corrección de conteo'
    }
    await store.createMovement(payload)
    expect(axiosInstance.post).toHaveBeenCalledWith('/stock/movement', payload)
  })

  it('uploadInventory arma multipart { file, id_warehouse } sin id_collection si no viene', async () => {
    const store = createStore()
    const fakeFile = new File(['x'], 'Inventario.xlsx')
    axiosInstance.post.mockResolvedValueOnce({
      data: { message: 'ok', errores: [], barrido_cero_aplicado: true }
    })

    await store.uploadInventory({ file: fakeFile, idWarehouse: 2 })

    const [url, body, config] = axiosInstance.post.mock.calls[0]
    expect(url).toBe('/stock/upload')
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('file')).toBe(fakeFile)
    expect(body.get('id_warehouse')).toBe('2')
    expect(body.get('id_collection')).toBeNull()
    expect(config.headers['Content-Type']).toBe('multipart/form-data')
    expect(store.lastUploadResult.message).toBe('ok')
  })

  it('uploadInventory incluye id_collection solo cuando se pide temporada explícita', async () => {
    const store = createStore()
    axiosInstance.post.mockResolvedValueOnce({ data: { message: 'ok' } })

    await store.uploadInventory({
      file: new File(['x'], 'Inventario.xlsx'),
      idWarehouse: 2,
      idCollection: 12
    })

    const body = axiosInstance.post.mock.calls[0][1]
    expect(body.get('id_collection')).toBe('12')
  })

  it('downloadStockTemplate pide el blob de /stock/template', async () => {
    const store = createStore()
    await store.downloadStockTemplate()
    expect(axiosInstance.get).toHaveBeenCalledWith('/stock/template', { responseType: 'blob' })
  })

  it('releaseReservation llama DELETE /stock/reservation/{id}', async () => {
    const store = createStore()
    await store.releaseReservation(5)
    expect(axiosInstance.delete).toHaveBeenCalledWith('/stock/reservation/5')
  })

  it('fetchReservations llama GET /stock/reservations con id_order (RF-05)', async () => {
    const store = createStore()
    axiosInstance.get.mockResolvedValueOnce({ data: [] })

    await store.fetchReservations({ idOrder: 12 })

    expect(axiosInstance.get).toHaveBeenCalledWith('/stock/reservations', {
      params: expect.objectContaining({ id_order: 12 })
    })
    expect(store.reservations).toEqual([])
  })
})
