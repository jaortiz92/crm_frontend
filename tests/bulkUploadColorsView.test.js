/**
 * Tests de la vista de carga masiva de colores por plantilla
 * (spec: crm_frontend/spec/frontend.06_Spec_frontend_colors_bulk_upload.md
 * §9 — FE-COLORS-BULK).
 *
 *  - "Cargar" deshabilitado sin archivo (SIN selector de temporada) y
 *    habilitado al seleccionar uno.
 *  - El POST arma FormData { file } contra /color/upload (multipart).
 *  - 200 con errores → generalWarning de rollback; sin errores → generalSucces.
 *  - Caja de error PERSISTENTE: detail string (400) completo y sin truncar,
 *    detail array (422 de FastAPI) como líneas "loc: msg", y mensaje
 *    explícito cuando no hubo respuesta del servidor (conexión cortada /
 *    hot-reload). Se limpia en el siguiente intento.
 *  - Store (spec §6.1): downloadColorTemplate llama GET /color/template con
 *    responseType 'blob' y devuelve el response completo; uploadColors hace
 *    POST multipart y devuelve response.data.
 *
 * Estilo de la carpeta tests/: mock del plugin axios (todas las llamadas del
 * view/store pasan por él) + mock de alertService (cero Swal) + Pinia real.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/plugins/axios.js', () => ({
  default: {
    get: vi.fn(async () => ({ data: 'template-bytes' })),
    post: vi.fn(async () => ({
      data: {
        message: 'Carga masiva de colores completada',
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

import BulkUploadColorsView from '@/views/bulk/formats/BulkUploadColorsView.vue'
import { useColorStore } from '@/stores/colorStore'
import axiosInstance from '@/plugins/axios.js'
import { alertService } from '@/services/alertService.js'

const mountView = async () => {
  const wrapper = mount(BulkUploadColorsView, { global: { plugins: [createPinia()] } })
  await flushPromises()
  return wrapper
}

const setFakeFile = async (wrapper) => {
  const input = wrapper.find('input[type="file"]')
  const fakeFile = new File(['fake-content'], 'colores.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  })
  Object.defineProperty(input.element, 'files', { value: [fakeFile], configurable: true })
  await input.trigger('change')
}

describe('BulkUploadColorsView — validación del diálogo de carga', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('"Cargar" deshabilitado sin archivo; al seleccionar archivo se habilita', async () => {
    const wrapper = await mountView()

    let uploadBtn = wrapper.find('.upload-btn')
    expect(uploadBtn.attributes('disabled')).toBeDefined()

    await setFakeFile(wrapper)
    uploadBtn = wrapper.find('.upload-btn')
    expect(uploadBtn.attributes('disabled')).toBeUndefined()
  })

  it('con archivo habilita "Cargar" y arma FormData con solo file contra /color/upload', async () => {
    const wrapper = await mountView()

    await setFakeFile(wrapper)

    const uploadBtn = wrapper.find('.upload-btn')
    expect(uploadBtn.attributes('disabled')).toBeUndefined()

    await uploadBtn.trigger('click')
    await flushPromises()

    expect(axiosInstance.post).toHaveBeenCalledTimes(1)
    const [url, body] = axiosInstance.post.mock.calls[0]
    expect(url).toBe('/color/upload')
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('file').name).toBe('colores.xlsx')

    // El BulkUploadResult queda visible en la caja de resultados.
    expect(wrapper.text()).toContain('Carga masiva de colores completada')
    expect(wrapper.text()).toContain('Insertadas')
    expect(wrapper.text()).toContain('Actualizadas')
  })

  it('200 con errores → generalWarning de rollback y la caja lista las filas', async () => {
    axiosInstance.post.mockResolvedValueOnce({
      data: {
        message: 'Carga masiva de colores con errores',
        total_filas: 3,
        insertadas: 0,
        actualizadas: 0,
        errores: ['Fila 3: Código duplicado dentro del archivo.']
      }
    })

    const wrapper = await mountView()
    await setFakeFile(wrapper)
    await wrapper.find('.upload-btn').trigger('click')
    await flushPromises()

    expect(alertService.generalWarning).toHaveBeenCalledWith(
      'Carga con errores',
      'Hubo errores y TODAS las filas fueron revertidas. Revise el detalle.'
    )
    expect(alertService.generalSucces).not.toHaveBeenCalled()

    const errorsList = wrapper.find('.errors-list')
    expect(errorsList.exists()).toBe(true)
    expect(errorsList.text()).toContain('Fila 3')
  })

  it('200 sin errores → generalSucces y el archivo se limpia (botón vuelve a deshabilitarse)', async () => {
    const wrapper = await mountView()
    await setFakeFile(wrapper)
    expect(wrapper.find('.upload-btn').attributes('disabled')).toBeUndefined()

    await wrapper.find('.upload-btn').trigger('click')
    await flushPromises()

    expect(alertService.generalSucces).toHaveBeenCalledWith('Carga masiva de colores completada.')
    expect(alertService.generalWarning).not.toHaveBeenCalled()
    expect(wrapper.find('.upload-btn').attributes('disabled')).toBeDefined()
  })
})

describe('BulkUploadColorsView — caja de error persistente', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const mountAndStartUpload = async () => {
    const wrapper = await mountView()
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
          detail: 'Encabezados inválidos. Se esperaba [Código, Nombre]'
        }
      }
    })

    const wrapper = await mountAndStartUpload()

    const errorBox = wrapper.find('.upload-error-box')
    expect(errorBox.exists()).toBe(true)
    expect(errorBox.text()).toContain('La carga no se completó')
    expect(errorBox.text()).toContain('Error 400')
    // Sin truncar: el final largo del mensaje del backend queda visible.
    expect(errorBox.text()).toContain('Encabezados inválidos')
    expect(errorBox.text()).toContain('Nombre]')
  })

  it('formatea el detail array de FastAPI 422 como líneas "loc: msg"', async () => {
    axiosInstance.post.mockRejectedValueOnce({
      response: {
        status: 422,
        data: {
          detail: [
            {
              loc: ['body', 'file'],
              msg: 'field required',
              type: 'value_error.missing'
            }
          ]
        }
      }
    })

    const wrapper = await mountAndStartUpload()

    const errorBox = wrapper.find('.upload-error-box')
    expect(errorBox.exists()).toBe(true)
    expect(errorBox.text()).toContain('Error 422')
    expect(errorBox.text()).toContain('- body > file: field required')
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

  it('limpia la caja al iniciar el siguiente intento (que puede salir bien)', async () => {
    axiosInstance.post.mockRejectedValueOnce(new Error('Network Error'))

    const wrapper = await mountAndStartUpload()
    expect(wrapper.find('.upload-error-box').exists()).toBe(true)

    // Segundo intento: consume la implementación por defecto (éxito).
    await wrapper.find('.upload-btn').trigger('click')
    await flushPromises()

    expect(wrapper.find('.upload-error-box').exists()).toBe(false)
    expect(wrapper.text()).toContain('Carga masiva de colores completada')
  })
})

describe('colorStore — acciones de carga masiva (spec §6.1)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
  })

  it('downloadColorTemplate llama GET /color/template con responseType blob y devuelve el response', async () => {
    const store = useColorStore()

    const response = await store.downloadColorTemplate()

    expect(axiosInstance.get).toHaveBeenCalledWith('/color/template', { responseType: 'blob' })
    expect(response).toEqual({ data: 'template-bytes' })
  })

  it('uploadColors hace POST multipart a /color/upload y devuelve response.data', async () => {
    const store = useColorStore()

    const formData = new FormData()
    formData.append('file', new File(['fake-content'], 'colores.xlsx'))

    const result = await store.uploadColors(formData)

    expect(axiosInstance.post).toHaveBeenCalledWith('/color/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    expect(result).toEqual({
      message: 'Carga masiva de colores completada',
      total_filas: 2,
      insertadas: 2,
      actualizadas: 0,
      errores: []
    })
  })
})
