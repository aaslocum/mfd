import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/api'

export const useScenariosStore = defineStore('scenarios', () => {
  const baseline = ref(null)
  const baselineLoading = ref(false)
  const savedScenarios = ref([])
  const activeScenarios = ref([]) // up to 5 calculated scenarios

  async function fetchBaseline() {
    baselineLoading.value = true
    try {
      const { data } = await api.get('/scenarios/baseline')
      baseline.value = data
    } finally {
      baselineLoading.value = false
    }
  }

  async function calculateScenario(config) {
    const { data } = await api.post('/scenarios/calculate', config)
    return data
  }

  async function loadSavedScenarios() {
    const { data } = await api.get('/scenarios')
    savedScenarios.value = data
  }

  async function saveScenario(name, config, results) {
    const { data } = await api.post('/scenarios', { name, config, results })
    await loadSavedScenarios()
    return data
  }

  async function deleteScenario(id) {
    await api.delete(`/scenarios/${id}`)
    await loadSavedScenarios()
  }

  function addActiveScenario(scenario) {
    if (activeScenarios.value.length >= 5) {
      activeScenarios.value.shift()
    }
    activeScenarios.value.push(scenario)
  }

  function removeActiveScenario(index) {
    activeScenarios.value.splice(index, 1)
  }

  function clearActiveScenarios() {
    activeScenarios.value = []
  }

  return {
    baseline, baselineLoading, savedScenarios, activeScenarios,
    fetchBaseline, calculateScenario, loadSavedScenarios,
    saveScenario, deleteScenario,
    addActiveScenario, removeActiveScenario, clearActiveScenarios
  }
})
