/**
 * Helpers puros del listado de referencias (spec/05: búsqueda por código /
 * descripción, buscador de catálogo, filtros y orden en servidor).
 * Sin dependencias; testeables con Vitest (patrón de `utils/referencePricing.js`).
 */

/** Debounce de los dos buscadores de texto (RF-1/RF-2, BR-6). */
export const REFERENCE_SEARCH_DEBOUNCE_MS = 400

/** Opciones del filtro de género (RF-3), coherentes con formatters.formatterGender. */
export const REFERENCE_GENDER_OPTIONS = [
  { value: 0, label: 'Unisex' },
  { value: 1, label: 'Masculino' },
  { value: 2, label: 'Femenino' }
]

/** Columnas ordenables (RF-4): "# Colores" y "# Tallas" quedan fuera en v1. */
export const REFERENCE_SORTABLE_COLUMNS = ['reference', 'brand', 'gender', 'collection']

/**
 * Params del GET /reference/ (sección 6). BR-8: los parámetros vacíos no se
 * envían (cadena vacía o null -> fuera del query string).
 */
export function buildReferenceQueryParams({
  skip = 0,
  limit = 50,
  search = '',
  catalogSearch = '',
  idBrand = null,
  idCollection = null,
  gender = null,
  sortBy = null,
  sortOrder = 'asc'
} = {}) {
  const params = { skip, limit }
  if (search && search.trim()) params.search = search.trim()
  if (catalogSearch && catalogSearch.trim()) params.catalog_search = catalogSearch.trim()
  if (idBrand !== null && idBrand !== undefined) params.id_brand = idBrand
  if (idCollection !== null && idCollection !== undefined) params.id_collection = idCollection
  if (gender !== null && gender !== undefined) params.gender = gender
  if (sortBy) {
    params.sort_by = sortBy
    params.sort_order = sortOrder
  }
  return params
}

/**
 * Siguiente estado de orden al hacer clic en un encabezado (RF-4): misma
 * columna alterna asc <-> desc; columna nueva arranca en asc.
 */
export function nextSortState(sortBy, sortOrder, column) {
  if (sortBy === column) {
    return { sortBy: column, sortOrder: sortOrder === 'desc' ? 'asc' : 'desc' }
  }
  return { sortBy: column, sortOrder: 'asc' }
}

/** aria-sort del encabezado (NFR-4): "none" si la columna no está activa. */
export function sortAriaValue(sortBy, sortOrder, column) {
  if (sortBy !== column) return 'none'
  return sortOrder === 'desc' ? 'descending' : 'ascending'
}

/** Flecha ▲/▼ de la columna activa (RF-4); '' si la columna no está activa. */
export function sortIndicator(sortBy, sortOrder, column) {
  if (sortBy !== column) return ''
  return sortOrder === 'desc' ? '▼' : '▲'
}

/**
 * ¿Hay filtros activos? (RF-6): algún buscador con texto, algún select
 * distinto de null o una columna de orden activa. El género 0 (Unisex)
 * SÍ cuenta como filtro activo.
 */
export function hasActiveReferenceFilters({
  search = '',
  catalogSearch = '',
  idBrand = null,
  idCollection = null,
  gender = null,
  sortBy = null
} = {}) {
  if (search && search.trim()) return true
  if (catalogSearch && catalogSearch.trim()) return true
  if (idBrand !== null && idBrand !== undefined) return true
  if (idCollection !== null && idCollection !== undefined) return true
  if (gender !== null && gender !== undefined) return true
  return Boolean(sortBy)
}
