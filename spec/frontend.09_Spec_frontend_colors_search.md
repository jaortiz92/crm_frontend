# Especificación: Buscador del Catálogo de Colores (`/catalog/colors`)

**Versión:** 1.0 · **Fecha:** 2026-12-14 · **Estado:** confirmada con el usuario
**Historia de usuario:** "En `/catalog/colors` se muestra la tabla de colores, pero no existe un buscador que permita encontrar la información de manera más sencilla."

## 1. Contexto (diagnóstico del código actual)

| # | Problema | Evidencia |
|---|----------|-----------|
| 1 | No existe ningún input de búsqueda en la vista | `ColorManagerView.vue` pinta `colorStore.colors` directo; no hay filtro ni buscador |
| 2 | La tabla puede crecer a cientos de filas (carga masiva `POST /color/upload`) y encontrar un color exige scroll visual | el panel muestra "{{ n }} colores" con todas las filas a la vez |
| 3 | El backend no soporta búsqueda | `GET /color/` solo acepta `skip` y `limit` (`crud.get_colors`) |
| 4 | La carga está topeada a 500 registros | `colorStore.fetchColors` usa `limit=500`; colores más allá del tope jamás se muestran |

Datos: tabla `colors` (`color_code` String(30) unique+index, clave de negocio; `color_name` String(100) informativo y repetible; `is_active`). Orden actual del listado: activos primero (`is_active DESC`), luego `color_code ASC`.

Precedente de diseño: `frontend.08` (búsqueda de referencias) estableció el patrón `search` en el endpoint existente + debounce 400 ms + guard de carrera; esta spec lo replica para colores.

## 2. Objetivos

1. Buscador de texto por **código o nombre** sobre TODO el catálogo (búsqueda en servidor).
2. Resultados al escribir (debounce ~400 ms), sin botón "Buscar".
3. Contador del panel que refleja el filtrado: "X de Y colores".
4. Estado vacío específico cuando la búsqueda no arroja resultados + acción de limpieza.
5. API retrocompatible, sin cambios de base de datos y sin dependencias nuevas.
6. CRUD existente (crear, editar en línea, activar/desactivar, eliminar) intacto y coherente con la búsqueda activa.

## 3. Alcance

**Dentro:**

- `crm_frontend/src/views/catalog/ColorManagerView.vue`
- `crm_frontend/src/stores/colorStore.js` (cambio de firma seguro: los tres llamadores actuales usan `fetchColors()` sin argumentos; `ReferenceFormView.vue` NO se modifica)
- `crm_frontend/tests/colorSearch.test.js` (nuevo)
- `crm_backend/app/api/color.py` (solo `GET /color/`)
- `crm_backend/app/crud/color.py` (solo `get_colors`)

**Fuera:**

- Cambios de base de datos (sin tablas, columnas ni índices nuevos)
- Catálogos de tallas y tipos de precio (`/catalog/sizes`, `/catalog/priceTypes`) — el patrón podrá replicarse después
- Filtro adicional por estado activo/inactivo (solo búsqueda por texto)
- Búsqueda insensible a acentos (`unaccent`), paginación visible y exportación de resultados
- Carga masiva (`POST /color/upload`), plantilla (`GET /color/template`) y `GET /color/{id_color}/references` (sin cambios)

## 4. Requisitos funcionales

### RF-1 — Búsqueda por código o nombre (servidor)

- Un único input `type="search"` con placeholder "Buscar por código o nombre..." y `maxlength="100"`, ubicado en la cabecera del panel "Colores", junto al contador.
- Coincidencia parcial e insensible a mayúsculas sobre `color_code` y `color_name` (OR): "neg" encuentra "NEGRO" (nombre) y "NEG123" (código).
- Se ejecuta automáticamente tras ~400 ms sin escribir (debounce, BR-5); no hace falta pulsar Enter. El ✕ nativo de `type="search"` (o borrar el texto) restaura la lista completa.

### RF-2 — Consulta en servidor sin tope efectivo

- `GET /color/` acepta `search`; el filtrado ocurre en la base de datos.
- El frontend siempre solicita `limit=5000` (tope de seguridad): tanto la carga inicial como cualquier búsqueda devuelven TODAS las coincidencias. Sin paginación visible en la tabla.
- El backend valida `limit` en [1, 5000] (`422` fuera de rango — nunca fallo silencioso).

### RF-3 — Contador del panel

- Sin búsqueda: "Y colores" (total del catálogo).
- Con búsqueda activa: "X de Y colores", donde X = coincidencias y Y = total sin filtro (BR-6).

### RF-4 — Estados vacíos

- Catálogo vacío (sin búsqueda): "No hay colores configurados." (sin cambios).
- Búsqueda sin coincidencias: "No se encontraron colores que coincidan con «xyz»." + botón **"Limpiar búsqueda"** que vacía el input y recarga la lista completa.

### RF-5 — CRUD preservado

- Crear, editar en línea, activar/desactivar y eliminar funcionan igual (validaciones y mensajes actuales sin cambios: 409 por código repetido, 409 por color asociado a referencias, etc.).
- Tras cada operación la lista se recarga manteniendo el término activo; si una fila deja de coincidir, desaparece de los resultados (comportamiento esperado, BR-8).
- Cambiar el término de búsqueda cancela cualquier edición en línea en curso (BR-7).

## 5. Reglas de negocio

| ID | Regla |
|----|-------|
| BR-1 | La búsqueda es parcial e insensible a mayúsculas (`ILIKE %término%`) sobre `color_code` **O** `color_name`. |
| BR-2 | El término se recorta (`trim`); vacío o solo espacios → el parámetro no se envía y el listado es completo. |
| BR-3 | El orden no cambia: activos primero (`is_active DESC`), luego `color_code ASC`. |
| BR-4 | Sin paginación visible: el frontend fija `skip=0&limit=5000`; el backend valida `limit ∈ [1, 5000]` y responde `422` fuera del rango. |
| BR-5 | Debounce de 400 ms + protección de carrera: la respuesta de una petición obsoleta se descarta si se lanzó otra más reciente (mismo patrón BR-6 de `frontend.08`). |
| BR-6 | La "Y" del contador = total sin filtro del último listado completo; se actualiza al cargar sin término, al limpiar la búsqueda y tras cada mutación con búsqueda activa (doble recarga en paralelo). |
| BR-7 | Cambiar el término de búsqueda cancela la edición en línea en curso (`editingId = null`). |
| BR-8 | Tras una mutación con búsqueda activa, la lista se recarga con el término vigente: filas que dejan de coincidir desaparecen y las nuevas que coinciden aparecen. |
| BR-9 | Sin cambios en las reglas heredadas: BR-01 (código único) y restricción de borrado por asociación a referencias (`docs/specs/referencias-colores-tallas-precios.md`). |

## 6. Contrato de API

### GET /color/ (extendido, retrocompatible)

| Parámetro | Tipo | Default | Descripción |
|---|---|---|---|
| `skip` | int | 0 | Sin cambios |
| `limit` | int | 10 | **Validación nueva**: `Query(10, ge=1, le=5000)`; fuera de rango → 422 |
| `search` | Optional[str], máx 100 | — | `ILIKE %término%` sobre `color_code` y `color_name` (OR); vacío → sin filtro |

- **Respuesta sin cambios**: `List[Color]` (`{id_color, color_code, color_name, is_active, created_at, updated_at}`).
- Sin `search` → mismo resultado y orden que la versión actual (AC-3).
- Autenticación sin cambios (`get_current_user`).
- Estilo: parámetros opcionales como en `GET /reference/` extendido (`frontend.08`); CRUD con el estilo legacy `db.query(...).filter(...)` del proyecto.

## 7. Cambios por capa (guía de implementación)

### 7.1 Backend — `app/crud/color.py`

```python
from sqlalchemy import or_

def get_colors(db: Session, skip: int = 0, limit: int = 10, *, search: str = None) -> List[ColorSchema]:
    query = db.query(ColorModel)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(or_(
            ColorModel.color_code.ilike(pattern),
            ColorModel.color_name.ilike(pattern),
        ))
    return query.order_by(
        ColorModel.is_active.desc(),
        ColorModel.color_code.asc()
    ).offset(skip).limit(limit).all()
```

`search` es keyword-only (`*`) para no romper la firma actual; único llamador: `app/api/color.py`.

### 7.2 Backend — `app/api/color.py`

```python
from typing import List, Optional
from fastapi import APIRouter, Depends, status, Query

@color.get("/", response_model=List[Color])
def get_colors(
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=5000),
    search: Optional[str] = Query(None, max_length=100),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    return crud.get_colors(db, skip=skip, limit=limit, search=search)
```

Actualizar el docstring del endpoint con la tabla de parámetros de la sección 6.

### 7.3 Frontend — `src/stores/colorStore.js`

State nuevo: `totalColors: 0`, `searchTerm: ''` y contador interno de peticiones (`_requestSeq`) para el guard de carrera.

```js
async fetchColors({ search = '' } = {}) {
  const term = search.trim()
  this.searchTerm = term
  this.loading = true
  const requestId = ++this._requestSeq
  try {
    const params = { skip: 0, limit: 5000 }
    if (term) params.search = term
    const response = await axiosInstance.get('/color/', { params })
    if (requestId !== this._requestSeq) return this.colors // obsoleta (BR-5)
    this.colors = response.data
    if (!term) this.totalColors = response.data.length
    return this.colors
  } finally {
    if (requestId === this._requestSeq) this.loading = false
  }
}
```

- Cambio de firma de `(skip, limit)` posicional a objeto de opciones: seguro porque los tres llamadores actuales usan `fetchColors()` sin argumentos (verificado: `ColorManagerView` ×2, `ReferenceFormView` ×1). Efecto colateral positivo: el select de colores de `ReferenceFormView` pasa de ver 500 a ver todo el catálogo (≤5000).
- Mutaciones (`createColor` / `updateColor` / `deleteColor`): tras la operación, si `searchTerm` está activo se recargan EN PARALELO el listado filtrado y el total sin filtro (`Promise.all` de dos `GET /color/` — uno con `search`, otro sin él); si no hay término, una sola recarga actualiza lista y total. `toggleActive` delega en `updateColor` y hereda el comportamiento.

### 7.4 Frontend — `src/views/catalog/ColorManagerView.vue`

- Estado nuevo: `searchTerm` (ref, bind del input).
- `watch(searchTerm)` con debounce de 400 ms → `cancelEdit()` (BR-7) + `colorStore.fetchColors({ search: searchTerm })`.
- Contador (computed): término activo → `{{ colorStore.colors.length }} de {{ colorStore.totalColors }} colores`; si no → `{{ colorStore.totalColors }} colores`.
- Estados vacíos (computed `hasActiveSearch`):
  - `colors.length === 0 && !hasActiveSearch` → "No hay colores configurados." (sin cambios)
  - `colors.length === 0 && hasActiveSearch` → "No se encontraron colores que coincidan con «{{ searchTerm }}»." + botón **"Limpiar búsqueda"** (`searchTerm = ''`)
- Input en la fila `.section-header` del panel "Colores", `type="search"`, `aria-label="Buscar color por código o nombre"`, estilos coherentes con `.control-input` / `.filter-input` existentes (ancho ~260 px, junto al contador), correcto en tema claro y oscuro.

### 7.5 Frontend — `tests/colorSearch.test.js` (nuevo)

Casos (Vitest, estilo de los tests existentes en `crm_frontend/tests/`):

1. `fetchColors` no envía `search` vacío o con solo espacios (BR-2).
2. `fetchColors` envía `search` recortado y `limit=5000` (BR-4).
3. Guard de carrera: la respuesta de una petición anterior no sobreescribe resultados (BR-5).
4. Con término activo, una mutación refresca lista filtrada y `totalColors` en paralelo (BR-6/BR-8).
5. `hasActiveSearch` discrimina los dos mensajes de vacío y la visibilidad de "Limpiar búsqueda" (RF-4).

## 8. Requisitos no funcionales

| ID | Requisito |
|----|-----------|
| NFR-1 | Rendimiento: p95 < 300 ms de `GET /color/?search=` sobre ~5.000 colores. `ILIKE '%término%'` no aprovecha índices btree; si el catálogo crece, evaluar `pg_trgm` como optimización futura (fuera de alcance v1). |
| NFR-2 | Sin dependencias nuevas en frontend ni backend. |
| NFR-3 | Retrocompatibilidad: sin `search`, respuesta idéntica a la actual; `fetchColors()` sin argumentos sigue funcionando (`ReferenceFormView` intacto). Único cambio visible: `limit` fuera de [1, 5000] → 422. |
| NFR-4 | Accesibilidad: `aria-label`/placeholder en el input, foco visible, contraste en tema claro y oscuro (`themeStore`). |
| NFR-5 | La suite Vitest existente sigue pasando (`npm test` desde `crm_frontend/`). |

## 9. Criterios de aceptación

| ID | Dado / Cuando / Entonces |
|----|--------------------------|
| AC-1 | Dado el color "1000 / NEGRO", cuando escribo "neg" y espero ~0,4 s, la fila aparece (por nombre) junto con cualquier código que contenga "NEG". |
| AC-2 | Cuando escribo "negro" (minúsculas), encuentro el color "NEGRO" (búsqueda insensible a mayúsculas). |
| AC-3 | Cuando llamo `GET /color/` sin `search` (Swagger), la respuesta es idéntica en forma y orden a la versión actual. |
| AC-4 | Con búsqueda activa, el contador muestra "X de Y colores"; sin búsqueda, "Y colores". |
| AC-5 | Cuando la búsqueda no arroja resultados, se muestra "No se encontraron colores que coincidan con «xyz»." y el botón "Limpiar búsqueda" restaura la lista completa. |
| AC-6 | Si escribo términos distintos en rápida sucesión, la tabla nunca muestra resultados del término anterior (BR-5). |
| AC-7 | Con búsqueda activa, crear/editar/eliminar/activar funciona igual; la lista se recarga con el término vigente (una fila editada que deja de coincidir desaparece de los resultados). |
| AC-8 | `ReferenceFormView` (select de colores) funciona sin cambios tras el cambio de firma del store. |
| AC-9 | `GET /color/?limit=5001` responde 422; `limit=5000` funciona (BR-4). |
| AC-10 | El catálogo vacío sigue mostrando "No hay colores configurados." |
| AC-11 | El ✕ del input (`type="search"`) limpia la búsqueda y restaura todos los colores (RF-1). |

## 10. Estrategia de pruebas

- **Frontend (Vitest)**: suite nueva `tests/colorSearch.test.js` (sección 7.5); regresión con `npm test` desde `crm_frontend/`.
- **Backend (manual en Swagger `/docs`; el proyecto no tiene suite pytest)**:
  1. Sin `search` → misma respuesta que hoy (AC-3).
  2. `search` parcial e insensible a mayúsculas por código y por nombre (AC-1/AC-2).
  3. `search="   "` (solo espacios) → sin filtro (BR-2).
  4. `search` de 101 caracteres → 422 (`max_length`).
  5. `limit=0` y `limit=5001` → 422 (AC-9).
  6. Orden con búsqueda activa: activos primero, luego código ASC (BR-3).
- **Smoke manual**: carga masiva (`POST /color/upload`), plantilla (`GET /color/template`), `/reference` y su select de colores siguen funcionando igual.

## 11. Limitaciones conocidas (v1)

1. La "Y" del contador es una instantánea del último listado completo: entre mutaciones de OTROS usuarios puede quedar desactualizada (la app no tiene capa en tiempo real; mismo carácter que el resto de listados).
2. La búsqueda distingue acentos (no usa `unaccent`); códigos y nombres del catálogo son típicamente ASCII/mayúsculas.
3. `%` y `_` dentro del término actúan como comodines SQL (mismo comportamiento que la búsqueda de referencias).
4. El tope duro de 5000 filas es defensivo; un catálogo mayor rompería el supuesto de "sin tope efectivo" (revisar NFR-1 si crece).

## 12. Trazabilidad: supuestos confirmados → requisitos

| # | Suposición | Resultado | Requisitos |
|---|------------|-----------|------------|
| 1 | Un solo campo, busca en código Y nombre (parcial, sin mayúsculas) | Confirmada | RF-1, BR-1 |
| 2 | Filtro en frontend, sin backend | **Ajustada por el usuario**: búsqueda en servidor con `search` en `GET /color/` | RF-1, RF-2, sección 6 |
| 3 | Filtra al escribir, sin botón, con ✕ | Confirmada (debounce 400 ms, patrón de la app) | RF-1, BR-5 |
| 4 | Contador "X de Y colores" | Confirmada | RF-3, BR-6 |
| 5 | Mensaje específico sin resultados | Confirmada (+ botón "Limpiar búsqueda", patrón de la app) | RF-4 |
| 6 | Ubicación: cabecera del panel "Colores" | Confirmada | RF-1, sección 7.4 |
| 7 | CRUD sin cambios; el filtro persiste tras recargar | Confirmada | RF-5, BR-8 |
| 8 | Alcance solo `/catalog/colors` | Confirmada | Sección 3 |
| 9 | Sin filtro de estado activo/inactivo | Confirmada | Sección 3 |
| 10 | Mantener tope de 500 cargados | **Ajustada por el usuario**: sin tope efectivo (carga y búsqueda con `limit=5000`, validado en backend) | RF-2, BR-4, NFR-3 |
| 11 | Limpiar restaura la lista completa | Confirmada | RF-1, RF-4, AC-11 |