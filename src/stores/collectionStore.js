import { defineStore } from 'pinia'
import { collectionService } from '@/services/collectionService'

/**
 * Store de colecciones (spec: frontend.04_Spec_frontend_collections_admin.md).
 * Contrato CollectionFull: { id_collection, id_line, collection_name,
 * short_collection_name, year, quarter, line: { line_name } }.
 */
export const useCollectionStore = defineStore('collectionStore', {
  state: () => ({
    collections: [],
    lines: [],
    loading: false
  }),
  actions: {
    async fetchCollections() {
      this.loading = true
      try {
        const response = await collectionService.getCollectionsFull()
        this.collections = response.data
        return this.collections
      } finally {
        this.loading = false
      }
    },
    async fetchLines() {
      const response = await collectionService.getLines()
      this.lines = response.data
      return this.lines
    },
    async createCollection(payload) {
      const response = await collectionService.createCollection(payload)
      await this.fetchCollections()
      return response.data
    },
    async updateCollection(idCollection, payload) {
      const response = await collectionService.updateCollection(idCollection, payload)
      await this.fetchCollections()
      return response.data
    },
    async deleteCollection(idCollection) {
      const response = await collectionService.deleteCollection(idCollection)
      await this.fetchCollections()
      return response.data
    }
  }
})
