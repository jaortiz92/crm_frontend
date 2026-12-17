/**
 * Utilidades puras del módulo de Stock de Prendas
 * (spec: crm_frontend/docs/specs/stock-prendas-inventario-frontend.md §7 ·
 * funcional: docs/specs/stock-prendas-inventario.md BR-05/06/07/09, AC-19).
 *
 * Sin dependencias (ni Pinia ni Axios): testeables con Vitest directo,
 * patrón de `utils/referencePricing.js`.
 */

/** Tipos de movimiento del kardex (Enum del backend, apéndice del spec funcional). */
export const MOVEMENT_TYPES = ['ENTRADA', 'SALIDA', 'AJUSTE']

/** Estados de una reserva (Enum del backend). */
export const RESERVATION_STATUSES = ['PENDIENTE', 'PARCIAL', 'CONFIRMADA', 'LIBERADA']

/**
 * Cantidad con signo para el kardex (spec §7): ENTRADA "+10", SALIDA "−4"
 * (el backend guarda SALIDA positiva y aquí se le antepone el signo) y
 * AJUSTE conserva su propio signo ("±n"): "-4" negativo, "+4" positivo.
 *
 * @param {String} type ENTRADA | SALIDA | AJUSTE
 * @param {Number} quantity cantidad del movimiento
 * @returns {String}
 */
export function signedQuantity(type, quantity) {
  const value = Number(quantity) || 0
  if (type === 'SALIDA') return `-${value}`
  if (type === 'AJUSTE') return value < 0 ? `-${Math.abs(value)}` : `+${value}`
  return `+${value}`
}

/**
 * Clase de color del badge por tipo de movimiento: ENTRADA verde
 * ("positive"), SALIDA rojo ("negative"), AJUSTE ámbar ("neutral");
 * desconocidos también "neutral" (sin highlight).
 *
 * @param {String} type
 * @returns {'positive'|'negative'|'neutral'}
 */
export function movementTypeClass(type) {
  if (type === 'ENTRADA') return 'positive'
  if (type === 'SALIDA') return 'negative'
  return 'neutral'
}

/**
 * Clase del badge de estado de reserva: PENDIENTE azul ("pending"),
 * PARCIAL ámbar ("partial"), CONFIRMADA verde ("confirmed"),
 * LIBERADA gris ("released"); desconocidos en gris.
 *
 * @param {String} status
 * @returns {'pending'|'partial'|'confirmed'|'released'}
 */
export function reservationStatusClass(status) {
  const map = {
    PENDIENTE: 'pending',
    PARCIAL: 'partial',
    CONFIRMADA: 'confirmed',
    LIBERADA: 'released'
  }
  return map[status] || 'released'
}

/**
 * BR-09: combo sin movimientos = celda ausente o todo en 0 → "—".
 */
const isEmptyStockCell = (cell) =>
  !cell ||
  (Number(cell.existencias) === 0 && Number(cell.reservado) === 0 && Number(cell.disponible) === 0)

/**
 * Celda compacta "E / R / D" (BR-09): `negative` marca disponible < 0 para
 * pintarlo en rojo; combos sin movimientos muestran "—" (= 0).
 *
 * @param {Object|null} cell { existencias, reservado, disponible }
 * @returns {{ text: String, negative: Boolean }}
 */
export function formatStockCell(cell) {
  if (isEmptyStockCell(cell)) return { text: '—', negative: false }
  const existencias = Number(cell.existencias) || 0
  const reservado = Number(cell.reservado) || 0
  const disponible = Number(cell.disponible) || 0
  return {
    text: `${existencias} / ${reservado} / ${disponible}`,
    negative: disponible < 0
  }
}

/**
 * Modelo de celdas de la matriz de stock tallas × colores (AC-17/AC-19):
 * por cada talla (fila, en el orden de escala que envía el backend) y cada
 * color (columna, orden `color_code`) resuelve la celda; los combos SIN
 * movimientos llegan como huecos (ausentes de `rows[].cells`) y quedan como
 * "—" vía `formatStockCell(null)`.
 *
 * @param {Array} colors [{ id_color, color_code, color_name }]
 * @param {Array} rows [{ id_size, size_name, cells: [{ id_color, existencias, reservado, disponible }] }]
 * @returns {Array} [{ id_size, size_name, cells: [{ id_color, id_size, color_code, color_name, raw, text, negative }] }]
 */
export function buildMatrixModel(colors, rows) {
  const colorList = Array.isArray(colors) ? colors : []
  const rowList = Array.isArray(rows) ? rows : []
  return rowList.map((row) => ({
    id_size: row.id_size,
    size_name: row.size_name,
    cells: colorList.map((color) => {
      const cell =
        (Array.isArray(row.cells) ? row.cells : []).find(
          (c) => c && c.id_color === color.id_color
        ) || null
      const formatted = formatStockCell(cell)
      return {
        id_color: color.id_color,
        id_size: row.id_size,
        color_code: color.color_code,
        color_name: color.color_name,
        raw: cell,
        text: formatted.text,
        negative: formatted.negative
      }
    })
  }))
}

/**
 * Validación cliente espejo de BR-05/06/07 para el modal "Registrar
 * movimiento" (spec frontend §5): devuelve el primer mensaje de error o
 * `null` si el borrador es válido. El backend sigue siendo la autoridad
 * (400 con existencias actuales / ids inválidos, 422 de AJUSTE sin
 * concepto); esto solo evita el viaje innecesario.
 *
 * @param {Object} draft { id_warehouse, id_reference, id_color, id_size, movement_type, quantity, concept }
 * @returns {String|null}
 */
export function validateMovementDraft({
  id_warehouse,
  id_reference,
  id_color,
  id_size,
  movement_type,
  quantity,
  concept
} = {}) {
  if (!id_warehouse || !id_reference || !id_color || !id_size) {
    return 'Seleccione bodega, referencia, color y talla.'
  }
  if (!MOVEMENT_TYPES.includes(movement_type)) {
    return 'Seleccione el tipo de movimiento.'
  }
  if (quantity === '' || quantity === null || quantity === undefined) {
    return 'La cantidad es requerida.'
  }
  const numeric = Number(quantity)
  if (isNaN(numeric) || !Number.isInteger(numeric)) {
    return 'La cantidad debe ser un número entero.'
  }
  if (movement_type !== 'AJUSTE' && numeric <= 0) {
    return 'Para ENTRADA y SALIDA la cantidad debe ser mayor que 0.'
  }
  if (movement_type === 'AJUSTE' && numeric === 0) {
    return 'Para un AJUSTE la cantidad debe ser distinta de 0 (puede ser negativa).'
  }
  if (movement_type === 'AJUSTE' && (!concept || !String(concept).trim())) {
    return 'El concepto es obligatorio para los ajustes (BR-05).'
  }
  return null
}
