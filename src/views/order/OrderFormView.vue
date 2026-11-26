<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useOrderStore } from '@/stores/orderStore'

import { basicModels } from '@/plugins/basicModels'
import { alertService } from '@/services/alertService'

import OrderFrom from '@/components/order/OrderForm.vue'

import { userService } from '@/services/userService'
import { orderService } from '@/services/orderService'
import { paymentMethodService } from '@/services/paymentMethodService'
import { customerService } from '@/services/customerService'

const options = ref({
  users: [],
  paymentMethods: [],
  customers: []
})
const order = ref({})
const isEdit = ref(false)
const router = useRouter()
const orderStore = useOrderStore()
const isLoading = ref(false)

if (orderStore.isThereOrder()) {
  order.value = orderStore.getOrder()
  isEdit.value = true
} else {
  order.value = { ...basicModels.order }
}

onMounted(async () => {
  options.value.users = (await userService.getUsers(0, 1000)).data
  options.value.paymentMethods = (await paymentMethodService.getPaymentMethodService()).data
  options.value.customers = (await customerService.getCustomers(0, 1000)).data
})

const saveFile = async (id_order, file, type_format) => {
  const formData = new FormData()
  formData.append('details', file)
  return await orderService.createOrderDetails(id_order, formData, type_format)
}

const save = async (order, file) => {
  if (!order.completed) {
    order.execution_date = null
  }

  let id
  let flag = 0

  if (!isEdit.value) {
    const responseUser = await alertService.createElement('Orden')
    if (responseUser.isConfirmed) {
      isLoading.value = true
      try {
        const response = await orderService.createOrder(order)
        id = response.data.id_order
        alertService.generalSucces(`La Orden fue creadá exitosamente con el ID ${id}`)
        flag = 1
      } catch {
        alertService.generalError(`La Orden no pudo ser creada.`)
      }
    }
  } else {
    const responseUser = await alertService.updateElement(order.id_order, 'Orden')
    if (responseUser.isConfirmed) {
      isLoading.value = true
      try {
        await orderService.updateOrder(order.id_order, order)
        id = order.id_order
        alertService.generalSucces(
          `La Orden con ID ${order.id_order}, fue actualizada exitosamente`
        )
        flag = 1
      } catch {
        alertService.generalError(`La Orden con ID ${order.id_order}, no pudo ser actualizada`)
      }
    }
  }

  if (file) {
    try {
      await saveFile(id, file, order.type_format)
      alertService.generalSucces(
        `Los Detalles para la orden con ID ${id}, fueron cargados exitosamente`
      )
    } catch (error) {
      const detail = error?.response?.data?.detail
      alertService.generalError(
        detail || `Los Detalles para la orden con ID ${id}, no pudieron ser cargados`
      )
    }
  }

  if (flag === 1) {
    router.push(`order/${id}`)
  }

  isLoading.value = false
}
</script>

<template>
  <div v-if="isLoading" class="global-loading-overlay">
    <p>Procesando, por favor espere...</p>
    <div class="spinner"></div>
  </div>
  <div class="form-page">
    <div class="section-header">
      <div class="section-accent"></div>
      <h2 class="section-title">
        {{ isEdit ? `Actualizar Orden: ID ${order.id_order}` : 'Crear Orden' }}
      </h2>
    </div>
    <OrderFrom :initialOrder="order" :options="options" :isEdit="isEdit" @save="save"></OrderFrom>
  </div>
</template>

<style scoped>
.form-page {
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 24px;
}

@media (max-width: 768px) {
  .form-page {
    padding: 20px;
  }
}
</style>
