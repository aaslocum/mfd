<script setup>
import { onMounted, computed } from 'vue'
import { useEconomicsStore } from '@/stores/economics.js'
import { exportToCSV } from '@/utils/export.js'
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip, Legend
} from 'chart.js'

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend)

const store = useEconomicsStore()
onMounted(() => store.fetchSummary())

const personas = computed(() => {
  if (!store.data?.byPersona) return []
  return ['Sam', 'Charlie', 'Transitional']
    .map(p => store.data.byPersona[p])
    .filter(Boolean)
})

const totalSubscriptionRevenue = computed(() => store.data?.totals?.totalSubscriptionRevenue || 0)

// Cost-to-serve chart: tickets per $1K subscription revenue by persona
const costChartData = computed(() => {
  if (!personas.value.length) return null
  return {
    labels: personas.value.map(p => p.persona),
    datasets: [{
      label: 'Tickets per $1K Subscription Revenue',
      data: personas.value.map(p => p.ticketsPer1kSubscription),
      backgroundColor: ['#f59e0b', '#3b82f6', '#8b5cf6']
    }]
  }
})

const costChartOptions = {
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => `${ctx.raw} tickets per $1K subscription revenue`
      }
    }
  },
  scales: {
    x: { beginAtZero: true, title: { display: true, text: 'Tickets per $1K Subscription Rev' } },
    y: { ticks: { font: { size: 13, weight: 'bold' } } }
  }
}

// Revenue comparison chart: subscription revenue by persona
const revenueChartData = computed(() => {
  if (!personas.value.length) return null
  return {
    labels: personas.value.map(p => p.persona),
    datasets: [
      {
        label: 'Subscription Revenue',
        data: personas.value.map(p => p.totalSubscriptionRevenue),
        backgroundColor: ['rgba(245, 158, 11, 0.7)', 'rgba(59, 130, 246, 0.7)', 'rgba(139, 92, 246, 0.7)']
      }
    ]
  }
})

const revenueChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => `Subscription: $${ctx.raw.toLocaleString()}/mo`
      }
    }
  },
  scales: {
    x: {},
    y: {
      beginAtZero: true,
      ticks: { callback: (v) => v >= 1000 ? '$' + Math.round(v / 1000) + 'K' : '$' + v }
    }
  }
}

function formatCurrency(val) {
  if (!val && val !== 0) return '$0'
  return '$' + Math.round(val).toLocaleString()
}

function handleExport() {
  if (!store.data) return
  window.location.href = '/api/economics/summary?format=csv'
}

function getHealthClass(ticketsPer1k) {
  if (ticketsPer1k <= 2) return 'health-good'
  if (ticketsPer1k <= 5) return 'health-mid'
  return 'health-poor'
}

function getHealthLabel(ticketsPer1k) {
  if (ticketsPer1k <= 2) return 'Healthy'
  if (ticketsPer1k <= 5) return 'Moderate'
  return 'High Cost'
}
</script>

<template>
  <div class="view">
    <div class="view-header">
      <div>
        <h2>Segment Economics</h2>
        <p class="view-desc">Revenue, cost-to-serve, and margin analysis by merchant persona and package tier.</p>
      </div>
      <button v-if="store.data" class="export-btn" @click="handleExport">Export CSV</button>
    </div>

    <div v-if="store.loading" class="loading">Analyzing segment economics...</div>

    <template v-else-if="store.data">
      <!-- Revenue by Persona Cards -->
      <div class="persona-cards">
        <div
          v-for="p in personas"
          :key="p.persona"
          class="persona-card"
          :class="'persona-' + p.persona.toLowerCase()"
        >
          <div class="persona-header">
            <span class="persona-dot" :class="p.persona.toLowerCase()"></span>
            <h3>{{ p.persona }}</h3>
            <span class="merchant-count">{{ p.count }} merchants</span>
          </div>
          <div class="persona-metrics">
            <div class="metric">
              <span class="metric-label">Subscription Revenue</span>
              <span class="metric-value">{{ formatCurrency(p.totalSubscriptionRevenue) }}/mo</span>
            </div>
            <div class="metric">
              <span class="metric-label">Avg/Merchant</span>
              <span class="metric-value">{{ formatCurrency(p.avgSubscriptionPerMerchant) }}/mo</span>
            </div>
            <div class="metric">
              <span class="metric-label">Revenue Share</span>
              <span class="metric-value">{{ p.subscriptionRevenueShare }}%</span>
            </div>
            <div class="metric">
              <span class="metric-label">Merchant Share</span>
              <span class="metric-value">{{ p.merchantShare }}%</span>
            </div>
          </div>
          <div class="persona-index" :class="p.subscriptionRevenueShare > p.merchantShare ? 'over' : 'under'">
            {{ p.subscriptionRevenueShare > p.merchantShare ? 'Over-contributing' : 'Under-contributing' }}
            ({{ Math.abs(Math.round(p.subscriptionRevenueShare - p.merchantShare)) }}pp gap)
          </div>
        </div>
      </div>

      <!-- Revenue Composition Chart -->
      <div class="charts-row">
        <div class="chart-card" v-if="revenueChartData">
          <h3>Subscription Revenue by Persona</h3>
          <p class="chart-hint">Monthly subscription fees paid to Workstand, by persona segment.</p>
          <div class="chart-wrapper">
            <Bar :data="revenueChartData" :options="revenueChartOptions" />
          </div>
        </div>

        <div class="chart-card" v-if="costChartData">
          <h3>Cost-to-Serve Proxy</h3>
          <p class="chart-hint">Feedback tickets per $1K subscription revenue — higher = more support-intensive per dollar earned.</p>
          <div class="chart-wrapper">
            <Bar :data="costChartData" :options="costChartOptions" />
          </div>
        </div>
      </div>

      <!-- Revenue by Package Table -->
      <div class="table-card">
        <h3>Subscription Revenue by Package Tier</h3>
        <table class="data-table">
          <thead>
            <tr>
              <th>Package</th>
              <th>Price</th>
              <th>Merchants</th>
              <th>Subscription Rev/mo</th>
              <th>Annual Rev</th>
              <th>Sam</th>
              <th>Charlie</th>
              <th>Trans</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="pkg in store.data.byPackage" :key="pkg.package">
              <td class="pkg-name">{{ pkg.shortName }}</td>
              <td>{{ formatCurrency(pkg.price) }}/mo</td>
              <td>{{ pkg.count }}</td>
              <td><strong>{{ formatCurrency(pkg.totalSubscriptionRevenue) }}</strong></td>
              <td>{{ formatCurrency(pkg.totalSubscriptionRevenue * 12) }}</td>
              <td><span class="persona-count sam">{{ pkg.sam }}</span></td>
              <td><span class="persona-count charlie">{{ pkg.charlie }}</span></td>
              <td><span class="persona-count transitional">{{ pkg.transitional }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Segment Health Summary -->
      <div class="table-card">
        <h3>Segment Health Summary</h3>
        <table class="data-table">
          <thead>
            <tr>
              <th>Persona</th>
              <th>Merchants</th>
              <th>Subscription Rev</th>
              <th>Avg Subscription</th>
              <th>Avg Online Sales</th>
              <th>Avg Tickets/Mo</th>
              <th>Tickets/$1K Sub Rev</th>
              <th>Health</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in personas" :key="p.persona">
              <td>
                <span class="persona-dot-inline" :class="p.persona.toLowerCase()"></span>
                <strong>{{ p.persona }}</strong>
              </td>
              <td>{{ p.count }}</td>
              <td>{{ formatCurrency(p.totalSubscriptionRevenue) }}/mo</td>
              <td>{{ formatCurrency(p.avgSubscriptionPerMerchant) }}/mo</td>
              <td>{{ formatCurrency(p.avgOnlinePerMerchant) }}/mo</td>
              <td>{{ p.avgFeedbackPerMerchant }}</td>
              <td>{{ p.ticketsPer1kSubscription }}</td>
              <td>
                <span class="health-badge" :class="getHealthClass(p.ticketsPer1kSubscription)">
                  {{ getHealthLabel(p.ticketsPer1kSubscription) }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <div v-else class="empty-state">
      <p>No data available. Import merchant and sales data on the <router-link to="/import">Data Import</router-link> page.</p>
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

.view-desc {
  color: var(--color-text-secondary);
  margin-top: 2px;
  font-size: 14px;
}

.export-btn {
  padding: 8px 16px;
  background: var(--color-primary);
  color: #fff;
  border: none;
  border-radius: var(--radius);
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
}

.export-btn:hover { opacity: 0.9; }

.loading { text-align: center; padding: 60px; color: var(--color-text-secondary); }
.empty-state { text-align: center; padding: 40px; color: var(--color-text-secondary); }
.empty-state a { color: var(--color-primary); }

/* Persona Cards */
.persona-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 16px;
  margin-bottom: 24px;
}

.persona-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  border-left: 4px solid transparent;
}

.persona-card.persona-sam { border-left-color: #f59e0b; }
.persona-card.persona-charlie { border-left-color: #3b82f6; }
.persona-card.persona-transitional { border-left-color: #8b5cf6; }

.persona-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.persona-header h3 {
  font-size: 16px;
  margin: 0;
  flex: 1;
}

.merchant-count {
  font-size: 12px;
  color: var(--color-text-secondary);
  background: var(--color-bg);
  padding: 2px 8px;
  border-radius: 10px;
}

.persona-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  flex-shrink: 0;
}

.persona-dot.sam { background: #f59e0b; }
.persona-dot.charlie { background: #3b82f6; }
.persona-dot.transitional { background: #8b5cf6; }

.persona-metrics {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 12px;
}

.metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.metric-label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  font-weight: 600;
}

.metric-value {
  font-size: 16px;
  font-weight: 700;
}

.persona-index {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 4px;
  font-weight: 500;
  text-align: center;
}

.persona-index.over { background: #dcfce7; color: #166534; }
.persona-index.under { background: #fef2f2; color: #991b1b; }

/* Charts */
.charts-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-bottom: 24px;
}

@media (max-width: 900px) {
  .charts-row { grid-template-columns: 1fr; }
}

.chart-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
}

.chart-card h3 {
  font-size: 15px;
  margin-bottom: 4px;
}

.chart-hint {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-bottom: 12px;
}

.chart-wrapper {
  height: 280px;
  position: relative;
}

/* Tables */
.table-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  margin-bottom: 24px;
  overflow-x: auto;
}

.table-card h3 {
  font-size: 15px;
  margin-bottom: 12px;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.data-table th,
.data-table td {
  padding: 8px 12px;
  text-align: left;
  border-bottom: 1px solid var(--color-border);
}

.data-table th {
  font-weight: 600;
  color: var(--color-text-secondary);
  font-size: 11px;
  text-transform: uppercase;
  white-space: nowrap;
}

.pkg-name {
  font-weight: 600;
}

.ratio-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
}

.ratio-badge.high { background: #dcfce7; color: #166534; }
.ratio-badge.mid { background: #fef3c7; color: #92400e; }
.ratio-badge.low { background: #fef2f2; color: #991b1b; }

.persona-count {
  display: inline-block;
  min-width: 28px;
  text-align: center;
  padding: 2px 6px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 500;
}

.persona-count.sam { background: #fef3c7; color: #92400e; }
.persona-count.charlie { background: #dbeafe; color: #1e40af; }
.persona-count.transitional { background: #ede9fe; color: #5b21b6; }

.persona-dot-inline {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-right: 6px;
  vertical-align: middle;
}

.persona-dot-inline.sam { background: #f59e0b; }
.persona-dot-inline.charlie { background: #3b82f6; }
.persona-dot-inline.transitional { background: #8b5cf6; }

.health-badge {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
}

.health-badge.health-good { background: #dcfce7; color: #166534; }
.health-badge.health-mid { background: #fef3c7; color: #92400e; }
.health-badge.health-poor { background: #fef2f2; color: #991b1b; }
</style>
