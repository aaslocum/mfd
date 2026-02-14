<script setup>
import { onMounted, ref, computed, watch } from 'vue'
import { useDashboardStore } from '@/stores/dashboard.js'
import SaasHealthCards from '@/components/SaasHealthCards.vue'
import { Doughnut, Bar } from 'vue-chartjs'
import { Chart as ChartJS, ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from 'chart.js'

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend)

const store = useDashboardStore()

// Date range filter — default to 2025-01 through current month
const now = new Date()
const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
const startDate = ref('2025-01')
const endDate = ref(currentMonth)

// Feedback category filter
const selectedCategory = ref('')

function buildParams() {
  const p = {}
  if (startDate.value) p.startDate = startDate.value
  if (endDate.value) p.endDate = endDate.value
  return p
}

function buildFeedbackParams() {
  const p = buildParams()
  if (selectedCategory.value) p.category = selectedCategory.value
  return p
}

function fetchAll() {
  store.fetchDashboard(buildParams())
  store.fetchFeedbackActivity(buildFeedbackParams())
}

onMounted(fetchAll)

// Re-fetch when date range changes
watch([startDate, endDate], fetchAll)

// Re-fetch feedback when category changes
watch(selectedCategory, () => {
  store.fetchFeedbackActivity(buildFeedbackParams())
})

// Subscriber chart (now from billing_package in merchants table)
const subscriberChartData = computed(() => {
  const bd = store.data?.subscriberBreakdown
  if (!bd) return null
  const labels = []
  const values = []
  const colors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#6b7280', '#94a3b8']
  const entries = [
    ['Pro', bd.pro],
    ['E-bike', bd.ebike],
    ['Local', bd.local],
    ['Basic', bd.basic],
    ['Lite', bd.lite],
    ['Other', bd.other]
  ]
  entries.forEach(([label, val], i) => {
    if (val > 0) {
      labels.push(label)
      values.push(val)
    }
  })
  if (values.length === 0) return null
  return {
    labels,
    datasets: [{
      data: values,
      backgroundColor: colors.slice(0, values.length)
    }]
  }
})

const subscriberChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: 'right', labels: { font: { size: 12 }, padding: 12 } }
  }
}

// Feedback activity stacked bar chart
const feedbackChartData = computed(() => {
  const series = store.feedbackActivity
  if (!series || series.length === 0) return null
  return {
    labels: series.map(s => s.month),
    datasets: [
      {
        label: 'Charlie',
        data: series.map(s => s.charlie),
        backgroundColor: '#3b82f6'
      },
      {
        label: 'Sam',
        data: series.map(s => s.sam),
        backgroundColor: '#f59e0b'
      },
      {
        label: 'Transitional',
        data: series.map(s => s.transitional),
        backgroundColor: '#8b5cf6'
      },
      {
        label: 'Unclassified',
        data: series.map(s => s.unclassified),
        backgroundColor: '#94a3b8'
      }
    ]
  }
})

const feedbackChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'top',
      labels: { font: { size: 11 }, usePointStyle: true, pointStyle: 'circle', padding: 16 }
    },
    tooltip: {
      mode: 'index',
      intersect: false,
      callbacks: {
        footer: (items) => {
          const total = items.reduce((sum, i) => sum + i.raw, 0)
          return `Total: ${total}`
        }
      }
    }
  },
  scales: {
    x: {
      stacked: true,
      grid: { display: false },
      ticks: { font: { size: 11 } }
    },
    y: {
      stacked: true,
      beginAtZero: true,
      ticks: { precision: 0, font: { size: 11 } }
    }
  }
}

function formatCurrency(val) {
  if (!val) return '$0'
  return '$' + Math.round(val).toLocaleString()
}
</script>

<template>
  <div class="view">
    <div class="dashboard-header">
      <h2>Dashboard</h2>
      <div class="date-range-filter">
        <label>From</label>
        <input type="month" v-model="startDate" min="2025-01" :max="endDate || currentMonth" />
        <label>To</label>
        <input type="month" v-model="endDate" :min="startDate || '2025-01'" :max="currentMonth" />
      </div>
    </div>

    <div v-if="store.loading" class="loading">Loading dashboard...</div>
    <div v-else-if="!store.data" class="empty-state">
      <p>No data yet. Start by importing data on the <router-link to="/import">Data Import</router-link> page.</p>
    </div>

    <template v-else>
      <SaasHealthCards
        v-if="store.data.latestMetrics"
        :latestMetrics="store.data.latestMetrics"
        :trends="store.data.trends"
      />

      <div class="dashboard-grid">
        <div class="card">
          <h3>Merchants</h3>
          <div class="big-number">{{ store.data.merchantCount?.toLocaleString() || 0 }}</div>
          <div v-if="store.data.salesSummary" class="card-detail">
            {{ store.data.salesSummary.activeMerchants }} active in {{ store.data.salesSummary.month }}
          </div>
        </div>

        <div class="card" v-if="store.data.salesSummary">
          <h3>Sales Volume</h3>
          <div class="big-number">{{ formatCurrency(store.data.salesSummary.totalVolume) }}</div>
          <div class="card-detail">{{ store.data.salesSummary.totalTransactions?.toLocaleString() }} transactions</div>
        </div>

        <div class="card" v-if="store.data.feedbackSummary">
          <h3>Feedback Tickets</h3>
          <div class="big-number">{{ store.data.feedbackSummary.total }}</div>
          <div class="card-detail">{{ store.data.feedbackSummary.matched }} matched to merchants</div>
        </div>

        <div class="card" v-if="store.data.scoresSummary">
          <h3>Score Distribution</h3>
          <div class="persona-summary">
            <div class="persona-row">
              <span class="persona-dot sam"></span>
              Sam: {{ store.data.scoresSummary.Sam?.count || 0 }}
            </div>
            <div class="persona-row">
              <span class="persona-dot charlie"></span>
              Charlie: {{ store.data.scoresSummary.Charlie?.count || 0 }}
            </div>
            <div class="persona-row">
              <span class="persona-dot transitional"></span>
              Transitional: {{ store.data.scoresSummary.Transitional?.count || 0 }}
            </div>
          </div>
        </div>
      </div>

      <!-- Feedback Activity Chart -->
      <div class="chart-card">
        <div class="chart-card-header">
          <h3>Feedback Activity by Persona</h3>
          <select v-model="selectedCategory" class="category-select">
            <option value="">All Categories</option>
            <option v-for="cat in store.feedbackCategories" :key="cat" :value="cat">{{ cat }}</option>
          </select>
        </div>
        <div v-if="store.feedbackLoading" class="chart-loading">Loading...</div>
        <div v-else-if="feedbackChartData" class="chart-wrapper-wide">
          <Bar :data="feedbackChartData" :options="feedbackChartOptions" />
        </div>
        <div v-else class="chart-empty">No feedback data in this date range.</div>
      </div>

      <!-- Subscriber Breakdown -->
      <div v-if="subscriberChartData" class="chart-card">
        <h3>Subscriber Breakdown by Package</h3>
        <div class="chart-wrapper">
          <Doughnut :data="subscriberChartData" :options="subscriberChartOptions" />
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.loading, .empty-state { text-align: center; padding: 60px; color: var(--color-text-secondary); }
.empty-state a { color: var(--color-primary); }

.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 4px;
}

.dashboard-header h2 { margin: 0; }

.date-range-filter {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.date-range-filter label {
  color: var(--color-text-secondary);
  font-weight: 500;
}

.date-range-filter input[type="month"] {
  padding: 5px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  background: var(--color-surface);
  color: var(--color-text);
}

.dashboard-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  margin-top: 20px;
}

.card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  box-shadow: var(--shadow);
}

.card h3 {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  margin-bottom: 8px;
}

.big-number {
  font-size: 28px;
  font-weight: 700;
  color: var(--color-text);
}

.card-detail {
  font-size: 13px;
  color: var(--color-text-secondary);
  margin-top: 4px;
}

.persona-summary { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; }

.persona-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 500;
}

.persona-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
}

.persona-dot.sam { background: var(--color-sam); }
.persona-dot.charlie { background: var(--color-charlie); }
.persona-dot.transitional { background: var(--color-transitional); }

.chart-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  margin-top: 20px;
}

.chart-card h3 {
  font-size: 15px;
  margin-bottom: 12px;
}

.chart-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  flex-wrap: wrap;
  gap: 8px;
}

.chart-card-header h3 { margin-bottom: 0; }

.category-select {
  padding: 5px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  background: var(--color-surface);
  color: var(--color-text);
  min-width: 180px;
}

.chart-wrapper { height: 250px; max-width: 500px; }
.chart-wrapper-wide { height: 300px; }

.chart-loading, .chart-empty {
  text-align: center;
  padding: 40px;
  color: var(--color-text-secondary);
  font-size: 13px;
}
</style>
