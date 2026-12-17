<script setup>
import { ref, computed, watch } from 'vue'
import { useStockStore } from '@/stores/stockStore'
import { signedQuantity, movementTypeClass } from '@/utils/stockFormatting'

/**
 * Drawer de kardex de un combo (spec frontend §5/§6): movimientos
 * movement_date desc con badge por tipo (ENTRADA verde, SALIDA rojo, AJUSTE
 * ámbar), cantidad con signo, concepto, fecha y usuario; paginación con
 * "cargar más". Lo comparten StockView (acción "Kardex" por fila) y el
 * panel Stock de ReferenceDetailView (clic en celda de la matriz).
 */
const KARDEX_PAGE_SIZE = 20

const props = defineProps({
  isVisible: { type: Boolean, default: false },
  // Combo prefiltrado: { id_warehouse (null = todas), warehouse_name,
  // id_reference, reference, id_color, color_code, color_name, id_size, size_name }
  combo: { type: Object, default: null },
  // El padre lo incrementa para refrescar el kardex tras registrar un
  // movimiento con el drawer abierto (hot-reload manual del contenido).
  reloadToken: { type: Number, default: 0 }
})
const emit = defineEmits(['close', 'register'])

const stockStore = useStockStore()

const lastPageSize = ref(0)
const loading = computed(() => stockStore.loadingMovements)
const movements = computed(() => stockStore.movements)

const comboTitle = computed(() => {
  if (!props.combo) return ''
  return [
    props.combo.reference,
    props.combo.color_code ? `${props.combo.color_code} · ${props.combo.color_name || ''}` : null,
    props.combo.size_name
  ]
    .filter(Boolean)
    .join(' — ')
})

const warehouseLabel = computed(() => props.combo?.warehouse_name || 'Todas las bodegas')

const hasMore = computed(() => lastPageSize.value === KARDEX_PAGE_SIZE)

const loadMovements = async ({ append = false } = {}) => {
  if (!props.combo) return
  try {
    const page = await stockStore.fetchMovements({
      limit: KARDEX_PAGE_SIZE,
      append,
      idReference: props.combo.id_reference,
      idColor: props.combo.id_color,
      idSize: props.combo.id_size,
      idWarehouse: props.combo.id_warehouse ?? null
    })
    lastPageSize.value = page.length
  } catch {
    // El error de red ya se notifica al usuario desde la vista que abre el
    // drawer; aquí el kardex queda con lo que haya cargado.
  }
}

// Abre el drawer → recarga completa; `reloadToken` cambia con el drawer
// abierto → recarga tras registrar un movimiento del mismo combo.
watch(
  () => [props.isVisible, props.reloadToken],
  ([visible], [prevVisible, prevToken]) => {
    if (visible && (!prevVisible || prevToken !== props.reloadToken)) {
      lastPageSize.value = 0
      loadMovements()
    }
  }
)

const formatMovementDate = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return isNaN(date.getTime()) ? String(value) : date.toLocaleString('es-CO')
}
</script>

<template>
  <div v-if="isVisible" class="kardex-overlay" @click="emit('close')">
    <aside class="kardex-drawer" @click.stop>
      <header class="drawer-header">
        <div class="drawer-titles">
          <h3 class="drawer-title">Kardex del combo</h3>
          <p class="drawer-combo">{{ comboTitle }}</p>
          <p class="drawer-warehouse">Bodega: {{ warehouseLabel }}</p>
        </div>
        <button class="btn btn-sm btn-secondary" title="Cerrar" @click="emit('close')">✕</button>
      </header>

      <div class="drawer-actions">
        <button class="btn btn-sm btn-primary" @click="emit('register', combo)">
          Registrar movimiento
        </button>
      </div>

      <p v-if="loading && movements.length === 0" class="drawer-hint">Cargando el kardex...</p>

      <div v-else class="drawer-body">
        <p v-if="movements.length === 0" class="drawer-hint">
          Sin movimientos para este combo. Use "Registrar movimiento" para crear el primero.
        </p>
        <ul v-else class="movement-list">
          <li v-for="movement in movements" :key="movement.id_stock_movement" class="movement-item">
            <div class="movement-top">
              <span class="movement-badge" :class="movementTypeClass(movement.movement_type)">
                {{ movement.movement_type }}
              </span>
              <span class="movement-qty" :class="movementTypeClass(movement.movement_type)">
                {{ signedQuantity(movement.movement_type, movement.quantity) }}
              </span>
              <span class="movement-date">{{ formatMovementDate(movement.movement_date) }}</span>
            </div>
            <div class="movement-detail">
              <span class="movement-concept">{{ movement.concept || 'Sin concepto' }}</span>
              <span v-if="movement.source_file" class="movement-file">
                Archivo: {{ movement.source_file }}
              </span>
              <span class="movement-user">Usuario #{{ movement.id_user }}</span>
            </div>
          </li>
        </ul>
        <div v-if="hasMore" class="drawer-more">
          <button
            class="btn btn-sm btn-secondary"
            :disabled="loading"
            @click="loadMovements({ append: true })"
          >
            {{ loading ? 'Cargando...' : 'Cargar más' }}
          </button>
        </div>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.kardex-overlay {
  position: fixed;
  inset: 0;
  background-color: var(--background-transparency, rgba(0, 0, 0, 0.5));
  z-index: 1100;
}

.kardex-drawer {
  position: fixed;
  top: 0;
  right: 0;
  height: 100%;
  width: min(460px, 100vw);
  box-sizing: border-box;
  background-color: var(--color-surface-card, #ffffff);
  color: var(--color-text-primary, #070707);
  box-shadow: -4px 0 16px var(--shadow, rgba(0, 0, 0, 0.2));
  display: flex;
  flex-direction: column;
  animation: drawer-slide 0.25s ease-out;
  overflow: hidden;
}

@keyframes drawer-slide {
  from {
    transform: translateX(100%);
  }
  to {
    transform: translateX(0);
  }
}

.drawer-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 20px 12px 20px;
  border-bottom: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
}

.drawer-titles {
  min-width: 0;
}

.drawer-title {
  margin: 0 0 6px 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--color-text-primary, #070707);
  text-align: left;
}

.drawer-combo {
  margin: 0 0 4px 0;
  font-size: 14px;
  font-weight: 500;
  color: var(--color-text-primary, #070707);
  text-align: left;
  overflow-wrap: anywhere;
}

.drawer-warehouse {
  margin: 0;
  font-size: 13px;
  color: var(--color-text-secondary, #616161);
  text-align: left;
}

.drawer-actions {
  padding: 12px 20px;
  border-bottom: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
}

.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px 20px 20px 20px;
}

.drawer-hint {
  margin: 8px 0;
  font-size: 13px;
  color: var(--color-text-secondary, #616161);
  text-align: left;
}

.movement-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.movement-item {
  padding: 10px 12px;
  border: 1px solid var(--color-border, rgba(97, 97, 97, 0.15));
  border-radius: 8px;
  margin-bottom: 10px;
  background: var(--color-surface, #f9f9f9);
}

.movement-top {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.movement-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 10px;
  border-radius: 12px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.4px;
}

.movement-badge.positive {
  background: rgba(73, 154, 103, 0.15);
  color: var(--color-success, #499a67);
}

.movement-badge.negative {
  background: rgba(194, 26, 26, 0.12);
  color: var(--color-danger, #c21a1a);
}

.movement-badge.neutral {
  background: rgba(230, 126, 34, 0.15);
  color: #b96a1b;
}

.movement-qty {
  font-size: 15px;
  font-weight: 700;
}

.movement-qty.positive {
  color: var(--color-success, #499a67);
}

.movement-qty.negative {
  color: var(--color-danger, #c21a1a);
}

.movement-qty.neutral {
  color: #b96a1b;
}

.movement-date {
  margin-left: auto;
  font-size: 12px;
  color: var(--color-text-secondary, #616161);
}

.movement-detail {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 6px;
}

.movement-concept {
  font-size: 13px;
  color: var(--color-text-primary, #070707);
  text-align: left;
  overflow-wrap: anywhere;
}

.movement-file {
  font-size: 12px;
  color: var(--color-text-secondary, #616161);
  text-align: left;
}

.movement-user {
  font-size: 12px;
  color: var(--color-text-tertiary, rgba(97, 97, 97, 0.6));
  text-align: left;
}

.drawer-more {
  display: flex;
  justify-content: center;
  padding-top: 8px;
}
</style>
