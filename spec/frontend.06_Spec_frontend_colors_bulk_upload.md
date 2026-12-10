# Especificacion Frontend: Carga Masiva de Colores por Plantilla (Vista de carga)

**ID de funcionalidad:** FE-COLORS-BULK
**Version:** 1.0 - **Fecha:** 2026-12-04
**Contraparte backend:** `crm_backend/spec/backend.07_Spec_Backend_colors_bulk_upload.md` (BE-COLORS-BULK: `GET /color/template` + `POST /color/upload`). Este spec puede implementarse EN PARALELO programando contra ese contrato (backend.07 seccion 4).
**Historia de usuario:** "Como usuario quiero crear los colores a traves de una plantilla para hacerlo mas rapido que uno por uno."
**Complejidad estimada:** BAJA-MEDIA (medio dia - 1 dia incluyendo pruebas Vitest)
**Convenciones obligatorias:** `AGENTS.md` - Vue 3 `<script setup>` sin TypeScript, alias `@` -> `src/`, Pinia, Axios con JWT auto-inyectado (`src/plugins/axios.js`), ESLint `plugin:vue/vue3-essential` + Prettier (skip-formatting).

> Supuestos aprobados por el usuario (2026-12-04, spec interactivo): plantilla Excel de 2 columnas - Código (obligatorio, max 30) y Nombre (OPCIONAL, max 100; vacio usa el Código como nombre), SIN columna Activo; semantica upsert (existente actualiza solo el nombre); todo-o-nada con rollback; duplicados en archivo = error; cabeceras exactas; tope 5000 filas; solo .xlsx/.xlsm; JWT; acceso por el hub "Cargas Masivas" (mediumHigh via NavBar).

---

## 1. Objetivo

Opcion "Carga Masiva Colores" en el hub **Cargas Masivas** que lleva a una vista con el flujo: **Descargar Plantilla -> elegir archivo (.xlsx/.xlsm) -> Cargar -> caja de resultados** (insertadas/actualizadas/errores), patron identico a `BulkUploadReferencesView` pero SIN selector de temporada (los colores no la necesitan).

## 2. Contexto y estado actual del codigo (verificado 2026-12-04)

| Archivo | Estado actual |
|---|---|
| `src/views/bulk/BulkUploadView.vue` | Hub con array `options` `{ label, id, route, params }` + `<select>` + boton "Continuar" (`goToUpload` navega por `router.push({ name, params })`) |
| `src/views/bulk/formats/BulkUploadReferencesView.vue` | Patron de vista de carga: `handleFileUpload` valida extension (xlsx/xlsm) con toast; `downloadTemplate` via blob + `<a>` dinamico; `uploadFile` arma `FormData`; caja de resultados; `formatUploadError` (detail string 400 completo / detail array 422 en lineas / mensaje explicito sin `err.response`); advertencia "TODAS las filas fueron revertidas" |
| `src/stores/referenceStore.js` | `downloadTemplate()` usa `axiosInstance.get('/reference/template', { responseType: 'blob' })` (devuelve el response completo); `uploadReferences(formData)` devuelve `response.data` |
| `src/stores/colorStore.js` | YA EXISTE: `fetchColors`, `createColor`, `updateColor`, `toggleActive`, `deleteColor`, `fetchColorReferences`; llama `axiosInstance` directamente |
| `src/router/index.js` | Rutas bulk ~295-320: `/bulkUpload/` (hub), `/bulkUpload/customer/:type`, `/bulkUpload/customerTrip/:type`, `/bulkUpload/invoiceDetails`, `/bulkUpload/references` (todas `meta: { requiresAuth: true }`) |
| `tests/bulkUploadReferencesView.test.js` | Precedente de test de vista: `vi.mock('@/plugins/axios.js')` + `vi.mock('@/services/alertService.js')` + Pinia real + `setFakeFile` (Object.defineProperty files) |

## 3. Alcance

| Dentro | Fuera |
|---|---|
| Opcion "Carga Masiva Colores" en el hub | Carga masiva de eliminacion de colores |
| Vista `BulkUploadColorsView.vue` completa | Columna Activo (estado se gestiona en el Catalogo de Colores) |
| Actions `downloadColorTemplate`/`uploadColors` en `colorStore` | Cambios de backend (spec backend.07) |
| Ruta `/bulkUpload/colors` | Validacion del CONTENIDO del Excel en cliente (la hace el backend) |
| Pruebas Vitest (`tests/bulkUploadColorsView.test.js`) | |

## 4. Requisitos funcionales

### RF-01 - Opcion en el hub

`src/views/bulk/BulkUploadView.vue`: nueva entrada al final del array `options`:

```javascript
{
  label: 'Carga Masiva Colores',
  id: 'BulkUploadColors',
  route: 'BulkUploadColors',
  params: {}
}
```

### RF-02 - Ruta

`src/router/index.js`: import estatico junto a `BulkUploadReferencesView` y ruta junto a `/bulkUpload/references`:

```javascript
import BulkUploadColorsView from '@/views/bulk/formats/BulkUploadColorsView.vue'
```

```javascript
{
  // Carga masiva de colores por plantilla (FE-COLORS-BULK).
  path: '/bulkUpload/colors',
  name: 'BulkUploadColors',
  component: BulkUploadColorsView,
  meta: { requiresAuth: true }
},
```

### RF-03 - Descarga de plantilla

Boton "Descargar Plantilla" (SIN selector de temporada, a diferencia de referencias): `colorStore.downloadColorTemplate()` -> blob -> `<a>` dinamico con `link.download = 'color_upload_template.xlsx'` (patron `downloadTemplate` de la vista de referencias). Indicadores `downloading`/`isLoading`; fallo -> toast `'No se pudo descargar la plantilla.'`.

### RF-04 - Seleccion de archivo

Input file + validacion de extension identica a referencias: solo `xlsx`/`xlsm`; extension invalida -> toast `'Solo se permiten archivos xlsx o xlsm'` y `file.value = null`.

### RF-05 - Carga y resultados

Boton "Cargar" deshabilitado sin archivo (NO hay guardas de temporada). Flujo:

1. `formData.append('file', file.value)` (unico campo).
2. `colorStore.uploadColors(formData)` -> `results.value = response`.
3. `results.errores.length > 0` -> `alertService.generalWarning('Carga con errores', 'Hubo errores y TODAS las filas fueron revertidas. Revise el detalle.')`; sin errores -> `alertService.generalSucces('Carga masiva de colores completada.')` y `file.value = null`.
4. Caja de resultados visible con `message`, `total_filas`, `insertadas`, `actualizadas` y la lista `errores`.
5. `catch (err)`: caja de error PERSISTENTE con `formatUploadError(err)` (detail string/array/sin response, copiar la funcion de `BulkUploadReferencesView`) + toast; se limpia en el siguiente intento (`uploadError.value = null` al iniciar la carga).

### RF-06 - Ayuda de columnas

Bloque informativo en la vista (texto UI):

"Columnas de la plantilla: Código (obligatorio, unico, max 30) y Nombre (opcional, max 100; vacio usa el Código como nombre). Códigos existentes actualizan el nombre; nuevos se crean activos. Cualquier error de fila revierte TODO el archivo."

NOTA DE CODIFICACION (U+00F3): el nombre de la columna lleva tilde ("Código" con tilde). Si al escribir el .vue los caracteres con tilde se corrompen (verificar con read-back tras crear el archivo), escribir la palabra en JS como `'C\u00f3digo'` o mantener el texto UI sin tildes (como las vistas hermanas de bulk): es solo texto de ayuda, lo funcional es la comparacion del header en el BACKEND.

### Reglas de negocio (autoridad: backend.07 seccion 3)

| ID | Regla | Autoridad |
|---|---|---|
| BR-CB-01 | Código obligatorio, max 30, llave unica | backend (fila) |
| BR-CB-02 | Nombre opcional; vacio -> usa el Código | backend (fila) |
| BR-CB-03 | Upsert: existente actualiza solo nombre; nuevo activo; `is_active` intocable | backend |
| BR-CB-04 | Todo-o-nada con rollback | backend; UI advierte "revertidas" |
| BR-CB-05 | Duplicado dentro del archivo -> error de fila | backend |
| BR-CB-06 | Cabeceras exactas / sin filas / tope 5000 -> 400 | backend; UI muestra `detail` |
| BR-CB-07 | Solo .xlsx/.xlsm | UI (validacion de extension) + backend |
| BR-CB-08 | JWT auto-inyectado | plugins/axios |

## 5. Contrato de API consumido

| Metodo y ruta | Uso | Exito | Errores a manejar |
|---|---|---|---|
| `GET /color/template` (blob) | Descargar plantilla | 200 attachment | Red -> toast 'No se pudo descargar la plantilla.' |
| `POST /color/upload` (multipart `file`) | Cargar colores | 200 `BulkUploadResult` (incluye cargas con errores: `errores` no vacio) | 400 con `detail` -> caja persistente; red -> mensaje explicito |

**Respuesta `BulkUploadResult` (contrato exacto: backend.07 seccion 4.2):**

```json
{
  "message": "Carga masiva de colores completada",
  "total_filas": 3,
  "insertadas": 3,
  "actualizadas": 0,
  "errores": []
}
```

## 6. Cambios requeridos

### 6.1 `src/stores/colorStore.js` - MODIFICAR

Agregar al bloque de `actions` (mismo estilo del store: axiosInstance directo, errores propagados a la vista):

```javascript
/**
 * Plantilla de carga masiva de colores (spec: frontend.06).
 * Devuelve el response completo (blob en response.data).
 */
async downloadColorTemplate() {
  const response = await axiosInstance.get('/color/template', { responseType: 'blob' })
  return response
},
/**
 * Carga masiva upsert de colores (spec: frontend.06).
 * Devuelve BulkUploadResult { message, total_filas, insertadas,
 * actualizadas, errores }.
 */
async uploadColors(formData) {
  const response = await axiosInstance.post('/color/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
  return response.data
}
```

### 6.2 `src/views/bulk/formats/BulkUploadColorsView.vue` - CREAR

`<script setup>` - logica obligatoria (patron de `BulkUploadReferencesView.vue`, sin nada de temporada):

- Imports: `ref` de 'vue'; `useColorStore`; `alertService`.
- Estado: `file = ref(null)`, `uploading = ref(false)`, `downloading = ref(false)`, `isLoading = ref(false)`, `results = ref(null)`, `uploadError = ref(null)`.
- `formatUploadError(err)`: copiar la implementacion de `BulkUploadReferencesView.vue` (detail string completo / detail array como lineas "- loc: msg" / sin `err.response` -> mensaje explicito de servidor/hot-reload).
- `handleFileUpload(event)`: identico a referencias (valida `xlsx`/`xlsm`, toast y limpia en invalido).
- `downloadColorTemplate()`:

```javascript
const downloadColorTemplate = async () => {
  downloading.value = true
  isLoading.value = true
  try {
    const response = await colorStore.downloadColorTemplate()
    const url = window.URL.createObjectURL(new Blob([response.data]))
    const link = document.createElement('a')
    link.href = url
    link.download = 'color_upload_template.xlsx'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
  } catch {
    alertService.generalError('No se pudo descargar la plantilla.')
  } finally {
    downloading.value = false
    isLoading.value = false
  }
}
```

- `uploadColors()` (el de la vista; nombre interno libre, p. ej. `uploadFile`):

```javascript
const uploadFile = async () => {
  if (!file.value) {
    alertService.generalError('Seleccione el archivo antes de cargar.')
    return
  }
  uploading.value = true
  isLoading.value = true
  results.value = null
  uploadError.value = null
  try {
    const formData = new FormData()
    formData.append('file', file.value)
    const response = await colorStore.uploadColors(formData)
    results.value = response
    if (response.errores && response.errores.length > 0) {
      alertService.generalWarning(
        'Carga con errores',
        'Hubo errores y TODAS las filas fueron revertidas. Revise el detalle.'
      )
    } else {
      alertService.generalSucces('Carga masiva de colores completada.')
      file.value = null
    }
  } catch (err) {
    uploadError.value = formatUploadError(err)
    alertService.generalError(uploadError.value)
  } finally {
    uploading.value = false
    isLoading.value = false
  }
}
```

Template: copiar la estructura y clases scoped de `BulkUploadReferencesView.vue` ELIMINANDO el bloque de temporada (select + guardas): encabezado "Carga Masiva de Colores", bloque de ayuda de columnas (RF-06), boton "Descargar Plantilla" (`:disabled="downloading"`, texto "Descargando..." mientras), input file, boton "Cargar" (`:disabled="!file || uploading"`, clase `.upload-btn`), caja de resultados (cuando `results`: message + total_filas + insertadas + actualizadas + lista `errores`) y caja de error persistente (cuando `uploadError`). Estados de carga con `isLoading`/`uploading`/`downloading`.

### 6.3 `src/router/index.js` - MODIFICAR

Segun RF-02 (import + ruta despues de `/bulkUpload/references`).

### 6.4 `src/views/bulk/BulkUploadView.vue` - MODIFICAR

Segun RF-01 (entrada al final del array `options`).

## 7. Requisitos no funcionales

| ID | Requisito |
|---|---|
| NFR-01 | Rendimiento: la descarga y la carga son operaciones unicas; la UI queda reactiva durante el POST (estado uploading) |
| NFR-02 | Seguridad: JWT auto-inyectado por `plugins/axios.js`; ruta `requiresAuth` |
| NFR-03 | UX: espanol, consistente con las vistas bulk hermanas; tema oscuro y menu movil funcionales |
| NFR-04 | Compatibilidad: sin cambios en dev (:5173 -> :8003) ni prod (nginx :80) |
| NFR-05 | Mantenibilidad: sin TypeScript, `<script setup>`, alias `@`, cero dependencias nuevas |

## 8. Criterios de aceptacion

| ID | Criterio (Given/When/Then) |
|---|---|
| AC-01 | Given usuario autenticado -> el hub muestra "Carga Masiva Colores", "Continuar" navega a `/bulkUpload/colors`; sin sesion -> redirige a login (requiresAuth) |
| AC-02 | Given la vista -> "Descargar Plantilla" guarda `color_upload_template.xlsx` con cabeceras Código/Nombre y fila de ejemplo 1000/NEGRO |
| AC-03 | Given sin archivo -> "Cargar" deshabilitado; el POST no se envia |
| AC-04 | Given archivo con extension distinta (p. ej. .csv) -> toast 'Solo se permiten archivos xlsx o xlsm' y el input se limpia |
| AC-05 | Given carga exitosa (200 sin errores) -> caja con insertadas/actualizadas/total y toast de exito; el archivo se limpia |
| AC-06 | Given 200 con errores (rollback backend) -> advertencia 'Carga con errores' + la caja lista las filas con error |
| AC-07 | Given 400 con `detail` string (cabeceras invalidas) -> caja de error persistente con el texto completo del backend |
| AC-08 | Given sin respuesta del servidor -> caja con el mensaje explicito de red/hot-reload (patron referencias) |
| AC-09 | Given tema oscuro o vista movil -> la pagina es usable y consistente con las cargas hermanas |
| AC-10 | `npm run lint` y `npm test` pasan; verificacion manual de AC-01..AC-09 contra el backend con backend.07 aplicado |

## 9. Estrategia de pruebas (Vitest)

**Obligatorio - `tests/bulkUploadColorsView.test.js`** (estilo del precedente `tests/bulkUploadReferencesView.test.js`: mock de `'@/plugins/axios.js'` + mock de `'@/services/alertService.js'` + Pinia real + `mount` + `setFakeFile`):

1. "Cargar" deshabilitado sin archivo; al seleccionar archivo se habilita (SIN dependencia de temporada).
2. El POST arma `FormData` con `file` contra `/color/upload` (verificar via el mock de axios: `post` llamado con URL y formData).
3. Respuesta con `errores: ['Fila 3: ...']` -> `alertService.generalWarning` llamado; respuesta sin errores -> `generalSucces` llamado.
4. Error 400 con `detail` string -> la caja de error persistente muestra `Error 400 - <detail>` completo.
5. Error 422 con `detail` array -> la caja muestra lineas `- loc: msg`.
6. Error sin `err.response` -> mensaje explicito de servidor.
7. Store (mismo archivo o aparte): `downloadColorTemplate` llama `GET /color/template` con `responseType: 'blob'`; `uploadColors` hace POST multipart y devuelve `response.data`.

**Manual (checklist):** AC-01..AC-09 en entorno dev.

## 10. Limitaciones conocidas (aceptadas por el usuario)

- L-01: sin columna Activo en la plantilla (decision del usuario; el estado se gestiona en el Catalogo de Colores).
- L-02: sin registro del usuario que carga (el modelo Color no tiene `id_user`).
- L-03: tope de 5000 filas por archivo (BR-CB-06).
- L-04: la vista no valida el contenido del Excel en cliente; el backend es la autoridad (rollback todo-o-nada).

## 11. Trazabilidad

| Historia | RF | Archivos (seccion 6) | AC |
|---|---|---|---|
| Cargar colores por plantilla | RF-01..RF-06 | 6.1, 6.2, 6.3, 6.4 | AC-01..AC-09 |
| Calidad | NFR-01..05 | tests (seccion 9) | AC-10 |
