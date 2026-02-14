<script setup>
import { ref, computed, onMounted } from 'vue'
import { useScenariosStore } from '@/stores/scenarios'
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS, CategoryScale, LinearScale, BarElement,
  Title, Tooltip, Legend
} from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend)

const store = useScenariosStore()

// Scenario builder state
const priceInputs = ref({})
const elasticity = ref({ Sam: 5, Charlie: 2, Transitional: 3 })
const newTierEnabled = ref(false)
const newTier = ref({ name: '', price: 0, scoreMin: 0, scoreMax: 100 })
const scenarioName = ref('')
const calculating = ref(false)
const saving = ref(false)
const activeTab = ref('builder') // builder | saved

onMounted(async () => {
  await store.fetchBaseline()
  await store.loadSavedScenarios()
  if (store.baseline) {
    // Initialize price inputs from baseline
    for (const tier of store.baseline.tiers) {
      priceInputs.value[tier.package] = tier.price
    }
  }
})

const hasChanges = computed(() => {
  if (!store.baseline) return false
  for (const tier of store.baseline.tiers) {
    if (priceInputs.value[tier.package] !== tier.price) return true
  }
  if (newTierEnabled.value && newTier.value.name && newTier.value.price > 0) return true
  return false
})

function resetPrices() {
  if (!store.baseline) return
  for (const tier of store.baseline.tiers) {
    priceInputs.value[tier.package] = tier.price
  }
  newTierEnabled.value = false
  newTier.value = { name: '', price: 0, scoreMin: 0, scoreMax: 100 }
}

async function calculate() {
  calculating.value = true
  try {
    const priceChanges = {}
    for (const tier of store.baseline.tiers) {
      const val = Number(priceInputs.value[tier.package])
      if (val !== tier.price) {
        priceChanges[tier.package] = val
      }
    }

    const config = {
      priceChanges,
      elasticity: {
        Sam: elasticity.value.Sam / 100,
        Charlie: elasticity.value.Charlie / 100,
        Transitional: elasticity.value.Transitional / 100
      }
    }

    if (newTierEnabled.value && newTier.value.name && newTier.value.price > 0) {
      config.newTier = { ...newTier.value }
    }

    const result = await store.calculateScenario(config)
    store.addActiveScenario({
      name: scenarioName.value || `Scenario ${store.activeScenarios.length + 1}`,
      config,
      result
    })
  } finally {
    calculating.value = false
  }
}

async function saveCurrentScenario(scenario) {
  saving.value = true
  try {
    await store.saveScenario(scenario.name, scenario.config, scenario.result)
  } finally {
    saving.value = false
  }
}

async function loadScenario(saved) {
  // Recalculate from saved config
  calculating.value = true
  try {
    const result = await store.calculateScenario(saved.config)
    store.addActiveScenario({
      name: saved.name,
      config: saved.config,
      result
    })
  } finally {
    calculating.value = false
  }
}

function fmt(n) {
  if (n == null) return '-'
  return '$' + Math.round(n).toLocaleString()
}

function fmtPct(n) {
  if (n == null) return '-'
  return (n >= 0 ? '+' : '') + n.toFixed(1) + '%'
}

function deltaClass(n) {
  if (n > 0) return 'delta-positive'
  if (n < 0) return 'delta-negative'
  return ''
}

// Comparison chart data
const comparisonChartData = computed(() => {
  if (!store.baseline || store.activeScenarios.length === 0) return null

  const labels = ['Baseline', ...store.activeScenarios.map(s => s.name)]
  const data = [
    store.baseline.totals.annualRevenue,
    ...store.activeScenarios.map(s => s.result.totals.projectedAnnualRevenue)
  ]

  const colors = ['#94a3b8', '#3b82f6', '#f59e0b', '#8b5cf6', '#10b981', '#ef4444']

  return {
    labels,
    datasets: [{
      label: 'Annual Revenue',
      data,
      backgroundColor: colors.slice(0, labels.length),
      borderRadius: 4
    }]
  }
})

const comparisonChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: ctx => '$' + Math.round(ctx.parsed.y).toLocaleString()
      }
    }
  },
  scales: {
    y: {
      beginAtZero: true,
      ticks: {
        callback: v => '$' + (v / 1000).toFixed(0) + 'k'
      }
    }
  }
}
</script>

<template>
  <div class="pricing-scenarios">
    <div class="page-header">
      <div>
        <h1>Pricing Scenario Modeler</h1>
        <p class="subtitle">What-if analysis for pricing changes and new tier introduction</p>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="store.baselineLoading" class="loading">Loading baseline data...</div>

    <template v-else-if="store.baseline">
      <!-- Baseline Card -->
      <div class="card baseline-card">
        <h2>Current Baseline</h2>
        <div class="baseline-summary">
          <div class="stat-card">
            <div class="stat-label">Total Merchants</div>
            <div class="stat-value">{{ store.baseline.totals.totalMerchants }}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Monthly Subscription Revenue</div>
            <div class="stat-value">{{ fmt(store.baseline.totals.monthlyRevenue) }}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Annual Subscription Revenue</div>
            <div class="stat-value">{{ fmt(store.baseline.totals.annualRevenue) }}</div>
          </div>
        </div>

        <table class="data-table">
          <thead>
            <tr>
              <th>Package</th>
              <th class="num">Price</th>
              <th class="num">Merchants</th>
              <th class="num">Sam</th>
              <th class="num">Charlie</th>
              <th class="num">Trans</th>
              <th class="num">Monthly Rev</th>
              <th class="num">Annual Rev</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in store.baseline.tiers" :key="t.package">
              <td>{{ t.shortName }}</td>
              <td class="num">{{ fmt(t.price) }}</td>
              <td class="num">{{ t.count }}</td>
              <td class="num sam">{{ t.sam }}</td>
              <td class="num charlie">{{ t.charlie }}</td>
              <td class="num transitional">{{ t.transitional }}</td>
              <td class="num">{{ fmt(t.monthlyTotalRevenue) }}</td>
              <td class="num">{{ fmt(t.annualTotalRevenue) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Tab Navigation -->
      <div class="tab-bar">
        <button :class="{ active: activeTab === 'builder' }" @click="activeTab = 'builder'">
          Scenario Builder
        </button>
        <button :class="{ active: activeTab === 'saved' }" @click="activeTab = 'saved'">
          Saved Scenarios ({{ store.savedScenarios.length }})
        </button>
      </div>

      <!-- Scenario Builder -->
      <div v-if="activeTab === 'builder'" class="card builder-card">
        <h2>Build Scenario</h2>

        <div class="builder-grid">
          <!-- Price Inputs -->
          <div class="builder-section">
            <h3>Price Adjustments</h3>
            <div class="price-inputs">
              <div v-for="t in store.baseline.tiers" :key="t.package" class="price-row">
                <label>{{ t.shortName }}</label>
                <div class="price-input-group">
                  <span class="currency">$</span>
                  <input
                    type="number"
                    v-model.number="priceInputs[t.package]"
                    :min="0"
                    :step="10"
                  />
                  <span
                    v-if="priceInputs[t.package] !== t.price"
                    :class="deltaClass(priceInputs[t.package] - t.price)"
                    class="price-delta"
                  >
                    {{ priceInputs[t.package] > t.price ? '+' : '' }}{{ priceInputs[t.package] - t.price }}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- Elasticity Sliders -->
          <div class="builder-section">
            <h3>Churn Elasticity <span class="hint">(% lost per 10% price increase)</span></h3>
            <div class="slider-group">
              <div class="slider-row">
                <label class="sam-label">Sam</label>
                <input type="range" v-model.number="elasticity.Sam" min="0" max="20" step="1" />
                <span class="slider-value">{{ elasticity.Sam }}%</span>
              </div>
              <div class="slider-row">
                <label class="charlie-label">Charlie</label>
                <input type="range" v-model.number="elasticity.Charlie" min="0" max="20" step="1" />
                <span class="slider-value">{{ elasticity.Charlie }}%</span>
              </div>
              <div class="slider-row">
                <label class="transitional-label">Transitional</label>
                <input type="range" v-model.number="elasticity.Transitional" min="0" max="20" step="1" />
                <span class="slider-value">{{ elasticity.Transitional }}%</span>
              </div>
            </div>
          </div>

          <!-- New Tier -->
          <div class="builder-section">
            <h3>
              <label class="checkbox-label">
                <input type="checkbox" v-model="newTierEnabled" />
                Add New Tier
              </label>
            </h3>
            <div v-if="newTierEnabled" class="new-tier-form">
              <div class="form-row">
                <label>Name</label>
                <input type="text" v-model="newTier.name" placeholder="e.g. Growth Package" />
              </div>
              <div class="form-row">
                <label>Price</label>
                <div class="price-input-group">
                  <span class="currency">$</span>
                  <input type="number" v-model.number="newTier.price" :min="0" :step="10" />
                </div>
              </div>
              <div class="form-row">
                <label>Score Range</label>
                <div class="range-inputs">
                  <input type="number" v-model.number="newTier.scoreMin" :min="0" :max="100" placeholder="Min" />
                  <span>to</span>
                  <input type="number" v-model.number="newTier.scoreMax" :min="0" :max="100" placeholder="Max" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Action Buttons -->
        <div class="builder-actions">
          <div class="left-actions">
            <input
              type="text"
              v-model="scenarioName"
              placeholder="Scenario name (optional)"
              class="name-input"
            />
            <button
              class="btn btn-primary"
              :disabled="calculating"
              @click="calculate"
            >
              {{ calculating ? 'Calculating...' : 'Calculate Scenario' }}
            </button>
          </div>
          <div class="right-actions">
            <button class="btn btn-ghost" @click="resetPrices">Reset Prices</button>
            <button
              v-if="store.activeScenarios.length > 0"
              class="btn btn-ghost"
              @click="store.clearActiveScenarios()"
            >
              Clear Results
            </button>
          </div>
        </div>
      </div>

      <!-- Saved Scenarios Tab -->
      <div v-if="activeTab === 'saved'" class="card">
        <h2>Saved Scenarios</h2>
        <div v-if="store.savedScenarios.length === 0" class="empty-state">
          No saved scenarios yet. Calculate a scenario and save it.
        </div>
        <div v-else class="saved-list">
          <div v-for="s in store.savedScenarios" :key="s.id" class="saved-item">
            <div class="saved-info">
              <strong>{{ s.name }}</strong>
              <span class="saved-date">{{ new Date(s.created_at).toLocaleDateString() }}</span>
            </div>
            <div class="saved-actions">
              <button class="btn btn-sm" @click="loadScenario(s)">Load</button>
              <button class="btn btn-sm btn-danger" @click="store.deleteScenario(s.id)">Delete</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Results Comparison -->
      <div v-if="store.activeScenarios.length > 0" class="card results-card">
        <h2>Scenario Comparison</h2>

        <!-- Revenue comparison chart -->
        <div v-if="comparisonChartData" class="chart-container">
          <Bar :data="comparisonChartData" :options="comparisonChartOptions" />
        </div>

        <!-- Comparison table -->
        <div class="comparison-scroll">
          <table class="data-table comparison-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th class="num baseline-col">Baseline</th>
                <th
                  v-for="(s, i) in store.activeScenarios"
                  :key="i"
                  class="num scenario-col"
                >
                  {{ s.name }}
                  <button class="remove-btn" @click="store.removeActiveScenario(i)" title="Remove">x</button>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Annual Subscription Revenue</td>
                <td class="num baseline-col">{{ fmt(store.baseline.totals.annualRevenue) }}</td>
                <td
                  v-for="(s, i) in store.activeScenarios"
                  :key="i"
                  class="num scenario-col"
                >
                  {{ fmt(s.result.totals.projectedAnnualRevenue) }}
                  <span :class="deltaClass(s.result.totals.deltaAnnual)" class="delta">
                    {{ fmt(s.result.totals.deltaAnnual) }}
                  </span>
                </td>
              </tr>
              <tr>
                <td>Monthly Subscription Revenue</td>
                <td class="num baseline-col">{{ fmt(store.baseline.totals.monthlyRevenue) }}</td>
                <td
                  v-for="(s, i) in store.activeScenarios"
                  :key="i"
                  class="num scenario-col"
                >
                  {{ fmt(s.result.totals.projectedMonthlyRevenue) }}
                </td>
              </tr>
              <tr>
                <td>Revenue Change %</td>
                <td class="num baseline-col">-</td>
                <td
                  v-for="(s, i) in store.activeScenarios"
                  :key="i"
                  class="num scenario-col"
                  :class="deltaClass(s.result.totals.deltaPct)"
                >
                  {{ fmtPct(s.result.totals.deltaPct) }}
                </td>
              </tr>
              <tr>
                <td>Total Merchants</td>
                <td class="num baseline-col">{{ store.baseline.totals.totalMerchants }}</td>
                <td
                  v-for="(s, i) in store.activeScenarios"
                  :key="i"
                  class="num scenario-col"
                >
                  {{ s.result.totals.projectedMerchants }}
                  <span
                    v-if="s.result.totals.merchantDelta !== 0"
                    :class="deltaClass(-s.result.totals.merchantDelta)"
                    class="delta"
                  >
                    {{ s.result.totals.merchantDelta > 0 ? '+' : '' }}{{ s.result.totals.merchantDelta }}
                  </span>
                </td>
              </tr>
            </tbody>
            <!-- Per-tier breakdown -->
            <tbody>
              <tr class="section-header">
                <td colspan="99">Revenue by Tier</td>
              </tr>
              <tr v-for="tier in store.baseline.tiers" :key="tier.package">
                <td>{{ tier.shortName }}</td>
                <td class="num baseline-col">{{ fmt(tier.annualTotalRevenue) }}</td>
                <td
                  v-for="(s, i) in store.activeScenarios"
                  :key="i"
                  class="num scenario-col"
                >
                  <template v-if="s.result.tiers.find(t => t.package === tier.package)">
                    {{ fmt(s.result.tiers.find(t => t.package === tier.package).annualTotalRevenue) }}
                    <span
                      :class="deltaClass(s.result.tiers.find(t => t.package === tier.package).revenueDelta)"
                      class="delta"
                    >
                      {{ fmt(s.result.tiers.find(t => t.package === tier.package).revenueDelta * 12) }}
                    </span>
                  </template>
                </td>
              </tr>
              <tr v-for="(s, i) in store.activeScenarios" :key="'nt-' + i" v-if="s.result.newTier">
                <td><em>{{ s.result.newTier.name }} (new)</em></td>
                <td class="num baseline-col">-</td>
                <td
                  v-for="(s2, j) in store.activeScenarios"
                  :key="j"
                  class="num scenario-col"
                >
                  <template v-if="j === i && s2.result.newTier">
                    {{ fmt(s2.result.newTier.annualRevenue) }}
                    <span class="delta delta-positive">net {{ fmt(s2.result.newTier.netMonthlyImpact * 12) }}/yr</span>
                  </template>
                  <template v-else>-</template>
                </td>
              </tr>
            </tbody>
            <!-- Merchant changes -->
            <tbody>
              <tr class="section-header">
                <td colspan="99">Merchant Changes by Tier</td>
              </tr>
              <tr v-for="tier in store.baseline.tiers" :key="'mc-' + tier.package">
                <td>{{ tier.shortName }}</td>
                <td class="num baseline-col">{{ tier.count }}</td>
                <td
                  v-for="(s, i) in store.activeScenarios"
                  :key="i"
                  class="num scenario-col"
                >
                  <template v-if="s.result.tiers.find(t => t.package === tier.package)">
                    {{ s.result.tiers.find(t => t.package === tier.package).projectedCount }}
                    <span
                      v-if="s.result.merchantChanges[tier.package]?.lost"
                      class="delta delta-negative"
                    >
                      -{{ s.result.merchantChanges[tier.package].lost }}
                    </span>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Save buttons per scenario -->
        <div class="scenario-save-actions">
          <div v-for="(s, i) in store.activeScenarios" :key="i" class="save-row">
            <span>{{ s.name }}</span>
            <button
              class="btn btn-sm"
              :disabled="saving"
              @click="saveCurrentScenario(s)"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.pricing-scenarios {
  max-width: 1200px;
}

.page-header {
  margin-bottom: 24px;
}

.page-header h1 {
  font-size: 24px;
  font-weight: 700;
}

.subtitle {
  color: var(--color-text-secondary);
  font-size: 14px;
  margin-top: 4px;
}

.loading {
  text-align: center;
  padding: 48px;
  color: var(--color-text-secondary);
}

.card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  margin-bottom: 20px;
}

.card h2 {
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 16px;
}

.card h3 {
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 12px;
  color: var(--color-text-secondary);
}

/* Baseline */
.baseline-summary {
  display: flex;
  gap: 16px;
  margin-bottom: 16px;
}

.stat-card {
  flex: 1;
  background: var(--color-bg);
  border-radius: var(--radius);
  padding: 14px 16px;
}

.stat-label {
  font-size: 12px;
  color: var(--color-text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.stat-value {
  font-size: 22px;
  font-weight: 700;
  margin-top: 4px;
}

/* Tables */
.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.data-table th, .data-table td {
  padding: 8px 10px;
  text-align: left;
  border-bottom: 1px solid var(--color-border);
}

.data-table th {
  font-weight: 600;
  color: var(--color-text-secondary);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.num { text-align: right; }

.sam { color: var(--color-sam); }
.charlie { color: var(--color-charlie); }
.transitional { color: var(--color-transitional); }

/* Tab bar */
.tab-bar {
  display: flex;
  gap: 2px;
  margin-bottom: 20px;
  background: var(--color-border);
  border-radius: var(--radius);
  padding: 2px;
}

.tab-bar button {
  flex: 1;
  padding: 8px 16px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-secondary);
  border-radius: calc(var(--radius) - 1px);
  transition: all 0.15s;
}

.tab-bar button.active {
  background: var(--color-surface);
  color: var(--color-text);
  box-shadow: var(--shadow);
}

/* Builder */
.builder-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

.builder-section {
  background: var(--color-bg);
  border-radius: var(--radius);
  padding: 16px;
}

.builder-section:last-child {
  grid-column: 1 / -1;
}

.price-inputs {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.price-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.price-row label {
  font-size: 13px;
  min-width: 100px;
}

.price-input-group {
  display: flex;
  align-items: center;
  gap: 4px;
}

.currency {
  color: var(--color-text-secondary);
  font-size: 13px;
}

.price-input-group input[type="number"] {
  width: 90px;
  padding: 6px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  text-align: right;
}

.price-delta {
  font-size: 12px;
  font-weight: 600;
  min-width: 50px;
  text-align: right;
}

/* Sliders */
.slider-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.slider-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.slider-row label {
  font-size: 13px;
  min-width: 90px;
  font-weight: 500;
}

.sam-label { color: var(--color-sam); }
.charlie-label { color: var(--color-charlie); }
.transitional-label { color: var(--color-transitional); }

.slider-row input[type="range"] {
  flex: 1;
  accent-color: var(--color-primary);
}

.slider-value {
  font-size: 13px;
  font-weight: 600;
  min-width: 36px;
  text-align: right;
}

.hint {
  font-weight: 400;
  font-size: 11px;
  color: var(--color-text-secondary);
}

/* New tier form */
.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.new-tier-form {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 12px;
}

.form-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.form-row label {
  font-size: 12px;
  color: var(--color-text-secondary);
}

.form-row input[type="text"],
.form-row input[type="number"] {
  padding: 6px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
}

.range-inputs {
  display: flex;
  align-items: center;
  gap: 6px;
}

.range-inputs input {
  width: 60px;
  padding: 6px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  text-align: center;
}

.range-inputs span {
  color: var(--color-text-secondary);
  font-size: 12px;
}

/* Actions */
.builder-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--color-border);
}

.left-actions, .right-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.name-input {
  padding: 7px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  width: 200px;
}

.btn {
  padding: 7px 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  background: var(--color-surface);
  color: var(--color-text);
  transition: all 0.15s;
}

.btn:hover { background: var(--color-bg); }
.btn:disabled { opacity: 0.5; cursor: default; }

.btn-primary {
  background: var(--color-primary);
  color: #fff;
  border-color: var(--color-primary);
}

.btn-primary:hover { opacity: 0.9; background: var(--color-primary); }

.btn-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--color-text-secondary);
}

.btn-ghost:hover { color: var(--color-text); }

.btn-sm {
  padding: 4px 10px;
  font-size: 12px;
}

.btn-danger {
  color: var(--color-danger);
  border-color: var(--color-danger);
}

.btn-danger:hover {
  background: var(--color-danger);
  color: #fff;
}

/* Saved scenarios */
.saved-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.saved-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  background: var(--color-bg);
  border-radius: var(--radius);
}

.saved-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.saved-date {
  font-size: 12px;
  color: var(--color-text-secondary);
}

.saved-actions {
  display: flex;
  gap: 6px;
}

.empty-state {
  text-align: center;
  padding: 32px;
  color: var(--color-text-secondary);
  font-size: 14px;
}

/* Results */
.chart-container {
  height: 250px;
  margin-bottom: 20px;
}

.comparison-scroll {
  overflow-x: auto;
}

.comparison-table {
  min-width: 600px;
}

.baseline-col {
  background: rgba(148, 163, 184, 0.05);
}

.scenario-col {
  position: relative;
}

.remove-btn {
  background: none;
  border: none;
  color: var(--color-text-secondary);
  cursor: pointer;
  font-size: 11px;
  padding: 0 4px;
  margin-left: 4px;
}

.remove-btn:hover { color: var(--color-danger); }

.delta {
  display: block;
  font-size: 11px;
  font-weight: 500;
}

.delta-positive { color: var(--color-success); }
.delta-negative { color: var(--color-danger); }

.section-header td {
  font-weight: 600;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-text-secondary);
  background: var(--color-bg);
  padding: 6px 10px;
}

.scenario-save-actions {
  display: flex;
  gap: 12px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
  flex-wrap: wrap;
}

.save-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
</style>
