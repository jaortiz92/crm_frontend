import axiosInstance from '@/plugins/axios'

export const collectionService = {
  getCollections: function () {
    return axiosInstance.get(`/collection/?skip=0&limit=100`)
  },
  getCollectionSummary: function () {
    return axiosInstance.get(`/query/collection_summary`)
  },
  // FE-COLLECTIONS-ADMIN: listado con linea (line.line_name) + CRUD completo.
  getCollectionsFull: function () {
    return axiosInstance.get(`/collection/full/?skip=0&limit=500`)
  },
  getLines: function () {
    return axiosInstance.get('/line/?skip=0&limit=500')
  },
  createCollection: function (payload) {
    return axiosInstance.post('/collection/', payload)
  },
  updateCollection: function (idCollection, payload) {
    return axiosInstance.put(`/collection/${idCollection}`, payload)
  },
  deleteCollection: function (idCollection) {
    return axiosInstance.delete(`/collection/${idCollection}`)
  }
}
