import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/api.js'

export const useEconomicsStore = defineStore('economics', () => {
  const data = ref(null)
  const loading = ref(false)

  async function fetchSummary() {
    loading.value = true
    try {
      const response = await api.get('/economics/summary')
      data.value = response.data
    } catch (err) {
      console.error('Economics fetch error:', err)
    } finally {
      loading.value = false
    }
  }

  return { data, loading, fetchSummary }
})
