# Especificación: Optimización de búsqueda y organización de la tabla de Referencias (`/reference`)

**Versión:** 1.0 · **Fecha:** 2026-12-10 · **Estado:** confirmada con el usuario
**Historia de usuario:** "Como usuario quiero optimizar la página http://localhost:5173/reference porque no permite buscar correctamente u organizar la tabla."

## 1. Contexto (diagnóstico del código actual)

| # | Problema | Evidencia |
|---|----------|-----------|
| 1 | La búsqueda solo filtra la página cargada (~50 filas): una referencia de otra página nunca aparece | `ReferenceView.vue`, computed `filteredReferences` filtra en el navegador sobre `referenceStore.references` |
| 2 | La búsqueda solo cubre el código de la referencia | el filtro local compara únicamente `reference.reference` |
| 3 | No hay ordenamiento de columnas | los `<th>` no son clicables; el orden lo fija la base de datos |
| 4 | No hay filtros | `brands` y `collections` se cargan solo para pintar nombres |
| 5 | El backend no soporta búsqueda/filtros/orden | `GET /reference/` solo acepta `skip` y `limit` (`crud.get_references`) |

Jerarquía de datos relevante: **Línea → Marca → Referencia** (`lines.line_name`, `brands.id_line`, `references.id_brand`); la colección se asocia por `references.id_collection`. `gender` es `Enum(Gender)` con `IntEnum`: U = 0 (Unisex), M = 1 (Masculino), F = 2 (Femenino).

## 2. Objetivos

1. Búsqueda en servidor por **código o descripción** sobre TODAS las referencias.
2. Segundo buscador de texto libre por **marca, línea o género**.
3. **Filtros** por selects: Marca, Colección y Género.
4. **Ordenamiento por columnas** en servidor: Referencia, Marca, Género y Colección.
5. Búsqueda + filtros + orden + paginación combinables de forma consistente.
6. API retrocompatible, sin cambios de base de datos y sin dependencias nuevas.

## 3. Alcance

**Dentro:**

- `crm_frontend/src/views/reference/ReferenceView.vue`
- `crm_frontend/src/stores/referenceStore.js` (su único llamador es ReferenceView)
- `crm_frontend/tests/referenceListSearch.test.js` (nuevo)
- `crm_backend/app/api/reference.py`
- `crm_backend/app/crud/reference.py`

**Fuera:**

- Cambios de base de datos (sin tablas, columnas ni migraciones nuevas)
- Vistas de detalle, formulario y carga masiva de referencias
- Otros módulos (colors, sizes, prices, budgets, etc.)
- Autenticación y permisos (los endpoints siguen exigiendo `get_current_user`)

## 4. Requisitos funcionales

### RF-1 — Búsqueda por código o descripción (servidor)

- Input con placeholder "Buscar por código o descripción...".
- Coincidencia parcial e insensible a mayúsculas sobre `references.reference` y `references.description`.
- Se ejecuta automáticamente tras ~400 ms sin escribir (debounce); no hace falta pulsar Enter.
- `description` es nullable: una descripción NULL nunca coincide.

### RF-2 — Búsqueda por marca, línea o género (texto libre, servidor)

- Segundo input con placeholder "Buscar por marca, línea o género...".
- El término se busca simultáneamente (OR) en: `brands.brand_name` (join referencia → marca), `lines.line_name` (join marca → línea) y género (mapeo BR-3).
- Coexiste con RF-1: si ambos inputs tienen texto, se combinan con AND.

### RF-3 — Filtros por selects

- Marca: "Todas" + catálogo de marcas ya cargado en la vista.
- Colección: "Todas" + catálogo de colecciones.
- Género: "Todos" + Unisex / Masculino / Femenino (valores 0 / 1 / 2).
- Combinables entre sí y con RF-1/RF-2 (AND); al cambiar un select se recarga la tabla.

### RF-4 — Ordenamiento por columnas (servidor)

- Encabezados clicables en **Referencia, Marca, Género y Colección**.
- Primer clic: ascendente; segundo clic: descendente; la columna activa muestra ▲/▼ y `aria-sort`.
- Marca ordena por `brand_name` (no por id); Colección ordena por `short_collection_name`.
- Las columnas "# Colores" y "# Tallas" NO son ordenables en v1.
- Sin orden explícito se mantiene el orden actual (`id_reference` ascendente).

### RF-5 — Paginación consistente

- Se mantienen Anterior/Siguiente con 50 filas por página.
- Cualquier cambio de búsqueda, filtro u orden reinicia a la página 1 (`skip = 0`).
- El orden y los filtros se conservan al navegar entre páginas.

### RF-6 — Estados y limpieza

- Cargando: "Cargando referencias...".
- Vacío sin filtros activos: "No hay referencias para mostrar."
- Vacío con búsqueda o filtros activos: "Sin resultados para los filtros aplicados." y botón **"Limpiar filtros"** que vacía los dos inputs, los tres selects y el orden.

## 5. Reglas de negocio

| ID | Regla |
|----|-------|
| BR-1 | Los dos buscadores y los tres selects se combinan entre sí con **AND**. |
| BR-2 | Dentro del buscador de marca/línea/género, los campos se combinan con **OR**. |
| BR-3 | Mapeo de género por texto: el término en minúsculas debe ser subcadena de "unisex", "masculino" o "femenino" → U(0) / M(1) / F(2). Ej.: "masc" → M, "fem" → F, "uni" → U. |
| BR-4 | Sin `sort_by` → orden por `id_reference` ascendente; con `sort_by` → desempate secundario siempre por `id_reference` (orden estable entre páginas). |
| BR-5 | `sort_by` o `sort_order` inválidos → **422** (validación `Literal`), nunca fallo silencioso. |
| BR-6 | Debounce de 400 ms + protección de carrera: la respuesta de una petición obsoleta se descarta si se lanzó otra más reciente. |
| BR-7 | El filtro de colección usa `id_collection` exacto; "sin colección" no es filtrable en v1 (limitación documentada). |
| BR-8 | Los parámetros vacíos no se envían (cadena vacía o null → el parámetro se omite del query string). |

## 6. Contrato de API

### GET /reference/ (extendido, retrocompatible)

| Parámetro | Tipo | Default | Descripción |
|---|---|---|---|
| `skip` | int | 0 | Sin cambios |
| `limit` | int | 10 | Sin cambios |
| `search` | Optional[str], máx 100 | — | ilike `%término%` sobre `reference` y `description` |
| `catalog_search` | Optional[str], máx 100 | — | OR: ilike en `brand_name`, ilike en `line_name`, mapeo de género (BR-3) |
| `id_brand` | Optional[int] | — | Igualdad exacta |
| `id_collection` | Optional[int] | — | Igualdad exacta |
| `gender` | Optional[Gender] (0/1/2) | — | Igualdad exacta |
| `sort_by` | Optional[Literal["reference", "brand", "gender", "collection"]] | — | Columna de orden; inválido → 422 |
| `sort_order` | Optional[Literal["asc", "desc"]] | "asc" | Solo aplica junto con `sort_by` |

- **Respuesta sin cambios**: `List[Reference]` (mismo schema con `colors[]` y `sizes[]` anidados).
- Sin parámetros nuevos → mismo resultado y orden que la versión actual (AC-10).
- Joins: `Reference → Brand` (outer), `Brand → Line` (outer), `Reference → Collection` (outer); el orden por colección deja los NULL **siempre al final** en ambos sentidos (`NULLS LAST`).
- Estilo: parámetros opcionales como en `GET /activity/query/`; CRUD con el estilo legacy `db.query(...).filter(...)` del proyecto.

## 7. Cambios por capa (guía de implementación)

### 7.1 Backend — `app/crud/reference.py`

Extender `get_references` (único llamador: `app/api/reference.py`). Esquema de referencia:

```python
from sqlalchemy import or_, asc, desc
from app.core.gender import Gender
from app.models.reference import Reference
from app.models.brand import Brand
from app.models.line import Line
from app.models.collection import Collection

GENDER_LABELS = {Gender.U: "unisex", Gender.M: "masculino", Gender.F: "femenino"}

SORT_COLUMNS = {
    "reference": Reference.reference,
    "brand": Brand.brand_name,
    "gender": Reference.gender,
    "collection": Collection.short_collection_name,
}

def get_references(db, skip=0, limit=10, *, search=None, catalog_search=None,
                   id_brand=None, id_collection=None, gender=None,
                   sort_by=None, sort_order="asc"):
    query = (
        db.query(Reference)
        .outerjoin(Brand, Reference.id_brand == Brand.id_brand)
        .outerjoin(Line, Brand.id_line == Line.id_line)
        .outerjoin(Collection, Reference.id_collection == Collection.id_collection)
    )
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(or_(
            Reference.reference.ilike(pattern),
            Reference.description.ilike(pattern),
        ))
    if catalog_search:
        term = catalog_search.strip().lower()
        pattern = f"%{term}%"
        conditions = [Brand.brand_name.ilike(pattern), Line.line_name.ilike(pattern)]
        gender_matches = [g for g, label in GENDER_LABELS.items() if term in label]
        if gender_matches:
            conditions.append(Reference.gender.in_(gender_matches))
        query = query.filter(or_(*conditions))
    if id_brand is not None:
        query = query.filter(Reference.id_brand == id_brand)
    if id_collection is not None:
        query = query.filter(Reference.id_collection == id_collection)
    if gender is not None:
        query = query.filter(Reference.gender == gender)
    if sort_by:
        column = SORT_COLUMNS[sort_by]
        if sort_order == "desc":
            query = query.order_by(desc(column).nullslast(), Reference.id_reference.asc())
        else:
            query = query.order_by(asc(column).nullslast(), Reference.id_reference.asc())
    else:
        query = query.order_by(Reference.id_reference.asc())
    return query.offset(skip).limit(limit).all()
```

Notas: los nuevos parámetros son keyword-only (`*`) para no romper la firma actual; `description` NULL nunca coincide con `ilike` (SQL lo excluye del OR de forma natural); el desempate por `id_reference` garantiza orden estable entre páginas (BR-4).

### 7.2 Backend — `app/api/reference.py`

```python
from typing import List, Optional, Literal
from fastapi import Query
from app.core.gender import Gender

@reference.get("/", response_model=List[Reference])
def get_references(
    skip: int = 0,
    limit: int = 10,
    search: Optional[str] = Query(None, max_length=100),
    catalog_search: Optional[str] = Query(None, max_length=100),
    id_brand: Optional[int] = None,
    id_collection: Optional[int] = None,
    gender: Optional[Gender] = None,
    sort_by: Optional[Literal["reference", "brand", "gender", "collection"]] = None,
    sort_order: Optional[Literal["asc", "desc"]] = "asc",
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    return crud.get_references(
        db, skip=skip, limit=limit, search=search, catalog_search=catalog_search,
        id_brand=id_brand, id_collection=id_collection, gender=gender,
        sort_by=sort_by, sort_order=sort_order
    )
```

Actualizar el docstring del endpoint con la tabla de parámetros de la sección 6.

### 7.3 Frontend — `src/stores/referenceStore.js`

`fetchReferences` pasa a recibir un objeto de opciones (su único llamador es ReferenceView; se actualizan juntos):

```js
async fetchReferences({ skip = 0, limit = 50, search = '', catalogSearch = '',
                        idBrand = null, idCollection = null, gender = null,
                        sortBy = null, sortOrder = 'asc' } = {}) {
  this.loading = true
  try {
    const params = { skip, limit }
    if (search.trim()) params.search = search.trim()
    if (catalogSearch.trim()) params.catalog_search = catalogSearch.trim()
    if (idBrand !== null) params.id_brand = idBrand
    if (idCollection !== null) params.id_collection = idCollection
    if (gender !== null) params.gender = gender
    if (sortBy) { params.sort_by = sortBy; params.sort_order = sortOrder }
    const response = await axiosInstance.get('/reference/', { params })
    this.references = response.data
    return this.references
  } finally {
    this.loading = false
  }
}
```

### 7.4 Frontend — `src/views/reference/ReferenceView.vue`

- Estado nuevo: `catalogSearch`, `idBrand` (null = Todas), `idCollection` (null = Todas), `gender` (null = Todos), `sortBy` (null | 'reference' | 'brand' | 'gender' | 'collection'), `sortOrder` ('asc' | 'desc').
- **Eliminar** el computed local `filteredReferences` (la búsqueda ahora es del servidor); la tabla pinta `referenceStore.references` directo.
- `loadReferences()` arma el objeto de opciones y aplica el guard de carrera (BR-6): contador de petición o `AbortController`; si llega una respuesta de una petición que ya no es la última, se descarta.
- `watch([search, catalogSearch])` con debounce de 400 ms → `skip = 0` + recarga.
- `watch([idBrand, idCollection, gender])` inmediato → `skip = 0` + recarga.
- `onSort(column)`: misma columna alterna asc/desc; columna distinta arranca en asc; `skip = 0` + recarga.
- `hasActiveFilters` (computed): cualquier input con texto, algún select distinto de null o `sortBy` activo → controla el botón "Limpiar filtros" y el mensaje de vacío (RF-6).
- `clearFilters()`: vacía inputs, selects y orden, `skip = 0` + recarga.
- `<th>` ordenables con `@click`, `aria-sort="ascending|descending"` y flechas ▲/▼ en la columna activa; cursor pointer.
- La fila de filtros (2 inputs + 3 selects) usa flex con `flex-wrap` para móvil.

### 7.5 Frontend — `tests/referenceListSearch.test.js` (nuevo)

Casos (Vitest, estilo de los tests existentes en `crm_frontend/tests/`):

1. `fetchReferences` no envía `search`/`catalog_search` vacíos (BR-8).
2. `fetchReferences` envía `sort_by` + `sort_order` solo cuando hay columna activa.
3. `onSort` alterna asc → desc en la misma columna y arranca asc en una columna nueva.
4. Cambiar búsqueda/filtro/orden reinicia `skip` a 0 (RF-5).
5. Guard de carrera: la respuesta de una petición anterior no sobreescribe resultados (BR-6).
6. `hasActiveFilters` discrimina los dos mensajes de vacío y la visibilidad de "Limpiar filtros" (RF-6).

## 8. Requisitos no funcionales

| ID | Requisito |
|----|-----------|
| NFR-1 | Rendimiento: p95 < 500 ms de `GET /reference/` con filtros activos sobre ~10.000 referencias. `ilike '%término%'` no aprovecha índices btree; si el catálogo crece, evaluar el índice `pg_trgm` como optimización futura (fuera de alcance v1). |
| NFR-2 | Sin dependencias nuevas en frontend ni backend (tabla HTML y estilos existentes del proyecto). |
| NFR-3 | Retrocompatibilidad total: sin parámetros nuevos, respuesta y comportamiento idénticos a los actuales. |
| NFR-4 | Accesibilidad: placeholders/labels en inputs, `aria-sort` en encabezados ordenables, foco visible y contraste correcto en tema claro y oscuro (`themeStore`). |
| NFR-5 | La suite Vitest existente sigue pasando (`npm test` desde `crm_frontend/`). |

## 9. Criterios de aceptación

| ID | Dado / Cuando / Entonces |
|----|--------------------------|
| AC-1 | Dada una referencia que hoy solo aparece en la página 3, cuando escribo su código en "Buscar por código o descripción" y espero ~0,4 s, aparece sin importar en qué página esté. |
| AC-2 | Dada una referencia con descripción "Camisa manga larga", cuando escribo "manga", aparece en los resultados. |
| AC-3 | Dada la marca "NIKE" y la línea "URBANA", cuando escribo "nike" o "urbana" en el segundo buscador, aparecen todas las referencias de esa marca o línea. |
| AC-4 | Cuando escribo "masc", solo aparecen referencias Masculino; "fem" → solo Femenino; "uni" → solo Unisex. |
| AC-5 | Cuando selecciono Marca X y Colección Y y además escribo un código, solo aparecen las referencias que cumplen las tres condiciones a la vez. |
| AC-6 | Cuando hago clic en "Marca", la tabla se ordena A→Z por nombre de marca (no por id); un segundo clic la ordena Z→A; la flecha ▲/▼ indica la columna y el sentido. |
| AC-7 | Cuando ordeno y avanzo a la página 2, el orden se mantiene con los mismos criterios. |
| AC-8 | Cuando estoy en la página 3 y escribo una búsqueda o cambio un filtro, la tabla vuelve a la página 1. |
| AC-9 | Cuando una búsqueda o filtro no arroja resultados, se muestra "Sin resultados para los filtros aplicados." y el botón "Limpiar filtros" restaura inputs, selects y orden. |
| AC-10 | Cuando llamo `GET /reference/` sin parámetros nuevos (Swagger), la respuesta es idéntica en forma y orden a la versión actual. |
| AC-11 | Cuando envío `sort_by=precio` o `sort_order=horizontal`, la API responde 422 indicando los valores válidos. |
| AC-12 | Cuando ambos buscadores tienen texto, los resultados cumplen ambos criterios a la vez (AND entre buscadores). |
| AC-13 | Si escribo términos distintos en rápida sucesión, la tabla nunca muestra resultados del término anterior (BR-6). |

## 10. Estrategia de pruebas

- **Frontend (Vitest)**: suite nueva `tests/referenceListSearch.test.js` (sección 7.5); regresión con `npm test` desde `crm_frontend/`.
- **Backend (manual en Swagger `/docs`; el proyecto no tiene suite pytest)**: tabla de casos —
  1. Sin parámetros nuevos → misma respuesta que hoy (AC-10).
  2. `search` parcial e insensible a mayúsculas sobre código y descripción.
  3. `catalog_search` por marca, por línea y por género ("masc", "fem", "uni").
  4. Combinaciones AND de `search` + `catalog_search` + selects.
  5. `sort_by=brand` asc y desc (validar que ordena por nombre, no por id).
  6. `sort_by=collection` con referencias sin colección → NULLs al final en ambos sentidos.
  7. `sort_by`/`sort_order` inválidos → 422 (AC-11).
  8. `skip`/`limit` junto con filtros y orden → la página 2 mantiene los criterios (AC-7).
- **Smoke manual**: las vistas de detalle, formulario y carga masiva de referencias siguen funcionando igual (sin cambios).

## 11. Limitaciones conocidas (v1)

1. La heurística de "Siguiente" sigue siendo `resultados == límite`: si el total es múltiplo exacto de 50, la última página permite avanzar a una página vacía (mismo comportamiento que hoy; fuera de alcance).
2. "Sin colección" no es filtrable (BR-7).
3. La búsqueda por texto no cubre códigos de color ni nombres de talla (solo código, descripción, marca, línea y género, según lo acordado).

## 12. Trazabilidad: suposiciones confirmadas → requisitos

| # | Suposición | Resultado | Requisitos |
|---|------------|-----------|------------|
| 1 | Búsqueda en servidor sobre todas las referencias | Confirmada | RF-1, BR-4 |
| 2 | Campos de búsqueda | **Ajustada por el usuario**: se agrega un segundo input de texto libre por marca, línea o género | RF-2, BR-2, BR-3 |
| 3 | "Organizar" = ordenar por columnas (sin "# Colores" ni "# Tallas") | Confirmada | RF-4 |
| 4 | "Organizar" incluye filtros por marca, colección y género | Confirmada | RF-3 |
| 5 | Orden y filtros se aplican en la base de datos | Confirmada | RF-4, sección 6 |
| 6 | Paginación Anterior/Siguiente con 50 filas | Confirmada | RF-5 |
| 7 | Búsqueda reactiva con debounce (~400 ms), sin Enter | Confirmada | RF-1, RF-2, BR-6 |
| 8 | Sin dependencias nuevas | Confirmada | NFR-2 |
| 9 | API retrocompatible (patrón `/activity/query/`) | Confirmada | NFR-3, AC-10 |
| 10 | Alcance limitado a la vista, su store y el endpoint de listado | Confirmada | Sección 3 |
