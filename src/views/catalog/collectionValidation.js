/**
 * Validación PRE-red del formulario de colecciones (FE-COLLECTIONS-ADMIN
 * spec frontend.04 §6.3) + filtro de búsqueda del listado (RF-06, v1.1):
 * funciones PURAS sin dependencias (patrón de lineFormValidation),
 * testeables sin montar la vista (tests/collectionManager.test.js).
 */

/** Formulario vacío con defaults: año en curso y trimestre en curso. */
export function defaultCollectionForm() {
  const now = new Date()
  return {
    id_line: '',
    collection_name: '',
    short_collection_name: '',
    year: now.getFullYear(),
    quarter: Math.ceil((now.getMonth() + 1) / 3)
  }
}

/** Payload listo para POST/PUT: aplica trim a los textos y fuerza números. */
export function normalizeCollectionForm(form) {
  return {
    id_line: Number(form.id_line),
    collection_name: String(form.collection_name || '').trim(),
    short_collection_name: String(form.short_collection_name || '').trim(),
    year: Number(form.year),
    quarter: Number(form.quarter)
  }
}

/**
 * Valida el formulario. `existing` es la lista de colecciones cargadas
 * ({ id_collection, short_collection_name }) y `editingId` la fila en edición
 * (null en creación): una fila puede conservar su propio nombre corto.
 * Retorna objeto de errores; vacío ({}) = válido.
 */
export function validateCollectionForm(form, existing = [], editingId = null) {
  const errors = {}
  const name = String(form.collection_name || '').trim()
  const short = String(form.short_collection_name || '').trim()

  if (!form.id_line) errors.id_line = 'La línea es requerida'
  if (!name) errors.collection_name = 'El nombre es requerido'
  else if (name.length > 30) errors.collection_name = 'Máximo 30 caracteres'

  if (!short) errors.short_collection_name = 'El nombre corto es requerido'
  else if (short.length > 10) errors.short_collection_name = 'Máximo 10 caracteres'
  else if (existing.some((c) => c.short_collection_name === short && c.id_collection !== editingId))
    errors.short_collection_name = 'Ya existe una colección con ese nombre corto'

  const year = Number(form.year)
  if (!form.year) errors.year = 'El año es requerido'
  else if (!Number.isInteger(year) || year < 2018)
    errors.year = 'El año debe ser un entero mayor o igual a 2018'

  const quarter = Number(form.quarter)
  if (!form.quarter) errors.quarter = 'El trimestre es requerido'
  else if (![1, 2, 3, 4].includes(quarter)) errors.quarter = 'Trimestre inválido (1 a 4)'

  return errors
}

/**
 * Filtro de búsqueda (RF-06): true si la colección coincide con el texto
 * libre (insensible a mayúsculas, con trim). Vacío/solo espacios -> true.
 * Tokens buscables: nombre corto, nombre, línea, año y trimestre.
 */
export function matchesCollectionSearch(collection, query) {
  const text = String(query || '')
    .trim()
    .toLowerCase()
  if (!text) return true
  const haystack = [
    collection.short_collection_name,
    collection.collection_name,
    collection.line?.line_name,
    String(collection.year ?? ''),
    String(collection.quarter ?? '')
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(text)
}
