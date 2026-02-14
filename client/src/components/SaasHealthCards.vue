<script setup>
import { computed } from 'vue'
import { Line } from 'vue-chartjs'
import { Chart as ChartJS, LineElement, PointElement, CategoryScale, LinearScale, Filler } from 'chart.js'

ChartJS.register(LineElement, PointElement, CategoryScale, LinearScale, Filler)

const props = defineProps({
  latestMetrics: { type: Object, default: null },
  trends: { type: Array, default: () => [] }
})

const cards = computed(() => {
  if (!props.latestMetrics) return []

  const m = props.latestMetrics
  return [
    {
      label: 'Subscribers',
      value: m.client_count || m.total_count || 0,
      format: 'number',
      trendKey: 'client_count',
      color: '#3b82f6'
    },
    {
      label: 'Retention Rate',
      value: m.retention_rate_monthly,
      format: 'percent',
      trendKey: 'retention_rate_monthly',
      color: '#10b981'
    },
    {
      label: 'Monthly Revenue',
      value: m.total_monthly_recurring_revenue || m.hosted_monthly_revenue,
      format: 'currency',
      trendKey: 'total_monthly_recurring_revenue',
      color: '#f59e0b'
    },
    {
      label: 'Churn Rate',
      value: m.churn_rate,
      format: 'percent',
      trendKey: 'churn_rate',
      color: '#ef4444',
      invertColor: true
    },
    {
      label: 'Hosted ARR',
      value: m.hosted_subscription_arr,
      format: 'currency_k',
      trendKey: 'hosted_subscription_arr',
      color: '#8b5cf6'
    }
  ]
})

function formatValue(value, format) {
  if (value === null || value === undefined) return 'N/A'
  switch (format) {
    case 'number': return value.toLocaleString()
    case 'percent': return (value * 100).toFixed(1) + '%'
    case 'currency': return '$' + Math.round(value).toLocaleString()
    case 'currency_k': return '$' + (value / 1000).toFixed(0) + 'K'
    default: return value
  }
}

function getSparklineData(trendKey) {
  const values = props.trends.map(t => t[trendKey]).filter(v => v !== null && v !== undefined)
  if (values.length < 2) return null
  return {
    labels: values.map((_, i) => i),
    datasets: [{
      data: values,
      borderColor: cards.value.find(c => c.trendKey === trendKey)?.color || '#3b82f6',
      backgroundColor: 'transparent',
      borderWidth: 1.5,
      pointRadius: 0,
      tension: 0.3,
      fill: false
    }]
  }
}

const sparklineOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false }, tooltip: { enabled: false } },
  scales: {
    x: { display: false },
    y: { display: false }
  },
  elements: { point: { radius: 0 } }
}
</script>

<template>
  <div class="health-cards">
    <div v-for="card in cards" :key="card.label" class="health-card">
      <div class="card-label">{{ card.label }}</div>
      <div class="card-value">{{ formatValue(card.value, card.format) }}</div>
      <div class="sparkline" v-if="getSparklineData(card.trendKey)">
        <Line :data="getSparklineData(card.trendKey)" :options="sparklineOptions" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.health-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
}

.health-card {
  background: var(--color-surface, #fff);
  border: 1px solid var(--color-border, #e2e8f0);
  border-radius: var(--radius, 6px);
  padding: 16px;
  box-shadow: var(--shadow);
}

.card-label {
  font-size: 12px;
  color: var(--color-text-secondary, #64748b);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 4px;
}

.card-value {
  font-size: 24px;
  font-weight: 600;
  color: var(--color-text, #1a202c);
}

.sparkline {
  height: 32px;
  margin-top: 8px;
}
</style>
