/**
 * Helpers puros de la vista Lista de Precios (FE-LINE-PRICES).
 * Sin dependencias; testeables con Vitest.
 */

/** Colecciones de una linea (RF-03). idLine vacio/null -> []. */
export function filterCollectionsByLine(collections, idLine) {
  const lineId = Number(idLine)
  if (!lineId) return []
  return (collections || []).filter((c) => c && c.id_line === lineId)
}

/** Etiqueta de la opcion de temporada (RF-03): "KI27 - PRIMAVERA VERANO (2027-T1)". */
export function seasonOptionLabel(collection) {
  if (!collection) return ''
  return `${collection.short_collection_name} - ${collection.collection_name} (${collection.year}-T${collection.quarter})`
}

/** Params del GET /price/line/{id} (RF-03/BR-LP-06). idPriceType vacio -> se omite. */
export function buildPriceListParams({ idCollection, idPriceType = '', skip = 0, limit = 500 }) {
  const params = {
    id_collection: Number(idCollection),
    skip: Number(skip) || 0,
    limit: Number(limit) || 500
  }
  const type = Number(idPriceType)
  if (type) params.id_price_type = type
  return params
}
