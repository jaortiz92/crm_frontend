/**
 * Utilidades de precios por temporada para referencias
 * (spec: crm_frontend/docs/specs/referencias-colores-tallas-precios-frontend.md §7).
 *
 * BR-06 (resolución de precio): la talla específica manda; la fila GENERAL
 * (id_size null) es fallback; sin ninguna → sin precio definido.
 */

const isValuedCell = (cell) =>
  cell !== null && cell !== undefined && cell.price_value !== null && cell.price_value !== undefined

const findRowBySize = (rows, idSize) => rows.find((row) => row && row.id_size === idSize)

const findGeneralRow = (rows) =>
  rows.find((row) => row && row.id_size === null) ||
  rows.find((row) => row && row.size_name === 'GENERAL')

const findValuedCell = (row, idPriceType) => {
  if (!row || !Array.isArray(row.cells)) return null
  return row.cells.find((cell) => cell.id_price_type === idPriceType && isValuedCell(cell)) || null
}

/**
 * Resuelve la celda de la matriz de precios para (talla, tipo de precio).
 *
 * - Fila de talla: primero la celda exacta; si no tiene valor, la celda de la
 *   fila GENERAL del mismo tipo con `isFallback: true`.
 * - Fila GENERAL (idSize null): se resuelve directamente, sin fallback.
 * - Sin nada: { cell: null, isFallback: false }.
 *
 * @param {Array} rows filas de la matriz (GET /reference/{id}/prices)
 * @param {Number|null} idSize id de la talla (null = fila GENERAL)
 * @param {Number} idPriceType id del tipo de precio (columna)
 * @returns {{ cell: Object|null, isFallback: Boolean }}
 */
export function resolveMatrixCell(rows, idSize, idPriceType) {
  if (!Array.isArray(rows)) return { cell: null, isFallback: false }

  const exactCell = findValuedCell(findRowBySize(rows, idSize), idPriceType)
  if (exactCell) return { cell: exactCell, isFallback: false }

  if (idSize !== null && idSize !== undefined) {
    const fallbackCell = findValuedCell(findGeneralRow(rows), idPriceType)
    if (fallbackCell) return { cell: fallbackCell, isFallback: true }
  }

  return { cell: null, isFallback: false }
}

/**
 * Formatea un valor de precio estilo es-CO: "400,00 COP".
 * Valores nulos/no numéricos devuelven cadena vacía.
 *
 * @param {Number} value valor del precio
 * @param {String} [currency] moneda ISO-4217 (ej. COP, USD)
 * @returns {String}
 */
export function formatPrice(value, currency) {
  if (value === null || value === undefined || isNaN(Number(value))) return ''
  const fixed = Number(value).toFixed(2)
  const [intPart, decPart] = fixed.split('.')
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const formatted = `${grouped},${decPart}`
  return currency ? `${formatted} ${currency}` : formatted
}
