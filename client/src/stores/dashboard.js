import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/api.js'

export const useDashboardStore = defineStore('dashboard', () => {
  const data = ref(null)
  const loading = ref(false)
  const error = ref(null)

  const feedbackActivity = ref(null)
  const feedbackCategories = ref([])
  const feedbackLoading = ref(false)

  async function fetchDashboard(params = {}) {
    loading.value = true
    error.value = null
    try {
      const response = await api.get('/dashboard', { params })
      data.value = response.data
    } catch (err) {
      error.value = err.response?.data?.error || err.message
    } finally {
      loading.value = false
    }
  }

  async function fetchFeedbackActivity(params = {}) {
    feedbackLoading.value = true
    try {
      const response = await api.get('/dashboard/feedback-activity', { params })
      feedbackActivity.value = response.data.series
      feedbackCategories.value = response.data.categories
    } catch (err) {
      console.error('Feedback activity error:', err)
    } finally {
      feedbackLoading.value = false
    }
  }

  return {
    data, loading, error,
    feedbackActivity, feedbackCategories, feedbackLoading,
    fetchDashboard, fetchFeedbackActivity
  }
})
