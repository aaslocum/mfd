import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/api.js'

export const useFeedbackStore = defineStore('feedback', () => {
  // --- Impact scoring state (existing) ---
  const impactData = ref(null)
  const impactConfig = ref({ revenue: 40, churn: 30, volume: 30 })
  const impactLoading = ref(false)

  async function fetchImpact(params = {}) {
    impactLoading.value = true
    try {
      const response = await api.get('/feedback/impact', { params })
      impactData.value = response.data.categories
      if (response.data.config) {
        impactConfig.value = response.data.config
      }
    } catch (err) {
      console.error('Impact fetch error:', err)
      impactData.value = []
    } finally {
      impactLoading.value = false
    }
  }

  async function fetchConfig() {
    try {
      const { data } = await api.get('/feedback/impact/config')
      impactConfig.value = data
    } catch (err) {
      console.error('Config fetch error:', err)
    }
  }

  async function updateConfig(config) {
    try {
      const { data } = await api.put('/feedback/impact/config', config)
      impactConfig.value = data
    } catch (err) {
      console.error('Config update error:', err)
    }
  }

  // --- Triage state ---
  const triageColumns = ref({})
  const triageTotal = ref(0)
  const triageLoading = ref(false)

  async function fetchTriage() {
    triageLoading.value = true
    try {
      const { data } = await api.get('/feedback/triage')
      triageColumns.value = data.columns
      triageTotal.value = data.total
    } catch (err) {
      console.error('Triage fetch error:', err)
      triageColumns.value = {}
    } finally {
      triageLoading.value = false
    }
  }

  // --- Insight state ---
  const insightColumns = ref({})
  const insightTotal = ref(0)
  const insightLoading = ref(false)

  async function fetchInsights() {
    insightLoading.value = true
    try {
      const { data } = await api.get('/feedback/insights')
      insightColumns.value = data.columns
      insightTotal.value = data.total
    } catch (err) {
      console.error('Insights fetch error:', err)
      insightColumns.value = {}
    } finally {
      insightLoading.value = false
    }
  }

  // --- Shared: update a feedback ticket ---
  async function updateTicket(id, fields) {
    const { data } = await api.put(`/feedback/${id}`, fields)
    return data
  }

  // --- Update an insight ---
  async function updateInsight(id, fields) {
    const { data } = await api.put(`/feedback/insights/${id}`, fields)
    return data
  }

  // --- Category suggestions ---
  const suggestions = ref([])
  const allCategories = ref([])
  const suggestionsLoading = ref(false)

  async function fetchSuggestions(ticketId) {
    suggestionsLoading.value = true
    try {
      const { data } = await api.get('/feedback/categories/suggest', {
        params: { id: ticketId }
      })
      suggestions.value = data.suggestions
      allCategories.value = data.allCategories
    } catch (err) {
      console.error('Suggestion error:', err)
      suggestions.value = []
    } finally {
      suggestionsLoading.value = false
    }
  }

  return {
    impactData, impactConfig, impactLoading, fetchImpact, fetchConfig, updateConfig,
    triageColumns, triageTotal, triageLoading, fetchTriage,
    insightColumns, insightTotal, insightLoading, fetchInsights,
    updateTicket, updateInsight,
    suggestions, allCategories, suggestionsLoading, fetchSuggestions
  }
})
