<script setup>
import { computed } from 'vue'
import { Bar } from 'vue-chartjs'
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from 'chart.js'

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend)

const props = defineProps({
  distribution: { type: Object, default: () => ({ buckets: [] }) },
  threshold: { type: Number, default: 50 },
  transitionalEnabled: { type: Boolean, default: false },
  transitionalLower: { type: Number, default: 40 },
  transitionalUpper: { type: Number, default: 60 },
  xAxisLabel: { type: String, default: 'Score Range' }
})

const chartData = computed(() => {
  const buckets = props.distribution?.buckets || []
  return {
    labels: buckets.map(b => b.label),
    datasets: [{
      label: 'Merchants',
      data: buckets.map(b => b.count),
      backgroundColor: buckets.map(b => {
        if (props.transitionalEnabled) {
          if (b.midpoint >= props.transitionalUpper) return 'rgba(59, 130, 246, 0.7)' // Charlie blue
          if (b.midpoint <= props.transitionalLower) return 'rgba(245, 158, 11, 0.7)' // Sam amber
          return 'rgba(139, 92, 246, 0.7)' // Transitional purple
        }
        return b.midpoint >= props.threshold
          ? 'rgba(59, 130, 246, 0.7)'
          : 'rgba(245, 158, 11, 0.7)'
      }),
      borderColor: buckets.map(b => {
        if (props.transitionalEnabled) {
          if (b.midpoint >= props.transitionalUpper) return '#3b82f6'
          if (b.midpoint <= props.transitionalLower) return '#f59e0b'
          return '#8b5cf6'
        }
        return b.midpoint >= props.threshold ? '#3b82f6' : '#f59e0b'
      }),
      borderWidth: 1
    }]
  }
})

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => `${ctx.raw} merchants`
      }
    }
  },
  scales: {
    x: {
      title: { display: true, text: props.xAxisLabel, font: { size: 12 } },
      grid: { display: false }
    },
    y: {
      title: { display: true, text: 'Merchant Count', font: { size: 12 } },
      beginAtZero: true,
      ticks: { stepSize: 1 }
    }
  }
}))
</script>

<template>
  <div class="distribution-chart">
    <div class="chart-container">
      <Bar :data="chartData" :options="chartOptions" />
    </div>
    <div class="chart-legend">
      <span class="legend-item">
        <span class="legend-dot sam"></span> Sam
      </span>
      <span v-if="transitionalEnabled" class="legend-item">
        <span class="legend-dot transitional"></span> Transitional
      </span>
      <span class="legend-item">
        <span class="legend-dot charlie"></span> Charlie
      </span>
    </div>
  </div>
</template>

<style scoped>
.distribution-chart { width: 100%; }

.chart-container {
  height: 280px;
  position: relative;
}

.chart-legend {
  display: flex;
  justify-content: center;
  gap: 20px;
  margin-top: 8px;
  font-size: 13px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
}

.legend-dot {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  display: inline-block;
}

.legend-dot.sam { background: rgba(245, 158, 11, 0.7); }
.legend-dot.charlie { background: rgba(59, 130, 246, 0.7); }
.legend-dot.transitional { background: rgba(139, 92, 246, 0.7); }
</style>
