<script setup>
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import api from '@/api.js'
import { Scatter } from 'vue-chartjs'
import {
  Chart as ChartJS,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend
} from 'chart.js'

ChartJS.register(LinearScale, PointElement, LineElement, Tooltip, Legend)

const router = useRouter()
const data = ref(null)
const loading = ref(true)

onMounted(async () => {
  const res = await api.get('/pricing/assessment')
  data.value = res.data
  loading.value = false
})

// Distinct color per package tier (ordered by price desc for visual hierarchy)
const PACKAGE_COLORS = {
  'Professional Website Package': { bg: 'rgba(59, 130, 246, 0.5)', border: '#3b82f6', line: '#3b82f6' },
  'Local Website Package':        { bg: 'rgba(16, 185, 129, 0.5)', border: '#10b981', line: '#10b981' },
  'Basic Website Package':        { bg: 'rgba(245, 158, 11, 0.5)', border: '#f59e0b', line: '#f59e0b' },
  'Retail Package':               { bg: 'rgba(139, 92, 246, 0.5)', border: '#8b5cf6', line: '#8b5cf6' },
  'Lite Website Package':         { bg: 'rgba(239, 68, 68, 0.5)',  border: '#ef4444', line: '#ef4444' },
  'Free Buy Local Now Services Account': { bg: 'rgba(107, 114, 128, 0.5)', border: '#6b7280', line: '#6b7280' }
}

// Short labels for the legend
const PACKAGE_SHORT = {
  'Professional Website Package': 'Professional',
  'Local Website Package': 'Local',
  'Basic Website Package': 'Basic',
  'Retail Package': 'Retail / E-bike',
  'Lite Website Package': 'Lite',
  'Free Buy Local Now Services Account': 'Free'
}

const scatterData = computed(() => {
  if (!data.value) return null

  const datasets = []
  const pkgOrder = [
    'Professional Website Package',
    'Local Website Package',
    'Basic Website Package',
    'Retail Package',
    'Lite Website Package',
    'Free Buy Local Now Services Account'
  ]

  // One scatter dataset per package
  for (const pkg of pkgOrder) {
    const pts = data.value.points.filter(p => p.billing_package === pkg)
    if (pts.length === 0) continue
    const colors = PACKAGE_COLORS[pkg] || PACKAGE_COLORS['Free Buy Local Now Services Account']
    const price = data.value.pricing[pkg] || 0

    datasets.push({
      label: `${PACKAGE_SHORT[pkg] || pkg} ($${price}/mo)`,
      data: pts.map(p => ({
        x: p.subscription_cost,
        y: p.avg_monthly_revenue,
        merchant: p
      })),
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      pointRadius: 4,
      pointHoverRadius: 7,
      order: 2
    })

    // Regression line for this package (only if 2+ merchants)
    const reg = data.value.packageRegressions[pkg]
    if (reg && reg.count >= 2) {
      datasets.push({
        label: `${PACKAGE_SHORT[pkg] || pkg} trend (R²=${reg.r2.toFixed(2)})`,
        data: [
          { x: reg.minX, y: reg.slope * reg.minX + reg.intercept },
          { x: reg.maxX, y: reg.slope * reg.maxX + reg.intercept }
        ],
        type: 'line',
        borderColor: colors.line,
        borderWidth: 2,
        borderDash: [6, 4],
        pointRadius: 0,
        fill: false,
        order: 1
      })
    }
  }

  return { datasets }
})

const scatterOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'top',
      labels: {
        font: { size: 11 },
        usePointStyle: true,
        pointStyle: 'circle',
        filter: (item) => !item.text.includes('trend')
      }
    },
    tooltip: {
      callbacks: {
        label: (ctx) => {
          const m = ctx.raw.merchant
          if (!m) return ctx.dataset.label
          return [
            `${m.name}`,
            `Plan: ${PACKAGE_SHORT[m.billing_package] || m.billing_package} ($${m.subscription_cost}/mo)`,
            `Avg Revenue: $${m.avg_monthly_revenue.toLocaleString()}/mo`,
            `Score: ${m.score} (${m.persona})`,
            m.mismatch ? (m.mismatch === 'undermonetized' ? 'Upgrade opportunity' : 'At risk') : null
          ].filter(Boolean)
        }
      }
    }
  },
  scales: {
    x: {
      title: { display: true, text: 'Subscription Revenue ($/mo)', font: { size: 13 } },
      min: 0,
      ticks: {
        callback: (v) => '$' + v,
        font: { size: 11 }
      },
      grid: { color: 'rgba(0,0,0,0.05)' }
    },
    y: {
      title: { display: true, text: 'Avg Monthly Online Revenue ($)', font: { size: 13 } },
      ticks: {
        callback: (v) => v >= 1000 ? '$' + Math.round(v / 1000) + 'K' : '$' + v,
        font: { size: 11 }
      },
      beginAtZero: true,
      grid: { color: 'rgba(0,0,0,0.05)' }
    }
  },
  onClick: (evt, elements) => {
    if (elements.length > 0) {
      const el = elements[0]
      const point = scatterData.value.datasets[el.datasetIndex].data[el.index]
      if (point.merchant) {
        router.push(`/merchants/${point.merchant.merchant_id}`)
      }
    }
  }
}))

// Summary metrics
const totalMerchants = computed(() => data.value?.points?.length || 0)
const avgRevenue = computed(() => {
  if (!data.value?.points?.length) return 0
  return Math.round(data.value.points.reduce((s, p) => s + p.avg_monthly_revenue, 0) / data.value.points.length)
})
const avgCost = computed(() => {
  if (!data.value?.points?.length) return 0
  return Math.round(data.value.points.reduce((s, p) => s + p.subscription_cost, 0) / data.value.points.length)
})
const avgRatio = computed(() => avgCost.value > 0 ? Math.round(avgRevenue.value / avgCost.value) : 0)

function formatCurrency(val) {
  if (!val) return '$0'
  return '$' + Math.round(val).toLocaleString()
}
</script>

<template>
  <div class="view">
    <div class="view-header">
      <div>
        <h2>Pricing Assessment</h2>
        <p class="view-desc">Subscription revenue (paid to us) vs. average monthly online revenue, grouped by package tier.</p>
      </div>
    </div>

    <div v-if="loading" class="loading">Loading pricing data...</div>

    <template v-else-if="data">
      <!-- Summary Cards -->
      <div class="summary-grid">
        <div class="summary-card">
          <div class="summary-label">Merchants</div>
          <div class="summary-value">{{ totalMerchants }}</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Avg Subscription</div>
          <div class="summary-value">{{ formatCurrency(avgCost) }}/mo</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Avg Revenue/Merchant</div>
          <div class="summary-value">{{ formatCurrency(avgRevenue) }}/mo</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Revenue/Cost Ratio</div>
          <div class="summary-value">{{ avgRatio }}x</div>
        </div>
      </div>

      <!-- Scatter Plot -->
      <div class="chart-card">
        <h3>Subscription Revenue vs. Avg Monthly Revenue by Package</h3>
        <p class="chart-hint">Each point is a merchant. X-axis is what they pay us; Y-axis is their online revenue. Dashed lines show per-package linear regression trends. Click any point to view merchant detail.</p>
        <div class="chart-wrapper">
          <Scatter v-if="scatterData" :data="scatterData" :options="scatterOptions" />
        </div>
        <!-- Regression stats -->
        <div class="regression-stats">
          <div v-for="(reg, pkg) in data.packageRegressions" :key="pkg" class="reg-stat" v-show="reg.count >= 2">
            <span class="reg-dot" :style="{ background: PACKAGE_COLORS[pkg]?.border || '#6b7280' }"></span>
            <span class="reg-label">{{ PACKAGE_SHORT[pkg] || pkg }}</span>
            <span class="reg-r2">R²={{ reg.r2.toFixed(3) }}</span>
            <span class="reg-n">n={{ reg.count }}</span>
          </div>
        </div>
      </div>

      <!-- Package Breakdown Table -->
      <div class="table-card">
        <h3>Package Summary</h3>
        <table class="data-table">
          <thead>
            <tr>
              <th>Package</th>
              <th>Price</th>
              <th>Merchants</th>
              <th>Avg Revenue/Mo</th>
              <th>Revenue/Cost</th>
              <th>Sam</th>
              <th>Charlie</th>
              <th>Transitional</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="pkg in data.packageStats" :key="pkg.package">
              <td class="pkg-name">
                <span class="pkg-dot" :style="{ background: PACKAGE_COLORS[pkg.package]?.border || '#6b7280' }"></span>
                {{ PACKAGE_SHORT[pkg.package] || pkg.package }}
              </td>
              <td>{{ formatCurrency(pkg.price) }}/mo</td>
              <td>{{ pkg.count }}</td>
              <td>{{ formatCurrency(pkg.avgRevenue) }}</td>
              <td>
                <span class="ratio-badge" :class="pkg.price > 0 ? (pkg.avgRevenue / pkg.price > 100 ? 'high' : pkg.avgRevenue / pkg.price > 30 ? 'mid' : 'low') : ''">
                  {{ pkg.price > 0 ? Math.round(pkg.avgRevenue / pkg.price) + 'x' : '-' }}
                </span>
              </td>
              <td><span class="persona-count sam">{{ pkg.sam }}</span></td>
              <td><span class="persona-count charlie">{{ pkg.charlie }}</span></td>
              <td><span class="persona-count transitional">{{ pkg.transitional || 0 }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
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

.loading {
  text-align: center;
  padding: 60px;
  color: var(--color-text-secondary);
}

/* Summary cards */
.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
  margin-bottom: 24px;
}

.summary-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
  text-align: center;
}

.summary-label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  font-weight: 600;
  margin-bottom: 4px;
}

.summary-value {
  font-size: 22px;
  font-weight: 700;
  color: var(--color-text);
}

/* Chart */
.chart-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  margin-bottom: 24px;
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
  height: 500px;
  position: relative;
}

/* Regression stats row */
.regression-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
}

.reg-stat {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.reg-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.reg-label {
  font-weight: 600;
  color: var(--color-text);
}

.reg-r2 {
  color: var(--color-text-secondary);
  font-family: monospace;
  font-size: 11px;
}

.reg-n {
  color: var(--color-text-secondary);
  font-size: 11px;
}

/* Table */
.table-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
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
}

.pkg-name {
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
}

.pkg-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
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
</style>
