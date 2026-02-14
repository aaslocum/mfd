import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/api'

export const useStrategicStore = defineStore('strategic', () => {
  const overview = ref(null)
  const loading = ref(false)

  async function fetchOverview() {
    loading.value = true
    try {
      const { data } = await api.get('/strategic/overview')
      overview.value = data
    } finally {
      loading.value = false
    }
  }

  return { overview, loading, fetchOverview }
})
