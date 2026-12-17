/**
 * AC-19 (docs/specs/stock-prendas-inventario.md §9) — tests Vitest de las
 * utilidades puras del módulo de stock
 * (spec: crm_frontend/docs/specs/stock-prendas-inventario-frontend.md §7).
 *
 * Cubre: signos del kardex por tipo, clases de badge por tipo/estado,
 * celda E/R/D con disponible negativo (BR-09), celda vacía, construcción
 * de la matriz con huecos y la validación cliente espejo de BR-05/06/07.
 */
import { describe, it, expect } from 'vitest'
import {
  signedQuantity,
  movementTypeClass,
  reservationStatusClass,
  formatStockCell,
  buildMatrixModel,
  validateMovementDraft
} from '@/utils/stockFormatting.js'

describe('signedQuantity — cantidad con signo del kardex', () => {
  it('ENTRADA suma (+10) y SALIDA muestra el signo de resta aunque venga positiva', () => {
    expect(signedQuantity('ENTRADA', 10)).toBe('+10')
    expect(signedQuantity('SALIDA', 4)).toBe('-4')
  })

  it('AJUSTE conserva su propio signo (±n)', () => {
    expect(signedQuantity('AJUSTE', -4)).toBe('-4')
    expect(signedQuantity('AJUSTE', 4)).toBe('+4')
  })
})

describe('movementTypeClass / reservationStatusClass — clases de badge', () => {
  it('ENTRADA verde, SALIDA rojo, AJUSTE (y desconocidos) neutro', () => {
    expect(movementTypeClass('ENTRADA')).toBe('positive')
    expect(movementTypeClass('SALIDA')).toBe('negative')
    expect(movementTypeClass('AJUSTE')).toBe('neutral')
    expect(movementTypeClass('DESCONOCIDO')).toBe('neutral')
  })

  it('estados de reserva: azul, ámbar, verde y gris', () => {
    expect(reservationStatusClass('PENDIENTE')).toBe('pending')
    expect(reservationStatusClass('PARCIAL')).toBe('partial')
    expect(reservationStatusClass('CONFIRMADA')).toBe('confirmed')
    expect(reservationStatusClass('LIBERADA')).toBe('released')
    // Estado desconocido: gris (sin highlight).
    expect(reservationStatusClass('OTRO')).toBe('released')
  })
})

describe('formatStockCell — celda compacta E / R / D (BR-09)', () => {
  it('celda normal: "E / R / D" y disponible en positivo', () => {
    expect(formatStockCell({ existencias: 10, reservado: 5, disponible: 5 })).toEqual({
      text: '10 / 5 / 5',
      negative: false
    })
  })

  it('disponible negativo marca la celda (se pinta en rojo)', () => {
    expect(formatStockCell({ existencias: 2, reservado: 5, disponible: -3 })).toEqual({
      text: '2 / 5 / -3',
      negative: true
    })
  })

  it('combos sin movimientos (celda ausente o todo en 0) muestran "—"', () => {
    expect(formatStockCell(null)).toEqual({ text: '—', negative: false })
    expect(formatStockCell({ existencias: 0, reservado: 0, disponible: 0 })).toEqual({
      text: '—',
      negative: false
    })
  })

  it('existencias 0 con reserva activa NO es vacío: 0 / 5 / -5 en rojo', () => {
    const result = formatStockCell({ existencias: 0, reservado: 5, disponible: -5 })
    expect(result.text).toBe('0 / 5 / -5')
    expect(result.negative).toBe(true)
  })
})

describe('buildMatrixModel — matriz tallas × colores con huecos', () => {
  const colors = [
    { id_color: 1, color_code: '0001', color_name: 'NEGRO' },
    { id_color: 2, color_code: '0002', color_name: 'BLANCO' }
  ]

  it('resuelve las celdas presentes y deja "—" en los combos sin movimientos', () => {
    const rows = [
      {
        id_size: 10,
        size_name: 'S',
        cells: [{ id_color: 1, existencias: 3, reservado: 1, disponible: 2 }]
      }
    ]
    const model = buildMatrixModel(colors, rows)

    expect(model).toHaveLength(1)
    expect(model[0].size_name).toBe('S')
    expect(model[0].cells).toHaveLength(2)
    // Columna con datos.
    expect(model[0].cells[0]).toMatchObject({
      id_color: 1,
      id_size: 10,
      color_code: '0001',
      raw: { existencias: 3, reservado: 1, disponible: 2 }
    })
    expect(model[0].cells[0].text).toBe('3 / 1 / 2')
    expect(model[0].cells[0].negative).toBe(false)
    // Hueco: color sin movimientos en esa talla.
    expect(model[0].cells[1].text).toBe('—')
    expect(model[0].cells[1].raw).toBeNull()
    expect(model[0].cells[1].negative).toBe(false)
  })

  it('filas sin arreglo de celdas quedan completamente en huecos (defensivo)', () => {
    const model = buildMatrixModel(colors, [{ id_size: 11, size_name: 'M' }])
    expect(model[0].cells.map((cell) => cell.text)).toEqual(['—', '—'])
  })

  it('entradas no-array devuelven modelo vacío sin lanzar', () => {
    expect(buildMatrixModel(null, null)).toEqual([])
    expect(buildMatrixModel(undefined, undefined)).toEqual([])
  })
})

describe('validateMovementDraft — validación cliente espejo de BR-05/06/07', () => {
  const base = {
    id_warehouse: 1,
    id_reference: 2,
    id_color: 3,
    id_size: 4,
    movement_type: 'ENTRADA',
    quantity: 10,
    concept: ''
  }

  it('borrador válido de ENTRADA pasa (y el concepto es opcional)', () => {
    expect(validateMovementDraft(base)).toBeNull()
  })

  it('exige los cuatro ids del combo (BR-07)', () => {
    expect(validateMovementDraft({ ...base, id_color: null })).not.toBeNull()
    expect(validateMovementDraft({ ...base, id_warehouse: null })).not.toBeNull()
  })

  it('ENTRADA/SALIDA exigen entero > 0 (BR-05/BR-06 cliente)', () => {
    expect(validateMovementDraft({ ...base, movement_type: 'SALIDA', quantity: 0 })).not.toBeNull()
    expect(validateMovementDraft({ ...base, movement_type: 'SALIDA', quantity: -5 })).not.toBeNull()
    expect(validateMovementDraft({ ...base, quantity: 1.5 })).not.toBeNull()
    expect(validateMovementDraft({ ...base, quantity: '' })).not.toBeNull()
  })

  it('AJUSTE: entero ≠ 0 y concepto obligatorio (BR-05)', () => {
    expect(
      validateMovementDraft({
        ...base,
        movement_type: 'AJUSTE',
        quantity: -4,
        concept: 'Corrección'
      })
    ).toBeNull()
    expect(validateMovementDraft({ ...base, movement_type: 'AJUSTE', quantity: 0 })).not.toBeNull()
    expect(
      validateMovementDraft({ ...base, movement_type: 'AJUSTE', quantity: -4, concept: '   ' })
    ).not.toBeNull()
  })
})
