<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { alertService } from '@/services/alertService'

import { orderService } from '@/services/orderService'
import { invoiceService } from '@/services/invoiceService'
import { advanceService } from '@/services/advanceService'

import OrderDetailTable from '@/components/order/table/OrderDetailTable.vue'
import OrderInfo from '@/components/order/OrderInfo.vue'
import InvoiceTable from '@/components/invoice/table/InvoiceTable.vue'
import AdvanceTable from '@/components/advance/AdvanceTable.vue'
import { useUserStore } from '@/stores/userStore.js'
import { useOrderStore } from '@/stores/orderStore'
import { useInvoiceStore } from '@/stores/invoiceStore'
import { useStockStore } from '@/stores/stockStore'
import OrderDetailByBrandTable from '@/components/order/table/OrderDetailByBrandTable.vue'
import OrderDetailByDescriptionTable from '@/components/order/table/OrderDetailByDescriptionTable.vue'
import OrderDetailBySizeTable from '@/components/order/table/OrderDetailBySizeTable.vue'
import { reservationStatusClass } from '@/utils/stockFormatting'

const route = useRoute()
const orderDetails = ref([])
const orderDetailsByBrand = ref([])
const orderDetailsByDescription = ref([])
const orderDetailsBySize = ref([])
const order = ref(null)
const invoices = ref([])
const advances = ref([])
const userStore = useUserStore()
const orderStore = useOrderStore()
const invoiceStore = useInvoiceStore()
const stockStore = useStockStore()
const reservationsError = ref(false)
const router = useRouter()

/**
 * Sección aditiva "Reservas de stock" (spec frontend §6 · funcional RF-05):
 * GET /stock/reservations?id_order= con badges de estado (PENDIENTE azul,
 * PARCIAL ámbar, CONFIRMADA verde, LIBERADA gris) y liberación manual con
 * confirmación. `order.stock.advertencias` es el campo aditivo del backend.
 */
const reservations = computed(() => stockStore.reservations)
const reservationsLoading = computed(() => stockStore.loadingReservations)
const orderStockWarnings = computed(() => order.value?.stock?.advertencias || [])
const isActiveReservation = (status) => status === 'PENDIENTE' || status === 'PARCIAL'

const loadReservations = async () => {
  try {
    await stockStore.fetchReservations({ id_order: route.params.id })
    reservationsError.value = false
  } catch {
    // Durante la integración del backend el endpoint puede no existir aún:
    // nota inline silenciosa (sin toast) para no ruidar la vista del pedido.
    reservationsError.value = true
  }
}

const releaseReservation = async (reservation) => {
  const confirmation = await alertService.generalQuestion(
    '¿Liberar la reserva?',
    `Se liberará la reserva <strong>#${reservation.id_stock_reservation}</strong> con ${reservation.quantity_pending} pendiente(s) del combo ${reservation.reference} · ${reservation.color_code} · ${reservation.size_name}. El stock volverá a estar disponible.`
  )
  if (confirmation.isConfirmed !== true) return
  try {
    await stockStore.releaseReservation(reservation.id_stock_reservation)
    alertService.generalSucces('Reserva liberada correctamente')
    await loadReservations()
  } catch (error) {
    alertService.generalError(error.response?.data?.detail || 'La reserva no pudo liberarse')
  }
}

onMounted(async () => {
  const idOrder = route.params.id
  order.value = (await orderService.getOrderWithDetails(idOrder)).data
  if (order.value) {
    orderDetails.value = order.value.order_details
    delete order.value.order_details
    orderDetailsByBrand.value = (await orderService.getOrderDetailsByBrandAndIdOrder(idOrder)).data
    orderDetailsByDescription.value = (
      await orderService.getOrderDetailsByDescriptionAndIdOrder(idOrder)
    ).data
    orderDetailsBySize.value = (await orderService.getOrderDetailsBySizeAndIdOrder(idOrder)).data
  }
  invoices.value = (await invoiceService.getInvoiceByOrder(idOrder)).data
  advances.value = (await advanceService.getAdvanceByIdOrder(idOrder)).data
  loadReservations()
})

const edit = async () => {
  const responseUser = await alertService.editElement(order.value.id_order, 'Orden')
  if (responseUser.isConfirmed) {
    orderStore.setOrder(order.value)
    router.push('/orderForm')
  }
}

const createAdvance = async () => {
  const responseUser = await alertService.createElement('Anticipo')
  if (responseUser.isConfirmed) {
    orderStore.setOrder(order.value)
    router.push(`/advanceForm/${orderDetails.value.id_order}`)
  }
}

const createInvoice = async () => {
  const responseUser = await alertService.createElement('Factura')
  if (responseUser.isConfirmed) {
    invoiceStore.clearInvoice()
    orderStore.setOrder(order.value)
    router.push('/invoiceForm')
  }
}
</script>

<template>
  <div v-if="order" class="order-page">
    <div class="order-card-wrapper">
      <OrderInfo :order="order"></OrderInfo>
    </div>

    <div class="actions-bar">
      <button
        v-if="userStore.hasPermission('medium') || userStore.hasRole('Asesor Comercial')"
        class="btn btn-primary"
        @click="createAdvance"
      >
        Crear Anticipo
      </button>
      <button
        v-if="userStore.hasPermission('mediumHigh') || userStore.hasRole('Asesor Comercial')"
        class="btn btn-primary"
        @click="createInvoice"
      >
        Crear Factura
      </button>
      <button
        v-if="userStore.hasPermission('mediumHigh') || userStore.hasRole('Asesor Comercial')"
        class="btn btn-primary"
        @click="edit"
      >
        Editar Orden
      </button>
    </div>

    <div class="detail-section">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Anticipos</h2>
      </div>
      <div class="table-wrapper">
        <AdvanceTable :advances="advances"></AdvanceTable>
      </div>
    </div>

    <div class="detail-section">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Facturas</h2>
      </div>
      <div class="table-wrapper">
        <InvoiceTable :invoices="invoices"></InvoiceTable>
      </div>
    </div>

    <div class="detail-section">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Reservas de Stock</h2>
      </div>

      <div v-if="orderStockWarnings.length > 0" class="stock-warnings">
        <h4>Advertencias de stock del pedido</h4>
        <ul>
          <li v-for="(warning, index) in orderStockWarnings" :key="index">{{ warning }}</li>
        </ul>
      </div>

      <p v-if="reservationsError" class="section-hint">
        Las reservas de stock no se pudieron cargar.
      </p>
      <p v-else-if="reservationsLoading" class="section-hint">Cargando reservas...</p>

      <div v-else-if="reservations.length > 0" class="table-wrapper">
        <table class="reservations-table">
          <thead>
            <tr>
              <th>Referencia</th>
              <th>Color</th>
              <th>Talla</th>
              <th>Bodega</th>
              <th>Cantidad</th>
              <th>Pendiente</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="reservation in reservations" :key="reservation.id_stock_reservation">
              <td>{{ reservation.reference }}</td>
              <td>{{ reservation.color_code }} · {{ reservation.color_name }}</td>
              <td>{{ reservation.size_name }}</td>
              <td>{{ reservation.warehouse_name }}</td>
              <td>{{ reservation.quantity }}</td>
              <td>{{ reservation.quantity_pending }}</td>
              <td>
                <span class="reservation-badge" :class="reservationStatusClass(reservation.status)">
                  {{ reservation.status }}
                </span>
              </td>
              <td>
                <button
                  v-if="isActiveReservation(reservation.status)"
                  class="btn btn-sm btn-danger"
                  @click="releaseReservation(reservation)"
                >
                  Liberar
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="section-hint">Sin reservas de stock para este pedido.</p>
    </div>

    <div class="detail-section">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Resumen Detalle Orden</h2>
      </div>
      <div class="table-wrapper">
        <OrderDetailByBrandTable
          :orderDetailsByBrand="orderDetailsByBrand"
        ></OrderDetailByBrandTable>
      </div>
      <div class="small-tables-row">
        <div class="table-wrapper">
          <OrderDetailBySizeTable :orderDetailsBySize="orderDetailsBySize"></OrderDetailBySizeTable>
        </div>
        <div class="table-wrapper">
          <OrderDetailByDescriptionTable
            :orderDetailsByDescription="orderDetailsByDescription"
          ></OrderDetailByDescriptionTable>
        </div>
      </div>
    </div>

    <div class="detail-section">
      <div class="section-header">
        <div class="section-accent"></div>
        <h2 class="section-title">Detalle Orden</h2>
      </div>
      <div class="table-wrapper">
        <OrderDetailTable :orderDetails="orderDetails"></OrderDetailTable>
      </div>
    </div>
  </div>

  <div v-else class="loading">
    <p>Cargando detalles...</p>
  </div>
</template>

<style scoped>
.order-page {
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
  padding: 24px;
}

.order-card-wrapper {
  width: 100%;
  margin-bottom: 24px;
}

.detail-section {
  margin-bottom: 32px;
}

.table-wrapper {
  overflow-x: auto;
  width: 100%;
  margin-bottom: 12px;
}

.small-tables-row {
  display: flex;
  gap: 24px;
}

.small-tables-row .table-wrapper {
  flex: 1;
  min-width: 0;
}

.actions-bar {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 0;
}

.loading {
  padding: 24px;
  text-align: center;
  color: var(--color-text-secondary, #616161);
}

/* Sección aditiva "Reservas de stock" (módulo stock-prendas-inventario). */
.section-hint {
  color: var(--color-text-secondary, #616161);
  font-size: 14px;
}

.reservations-table {
  width: 100%;
}

.reservation-badge {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 12px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.4px;
  white-space: nowrap;
}

/* PENDIENTE azul, PARCIAL ámbar, CONFIRMADA verde, LIBERADA gris. */
.reservation-badge.pending {
  background: rgba(20, 161, 217, 0.15);
  color: #0d6ba6;
}

.reservation-badge.partial {
  background: rgba(230, 126, 34, 0.15);
  color: #b96a1b;
}

.reservation-badge.confirmed {
  background: rgba(73, 154, 103, 0.15);
  color: var(--color-success, #499a67);
}

.reservation-badge.released {
  background: rgba(97, 97, 97, 0.15);
  color: var(--color-text-secondary, #616161);
}

/* Advertencias stock.* del pedido (campo aditivo del backend, RF-05). */
.stock-warnings {
  background: rgba(230, 126, 34, 0.1);
  border: 1px solid rgba(230, 126, 34, 0.4);
  border-radius: 6px;
  padding: 10px 14px;
  margin-bottom: 12px;
  text-align: left;
}

.stock-warnings h4 {
  margin: 0 0 6px 0;
  text-align: left;
  color: #b96a1b;
  font-size: 14px;
}

.stock-warnings ul {
  list-style: none;
  margin: 0;
  padding: 0;
}

.stock-warnings li {
  font-size: 13px;
  color: #b96a1b;
  padding: 2px 0;
}

@media (max-width: 1024px) {
  .small-tables-row {
    flex-direction: column;
    gap: 16px;
  }
}

@media (max-width: 768px) {
  .order-page {
    padding: 20px;
  }
}
</style>
