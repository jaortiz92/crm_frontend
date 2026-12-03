/**
 * Tests de las utilidades de precios por temporada
 * (spec: crm_frontend/docs/specs/referencias-colores-tallas-precios-frontend.md §7/§8).
 *
 * BR-06: la talla específica manda; la fila GENERAL es fallback; sin ninguna
 * → sin precio definido.
 */
import { describe, it, expect } from 'vitest'
import { resolveMatrixCell, formatPrice } from '@/utils/referencePricing.js'

/**
 * Matriz típica de GET /reference/{id}/prices?id_collection=3:
 * filas por talla (celdas vacías cuando no hay fila exacta de precio) +
 * fila GENERAL al final (id_size null).
 */
const matrixRows = () => [
  {
    id_size: 53,
    size_name: 'Z16',
    cells: [
      {
        id_price: 5,
        id_price_type: 1,
        type_name: 'PRECIO_VENTA',
        price_value: 400,
        currency: 'COP'
      },
      {
        id_price: null,
        id_price_type: 2,
        type_name: 'COSTO_PROVEEDOR',
        price_value: null,
        currency: null
      }
    ]
  },
  {
    id_size: 54,
    size_name: 'Z18',
    cells: [
      {
        id_price: null,
        id_price_type: 1,
        type_name: 'PRECIO_VENTA',
        price_value: null,
        currency: null
      },
      {
        id_price: null,
        id_price_type: 2,
        type_name: 'COSTO_PROVEEDOR',
        price_value: null,
        currency: null
      }
    ]
  },
  {
    id_size: null,
    size_name: 'GENERAL',
    cells: [
      {
        id_price: 9,
        id_price_type: 1,
        type_name: 'PRECIO_VENTA',
        price_value: 380,
        currency: 'COP'
      },
      {
        id_price: null,
        id_price_type: 2,
        type_name: 'COSTO_PROVEEDOR',
        price_value: null,
        currency: null
      }
    ]
  }
]

describe('resolveMatrixCell — resolución específica > general (BR-06)', () => {
  it('la talla específica manda sobre la general', () => {
    const { cell, isFallback } = resolveMatrixCell(matrixRows(), 53, 1)
    expect(cell).not.toBeNull()
    expect(cell.id_price).toBe(5)
    expect(cell.price_value).toBe(400)
    expect(isFallback).toBe(false)
  })

  it('sin específica devuelve la celda GENERAL con isFallback: true', () => {
    const { cell, isFallback } = resolveMatrixCell(matrixRows(), 54, 1)
    expect(cell).not.toBeNull()
    expect(cell.id_price).toBe(9)
    expect(cell.price_value).toBe(380)
    expect(isFallback).toBe(true)
  })

  it('sin general disponible → { cell: null, isFallback: false }', () => {
    // Ninguna fila (talla ni general) tiene COSTO_PROVEEDOR con valor.
    const { cell, isFallback } = resolveMatrixCell(matrixRows(), 54, 2)
    expect(cell).toBeNull()
    expect(isFallback).toBe(false)
  })

  it('la fila GENERAL se resuelve directamente, sin fallback', () => {
    const { cell, isFallback } = resolveMatrixCell(matrixRows(), null, 1)
    expect(cell).not.toBeNull()
    expect(cell.price_value).toBe(380)
    expect(isFallback).toBe(false)
  })

  it('las celdas con price_value null NO cuentan como precio', () => {
    // Z16 no tiene costo propio ni general: la celda existe pero está vacía.
    const { cell, isFallback } = resolveMatrixCell(matrixRows(), 53, 2)
    expect(cell).toBeNull()
    expect(isFallback).toBe(false)
  })

  it('filas inexistentes o matrix sin filas → { cell: null, isFallback: false }', () => {
    expect(resolveMatrixCell(null, 53, 1)).toEqual({ cell: null, isFallback: false })
    expect(resolveMatrixCell([], 53, 1)).toEqual({ cell: null, isFallback: false })
  })

  it('una talla sin fila en la matriz también hereda del GENERAL (BR-06)', () => {
    const { cell, isFallback } = resolveMatrixCell(matrixRows(), 999, 1)
    expect(cell).not.toBeNull()
    expect(cell.price_value).toBe(380)
    expect(isFallback).toBe(true)
  })
})

describe('formatPrice — estilo es-CO con moneda', () => {
  it('formatea valor con dos decimales y moneda', () => {
    expect(formatPrice(400, 'COP')).toBe('400,00 COP')
  })

  it('agrupa miles con punto y decimales con coma', () => {
    expect(formatPrice(1234.5, 'USD')).toBe('1.234,50 USD')
  })

  it('sin moneda devuelve solo el valor formateado', () => {
    expect(formatPrice(400)).toBe('400,00')
  })

  it('valores nulos o no numéricos → cadena vacía', () => {
    expect(formatPrice(null, 'COP')).toBe('')
    expect(formatPrice(undefined, 'COP')).toBe('')
    expect(formatPrice('abc', 'COP')).toBe('')
  })
})
