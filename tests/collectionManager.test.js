/**
 * Tests de FE-COLLECTIONS-ADMIN (spec frontend.04, sección 9).
 *
 * OBLIGATORIOS (casos 1-8) sobre el módulo puro `collectionValidation`:
 * happy path, requeridos (5), longitudes 30/31 y 10/11, año 2017/2018/borde
 * y no entero, trimestre 0/5, trim, duplicado local con exclusión de la fila
 * en edición y defaults de `defaultCollectionForm`.
 *
 * OBLIGATORIOS (casos 9-11, RF-06 v1.1) sobre `matchesCollectionSearch`:
 * query vacío/null/espacios -> true, coincidencias insensibles a mayúsculas
 * (short/nombre/línea/año/trimestre) y sin coincidencias + `line` indefinido.
 *
 * RECOMENDADO (§9) sobre el store `collectionStore` con mock de
 * `collectionService` (patrón tests/budgetPlanningStores.test.js): fetch
 * puebla `collections` (con line.line_name), create => POST + refetch y el
 * rechazo (409) se PROPAGA a la vista (no se captura en el store).
 *
 * Estilo plano de la carpeta tests/: datos literales, cero HTTP real.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/services/collectionService.js', () => ({
  collectionService: {
    getCollectionsFull: vi.fn(),
    getLines: vi.fn(),
    createCollection: vi.fn(),
    updateCollection: vi.fn(),
    deleteCollection: vi.fn()
  }
}))

import {
  defaultCollectionForm,
  matchesCollectionSearch,
  normalizeCollectionForm,
  validateCollectionForm
} from '@/views/catalog/collectionValidation.js'
import { useCollectionStore } from '@/stores/collectionStore'
import { collectionService } from '@/services/collectionService.js'

/** Formulario válido de referencia: línea 3, temporada 2027-T1 (RF-03). */
const validForm = (overrides = {}) => ({
  id_line: 3,
  collection_name: 'VERANO 2027',
  short_collection_name: 'V27-1',
  year: 2027,
  quarter: 1,
  ...overrides
})

/** Colección cargada de ejemplo (contrato CollectionFull, §5). */
const COLLECTION_9 = {
  id_collection: 9,
  id_line: 3,
  collection_name: 'VERANO 2026',
  short_collection_name: 'V27',
  year: 2026,
  quarter: 1,
  line: { line_name: 'LÍNEA A' }
}

/** detail exacto del 409 de duplicado en POST (contrato §5, BE-1a). */
const DUPLICATE_DETAIL = "Collection with reference 'V27-1' already registered"

describe('caso 1: validateCollectionForm — happy path', () => {
  it('formulario completo y válido -> {} (sin errores)', () => {
    expect(validateCollectionForm(validForm(), [], null)).toEqual({})
  })
})

describe('caso 2: validateCollectionForm — requeridos', () => {
  it('sin línea -> error id_line', () => {
    expect(validateCollectionForm(validForm({ id_line: '' }))).toEqual({
      id_line: 'La línea es requerida'
    })
  })

  it('sin nombre -> error collection_name', () => {
    expect(validateCollectionForm(validForm({ collection_name: '' }))).toEqual({
      collection_name: 'El nombre es requerido'
    })
  })

  it('sin nombre corto -> error short_collection_name', () => {
    expect(validateCollectionForm(validForm({ short_collection_name: '' }))).toEqual({
      short_collection_name: 'El nombre corto es requerido'
    })
  })

  it('sin año -> error year', () => {
    expect(validateCollectionForm(validForm({ year: '' }))).toEqual({
      year: 'El año es requerido'
    })
  })

  it('sin trimestre -> error quarter', () => {
    expect(validateCollectionForm(validForm({ quarter: '' }))).toEqual({
      quarter: 'El trimestre es requerido'
    })
  })
})

describe('caso 3: validateCollectionForm — longitudes (BR-06)', () => {
  it('nombre de 31 caracteres -> error', () => {
    const errors = validateCollectionForm(validForm({ collection_name: 'A'.repeat(31) }))
    expect(errors.collection_name).toBe('Máximo 30 caracteres')
  })

  it('nombre de 30 caracteres (límite exacto) -> sin error', () => {
    const errors = validateCollectionForm(validForm({ collection_name: 'A'.repeat(30) }))
    expect(errors.collection_name).toBeUndefined()
  })

  it('nombre corto de 11 caracteres -> error', () => {
    const errors = validateCollectionForm(validForm({ short_collection_name: 'B'.repeat(11) }))
    expect(errors.short_collection_name).toBe('Máximo 10 caracteres')
  })

  it('nombre corto de 10 caracteres (límite exacto) -> sin error', () => {
    const errors = validateCollectionForm(validForm({ short_collection_name: 'B'.repeat(10) }))
    expect(errors.short_collection_name).toBeUndefined()
  })
})

describe('caso 4: validateCollectionForm — año (BR-02)', () => {
  it('2017 -> error', () => {
    const errors = validateCollectionForm(validForm({ year: 2017 }))
    expect(errors.year).toBe('El año debe ser un entero mayor o igual a 2018')
  })

  it('2018 -> sin error (borde)', () => {
    const errors = validateCollectionForm(validForm({ year: 2018 }))
    expect(errors.year).toBeUndefined()
  })

  it('2018.5 (no entero) -> error', () => {
    const errors = validateCollectionForm(validForm({ year: 2018.5 }))
    expect(errors.year).toBe('El año debe ser un entero mayor o igual a 2018')
  })
})

describe('caso 5: validateCollectionForm — trimestre (BR-03)', () => {
  it('trimestre 0 -> error', () => {
    const errors = validateCollectionForm(validForm({ quarter: 0 }))
    expect(errors.quarter).toBeDefined()
  })

  it('trimestre 5 -> error', () => {
    const errors = validateCollectionForm(validForm({ quarter: 5 }))
    expect(errors.quarter).toBe('Trimestre inválido (1 a 4)')
  })

  it('trimestres 1..4 -> sin error', () => {
    for (const quarter of [1, 2, 3, 4]) {
      const errors = validateCollectionForm(validForm({ quarter }))
      expect(errors.quarter).toBeUndefined()
    }
  })
})

describe('caso 6: trim (normalizeCollectionForm + validateCollectionForm)', () => {
  it("'  V27  ' -> normalizeCollectionForm devuelve 'V27' y valida sin error", () => {
    const form = validForm({ short_collection_name: '  V27  ' })
    const normalized = normalizeCollectionForm(form)
    expect(normalized.short_collection_name).toBe('V27')
    expect(validateCollectionForm(form)).toEqual({})
  })

  it('normalizeCollectionForm aplica trim a los textos y fuerza números', () => {
    const normalized = normalizeCollectionForm({
      id_line: '3',
      collection_name: '  VERANO 2027  ',
      short_collection_name: '  V27-1  ',
      year: '2027',
      quarter: '1'
    })
    expect(normalized).toEqual({
      id_line: 3,
      collection_name: 'VERANO 2027',
      short_collection_name: 'V27-1',
      year: 2027,
      quarter: 1
    })
  })
})

describe('caso 7: duplicado local con exclusión de la fila en edición', () => {
  const existing = [COLLECTION_9]

  it('nombre corto ya cargado -> error', () => {
    const errors = validateCollectionForm(
      validForm({ short_collection_name: 'V27' }),
      existing,
      null
    )
    expect(errors.short_collection_name).toBe('Ya existe una colección con ese nombre corto')
  })

  it('editingId = 9 (la propia fila) -> SIN error', () => {
    const errors = validateCollectionForm(validForm({ short_collection_name: 'V27' }), existing, 9)
    expect(errors).toEqual({})
  })
})

describe('caso 8: defaultCollectionForm — defaults de año y trimestre', () => {
  it('year = año en curso y quarter = trimestre en curso (dentro de 1..4)', () => {
    const form = defaultCollectionForm()
    const now = new Date()
    expect(form.year).toBe(now.getFullYear())
    expect(form.quarter).toBe(Math.ceil((now.getMonth() + 1) / 3))
    expect(form.quarter).toBeGreaterThanOrEqual(1)
    expect(form.quarter).toBeLessThanOrEqual(4)
  })

  it('textos vacíos y línea sin selección', () => {
    const form = defaultCollectionForm()
    expect(form.id_line).toBe('')
    expect(form.collection_name).toBe('')
    expect(form.short_collection_name).toBe('')
  })
})

describe('caso 9: matchesCollectionSearch — query vacío muestra todo', () => {
  it('query vacío -> true', () => {
    expect(matchesCollectionSearch(COLLECTION_9, '')).toBe(true)
  })

  it('query null -> true', () => {
    expect(matchesCollectionSearch(COLLECTION_9, null)).toBe(true)
  })

  it('query solo espacios -> true (trim)', () => {
    expect(matchesCollectionSearch(COLLECTION_9, '   ')).toBe(true)
  })
})

describe('caso 10: matchesCollectionSearch — coincidencias insensibles a mayúsculas', () => {
  it('"v27" contra short "V27-1" -> true', () => {
    const collection = { ...COLLECTION_9, short_collection_name: 'V27-1' }
    expect(matchesCollectionSearch(collection, 'v27')).toBe(true)
  })

  it('"verano" contra el nombre "VERANO 2026" -> true', () => {
    expect(matchesCollectionSearch(COLLECTION_9, 'verano')).toBe(true)
  })

  it('"verano" contra la línea "Línea Verano" -> true', () => {
    const collection = {
      ...COLLECTION_9,
      collection_name: 'COSECHA OTOÑO',
      line: { line_name: 'Línea Verano' }
    }
    expect(matchesCollectionSearch(collection, 'verano')).toBe(true)
  })

  it('"2027" contra year 2027 -> true (número como texto)', () => {
    const collection = { ...COLLECTION_9, year: 2027 }
    expect(matchesCollectionSearch(collection, '2027')).toBe(true)
  })

  it('"4" contra quarter 4 -> true (número como texto)', () => {
    const collection = { ...COLLECTION_9, quarter: 4 }
    expect(matchesCollectionSearch(collection, '4')).toBe(true)
  })
})

describe('caso 11: matchesCollectionSearch — sin coincidencias y defensas', () => {
  it('"XYZ" -> false', () => {
    expect(matchesCollectionSearch(COLLECTION_9, 'XYZ')).toBe(false)
  })

  it('colección con line indefinido NO lanza error y solo coincide por sus campos', () => {
    const orphan = {
      id_collection: 10,
      id_line: 3,
      collection_name: 'COSECHA OTOÑO 2026',
      short_collection_name: 'I26',
      year: 2026,
      quarter: 4
    }
    expect(() => matchesCollectionSearch(orphan, 'I26')).not.toThrow()
    expect(matchesCollectionSearch(orphan, 'I26')).toBe(true)
    expect(matchesCollectionSearch(orphan, 'LÍNEA A')).toBe(false)
  })
})

describe('collectionStore (recomendado §9) — mock de collectionService', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('fetchCollections puebla collections con CollectionFull (line.line_name)', async () => {
    collectionService.getCollectionsFull.mockResolvedValue({ data: [COLLECTION_9] })
    const store = useCollectionStore()
    const result = await store.fetchCollections()
    expect(store.collections).toEqual([COLLECTION_9])
    expect(store.collections[0].line.line_name).toBe('LÍNEA A')
    expect(result).toEqual([COLLECTION_9])
    expect(store.loading).toBe(false)
  })

  it('fetchLines puebla lines para el select de Línea', async () => {
    const lines = [{ id_line: 3, line_name: 'LÍNEA A' }]
    collectionService.getLines.mockResolvedValue({ data: lines })
    const store = useCollectionStore()
    await store.fetchLines()
    expect(store.lines).toEqual(lines)
  })

  it('createCollection => POST + refetch (tabla siempre sincronizada)', async () => {
    collectionService.createCollection.mockResolvedValue({ data: COLLECTION_9 })
    collectionService.getCollectionsFull.mockResolvedValue({ data: [COLLECTION_9] })
    const store = useCollectionStore()
    const payload = normalizeCollectionForm(validForm())
    const created = await store.createCollection(payload)
    expect(collectionService.createCollection).toHaveBeenCalledWith(payload)
    expect(collectionService.getCollectionsFull).toHaveBeenCalledTimes(1)
    expect(store.collections).toEqual([COLLECTION_9])
    expect(created).toEqual(COLLECTION_9)
  })

  it('el rechazo del POST (409) se PROPAGA a la vista y NO hace refetch', async () => {
    const conflict = { response: { status: 409, data: { detail: DUPLICATE_DETAIL } } }
    collectionService.createCollection.mockRejectedValue(conflict)
    const store = useCollectionStore()
    await expect(
      store.createCollection(normalizeCollectionForm(validForm()))
    ).rejects.toMatchObject(conflict)
    expect(collectionService.getCollectionsFull).not.toHaveBeenCalled()
  })

  it('deleteCollection => DELETE + refetch', async () => {
    collectionService.deleteCollection.mockResolvedValue({
      data: { message: 'Collection deleted successfully' }
    })
    collectionService.getCollectionsFull.mockResolvedValue({ data: [] })
    const store = useCollectionStore()
    store.collections = [COLLECTION_9]
    await store.deleteCollection(9)
    expect(collectionService.deleteCollection).toHaveBeenCalledWith(9)
    expect(store.collections).toEqual([])
  })
})
