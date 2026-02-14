<script setup>
import { computed } from 'vue'
import { Bar } from 'vue-chartjs'
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip } from 'chart.js'

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip)

const props = defineProps({
  signals: { type: Object, default: () => ({}) },
  signalDefinitions: { type: Array, default: () => [] }
})

const sortedSignals = computed(() => {
  const entries = Object.entries(props.signals)
    .filter(([, v]) => v.weight > 0)
    .sort((a, b) => b[1].contribution - a[1].contribution)
  return entries
})

const chartData = computed(() => ({
  labels: sortedSignals.value.map(([name]) => {
    const def = props.signalDefinitions.find(d => d.name === name)
    return def ? def.label : name
  }),
  datasets: [{
    label: 'Contribution',
    data: sortedSignals.value.map(([, v]) => Math.round(v.contribution * 100) / 100),
    backgroundColor: 'rgba(59, 130, 246, 0.6)',
    borderColor: '#3b82f6',
    borderWidth: 1
  }]
}))

const chartOptions = {
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => {
          const [, val] = sortedSignals.value[ctx.dataIndex]
          return `Weight: ${val.weight} | Raw: ${typeof val.raw === 'number' ? val.raw.toFixed(2) : val.raw} | Normalized: ${val.normalized.toFixed(3)}`
        }
      }
    }
  },
  scales: {
    x: {
      beginAtZero: true,
      title: { display: true, text: 'Weighted Contribution', font: { size: 11 } }
    },
    y: {
      ticks: { font: { size: 11 } }
    }
  }
}
</script>

<template>
  <div class="score-breakdown">
    <div class="chart-container" :style="{ height: Math.max(200, sortedSignals.length * 28) + 'px' }">
      <Bar :data="chartData" :options="chartOptions" />
    </div>
  </div>
</template>

<style scoped>
.score-breakdown { width: 100%; }
.chart-container { position: relative; }
</style>
