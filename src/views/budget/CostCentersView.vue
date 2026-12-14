<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useUserStore } from '@/stores/userStore.js'
import { useCostCenterStore } from '@/stores/costCenterStore.js'
import { alertService } from '@/services/alertService.js'
import CostCenterFormModal from '@/views/budget/components/CostCenterFormModal.vue'

/**
 * CostCentersView — gestión del catálogo CECO (Especificación 08 §4.3;
 * padre 06 FE-CC-05/07; ruta `/budget/cost-centers`, hermana de rules/
 * planning/collaborators bajo el gate `canAccessBudgetUpload` — D1).
 *
 * Patrón visual de `CollaboratorsView.vue`, reorganizado por la Enmienda
 * A-02 (§11, FE-CC-11): acción primaria "+ Nuevo Centro de Costo" en la
 * cabecera, a la derecha del título (AC-20); zona de filtros con buscador
 * protagonista (debounce 300 ms → refetch sin recargar, AC-04) y grupo
 * compacto de selects — estado (AC-05) + Zona/Área/Línea (A-01 §10,
 * BR-CC-11: independientes sin cascada, "Todas las ..." = null = sin
 * filtro AC-18, cambio → refetch INMEDIATO, todo combinable AND AC-17);
 * fila de contexto con "Limpiar filtros" (solo con filtros activos,
 * AC-19), conteo "N centros de costo" y "Actualizar" discreto. Tabla
 * (Zona/Área/Línea resueltas con los catálogos del store, '—' sin
 * asignación o con catálogo caído — AC-03/06; badge de estado, AC-12;
 * descripción truncada con tooltip) y acciones Editar/Eliminar.
 *
 * Eliminación (BR-CC-10 + BR-CC-05): confirmación explícita → remove;
 * 409 referenciado → diálogo informativo con el `detail` del BE y botón
 * "Desactivar en su lugar" (AC-14); 403 → toast (force/race, AC-15);
 * 404 → toast + refetch (fila obsoleta).
 *
 * La UI oculta/bloquea; el backend es la autoridad (403, patrón
 * FE-S15-COLLAB). Interfaz 100 % en español (FE-CC-09).
 */
const SEARCH_DEBOUNCE_MS = 300
const FORBIDDEN_MESSAGE = 'No tiene permisos para gestionar centros de costo.'

const userStore = useUserStore()
const store = useCostCenterStore()

/* ─────────────────────── listado: búsqueda y filtros ─────────────────────── */

let searchTimer = null

/** Debounce 300 ms → refetch sin recargar página (AC-04). */
function onSearchInput() {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    void store.fetchCostCenters()
  }, SEARCH_DEBOUNCE_MS)
}

function onSearchKeydown(event) {
  if (event.key !== 'Enter') return
  if (searchTimer) clearTimeout(searchTimer)
  void store.fetchCostCenters()
}

/**
 * Filtro de selects (AC-05/AC-17): estado y dimensiones zona/área/línea.
 * Cambio de select → fetchCostCenters() INMEDIATO — el debounce de 300 ms
 * queda SOLO para el input de texto (A1-D3). Sin cascada entre selects.
 */
function onFilterChange() {
  void store.fetchCostCenters()
}

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

/* ───────────────────────────── estados de UI ───────────────────────────── */

const loadErrorMessage = computed(() => {
  const err = store.error
  if (!err) return ''
  if (err?.response?.status === 403) return FORBIDDEN_MESSAGE
  if (!err?.response) return 'Sin conexión con el servidor. Reintente.'
  return 'No se pudo cargar el listado de centros de costo.'
})

const isEmpty = computed(() => !store.loading && !store.error && store.items.length === 0)

/** Etiqueta `código — nombre` de una fila (la fila ES el CECO). */
function ccLabel(item) {
  return `${item.cost_center_code ?? ''} — ${item.cost_center_name ?? ''}`.trim()
}

/* ─────────────────────────────── modal de alta/edición ─────────────────────────────── */

const formVisible = ref(false)
const formMode = ref('create')
const formTarget = ref(null)

function openCreate() {
  formMode.value = 'create'
  formTarget.value = null
  formVisible.value = true
}

function openEdit(item) {
  formMode.value = 'edit'
  formTarget.value = item
  formVisible.value = true
}

function closeForm() {
  formVisible.value = false
  formTarget.value = null
}

/** El modal guardó bien: toast + cierre + refetch con filtros vigentes. */
function onSaved() {
  formVisible.value = false
  formTarget.value = null
  alertService.generalSucces(
    formMode.value === 'edit' ? 'Centro de costo actualizado' : 'Centro de costo creado'
  )
  void store.fetchCostCenters()
}

/* ─────────────────── eliminación: confirmación → 409 → desactivar ─────────────────── */

/** Fila en el diálogo de confirmación (BR-CC-10). */
const deleteTarget = ref(null)
const deleteBusy = ref(false)

/** Fila + `detail` del 409 de borrado para el diálogo de desactivación. */
const conflictTarget = ref(null)
const conflictDetail = ref('')
const deactivateBusy = ref(false)

function openDelete(item) {
  deleteTarget.value = item
}

function cancelDelete() {
  if (deleteBusy.value) return
  deleteTarget.value = null
}

/**
 * Mapeo por contexto del error de escritura (spec 08 §5). Devuelve el
 * `detail` legible cuando existe (para diálogos) y tuestea 403/404.
 * @param {import('axios').AxiosError} err
 * @returns {string} detail del BE (vacío si no vino)
 */
function notifyWriteError(err) {
  const status = err?.response?.status
  const detail = err?.response?.data?.detail
  const detailText = typeof detail === 'string' ? detail : ''
  if (status === 403) {
    alertService.generalError(FORBIDDEN_MESSAGE)
    return ''
  }
  if (status === 404) {
    alertService.generalError('El centro de costo ya no existe.')
    void store.fetchCostCenters()
    return ''
  }
  return detailText
}

async function confirmDelete() {
  const item = deleteTarget.value
  if (!item || deleteBusy.value) return
  deleteBusy.value = true
  try {
    await store.remove(item.id_cost_center)
    alertService.generalSucces('Centro de costo eliminado')
    deleteTarget.value = null
    await store.fetchCostCenters()
  } catch (err) {
    const status = err?.response?.status
    if (status === 409) {
      // BR-CC-05: referenciado → diálogo con el resumen de uso del BE y la
      // alternativa de desactivar (AC-14). El registro sigue existiendo.
      conflictTarget.value = item
      conflictDetail.value =
        notifyWriteError(err) ||
        'El centro de costo está referenciado por otros registros. Desactívelo en lugar de eliminarlo.'
      deleteTarget.value = null
    } else {
      notifyWriteError(err)
      if (!err?.response) alertService.generalError('Sin conexión con el servidor. Reintente.')
      else if (status !== 403 && status !== 404)
        alertService.generalError('No se pudo eliminar el centro de costo.')
    }
  } finally {
    deleteBusy.value = false
  }
}

function closeConflict() {
  if (deactivateBusy.value) return
  conflictTarget.value = null
  conflictDetail.value = ''
}

/** AC-14: un clic desactiva ({ ...fila, is_active: false }) y refresca. */
async function deactivateInstead() {
  const item = conflictTarget.value
  if (!item || deactivateBusy.value) return
  deactivateBusy.value = true
  try {
    await store.update(item.id_cost_center, { ...item, is_active: false })
    alertService.generalSucces('Centro de costo desactivado')
    conflictTarget.value = null
    conflictDetail.value = ''
    await store.fetchCostCenters()
  } catch (err) {
    const status = err?.response?.status
    notifyWriteError(err)
    if (!err?.response) alertService.generalError('Sin conexión con el servidor. Reintente.')
    else if (status !== 403 && status !== 404)
      alertService.generalError('No se pudo desactivar el centro de costo.')
  } finally {
    deactivateBusy.value = false
  }
}

/* ─────────────────────────────── arranque ─────────────────────────────── */

onMounted(async () => {
  if (!userStore.token) return
  await store.fetchCatalogs()
  await store.fetchCostCenters()
})
</script>

<template>
  <div class="cc-page">
    <!-- Cabecera (A-02 §11a): acento + título + acción primaria a la derecha.
         El "+ Nuevo" NO es parte de los filtros: vive en la cabecera (AC-20). -->
    <div class="section-header">
      <div class="section-accent"></div>
      <h2 class="section-title">Centros de Costo</h2>
      <button type="button" class="btn btn-primary btn-sm cc-header-action" @click="openCreate">
        + Nuevo Centro de Costo
      </button>
    </div>

    <p class="page-description">
      Catálogo maestro de CECO alineado al sistema contable. Cree, edite o desactive los centros de
      costo de la compañía; los códigos únicos alimentan las etiquetas de Planeación y Escenarios.
    </p>

    <!-- Zona de filtros (A-02 §11b): buscador protagonista + grupo compacto
         de selects. Separación entre grupos (16px) > dentro del grupo (8px):
         jerarquía por espacio, no con cajas nuevas. Handlers intactos:
         debounce 300 ms SOLO en el texto, selects con fetch inmediato. -->
    <div class="cc-filters">
      <label class="filter-field cc-filter-search">
        <span class="filter-label">Buscar</span>
        <input
          v-model="store.query.q"
          class="filter-input"
          type="search"
          placeholder="Buscar por código o nombre..."
          @input="onSearchInput"
          @keydown="onSearchKeydown"
        />
      </label>

      <div class="cc-filter-selects">
        <label class="filter-field cc-filter-select">
          <span class="filter-label">Estado</span>
          <select v-model="store.query.isActive" class="filter-input" @change="onFilterChange">
            <option :value="null">Todos</option>
            <option :value="true">Activos</option>
            <option :value="false">Inactivos</option>
          </select>
        </label>

        <!-- Enmienda A-01 (BR-CC-11): dimensiones independientes, sin cascada.
             "Todas las ..." = null = sin filtro (AC-18); cambio → refetch
             inmediato combinable AND con búsqueda y estado (AC-17). -->
        <label class="filter-field cc-filter-select">
          <span class="filter-label">Zona</span>
          <select v-model="store.query.idZone" class="filter-input" @change="onFilterChange">
            <option :value="null">Todas las zonas</option>
            <option v-for="zone in store.catalogs.zones" :key="zone.id_zone" :value="zone.id_zone">
              {{ zone.zone_name }}
            </option>
          </select>
        </label>

        <label class="filter-field cc-filter-select">
          <span class="filter-label">Área</span>
          <select v-model="store.query.idArea" class="filter-input" @change="onFilterChange">
            <option :value="null">Todas las áreas</option>
            <option v-for="area in store.catalogs.areas" :key="area.id_area" :value="area.id_area">
              {{ area.area_name }}
            </option>
          </select>
        </label>

        <label class="filter-field cc-filter-select">
          <span class="filter-label">Línea</span>
          <select v-model="store.query.idLine" class="filter-input" @change="onFilterChange">
            <option :value="null">Todas las líneas</option>
            <option v-for="line in store.catalogs.lines" :key="line.id_line" :value="line.id_line">
              {{ line.line_name }}
            </option>
          </select>
        </label>
      </div>
    </div>

    <!-- Fila de contexto (A-02 §11c): Limpiar (solo con filtros activos,
         AC-19) + conteo discreto + Actualizar demovido al extremo derecho. -->
    <div class="cc-filters-meta">
      <button
        v-if="store.hasActiveFilters"
        type="button"
        class="btn btn-outline btn-sm"
        @click="store.resetFilters()"
      >
        Limpiar filtros
      </button>
      <span class="cc-count">{{ store.items.length }} centros de costo</span>
      <button
        type="button"
        class="btn btn-secondary btn-sm cc-meta-refresh"
        :disabled="store.loading"
        @click="store.fetchCostCenters()"
      >
        Actualizar
      </button>
    </div>

    <!-- Error de carga -->
    <div v-if="loadErrorMessage" class="load-error" role="alert" aria-live="polite">
      <span>{{ loadErrorMessage }}</span>
      <button type="button" class="btn btn-secondary btn-sm" @click="store.fetchCostCenters()">
        Reintentar
      </button>
    </div>

    <!-- Tabla -->
    <div v-else class="cc-table-zone">
      <div v-if="store.loading" class="cc-state" aria-live="polite">
        <span class="cc-spinner" aria-hidden="true"></span>
        Cargando centros de costo…
      </div>

      <table v-else-if="!isEmpty" class="cc-table" aria-label="Centros de costo">
        <thead>
          <tr>
            <th scope="col">Código</th>
            <th scope="col">Nombre</th>
            <th scope="col">Zona</th>
            <th scope="col">Área</th>
            <th scope="col">Línea</th>
            <th scope="col">Estado</th>
            <th scope="col">Descripción</th>
            <th scope="col">Acciones</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in store.items" :key="item.id_cost_center">
            <td class="cell-code">{{ item.cost_center_code ?? '—' }}</td>
            <td class="cell-name" :title="item.cost_center_name || ''">
              {{ item.cost_center_name ?? '—' }}
            </td>
            <td>{{ store.zoneName(item.id_zone) }}</td>
            <td>{{ store.areaName(item.id_area) }}</td>
            <td>{{ store.lineName(item.id_line) }}</td>
            <td>
              <span class="cc-badge" :class="item.is_active ? 'is-active' : 'is-inactive'">
                {{ item.is_active ? 'Activo' : 'Inactivo' }}
              </span>
            </td>
            <td class="cell-desc" :title="item.description || ''">
              {{ item.description || '—' }}
            </td>
            <td>
              <div class="row-actions">
                <button type="button" class="btn btn-secondary btn-sm" @click="openEdit(item)">
                  Editar
                </button>
                <button
                  type="button"
                  class="btn btn-danger btn-sm"
                  title="Eliminar permanentemente el centro de costo"
                  @click="openDelete(item)"
                >
                  Eliminar
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      <!-- Vacío -->
      <div v-else class="cc-state">
        <p class="cc-empty-title">No hay centros de costo que coincidan con la búsqueda.</p>
        <p class="cc-empty-text">Ajuste el buscador o el filtro de estado, o cree un centro nuevo.</p>
      </div>
    </div>

    <!-- ══════════════════ modales ══════════════════ -->

    <CostCenterFormModal
      :visible="formVisible"
      :mode="formMode"
      :cost-center="formTarget"
      :catalogs="store.catalogs"
      @close="closeForm"
      @saved="onSaved"
    />

    <!-- Confirmación de borrado (BR-CC-10) -->
    <div
      v-if="deleteTarget"
      class="cc-overlay"
      @mousedown.self="cancelDelete"
    >
      <div class="cc-dialog" role="dialog" aria-modal="true" aria-labelledby="cc-delete-title">
        <header class="cc-modal-header">
          <h3 id="cc-delete-title" class="cc-modal-title">Eliminar centro de costo</h3>
          <button
            type="button"
            class="cc-x"
            :disabled="deleteBusy"
            aria-label="Cerrar ventana"
            @click="cancelDelete"
          >
            ✕
          </button>
        </header>
        <div class="cc-modal-body">
          <p class="cc-modal-text">
            ¿Eliminar el centro de costo <strong>'{{ ccLabel(deleteTarget) }}'</strong
            >? Esta acción no se puede deshacer.
          </p>
        </div>
        <footer class="cc-modal-footer">
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="deleteBusy"
            @click="cancelDelete"
          >
            Cancelar
          </button>
          <button type="button" class="btn btn-danger" :disabled="deleteBusy" @click="confirmDelete">
            <span v-if="deleteBusy" class="cc-spinner" aria-hidden="true"></span>
            {{ deleteBusy ? 'Eliminando…' : 'Eliminar' }}
          </button>
        </footer>
      </div>
    </div>

    <!-- 409 de borrado: diálogo informativo + desactivar en su lugar (AC-14) -->
    <div
      v-if="conflictTarget"
      class="cc-overlay"
      @mousedown.self="closeConflict"
    >
      <div class="cc-dialog" role="dialog" aria-modal="true" aria-labelledby="cc-conflict-title">
        <header class="cc-modal-header">
          <h3 id="cc-conflict-title" class="cc-modal-title">No se puede eliminar</h3>
          <button
            type="button"
            class="cc-x"
            :disabled="deactivateBusy"
            aria-label="Cerrar ventana"
            @click="closeConflict"
          >
            ✕
          </button>
        </header>
        <div class="cc-modal-body">
          <p class="cc-modal-text">{{ conflictDetail }}</p>
          <p class="cc-modal-hint">
            Un centro de costo desactivado no se borra: sigue resolviendo etiquetas en los módulos
            que ya lo usan.
          </p>
        </div>
        <footer class="cc-modal-footer">
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="deactivateBusy"
            @click="closeConflict"
          >
            Cerrar
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="deactivateBusy"
            @click="deactivateInstead"
          >
            <span v-if="deactivateBusy" class="cc-spinner" aria-hidden="true"></span>
            {{ deactivateBusy ? 'Desactivando…' : 'Desactivar en su lugar' }}
          </button>
        </footer>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cc-page {
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
  padding: 24px;
}

.page-description {
  max-width: 860px;
  margin: 10px 0 22px;
  font-size: 0.86rem;
  line-height: 1.55;
  color: var(--color-text-secondary, #555555);
  text-wrap: pretty;
}

/* Cabecera (A-02 §11a): el `.section-header` global ya es flex acento +
   título; la acción primaria se empuja a la derecha con espacio. Wrap para
   pantallas angostas. */

.cc-page .section-header {
  flex-wrap: wrap;
  row-gap: 8px;
}

.cc-header-action {
  align-self: center;
  flex-shrink: 0;
  margin-left: auto;
}

/* Zona de filtros (A-02 §11b): misma tarjeta de la familia visual; la
   jerarquía se logra con espacio (16px entre grupos > 8px dentro del
   grupo de selects) y proporción (buscador que crece, selects uniformes),
   no con bordes ni cajas nuevas. */

.cc-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: flex-end;
  padding: 14px 16px;
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-radius: 8px;
  background-color: var(--color-surface-card, #ffffff);
}

/* Buscador protagonista: primer campo, crece con el espacio disponible. */
.cc-filter-search {
  flex: 1 1 280px;
  min-width: 260px;
}

/* Grupo compacto de selects: mismos alto/estilo, wrap limpio. */
.cc-filter-selects {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: flex-end;
  flex: 1 1 auto;
  min-width: 0;
}

.cc-filter-select {
  flex: 0 1 170px;
  min-width: 170px;
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.filter-label {
  font-size: 0.72rem;
  font-weight: 500;
  color: var(--color-text-secondary, #555555);
}

.filter-input {
  margin: 0;
  padding: 7px 10px;
  border: 1px solid var(--color-border-strong, rgba(97, 97, 97, 0.3));
  border-radius: 6px;
  background-color: var(--color-surface, #f7f7f7);
  font-size: 0.82rem;
  color: var(--color-text-primary, #070707);
  box-sizing: border-box;
}

/* Los wrappers de la zona de filtros controlan el ancho; el control llena
   su campo (buscador y selects del mismo alto y tono). */
.cc-filters .filter-input {
  width: 100%;
}

.filter-input:focus {
  border-color: var(--color-brand, #03658c);
  outline: 2px solid rgba(3, 101, 140, 0.25);
  outline-offset: 0;
}

/* Fila de contexto (A-02 §11c): discreta, sin caja — Limpiar (solo con
   filtros activos), conteo tabular y Actualizar al extremo derecho. */

.cc-filters-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin: 10px 2px 14px;
}

.cc-count {
  font-variant-numeric: tabular-nums;
  font-size: 0.78rem;
  color: var(--color-text-muted, #8a8a8a);
}

.cc-meta-refresh {
  margin-left: auto;
}

/* Tabla */

.cc-table-zone {
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-radius: 8px;
  background-color: var(--color-surface-card, #ffffff);
  overflow: auto;
}

.cc-table {
  min-width: 1080px;
  width: 100%;
}

.cell-code {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.cell-name,
.cell-desc {
  max-width: 240px;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center;
  white-space: nowrap;
}

/* Badge de estado: TEXTO + color (Activo verde / Inactivo gris, AC-12) */

.cc-badge {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.cc-badge.is-active {
  border: 1px solid rgba(34, 104, 58, 0.45);
  background-color: rgba(46, 164, 79, 0.12);
  color: #22683a;
}

:root[data-theme='dark'] .cc-badge.is-active {
  color: #7bd89a;
}

.cc-badge.is-inactive {
  border: 1px solid rgba(120, 120, 120, 0.4);
  background-color: rgba(120, 120, 120, 0.12);
  color: #555555;
}

:root[data-theme='dark'] .cc-badge.is-inactive {
  color: #b0b0b0;
}

/* Estados de UI */

.cc-state {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
  justify-content: center;
  padding: 40px 16px;
  font-size: 0.85rem;
  color: var(--color-text-muted, #8a8a8a);
  text-align: center;
}

.cc-state[aria-live] {
  flex-direction: row;
}

.cc-empty-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--color-text-primary, #070707);
}

.cc-empty-text {
  max-width: 560px;
  margin: 0;
  line-height: 1.55;
}

.load-error {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 12px 14px;
  border: 1px solid rgba(197, 48, 48, 0.35);
  border-left: 4px solid #c53030;
  border-radius: 8px;
  background-color: rgba(197, 48, 48, 0.07);
  font-size: 0.84rem;
  line-height: 1.5;
  color: #9b2222;
}

:root[data-theme='dark'] .load-error {
  color: #ff9b9b;
}

/* Overlays de los diálogos locales (borrar / 409 desactivar) */

.cc-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background-color: var(--background-transparency, rgba(7, 7, 7, 0.55));
}

.cc-dialog {
  display: flex;
  flex-direction: column;
  width: min(520px, 96vw);
  max-height: min(88vh, 760px);
  overflow: hidden;
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-radius: 10px;
  background-color: var(--color-surface-card, #ffffff);
  color: var(--color-text-primary, #070707);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.22);
}

.cc-modal-header {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 16px 20px 12px;
  border-bottom: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
}

.cc-modal-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.cc-x {
  flex-shrink: 0;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: none;
  font-size: 0.95rem;
  color: var(--color-text-muted, #8a8a8a);
  cursor: pointer;
}

.cc-x:hover:not(:disabled) {
  background-color: rgba(120, 120, 120, 0.12);
  color: var(--color-text-primary, #070707);
}

.cc-modal-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  padding: 16px 20px;
}

.cc-modal-text {
  margin: 0;
  font-size: 0.86rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.cc-modal-hint {
  margin: 0;
  font-size: 0.76rem;
  line-height: 1.5;
  color: var(--color-text-muted, #8a8a8a);
}

.cc-modal-footer {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
  padding: 12px 20px;
  border-top: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  background-color: var(--color-surface, #f7f7f7);
}

:root[data-theme='dark'] .cc-modal-footer {
  background-color: rgba(255, 255, 255, 0.03);
}

.cc-spinner {
  display: inline-block;
  width: 14px;
  height: 14px;
  border: 2px solid rgba(120, 120, 120, 0.25);
  border-top-color: var(--color-brand, #03658c);
  border-radius: 50%;
  animation: cc-spin 0.8s linear infinite;
}

@keyframes cc-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cc-spinner {
    animation-duration: 1.6s;
  }
}

@media (max-width: 768px) {
  .cc-page {
    padding: 20px 16px;
  }
}
</style>
