import { defineStore } from 'pinia'
import { ref, reactive } from 'vue'
import api from '@/api.js'

export const useScoringStore = defineStore('scoring', () => {
  const weights = reactive({})
  const threshold = ref(50)
  const transitionalEnabled = ref(false)
  const transitionalLower = ref(40)
  const transitionalUpper = ref(60)
  const scores = ref([])
  const distribution = ref({ buckets: [] })
  const segments = ref({})
  const signals = ref([])
  const profiles = ref([])
  const activeProfileId = ref(null)
  const activeProfileName = ref(null)
  const loading = ref(false)
  const latestMonth = ref(null)

  // Simple scoring mode
  const scoringMode = ref('weighted') // 'weighted' | 'simple'
  const simpleMetric = ref('avgOnlineSalesPerMonth')
  const simpleThreshold = ref(15000)
  const simpleTransitionalEnabled = ref(false)
  const simpleTransitional = ref(5000)

  async function fetchSignals() {
    const { data } = await api.get('/scoring/signals')
    signals.value = data.signals
    // Initialize weights from server defaults
    if (Object.keys(weights).length === 0) {
      Object.assign(weights, data.defaults)
    }
  }

  // Fetch the active profile from the server and apply it
  async function fetchActiveProfile() {
    const { data } = await api.get('/scoring/active')
    activeProfileId.value = data.profileId || null
    activeProfileName.value = data.profileName || null
    scoringMode.value = data.scoringMode || 'weighted'
    simpleMetric.value = data.simpleMetric || 'avgOnlineSalesPerMonth'
    simpleThreshold.value = data.simpleThreshold != null ? data.simpleThreshold : 15000
    simpleTransitionalEnabled.value = !!data.simpleTransitionalEnabled
    simpleTransitional.value = data.simpleTransitional != null ? data.simpleTransitional : 5000
    if (data.profileId) {
      // Apply active profile settings
      Object.keys(weights).forEach(k => delete weights[k])
      let profileWeights = data.weights || {}
      if (profileWeights.total_sales_volume !== undefined || profileWeights.transaction_count !== undefined) {
        profileWeights = migrateWeights(profileWeights)
      }
      Object.assign(weights, profileWeights)
      threshold.value = data.threshold || 50
      transitionalEnabled.value = !!data.transitionalEnabled
      transitionalLower.value = data.transitionalLower || 40
      transitionalUpper.value = data.transitionalUpper || 60
    }
  }

  async function computeScores() {
    loading.value = true
    try {
      if (scoringMode.value === 'simple') {
        const { data } = await api.post('/scoring/compute-simple', {
          metric: simpleMetric.value,
          threshold: simpleThreshold.value,
          transitional_enabled: simpleTransitionalEnabled.value,
          transitional_threshold: simpleTransitional.value
        })
        scores.value = data.merchants || []
        distribution.value = data.distribution || { buckets: [] }
        segments.value = data.segments || {}
        latestMonth.value = data.latestMonth || null
      } else {
        const { data } = await api.post('/scoring/compute', {
          weights: { ...weights },
          threshold: threshold.value,
          transitional_enabled: transitionalEnabled.value,
          transitional_lower: transitionalLower.value,
          transitional_upper: transitionalUpper.value
        })
        scores.value = data.merchants || []
        distribution.value = data.distribution || { buckets: [] }
        segments.value = data.segments || {}
        latestMonth.value = data.latestMonth || null
      }
    } finally {
      loading.value = false
    }
  }

  let computeTimer = null
  function debouncedCompute() {
    clearTimeout(computeTimer)
    computeTimer = setTimeout(computeScores, 300)
  }
  debouncedCompute.cancel = function() {
    clearTimeout(computeTimer)
    computeTimer = null
  }

  async function fetchProfiles() {
    const { data } = await api.get('/scoring/profiles')
    profiles.value = data
  }

  async function saveProfile(name) {
    const { data } = await api.post('/scoring/profiles', {
      name,
      weights: { ...weights },
      sam_charlie_threshold: threshold.value,
      transitional_zone_enabled: transitionalEnabled.value,
      transitional_lower: transitionalLower.value,
      transitional_upper: transitionalUpper.value,
      scoring_mode: scoringMode.value,
      simple_metric: simpleMetric.value,
      simple_threshold: simpleThreshold.value,
      simple_transitional_enabled: simpleTransitionalEnabled.value,
      simple_transitional: simpleTransitional.value
    })
    await fetchProfiles()
    return data
  }

  // Migrate old 19-signal weights to new 6-signal format
  function migrateWeights(oldWeights) {
    const newWeights = {}

    newWeights.online_revenue = oldWeights.total_sales_volume ?? oldWeights.online_sales_12mo ?? 7

    const shipW = [oldWeights.ship_to_consumer_ratio, oldWeights.fulfillment_diversity,
      oldWeights.expedited_shipping, oldWeights.home_delivery].filter(w => w !== undefined)
    newWeights.shipping_sophistication = shipW.length > 0
      ? Math.round(shipW.reduce((a, b) => a + b, 0) / shipW.length) : 8

    const payW = [oldWeights.payment_method_count, oldWeights.modern_payments,
      oldWeights.financing_offered, oldWeights.authnet_gateway, oldWeights.manual_legacy_payments].filter(w => w !== undefined)
    newWeights.payment_sophistication = payW.length > 0
      ? Math.round(payW.reduce((a, b) => a + b, 0) / payW.length) : 6

    const chanW = [oldWeights.instore_activity, oldWeights.channel_diversity].filter(w => w !== undefined)
    newWeights.instore_dependence = chanW.length > 0
      ? Math.round(chanW.reduce((a, b) => a + b, 0) / chanW.length) : 7

    const engW = [oldWeights.services_adopted, oldWeights.external_pos,
      oldWeights.supplier_fulfillment_active].filter(w => w !== undefined)
    newWeights.platform_engagement = engW.length > 0
      ? Math.round(engW.reduce((a, b) => a + b, 0) / engW.length) : 5

    newWeights.avg_order_value = oldWeights.avg_order_value ?? 3
    newWeights.location_count = oldWeights.location_count ?? 4

    return newWeights
  }

  async function loadProfile(profile) {
    let profileWeights = profile.weights || {}

    // Detect and migrate old signal names
    if (profileWeights.total_sales_volume !== undefined || profileWeights.transaction_count !== undefined) {
      profileWeights = migrateWeights(profileWeights)
    }

    Object.keys(weights).forEach(k => delete weights[k])
    Object.assign(weights, profileWeights)
    threshold.value = profile.sam_charlie_threshold || 50
    transitionalEnabled.value = !!profile.transitional_zone_enabled
    transitionalLower.value = profile.transitional_lower || 40
    transitionalUpper.value = profile.transitional_upper || 60
    scoringMode.value = profile.scoring_mode || 'weighted'
    simpleMetric.value = profile.simple_metric || 'avgOnlineSalesPerMonth'
    simpleThreshold.value = profile.simple_threshold != null ? profile.simple_threshold : 15000
    simpleTransitionalEnabled.value = !!profile.simple_transitional_enabled
    simpleTransitional.value = profile.simple_transitional != null ? profile.simple_transitional : 5000

    // Activate this profile on the server so other pages use it
    await activateProfile(profile.id)
    await computeScores()
  }

  async function activateProfile(id) {
    if (id) {
      await api.put(`/scoring/profiles/${id}/activate`)
      activeProfileId.value = id
      const p = profiles.value.find(pr => pr.id === id)
      activeProfileName.value = p ? p.name : null
    } else {
      await api.delete('/scoring/profiles/active')
      activeProfileId.value = null
      activeProfileName.value = null
    }
  }

  return {
    weights, threshold, transitionalEnabled, transitionalLower, transitionalUpper,
    scores, distribution, segments, signals, profiles, loading, latestMonth,
    activeProfileId, activeProfileName,
    scoringMode, simpleMetric, simpleThreshold, simpleTransitionalEnabled, simpleTransitional,
    fetchSignals, fetchActiveProfile, computeScores, debouncedCompute,
    fetchProfiles, saveProfile, loadProfile, activateProfile
  }
})
