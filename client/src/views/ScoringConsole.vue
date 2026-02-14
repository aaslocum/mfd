<script setup>
import { onMounted, computed, ref, watch } from 'vue'
import { useScoringStore } from '@/stores/scoring.js'
import DistributionChart from '@/components/DistributionChart.vue'

const store = useScoringStore()
const profileName = ref('')
const showSaveDialog = ref(false)

// Classification
const classificationMode = ref('two')

// Simple scoring metric definitions
const simpleMetrics = [
  { value: 'avgOnlineSalesPerMonth', label: 'Monthly Revenue', prefix: '$', format: 'currency' },
  { value: 'avgShippedOrdersPerMonth', label: 'Orders Shipped / Mo', prefix: '', format: 'number' },
  { value: 'avgOnlineTxnPerMonth', label: 'Txn / Mo', prefix: '', format: 'number' }
]

const activeSimpleMetric = computed(() =>
  simpleMetrics.find(m => m.value === store.simpleMetric) || simpleMetrics[0]
)

// Filter out Transitional segment when not enabled
const filteredSegments = computed(() => {
  const isSimple = store.scoringMode === 'simple'
  const showTransitional = isSimple ? store.simpleTransitionalEnabled : true
  if (!showTransitional) {
    const result = {}
    for (const [name, seg] of Object.entries(store.segments)) {
      if (name !== 'Transitional') result[name] = seg
    }
    return result
  }
  return store.segments
})

// Sync classification mode → store + recompute
function syncClassification() {
  if (classificationMode.value === 'three') {
    store.transitionalEnabled = true
    store.transitionalLower = store.transitionalLower || 40
    store.transitionalUpper = store.transitionalUpper || 60
  } else {
    store.transitionalEnabled = false
  }
  store.debouncedCompute()
}

watch(classificationMode, syncClassification)

// Watch weight changes → recompute (only in weighted mode)
watch(() => ({ ...store.weights }), () => {
  if (store.scoringMode === 'weighted') store.debouncedCompute()
}, { deep: true })

// Watch simple scoring changes → recompute
watch(() => [store.simpleMetric, store.simpleThreshold, store.simpleTransitionalEnabled, store.simpleTransitional], () => {
  if (store.scoringMode === 'simple') store.debouncedCompute()
})

// Watch scoring mode toggle → recompute
function switchScoringMode(mode) {
  store.scoringMode = mode
  if (mode === 'simple') {
    // Simple mode has its own transitional control, disable weighted transitional
    store.transitionalEnabled = false
    classificationMode.value = 'two'
  }
  store.computeScores()
}

onMounted(async () => {
  await store.fetchSignals()
  await store.fetchProfiles()
  await store.fetchActiveProfile()
  classificationMode.value = store.transitionalEnabled ? 'three' : 'two'
  // Cancel any debounced computes from weight watchers to prevent race conditions
  store.debouncedCompute.cancel?.()
  await store.computeScores()
})

async function loadProfile(profile) {
  await store.loadProfile(profile)
  classificationMode.value = store.transitionalEnabled ? 'three' : 'two'
}

async function saveProfile() {
  if (!profileName.value.trim()) return
  const saved = await store.saveProfile(profileName.value.trim())
  // Activate the newly saved profile
  if (saved && saved.id) {
    await store.activateProfile(saved.id)
    await store.fetchProfiles()
  }
  profileName.value = ''
  showSaveDialog.value = false
}

async function resetToDefaults() {
  await store.activateProfile(null)
  // Re-fetch signals to get fresh defaults
  Object.keys(store.weights).forEach(k => delete store.weights[k])
  await store.fetchSignals()
  store.threshold = 50
  store.transitionalEnabled = false
  store.transitionalLower = 40
  store.transitionalUpper = 60
  store.scoringMode = 'weighted'
  store.simpleMetric = 'avgOnlineSalesPerMonth'
  store.simpleThreshold = 15000
  store.simpleTransitionalEnabled = false
  store.simpleTransitional = 5000
  classificationMode.value = 'two'
  await store.computeScores()
}

function formatCurrency(val) {
  if (!val) return '$0'
  return '$' + Math.round(val).toLocaleString()
}

function formatMetricValue(val) {
  if (val == null || val === undefined) return '-'
  if (activeSimpleMetric.value.format === 'currency') {
    return '$' + Math.round(val).toLocaleString()
  }
  return Math.round(val).toLocaleString()
}

// In simple mode, get metric value from metricValue field or fall back to computing from the metric field
function getMetricValue(merchant) {
  if (merchant.metricValue != null) return merchant.metricValue
  // Fallback: read the metric value directly from the merchant data
  const metric = store.simpleMetric
  return merchant[metric] || 0
}

// Signal descriptions for hint text
const signalHints = {
  online_revenue: 'Total dollar volume of online sales',
  shipping_sophistication: 'Ship-to-consumer ratio, fulfillment diversity, premium shipping',
  payment_sophistication: 'Payment method count, modern payments, financing, gateway',
  instore_dependence: 'Online vs in-store sales ratio (higher = more online = more Charlie)',
  platform_engagement: 'Count of Workstand services and integrations used',
  avg_order_value: 'Average dollar amount per online sale',
  location_count: 'Number of physical store locations'
}
</script>

<template>
  <div class="view">
    <div class="view-header">
      <div>
        <h2>Merchant Scoring</h2>
        <p class="view-subtitle">Classify merchants as Sam (owner-operator) or Charlie (ecommerce-driven) based on their behavior</p>
      </div>
      <div class="header-actions">
        <div v-if="store.activeProfileName" class="active-profile-badge">
          <span class="active-dot"></span>
          {{ store.activeProfileName }}
          <button class="reset-btn" @click="resetToDefaults" title="Reset to defaults">&times;</button>
        </div>
        <select @change="e => { const p = store.profiles.find(pr => pr.id == e.target.value); if (p) loadProfile(p); e.target.value = ''; }" class="profile-select">
          <option value="">Load Profile...</option>
          <option v-for="p in store.profiles" :key="p.id" :value="p.id">
            {{ p.name }}{{ p.id === store.activeProfileId ? ' (active)' : '' }}
          </option>
        </select>
        <button class="btn btn-secondary" @click="showSaveDialog = !showSaveDialog">Save</button>
      </div>
    </div>

    <div v-if="showSaveDialog" class="save-dialog">
      <input v-model="profileName" placeholder="Profile name..." class="input" @keyup.enter="saveProfile" />
      <button class="btn btn-primary" @click="saveProfile">Save</button>
      <button class="btn btn-secondary" @click="showSaveDialog = false">Cancel</button>
    </div>

    <div class="scoring-layout">
      <aside class="controls-panel">
        <!-- Scoring Mode Toggle -->
        <div class="control-section">
          <h3>Scoring Mode</h3>
          <div class="mode-toggle">
            <button
              class="mode-btn"
              :class="{ active: store.scoringMode === 'weighted' }"
              @click="switchScoringMode('weighted')"
            >Weighted Scoring</button>
            <button
              class="mode-btn"
              :class="{ active: store.scoringMode === 'simple' }"
              @click="switchScoringMode('simple')"
            >Simple Scoring</button>
          </div>
        </div>

        <!-- Simple Scoring Controls -->
        <template v-if="store.scoringMode === 'simple'">
          <div class="control-section">
            <h3>Simple Classification</h3>
            <p class="section-help">Pick a single metric and threshold. Optionally add a transitional zone between Sam and Charlie.</p>

            <div class="simple-metric-group">
              <label class="simple-label">Metric</label>
              <select v-model="store.simpleMetric" class="simple-select">
                <option v-for="m in simpleMetrics" :key="m.value" :value="m.value">{{ m.label }}</option>
              </select>
            </div>

            <div class="simple-metric-group">
              <label class="simple-label">Charlie Threshold ({{ activeSimpleMetric.label }})</label>
              <div class="simple-threshold-input">
                <span v-if="activeSimpleMetric.prefix" class="input-prefix">{{ activeSimpleMetric.prefix }}</span>
                <input
                  type="number"
                  v-model.number="store.simpleThreshold"
                  class="simple-number-input"
                  min="0"
                  step="100"
                />
              </div>
              <p class="signal-hint">Merchants at or above this value = Charlie.</p>
            </div>

            <div class="simple-metric-group">
              <label class="simple-checkbox-label">
                <input type="checkbox" v-model="store.simpleTransitionalEnabled" />
                <span>Enable Transitional zone</span>
              </label>
            </div>

            <div v-if="store.simpleTransitionalEnabled" class="simple-metric-group">
              <label class="simple-label">Sam Threshold ({{ activeSimpleMetric.label }})</label>
              <div class="simple-threshold-input">
                <span v-if="activeSimpleMetric.prefix" class="input-prefix">{{ activeSimpleMetric.prefix }}</span>
                <input
                  type="number"
                  v-model.number="store.simpleTransitional"
                  class="simple-number-input"
                  min="0"
                  :max="store.simpleThreshold - 1"
                  step="100"
                />
              </div>
              <p class="signal-hint">Below this = Sam. Between this and Charlie threshold = Transitional.</p>
            </div>
          </div>
        </template>

        <!-- Weighted Scoring Controls -->
        <template v-else>
          <!-- Classification Mode -->
          <div class="control-section">
            <h3>Classification</h3>
            <div class="radio-group">
              <label class="radio-label">
                <input type="radio" value="two" v-model="classificationMode" />
                <span>Sam / Charlie only</span>
              </label>
              <label class="radio-label">
                <input type="radio" value="three" v-model="classificationMode" />
                <span>Sam / Transitional / Charlie</span>
              </label>
            </div>
            <div class="threshold-row">
              <label>Sam/Charlie cutoff: <strong>{{ store.threshold }}</strong></label>
              <input type="range" min="20" max="80" v-model.number="store.threshold" @input="store.debouncedCompute()" />
            </div>
            <template v-if="classificationMode === 'three'">
              <div class="threshold-row">
                <label>Transitional zone: <strong>{{ store.transitionalLower }}</strong> &ndash; <strong>{{ store.transitionalUpper }}</strong></label>
                <div class="dual-range">
                  <input type="range" min="10" max="90" v-model.number="store.transitionalLower" @input="store.debouncedCompute()" />
                  <input type="range" min="10" max="90" v-model.number="store.transitionalUpper" @input="store.debouncedCompute()" />
                </div>
              </div>
            </template>
          </div>

          <!-- Signal Weights -->
          <div class="control-section">
            <h3>Signal Weights</h3>
            <p class="section-help">Adjust how much each signal influences the overall score. Higher weight = more influence. Set to 0 to ignore a signal.</p>

            <div v-for="sig in store.signals" :key="sig.name" class="signal-weight-row">
              <div class="signal-label-row">
                <label>{{ sig.label }}</label>
                <span class="signal-weight-val">{{ store.weights[sig.name] || 0 }}</span>
              </div>
              <p class="signal-hint">{{ signalHints[sig.name] || sig.description }}</p>
              <input
                type="range"
                min="0"
                max="10"
                v-model.number="store.weights[sig.name]"
                class="signal-slider"
              />
            </div>
          </div>
        </template>
      </aside>

      <div class="results-panel">
        <!-- Segment Summary Cards -->
        <div class="segments-grid">
          <div v-for="(seg, name) in filteredSegments" :key="name" class="segment-card" :class="'segment-' + name.toLowerCase()">
            <div class="segment-header">
              <span class="segment-name">{{ name }}</span>
              <span class="segment-count">{{ seg.count }}</span>
            </div>
            <div class="segment-desc" v-if="name === 'Sam'">Owner-operators, lower tech adoption</div>
            <div class="segment-desc" v-else-if="name === 'Charlie'">Ecommerce-driven, higher sophistication</div>
            <div class="segment-desc" v-else>Between profiles, could go either way</div>
            <div class="segment-meta">
              <div>Total revenue: {{ formatCurrency(seg.totalRevenue) }}</div>
              <div>Avg revenue: {{ formatCurrency(seg.avgRevenue) }}</div>
              <div v-if="store.scoringMode === 'simple'">Avg {{ activeSimpleMetric.label }}: {{ formatMetricValue(seg.avgScore) }}</div>
              <div v-else>Avg score: {{ seg.avgScore?.toFixed(1) || 'N/A' }}</div>
            </div>
          </div>
        </div>

        <!-- Distribution Chart -->
        <div class="chart-section">
          <h3>{{ store.scoringMode === 'simple' ? activeSimpleMetric.label + ' Distribution' : 'Score Distribution' }}</h3>
          <div v-if="store.loading" class="loading">Computing scores...</div>
          <DistributionChart
            v-else
            :distribution="store.distribution"
            :threshold="store.scoringMode === 'simple' ? store.simpleThreshold : store.threshold"
            :transitionalEnabled="store.scoringMode === 'simple' ? store.simpleTransitionalEnabled : store.transitionalEnabled"
            :transitionalLower="store.scoringMode === 'simple' ? store.simpleTransitional : store.transitionalLower"
            :transitionalUpper="store.scoringMode === 'simple' ? store.simpleThreshold : store.transitionalUpper"
            :xAxisLabel="store.scoringMode === 'simple' ? activeSimpleMetric.label : 'Score Range'"
          />
        </div>

        <div v-if="store.scores.length > 0" class="data-info">
          Data from: {{ store.latestMonth || 'all' }} | {{ store.scores.length }} merchants scored
        </div>

        <!-- Scored Merchants Table -->
        <div v-if="store.scores.length > 0" class="scored-table-section">
          <h3>{{ store.scoringMode === 'simple' ? 'Classified Merchants' : 'Scored Merchants' }}</h3>
          <table class="data-table">
            <thead>
              <tr>
                <th>MID</th>
                <th>Name</th>
                <th v-if="store.scoringMode === 'simple'">{{ activeSimpleMetric.label }}</th>
                <th v-else>Score</th>
                <th>Persona</th>
                <th>Locations</th>
                <th>Avg Online Sales/Mo (12 Mo)</th>
                <th>Avg Shipped Orders/Mo</th>
                <th>Package</th>
                <th>Mismatch</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in store.scores.slice(0, 50)" :key="m.merchant_id">
                <td>{{ m.merchant_id }}</td>
                <td>
                  <router-link :to="`/merchants/${m.merchant_id}`" class="merchant-link">
                    {{ m.name }}
                  </router-link>
                </td>
                <td v-if="store.scoringMode === 'simple'">
                  <span class="score-badge" :class="'persona-' + m.persona.toLowerCase()">{{ formatMetricValue(getMetricValue(m)) }}</span>
                </td>
                <td v-else>
                  <span class="score-badge" :class="'persona-' + m.persona.toLowerCase()">{{ m.score }}</span>
                </td>
                <td>
                  <span class="persona-tag" :class="'persona-' + m.persona.toLowerCase()">{{ m.persona }}</span>
                </td>
                <td>{{ m.store_count || '-' }}</td>
                <td>{{ formatCurrency(m.avgOnlineSalesPerMonth) }}</td>
                <td>{{ (m.avgShippedOrdersPerMonth || 0).toLocaleString() }}</td>
                <td>{{ m.billing_package || '-' }}</td>
                <td>
                  <span v-if="m.mismatch" class="mismatch-tag" :class="m.mismatch">
                    {{ m.mismatch === 'undermonetized' ? 'Upgrade opp.' : 'At risk' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.view-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 20px;
}

.view-subtitle {
  font-size: 13px;
  color: var(--color-text-secondary);
  margin-top: 2px;
}

.header-actions { display: flex; gap: 8px; align-items: center; }

.active-profile-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: var(--radius);
  font-size: 12px;
  font-weight: 600;
  color: #1e40af;
}

.active-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #22c55e;
  flex-shrink: 0;
}

.reset-btn {
  background: none;
  border: none;
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
  color: #6b7280;
  padding: 0 2px;
  margin-left: 2px;
}

.reset-btn:hover { color: #ef4444; }

.profile-select, .input {
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  background: var(--color-surface);
  color: var(--color-text);
}

.btn {
  padding: 6px 14px;
  border: none;
  border-radius: var(--radius);
  font-size: 13px;
  cursor: pointer;
  font-weight: 500;
}

.btn-primary { background: var(--color-primary); color: #fff; }
.btn-secondary { background: var(--color-border); color: var(--color-text); }

.save-dialog {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  padding: 12px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.scoring-layout {
  display: grid;
  grid-template-columns: 380px 1fr;
  gap: 24px;
  align-items: start;
}

@media (max-width: 900px) {
  .scoring-layout { grid-template-columns: 1fr; }
}

.controls-panel {
  max-height: calc(100vh - 120px);
  overflow-y: auto;
  padding-right: 8px;
}

.control-section {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
  margin-bottom: 12px;
}

.control-section h3 {
  font-size: 14px;
  margin: 0 0 4px 0;
}

.section-help {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin: 0 0 16px 0;
  line-height: 1.5;
}

/* Signal weight rows */
.signal-weight-row {
  margin-bottom: 18px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--color-border);
}

.signal-weight-row:last-child {
  margin-bottom: 0;
  padding-bottom: 0;
  border-bottom: none;
}

.signal-label-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 2px;
}

.signal-label-row label {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
}

.signal-weight-val {
  font-size: 16px;
  font-weight: 700;
  color: var(--color-primary);
  min-width: 20px;
  text-align: right;
}

.signal-hint {
  font-size: 11px;
  color: var(--color-text-secondary);
  margin: 0 0 6px 0;
  line-height: 1.4;
}

.signal-slider {
  width: 100%;
  height: 6px;
  -webkit-appearance: none;
  appearance: none;
  background: var(--color-border);
  border-radius: 3px;
  outline: none;
}

.signal-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--color-primary);
  cursor: pointer;
  border: 2px solid #fff;
  box-shadow: 0 1px 3px rgba(0,0,0,0.2);
}

/* Mode toggle */
.mode-toggle {
  display: flex;
  gap: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  overflow: hidden;
}

.mode-btn {
  flex: 1;
  padding: 8px 12px;
  border: none;
  background: var(--color-bg);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  color: var(--color-text-secondary);
  transition: all 0.15s;
}

.mode-btn:first-child { border-right: 1px solid var(--color-border); }

.mode-btn.active {
  background: var(--color-primary);
  color: #fff;
}

.mode-btn:hover:not(.active) {
  background: var(--color-surface);
}

/* Simple scoring controls */
.simple-metric-group {
  margin-bottom: 16px;
}

.simple-label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
  margin-bottom: 6px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.simple-select {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  background: var(--color-surface);
  color: var(--color-text);
}

.simple-threshold-input {
  display: flex;
  align-items: center;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  overflow: hidden;
  background: var(--color-surface);
}

.input-prefix {
  padding: 8px 8px 8px 12px;
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-secondary);
  background: #f9fafb;
  border-right: 1px solid var(--color-border);
}

.simple-number-input {
  flex: 1;
  padding: 8px 10px;
  border: none;
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
  background: transparent;
  outline: none;
  min-width: 0;
}

.simple-number-input::-webkit-inner-spin-button,
.simple-number-input::-webkit-outer-spin-button {
  opacity: 1;
}

.simple-checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  cursor: pointer;
}

.simple-checkbox-label input {
  accent-color: var(--color-primary);
  width: 16px;
  height: 16px;
}

/* Classification controls */
.radio-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.radio-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  cursor: pointer;
}

.radio-label input { accent-color: var(--color-primary); }

.threshold-row {
  margin-bottom: 8px;
}

.threshold-row label {
  font-size: 12px;
  display: block;
  margin-bottom: 4px;
  color: var(--color-text-secondary);
}

.threshold-row label strong { color: var(--color-text); }

.threshold-row input[type="range"] {
  width: 100%;
  height: 5px;
  -webkit-appearance: none;
  appearance: none;
  background: var(--color-border);
  border-radius: 3px;
}

.threshold-row input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--color-primary);
  cursor: pointer;
}

.dual-range { display: flex; flex-direction: column; gap: 4px; }

/* Results panel */
.results-panel { min-width: 0; }

.segments-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.segment-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
  border-left: 4px solid;
}

.segment-sam { border-left-color: var(--color-sam); }
.segment-charlie { border-left-color: var(--color-charlie); }
.segment-transitional { border-left-color: var(--color-transitional); }

.segment-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

.segment-name { font-size: 14px; font-weight: 600; }
.segment-count { font-size: 28px; font-weight: 700; }

.segment-desc {
  font-size: 11px;
  color: var(--color-text-secondary);
  margin: 2px 0 8px 0;
}

.segment-meta { font-size: 12px; color: var(--color-text-secondary); }
.segment-meta div { margin-top: 2px; }

.chart-section {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
  margin-bottom: 16px;
}

.chart-section h3 { font-size: 15px; margin-bottom: 12px; }

.loading { text-align: center; padding: 40px; color: var(--color-text-secondary); }

.data-info {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-bottom: 16px;
}

.scored-table-section {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
}

.scored-table-section h3 { font-size: 15px; margin-bottom: 12px; }

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.data-table th, .data-table td {
  padding: 8px 12px;
  text-align: left;
  border-bottom: 1px solid var(--color-border);
}

.data-table th {
  font-weight: 600;
  color: var(--color-text-secondary);
  font-size: 11px;
  text-transform: uppercase;
}

.merchant-link { color: var(--color-primary); text-decoration: none; }
.merchant-link:hover { text-decoration: underline; }

.score-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 10px;
  font-weight: 600;
  font-size: 12px;
  color: #fff;
}

.score-badge.persona-sam { background: var(--color-sam); }
.score-badge.persona-charlie { background: var(--color-charlie); }
.score-badge.persona-transitional { background: var(--color-transitional); }

.persona-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 12px;
  font-weight: 500;
}

.persona-tag.persona-sam { background: #fef3c7; color: #92400e; }
.persona-tag.persona-charlie { background: #dbeafe; color: #1e40af; }
.persona-tag.persona-transitional { background: #ede9fe; color: #5b21b6; }

.mismatch-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  font-weight: 500;
}

.mismatch-tag.undermonetized { background: #dcfce7; color: #166534; }
.mismatch-tag.overpaying { background: #fef2f2; color: #991b1b; }
</style>
