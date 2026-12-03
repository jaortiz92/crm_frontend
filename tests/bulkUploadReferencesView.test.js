/**
 * Tests del diálogo de carga masiva de referencias
 * (spec: crm_frontend/docs/specs/referencias-colores-tallas-precios-frontend.md §6.7/§8).
 *
 *  - "Cargar" (y el resto del flujo) NO se habilita sin temporada seleccionada.
 *  - El POST arma FormData { file, id_collection } contra /reference/upload.
 *  - Caja de error PERSISTENTE (fix carga silenciosa): detail string del backend
 *    (400) completo y sin truncar, detail array (422 de FastAPI) como líneas
 *    "loc: msg", y mensaje explícito cuando no hubo respuesta del servidor
 *    (conexión cortada / hot-reload). Se limpia en el siguiente intento.
 *
 * Estilo de la carpeta tests/: mock del plugin axios (todas las llamadas del
 * view/store pasan por él) + mock de alertService (cero Swal) + Pinia real.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia } from 'pinia'

vi.mock('@/plugins/axios.js', () => ({
  default: {
    get: vi.fn(async () => ({
      data: [{ id_collection: 3, short_collection_name: 'KI27', year: 2027 }]
    })),
    post: vi.fn(async () => ({
      data: {
        message: 'Carga exitosa: 2 referencias.',
        total_filas: 2,
        insertadas: 2,
        actualizadas: 0,
        errores: []
      }
    }))
  }
}))

vi.mock('@/services/alertService.js', () => ({
  alertService: {
    generalError: vi.fn(),
    generalSucces: vi.fn(),
    generalWarning: vi.fn(),
    generalInformation: vi.fn(),
    generalQuestion: vi.fn(async () => ({ isConfirmed: true })),
    createElement: vi.fn(async () => ({ isConfirmed: true })),
    deleteElement: vi.fn(async () => ({ isConfirmed: true }))
  }
}))

import BulkUploadReferencesView from '@/views/bulk/formats/BulkUploadReferencesView.vue'
import axiosInstance from '@/plugins/axios.js'

const mountView = async () => {
  const wrapper = mount(BulkUploadReferencesView, { global: { plugins: [createPinia()] } })
  await flushPromises()
  return wrapper
}

const setFakeFile = async (wrapper) => {
  const input = wrapper.find('input[type="file"]')
  const fakeFile = new File(['fake-content'], 'references.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  })
  Object.defineProperty(input.element, 'files', { value: [fakeFile], configurable: true })
  await input.trigger('change')
}

describe('BulkUploadReferencesView — validación del diálogo de carga', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('no habilita "Cargar" sin temporada seleccionada (ni siquiera con archivo)', async () => {
    const wrapper = await mountView()

    await setFakeFile(wrapper)
    let uploadBtn = wrapper.find('.upload-btn')
    expect(uploadBtn.attributes('disabled')).toBeDefined()

    // Tampoco se habilita con temporada pero sin archivo.
    await wrapper.find('.season-select').setValue('3')
    uploadBtn = wrapper.find('.upload-btn')
    expect(uploadBtn.attributes('disabled')).toBeDefined()
  })

  it('con temporada + archivo habilita "Cargar" y arma FormData con id_collection', async () => {
    const wrapper = await mountView()

    await wrapper.find('.season-select').setValue('3')
    await setFakeFile(wrapper)

    const uploadBtn = wrapper.find('.upload-btn')
    expect(uploadBtn.attributes('disabled')).toBeUndefined()

    await uploadBtn.trigger('click')
    await flushPromises()

    expect(axiosInstance.post).toHaveBeenCalledTimes(1)
    const [url, body] = axiosInstance.post.mock.calls[0]
    expect(url).toBe('/reference/upload')
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('id_collection')).toBe('3')
    expect(body.get('file').name).toBe('references.xlsx')

    // El resultado del BulkUploadResult queda visible.
    expect(wrapper.text()).toContain('Carga exitosa: 2 referencias.')
    expect(wrapper.text()).toContain('2')
  })
})

describe('BulkUploadReferencesView — caja de error persistente (fix carga silenciosa)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const mountAndStartUpload = async () => {
    const wrapper = await mountView()
    await wrapper.find('.season-select').setValue('3')
    await setFakeFile(wrapper)
    await wrapper.find('.upload-btn').trigger('click')
    await flushPromises()
    return wrapper
  }

  it('muestra el detail del backend (400, string) completo y con código HTTP', async () => {
    axiosInstance.post.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          detail:
            'Encabezados inválidos. Se esperaba [Referencia, Marca, Descripción, Género, Colores, Tallas, PRECIO_VENTA, Moneda PRECIO_VENTA, COSTO_PROVEEDOR, Moneda COSTO_PROVEEDOR]'
        }
      }
    })

    const wrapper = await mountAndStartUpload()

    const errorBox = wrapper.find('.upload-error-box')
    expect(errorBox.exists()).toBe(true)
    expect(errorBox.text()).toContain('La carga no se completó')
    expect(errorBox.text()).toContain('Error 400')
    // Sin truncar: el final largo del mensaje del backend queda visible.
    expect(errorBox.text()).toContain('Moneda COSTO_PROVEEDOR]')
  })

  it('muestra el mensaje de "sin respuesta" cuando el POST no completa (hot-reload/red)', async () => {
    axiosInstance.post.mockRejectedValueOnce(new Error('Network Error'))

    const wrapper = await mountAndStartUpload()

    const errorBox = wrapper.find('.upload-error-box')
    expect(errorBox.exists()).toBe(true)
    expect(errorBox.text()).toContain('No hubo respuesta del servidor')
    expect(errorBox.text()).toContain('hot-reload')
    expect(errorBox.text()).toContain('Verifica que el backend esté corriendo')
  })

  it('formatea el detail array de FastAPI 422 como líneas "loc: msg"', async () => {
    axiosInstance.post.mockRejectedValueOnce({
      response: {
        status: 422,
        data: {
          detail: [
            {
              loc: ['body', 'id_collection'],
              msg: 'value is not a valid integer',
              type: 'type_error.integer'
            }
          ]
        }
      }
    })

    const wrapper = await mountAndStartUpload()

    const errorBox = wrapper.find('.upload-error-box')
    expect(errorBox.exists()).toBe(true)
    expect(errorBox.text()).toContain('Error 422')
    expect(errorBox.text()).toContain('- body > id_collection: value is not a valid integer')
  })

  it('limpia la caja al iniciar el siguiente intento (que puede salir bien)', async () => {
    axiosInstance.post.mockRejectedValueOnce(new Error('Network Error'))

    const wrapper = await mountAndStartUpload()
    expect(wrapper.find('.upload-error-box').exists()).toBe(true)

    // Segundo intento: consume la implementación por defecto (éxito).
    await wrapper.find('.upload-btn').trigger('click')
    await flushPromises()

    expect(wrapper.find('.upload-error-box').exists()).toBe(false)
    expect(wrapper.text()).toContain('Carga exitosa: 2 referencias.')
  })
})
