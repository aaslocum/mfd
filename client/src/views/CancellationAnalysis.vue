<script setup>
import { onMounted, ref, computed, watch } from 'vue'
import api from '@/api.js'
import MonthPicker from '@/components/MonthPicker.vue'
import { Bar, Line, Doughnut } from 'vue-chartjs'
import {
  Chart as ChartJS, ArcElement, BarElement, LineElement, PointElement,
  CategoryScale, LinearScale, Tooltip, Legend, Filler
} from 'chart.js'

ChartJS.register(ArcElement, BarElement, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend, Filler)

const analytics = ref(null)
const cancellations = ref([])
const loading = ref(true)
const search = ref('')
const startDate = ref('')
const endDate = ref('')

async function fetchData() {
  loading.value = true
  const params = {}
  if (startDate.value) params.startDate = startDate.value
  if (endDate.value) params.endDate = endDate.value

  const [analyticsRes, listRes] = await Promise.all([
    api.get('/cancellations/analytics', { params }),
    api.get('/cancellations', { params })
  ])
  analytics.value = analyticsRes.data
  cancellations.value = listRes.data
  loading.value = false
}

onMounted(fetchData)
watch([startDate, endDate], fetchData)

const filteredCancellations = computed(() => {
  if (!search.value.trim()) return cancellations.value
  const q = search.value.toLowerCase()
  return cancellations.value.filter(c =>
    (c.company_name && c.company_name.toLowerCase().includes(q)) ||
    (c.cancellation_notes && c.cancellation_notes.toLowerCase().includes(q)) ||
    (c.billing_package && c.billing_package.toLowerCase().includes(q))
  )
})

// --- Chart data computeds ---

// Cancellations by Package (horizontal bar)
const packageChartData = computed(() => {
  if (!analytics.value?.byPackage?.length) return null
  const data = analytics.value.byPackage
  return {
    labels: data.map(d => d.package),
    datasets: [{
      label: 'Cancellations',
      data: data.map(d => d.count),
      backgroundColor: '#ef4444'
    }]
  }
})

const packageChartOptions = {
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        afterLabel: (ctx) => {
          const item = analytics.value.byPackage[ctx.dataIndex]
          return `Avg Revenue: $${item.avgRevenue}\nAvg Tenure: ${item.avgTenureMonths} mo`
        }
      }
    }
  },
  scales: {
    x: { beginAtZero: true, ticks: { precision: 0 } },
    y: { ticks: { font: { size: 11 } } }
  }
}

// Trend by Month (line)
const trendChartData = computed(() => {
  if (!analytics.value?.byMonth?.length) return null
  return {
    labels: analytics.value.byMonth.map(d => d.month),
    datasets: [{
      label: 'Cancellations',
      data: analytics.value.byMonth.map(d => d.count),
      borderColor: '#ef4444',
      backgroundColor: 'rgba(239, 68, 68, 0.1)',
      fill: true,
      tension: 0.3,
      pointRadius: 4,
      pointBackgroundColor: '#ef4444'
    }]
  }
})

const trendChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false }
  },
  scales: {
    x: { grid: { display: false }, ticks: { font: { size: 11 } } },
    y: { beginAtZero: true, ticks: { precision: 0, font: { size: 11 } } }
  }
}

// ICP Tier (doughnut)
const tierChartData = computed(() => {
  if (!analytics.value?.byIcpTier?.length) return null
  const colors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#6b7280', '#ef4444', '#06b6d4']
  const data = analytics.value.byIcpTier
  return {
    labels: data.map(d => d.tier),
    datasets: [{
      data: data.map(d => d.count),
      backgroundColor: colors.slice(0, data.length)
    }]
  }
})

const tierChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: 'right', labels: { font: { size: 11 }, padding: 10 } }
  }
}

// Service Usage at Cancellation (horizontal bar, % based)
const serviceChartData = computed(() => {
  if (!analytics.value?.serviceUsage?.length) return null
  const data = analytics.value.serviceUsage
  return {
    labels: data.map(d => d.service),
    datasets: [{
      label: '% Active at Cancellation',
      data: data.map(d => d.pct),
      backgroundColor: ['#3b82f6', '#8b5cf6', '#06b6d4', '#f59e0b', '#10b981']
    }]
  }
})

const serviceChartOptions = {
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => {
          const item = analytics.value.serviceUsage[ctx.dataIndex]
          return `${item.pct}% (${item.count} of ${analytics.value.totals.count})`
        }
      }
    }
  },
  scales: {
    x: { beginAtZero: true, max: 100, ticks: { callback: v => v + '%' } },
    y: { ticks: { font: { size: 12 } } }
  }
}

// Tenure Distribution (bar)
const tenureChartData = computed(() => {
  if (!analytics.value?.tenureDistribution?.length) return null
  const data = analytics.value.tenureDistribution
  return {
    labels: data.map(d => d.bucket),
    datasets: [{
      label: 'Cancellations',
      data: data.map(d => d.count),
      backgroundColor: '#f59e0b'
    }]
  }
})

const tenureChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: {
    x: { ticks: { font: { size: 11 } } },
    y: { beginAtZero: true, ticks: { precision: 0 } }
  }
}

// Revenue Distribution (bar)
const revenueChartData = computed(() => {
  if (!analytics.value?.revenueDistribution?.length) return null
  const data = analytics.value.revenueDistribution
  return {
    labels: data.map(d => d.bucket),
    datasets: [{
      label: 'Cancellations',
      data: data.map(d => d.count),
      backgroundColor: '#8b5cf6'
    }]
  }
})

const revenueChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: {
    x: { ticks: { font: { size: 11 } } },
    y: { beginAtZero: true, ticks: { precision: 0 } }
  }
}

function formatCurrency(val) {
  if (!val) return '$0'
  return '$' + Math.round(val).toLocaleString()
}

function formatTenure(months) {
  if (!months) return '-'
  if (months < 12) return `${months} mo`
  return `${(months / 12).toFixed(1)} yr`
}
</script>

<template>
  <div class="view">
    <div class="view-header">
      <div>
        <h2>Cancellation Analysis</h2>
        <p class="view-desc">Analyze patterns in merchant cancellations — who cancels and why.</p>
      </div>
      <div class="filter-bar">
        <div class="filter-group">
          <label>From</label>
          <MonthPicker v-model="startDate" />
        </div>
        <div class="filter-group">
          <label>To</label>
          <MonthPicker v-model="endDate" />
        </div>
      </div>
    </div>

    <div v-if="loading" class="loading">Loading cancellation data...</div>

    <div v-else-if="!analytics || analytics.totals.count === 0" class="empty-state">
      <p>No cancellation data. Import a cancellation report on the <router-link to="/import">Data Import</router-link> page.</p>
    </div>

    <template v-else>
      <!-- Summary Cards -->
      <div class="summary-grid">
        <div class="summary-card">
          <h3>Total Cancellations</h3>
          <div class="big-number danger">{{ analytics.totals.count }}</div>
        </div>
        <div class="summary-card">
          <h3>Avg Monthly Revenue</h3>
          <div class="big-number">{{ formatCurrency(analytics.totals.avgRevenue) }}</div>
          <div class="card-detail">at time of cancellation</div>
        </div>
        <div class="summary-card">
          <h3>Avg Tenure</h3>
          <div class="big-number">{{ formatTenure(analytics.totals.avgTenureMonths) }}</div>
          <div class="card-detail">before cancellation</div>
        </div>
        <div class="summary-card">
          <h3>Repeat Cancellers</h3>
          <div class="big-number">{{ analytics.totals.repeatCancellers }}</div>
          <div class="card-detail">cancelled more than once</div>
        </div>
      </div>

      <!-- Charts Row 1: Trend + By Package -->
      <div class="charts-grid">
        <div class="chart-card" v-if="trendChartData">
          <h3>Cancellation Trend</h3>
          <div class="chart-wrapper">
            <Line :data="trendChartData" :options="trendChartOptions" />
          </div>
        </div>
        <div class="chart-card" v-if="packageChartData">
          <h3>By Package</h3>
          <div class="chart-wrapper">
            <Bar :data="packageChartData" :options="packageChartOptions" />
          </div>
        </div>
      </div>

      <!-- Charts Row 2: ICP Tier + Service Usage -->
      <div class="charts-grid">
        <div class="chart-card" v-if="tierChartData">
          <h3>By ICP Tier</h3>
          <div class="chart-wrapper">
            <Doughnut :data="tierChartData" :options="tierChartOptions" />
          </div>
        </div>
        <div class="chart-card" v-if="serviceChartData">
          <h3>Service Usage at Cancellation</h3>
          <div class="chart-wrapper">
            <Bar :data="serviceChartData" :options="serviceChartOptions" />
          </div>
        </div>
      </div>

      <!-- Charts Row 3: Tenure + Revenue Distribution -->
      <div class="charts-grid">
        <div class="chart-card" v-if="tenureChartData">
          <h3>Tenure Distribution</h3>
          <div class="chart-wrapper">
            <Bar :data="tenureChartData" :options="tenureChartOptions" />
          </div>
        </div>
        <div class="chart-card" v-if="revenueChartData">
          <h3>Revenue at Cancellation</h3>
          <div class="chart-wrapper">
            <Bar :data="revenueChartData" :options="revenueChartOptions" />
          </div>
        </div>
      </div>

      <!-- Package Breakdown Table -->
      <div v-if="analytics.byPackage.length" class="table-card">
        <h3>Package Breakdown</h3>
        <table class="data-table">
          <thead>
            <tr>
              <th>Package</th>
              <th>Cancellations</th>
              <th>Avg Monthly Revenue</th>
              <th>Avg Tenure</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in analytics.byPackage" :key="p.package">
              <td>{{ p.package }}</td>
              <td>{{ p.count }}</td>
              <td>{{ formatCurrency(p.avgRevenue) }}</td>
              <td>{{ formatTenure(p.avgTenureMonths) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Cancellations Table -->
      <div class="table-card">
        <div class="table-header">
          <h3>All Cancellations</h3>
          <input v-model="search" placeholder="Search company, notes, package..." class="search-input" />
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Package</th>
                <th>Date</th>
                <th>Tenure</th>
                <th>Avg Mo. Revenue</th>
                <th>ICP Tier</th>
                <th>Times Cancelled</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in filteredCancellations" :key="c.id">
                <td class="company-cell">{{ c.company_name || '-' }}</td>
                <td>{{ c.billing_package || '-' }}</td>
                <td>{{ c.cancellation_date || '-' }}</td>
                <td>{{ c.time_as_client || '-' }}</td>
                <td>{{ c.avg_monthly_online_sales != null ? formatCurrency(c.avg_monthly_online_sales) : '-' }}</td>
                <td>{{ c.icp_tier || '-' }}</td>
                <td>{{ c.times_canceled || 1 }}</td>
                <td class="notes-cell">{{ c.cancellation_notes || '-' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="table-footer">{{ filteredCancellations.length }} cancellations</div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.view-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 20px;
}

.view-desc {
  font-size: 13px;
  color: var(--color-text-secondary);
  margin-top: 2px;
}

.filter-bar {
  display: flex;
  gap: 12px;
  align-items: flex-end;
}

.filter-group label {
  display: block;
  font-size: 11px;
  color: var(--color-text-secondary);
  margin-bottom: 2px;
  font-weight: 500;
}

.filter-input {
  padding: 5px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  background: var(--color-surface);
  color: var(--color-text);
}

.loading, .empty-state {
  text-align: center;
  padding: 60px;
  color: var(--color-text-secondary);
}

.empty-state a { color: var(--color-primary); }

/* Summary Cards */
.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
  margin-bottom: 20px;
}

.summary-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  box-shadow: var(--shadow);
}

.summary-card h3 {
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

.big-number.danger { color: var(--color-danger); }

.card-detail {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-top: 2px;
}

/* Charts */
.charts-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-bottom: 16px;
}

@media (max-width: 900px) {
  .charts-grid { grid-template-columns: 1fr; }
}

.chart-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
}

.chart-card h3 {
  font-size: 14px;
  margin-bottom: 12px;
}

.chart-wrapper {
  height: 260px;
  position: relative;
}

/* Tables */
.table-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
  margin-bottom: 16px;
}

.table-card h3 {
  font-size: 14px;
  margin-bottom: 12px;
}

.table-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  gap: 12px;
}

.table-header h3 { margin-bottom: 0; }

.search-input {
  padding: 6px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  min-width: 240px;
}

.table-scroll {
  overflow-x: auto;
}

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
  letter-spacing: 0.5px;
  background: #fafafa;
  white-space: nowrap;
}

.company-cell {
  font-weight: 500;
  white-space: nowrap;
}

.notes-cell {
  max-width: 300px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.table-footer {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-top: 8px;
}
</style>
