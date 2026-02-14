<script setup>
import { ref, computed, onMounted } from 'vue'
import { useStrategicStore } from '@/stores/strategic'
import { Bar, Bubble } from 'vue-chartjs'
import {
  Chart as ChartJS, CategoryScale, LinearScale, BarElement, PointElement,
  Title, Tooltip, Legend
} from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, Title, Tooltip, Legend)

const store = useStrategicStore()

onMounted(() => {
  store.fetchOverview()
})

const data = computed(() => store.overview)

// Persona colors
const COLORS = {
  Sam: '#f59e0b',
  Charlie: '#3b82f6',
  Transitional: '#8b5cf6'
}

// Revenue vs Merchant Share chart
const shareChartData = computed(() => {
  if (!data.value) return null
  const personas = ['Sam', 'Charlie', 'Transitional']
  const split = data.value.revenueSplit
  return {
    labels: personas,
    datasets: [
      {
        label: '% of Merchants',
        data: personas.map(p => split[p]?.merchantShare || 0),
        backgroundColor: personas.map(p => COLORS[p] + '80'),
        borderRadius: 4
      },
      {
        label: '% of Revenue',
        data: personas.map(p => split[p]?.revenueShare || 0),
        backgroundColor: personas.map(p => COLORS[p]),
        borderRadius: 4
      }
    ]
  }
})

const shareChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: 'bottom' },
    tooltip: {
      callbacks: {
        label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y}%`
      }
    }
  },
  scales: {
    y: {
      beginAtZero: true,
      max: 100,
      ticks: { callback: v => v + '%' }
    }
  }
}

// Strategic Quadrant (bubble chart)
const quadrantChartData = computed(() => {
  if (!data.value) return null
  const maxSize = Math.max(...data.value.quadrantData.map(d => d.size), 1)
  return {
    datasets: [{
      label: 'Feedback Categories',
      data: data.value.quadrantData.map(d => ({
        x: d.x,
        y: d.y,
        r: Math.max(4, (d.size / maxSize) * 30),
        category: d.category,
        total: d.total,
        sam: d.sam,
        charlie: d.charlie,
        tshirtSize: d.tshirtSize,
        revenueAtRisk: d.size
      })),
      backgroundColor: data.value.quadrantData.map(d => {
        if (d.x < -20) return COLORS.Sam + '99'
        if (d.x > 20) return COLORS.Charlie + '99'
        return COLORS.Transitional + '99'
      }),
      borderColor: data.value.quadrantData.map(d => {
        if (d.x < -20) return COLORS.Sam
        if (d.x > 20) return COLORS.Charlie
        return COLORS.Transitional
      }),
      borderWidth: 1
    }]
  }
})

const quadrantChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: ctx => {
          const d = ctx.raw
          return [
            d.category,
            `Tickets: ${d.total} (${d.tshirtSize})`,
            `Sam: ${d.sam}, Charlie: ${d.charlie}`,
            `Subscription Rev at Risk: $${Math.round(d.revenueAtRisk).toLocaleString()}/mo`
          ]
        }
      }
    }
  },
  scales: {
    x: {
      min: -100,
      max: 100,
      title: { display: true, text: 'Sam-aligned ← → Charlie-aligned' },
      grid: {
        color: ctx => ctx.tick.value === 0 ? '#94a3b8' : '#e2e8f0'
      }
    },
    y: {
      min: 0,
      max: 100,
      title: { display: true, text: 'Business Impact' },
      grid: {
        color: ctx => ctx.tick.value === 50 ? '#94a3b8' : '#e2e8f0'
      }
    }
  }
}

// Investment demand split:
// Sam-Aligned = Sam outnumbers Charlie 2:1
// Charlie-Aligned = Charlie within 25% of Sam (charlie >= sam * 0.75)
// Shared = everything else

const samAligned = computed(() => {
  if (!data.value) return []
  return data.value.investmentDemand
    .filter(d => d.sam > d.charlie * 2)
    .sort((a, b) => b.total - a.total)
})

const charlieAligned = computed(() => {
  if (!data.value) return []
  return data.value.investmentDemand
    .filter(d => d.charlie >= d.sam * 0.75)
    .sort((a, b) => b.total - a.total)
})

const sharedInterest = computed(() => {
  if (!data.value) return []
  return data.value.investmentDemand
    .filter(d => !(d.sam > d.charlie * 2) && !(d.charlie >= d.sam * 0.75))
    .sort((a, b) => b.total - a.total)
})

function fmt(n) {
  if (n == null) return '-'
  return '$' + Math.round(n).toLocaleString()
}

const tshirtColors = {
  XS: '#94a3b8',
  S: '#10b981',
  M: '#3b82f6',
  L: '#f59e0b',
  XL: '#ef4444'
}
</script>

<template>
  <div class="strategic-scorecard">
    <div class="page-header">
      <div>
        <h1>Strategic Tension Scorecard</h1>
        <p class="subtitle">Executive view of persona economics, investment demand, and strategic trade-offs</p>
      </div>
    </div>

    <div v-if="store.loading" class="loading">Loading strategic data...</div>

    <template v-else-if="data">
      <!-- Executive Summary Cards -->
      <div class="exec-cards">
        <div v-for="p in ['Sam', 'Charlie', 'Transitional']" :key="p" class="exec-card" :class="p.toLowerCase()">
          <div class="exec-card-header">
            <span class="persona-dot" :style="{ background: COLORS[p] }"></span>
            <span class="persona-name">{{ p }}</span>
            <span
              v-if="data.revenueSplit[p]?.overContributing"
              class="badge badge-green"
            >Over-contributing</span>
            <span
              v-else-if="data.revenueSplit[p] && !data.revenueSplit[p].overContributing"
              class="badge badge-amber"
            >Under-contributing</span>
          </div>
          <div class="exec-metrics">
            <div class="metric">
              <div class="metric-value">{{ data.revenueSplit[p]?.merchantShare || 0 }}%</div>
              <div class="metric-label">Merchants</div>
            </div>
            <div class="metric">
              <div class="metric-value">{{ data.revenueSplit[p]?.revenueShare || 0 }}%</div>
              <div class="metric-label">Revenue</div>
            </div>
            <div class="metric">
              <div class="metric-value">{{ data.revenueSplit[p]?.indexRatio || 0 }}x</div>
              <div class="metric-label">Index</div>
            </div>
            <div class="metric">
              <div class="metric-value">{{ data.revenueSplit[p]?.ticketsPer1kRevenue || 0 }}</div>
              <div class="metric-label">Tix / $1K Rev</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Revenue vs Merchant Share Chart -->
      <div class="card">
        <h2>Revenue vs Merchant Share</h2>
        <div class="chart-container" v-if="shareChartData">
          <Bar :data="shareChartData" :options="shareChartOptions" />
        </div>
      </div>

      <!-- Investment Demand -->
      <div class="card">
        <h2>Investment Demand by Persona Alignment</h2>
        <div class="demand-columns three-col">
          <div class="demand-column sam-column">
            <div class="column-header">
              <span class="persona-dot" :style="{ background: COLORS.Sam }"></span>
              Sam-Aligned
              <span class="demand-stat">Sam outnumbers Charlie 2:1</span>
            </div>
            <div v-if="samAligned.length === 0" class="empty-col">No Sam-only categories</div>
            <div
              v-for="d in samAligned"
              :key="d.category"
              class="demand-card"
            >
              <div class="demand-card-top">
                <span class="demand-cat">{{ d.category }}</span>
                <span class="tshirt-badge" :style="{ background: tshirtColors[d.tshirtSize] }">
                  {{ d.tshirtSize }}
                </span>
              </div>
              <div class="demand-card-stats">
                <span>{{ d.total }} tickets</span>
                <span>{{ d.uniqueMerchants }} merchants</span>
                <span>{{ fmt(d.revenueAtRisk) }}/mo at risk</span>
              </div>
            </div>
          </div>

          <div class="demand-column shared-column">
            <div class="column-header">
              <span class="persona-dot" :style="{ background: '#10b981' }"></span>
              Shared
              <span class="demand-stat">Mixed demand</span>
            </div>
            <div v-if="sharedInterest.length === 0" class="empty-col">No shared categories</div>
            <div
              v-for="d in sharedInterest"
              :key="d.category"
              class="demand-card"
            >
              <div class="demand-card-top">
                <span class="demand-cat">{{ d.category }}</span>
                <span class="tshirt-badge" :style="{ background: tshirtColors[d.tshirtSize] }">
                  {{ d.tshirtSize }}
                </span>
              </div>
              <div class="demand-card-stats">
                <span>{{ d.total }} tickets ({{ d.sam }}S / {{ d.charlie }}C)</span>
                <span>{{ d.uniqueMerchants }} merchants</span>
                <span>{{ fmt(d.revenueAtRisk) }}/mo at risk</span>
              </div>
            </div>
          </div>

          <div class="demand-column charlie-column">
            <div class="column-header">
              <span class="persona-dot" :style="{ background: COLORS.Charlie }"></span>
              Charlie-Aligned
              <span class="demand-stat">Charlie within 25% of Sam</span>
            </div>
            <div v-if="charlieAligned.length === 0" class="empty-col">No Charlie-only categories</div>
            <div
              v-for="d in charlieAligned"
              :key="d.category"
              class="demand-card"
            >
              <div class="demand-card-top">
                <span class="demand-cat">{{ d.category }}</span>
                <span class="tshirt-badge" :style="{ background: tshirtColors[d.tshirtSize] }">
                  {{ d.tshirtSize }}
                </span>
              </div>
              <div class="demand-card-stats">
                <span>{{ d.total }} tickets</span>
                <span>{{ d.uniqueMerchants }} merchants</span>
                <span>{{ fmt(d.revenueAtRisk) }}/mo at risk</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Strategic Quadrant -->
      <div class="card">
        <h2>Strategic Priority Quadrant</h2>
        <p class="chart-hint">Bubble size = revenue at risk. Color = persona alignment.</p>
        <div class="quadrant-labels">
          <span class="ql ql-tl">Sam High-Impact</span>
          <span class="ql ql-tr">Charlie High-Impact</span>
          <span class="ql ql-bl">Sam Low-Impact</span>
          <span class="ql ql-br">Charlie Low-Impact</span>
        </div>
        <div class="chart-container chart-quadrant" v-if="quadrantChartData">
          <Bubble :data="quadrantChartData" :options="quadrantChartOptions" />
        </div>
      </div>

      <!-- Cancellation Persona Split -->
      <div v-if="data.cancellationPersonaSplit.total > 0" class="card">
        <h2>Cancellation Persona Distribution</h2>
        <div class="cancel-grid">
          <div v-for="p in ['Sam', 'Charlie', 'Transitional', 'Unmatched']" :key="p" class="cancel-stat">
            <div class="cancel-value" :style="{ color: COLORS[p] || '#94a3b8' }">
              {{ data.cancellationPersonaSplit[p] }}
            </div>
            <div class="cancel-label">{{ p }}</div>
            <div class="cancel-pct" v-if="data.cancellationPersonaSplit.total > 0">
              {{ Math.round(data.cancellationPersonaSplit[p] / data.cancellationPersonaSplit.total * 100) }}%
            </div>
          </div>
          <div class="cancel-stat total">
            <div class="cancel-value">{{ data.cancellationPersonaSplit.total }}</div>
            <div class="cancel-label">Total</div>
          </div>
        </div>
      </div>

      <!-- Decision Framework -->
      <div v-if="data.narrative.length > 0" class="card narrative-card">
        <h2>Decision Framework</h2>
        <div class="narrative">
          <p v-for="(para, i) in data.narrative" :key="i" class="narrative-para">
            {{ para }}
          </p>
        </div>
      </div>
    </template>

    <!-- Empty state -->
    <div v-else class="empty-state">
      <p>No merchant data available. Import merchant and feedback data to generate strategic insights.</p>
    </div>
  </div>
</template>

<style scoped>
.strategic-scorecard {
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

.loading, .empty-state {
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

/* Executive Cards */
.exec-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  margin-bottom: 20px;
}

.exec-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
  border-top: 3px solid var(--color-border);
}

.exec-card.sam { border-top-color: #f59e0b; }
.exec-card.charlie { border-top-color: #3b82f6; }
.exec-card.transitional { border-top-color: #8b5cf6; }

.exec-card-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.persona-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.persona-name {
  font-weight: 600;
  font-size: 15px;
}

.badge {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 10px;
  font-weight: 500;
  margin-left: auto;
}

.badge-green {
  background: #d1fae5;
  color: #065f46;
}

.badge-amber {
  background: #fef3c7;
  color: #92400e;
}

.exec-metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.metric {
  text-align: center;
}

.metric-value {
  font-size: 18px;
  font-weight: 700;
}

.metric-label {
  font-size: 10px;
  color: var(--color-text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

/* Charts */
.chart-container {
  height: 280px;
}

.chart-quadrant {
  height: 400px;
  position: relative;
}

.chart-hint {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-bottom: 12px;
}

/* Quadrant labels */
.quadrant-labels {
  position: relative;
  height: 0;
  z-index: 1;
}

.ql {
  position: absolute;
  font-size: 10px;
  color: var(--color-text-secondary);
  opacity: 0.6;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.ql-tl { top: 36px; left: 20px; }
.ql-tr { top: 36px; right: 20px; }
.ql-bl { top: 220px; left: 20px; }
.ql-br { top: 220px; right: 20px; }

/* Investment Demand */
.demand-columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.demand-columns.three-col {
  grid-template-columns: 1fr 1fr 1fr;
}

.demand-column {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.column-header {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  font-size: 14px;
  padding-bottom: 8px;
  border-bottom: 2px solid var(--color-border);
}

.demand-stat {
  margin-left: auto;
  font-size: 11px;
  font-weight: 400;
  color: var(--color-text-secondary);
}

.demand-card {
  background: var(--color-bg);
  border-radius: var(--radius);
  padding: 10px 12px;
}

.demand-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.demand-cat {
  font-size: 13px;
  font-weight: 500;
}

.tshirt-badge {
  font-size: 10px;
  font-weight: 700;
  color: #fff;
  padding: 1px 6px;
  border-radius: 3px;
}

.demand-card-stats {
  display: flex;
  gap: 12px;
  font-size: 11px;
  color: var(--color-text-secondary);
}

.empty-col {
  text-align: center;
  padding: 20px;
  color: var(--color-text-secondary);
  font-size: 13px;
}

/* Cancellation grid */
.cancel-grid {
  display: flex;
  gap: 20px;
  justify-content: center;
}

.cancel-stat {
  text-align: center;
  min-width: 80px;
}

.cancel-stat.total {
  padding-left: 20px;
  border-left: 1px solid var(--color-border);
}

.cancel-value {
  font-size: 28px;
  font-weight: 700;
}

.cancel-label {
  font-size: 12px;
  color: var(--color-text-secondary);
}

.cancel-pct {
  font-size: 11px;
  color: var(--color-text-secondary);
}

/* Narrative */
.narrative-card {
  border-left: 3px solid var(--color-primary);
}

.narrative-para {
  font-size: 14px;
  line-height: 1.7;
  margin-bottom: 12px;
  color: var(--color-text);
}

.narrative-para:last-child {
  margin-bottom: 0;
  font-weight: 500;
}
</style>
