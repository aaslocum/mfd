<script setup>
import { ref, onMounted, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import api from '@/api.js'
import { useFeedbackStore } from '@/stores/feedback.js'
import MonthPicker from '@/components/MonthPicker.vue'
import { Bar, Line } from 'vue-chartjs'
import { Chart as ChartJS, BarElement, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend, Filler } from 'chart.js'

ChartJS.register(BarElement, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend, Filler)

const router = useRouter()
const feedbackStore = useFeedbackStore()

// Tab state
const activeTab = ref('volume')

const clusters = ref([])
const personaBaseline = ref({ Sam: { merchantShare: 0, revenueShare: 0 }, Charlie: { merchantShare: 0, revenueShare: 0 }, Transitional: { merchantShare: 0, revenueShare: 0 } })
const dominanceMode = ref('revenue') // 'revenue' or 'merchant'
const activitySeries = ref([])
const categories = ref([])
const loading = ref(true)
const activityLoading = ref(false)
const expandedCluster = ref(null)

// Filters — apply to whole page
const startDate = ref('2025-01')
const endDate = ref(new Date().toISOString().substring(0, 7))
const selectedCategory = ref('')
const selectedSubcategory = ref('')
const subcategories = ref([])
const searchTerm = ref('')
const impactPersona = ref('')
const impactDetail = ref('broad')  // 'broad' = top-level category, 'detailed' = subcategory
let searchDebounce = null

// Impact weight sliders
const revWeight = ref(40)
const churnWeight = ref(30)
const volWeight = ref(30)

async function fetchAll() {
  loading.value = true
  activityLoading.value = true
  const params = {}
  if (startDate.value) params.startDate = startDate.value
  if (endDate.value) params.endDate = endDate.value
  if (selectedCategory.value) params.category = selectedCategory.value
  if (selectedSubcategory.value) params.subcategory = selectedSubcategory.value
  if (searchTerm.value.trim()) params.search = searchTerm.value.trim()

  const [clustersRes, activityRes] = await Promise.all([
    api.get('/feedback/clusters', { params }),
    api.get('/feedback/activity', { params })
  ])

  clusters.value = clustersRes.data.clusters || clustersRes.data
  if (clustersRes.data.personaBaseline) personaBaseline.value = clustersRes.data.personaBaseline
  activitySeries.value = activityRes.data.series
  // Only update categories list if no category filter is active (so dropdown doesn't lose options)
  if (!selectedCategory.value) {
    categories.value = activityRes.data.categories
  }
  // Update subcategories list (scoped to selected category by the backend)
  subcategories.value = activityRes.data.subcategories || []
  loading.value = false
  activityLoading.value = false
}

async function fetchImpact() {
  const params = {}
  if (startDate.value) params.startDate = startDate.value
  if (endDate.value) params.endDate = endDate.value
  if (impactPersona.value) params.persona = impactPersona.value
  if (impactDetail.value === 'detailed') params.detail = 'subcategory'
  await feedbackStore.fetchImpact(params)
}

onMounted(() => {
  fetchAll()
  fetchImpact()
})
// Reset subcategory when category changes
watch(selectedCategory, () => {
  selectedSubcategory.value = ''
})
watch([startDate, endDate, selectedCategory, selectedSubcategory], fetchAll)
watch([startDate, endDate, impactPersona, impactDetail], fetchImpact)
watch(searchTerm, () => {
  clearTimeout(searchDebounce)
  searchDebounce = setTimeout(fetchAll, 300)
})

// Sync weight sliders with store config
watch(() => feedbackStore.impactConfig, (cfg) => {
  if (cfg) {
    revWeight.value = cfg.revenue
    churnWeight.value = cfg.churn
    volWeight.value = cfg.volume
  }
}, { immediate: true })

async function applyWeights() {
  const total = revWeight.value + churnWeight.value + volWeight.value
  if (total !== 100) return
  await feedbackStore.updateConfig({
    revenue: revWeight.value,
    churn: churnWeight.value,
    volume: volWeight.value
  })
  await fetchImpact()
}

const weightsValid = computed(() => revWeight.value + churnWeight.value + volWeight.value === 100)
const weightsTotal = computed(() => revWeight.value + churnWeight.value + volWeight.value)

/**
 * Compute dominance index for a cluster relative to baseline distribution.
 * Returns { label, type, samIndex, charlieIndex } where:
 *   index > 1 means over-represented vs baseline, < 1 means under-represented.
 *   type = 'sam' | 'charlie' | 'mixed'
 */
function getDominance(cluster) {
  const classified = cluster.sam + cluster.charlie + (cluster.transitional || 0)
  if (classified === 0) return { label: '', type: 'mixed', samIndex: 0, charlieIndex: 0 }

  // Unadjusted mode: original simple 2:1 ratio logic
  if (dominanceMode.value === 'unadjusted') {
    if (cluster.sam > cluster.charlie * 2) {
      return { label: 'Sam-dominant', type: 'sam', samIndex: 2, charlieIndex: 0.5 }
    }
    if (cluster.charlie > cluster.sam * 2) {
      return { label: 'Charlie-dominant', type: 'charlie', samIndex: 0.5, charlieIndex: 2 }
    }
    return { label: 'Mixed demand', type: 'mixed', samIndex: 1, charlieIndex: 1 }
  }

  // Adjusted mode: compare against baseline distribution
  const base = personaBaseline.value
  const shareKey = dominanceMode.value === 'revenue' ? 'revenueShare' : 'merchantShare'

  // Category's persona share (% of classified tickets)
  const catSamShare = (cluster.sam / classified) * 100
  const catCharlieShare = (cluster.charlie / classified) * 100

  // Baseline expected share
  // Normalize Sam+Charlie baseline to exclude Transitional for a fair comparison
  const baseSam = base.Sam?.[shareKey] || 0
  const baseCharlie = base.Charlie?.[shareKey] || 0
  const baseTotal = baseSam + baseCharlie
  if (baseTotal === 0) return { label: 'Mixed demand', type: 'mixed', samIndex: 1, charlieIndex: 1 }

  const expectedSamShare = (baseSam / baseTotal) * 100
  const expectedCharlieShare = (baseCharlie / baseTotal) * 100

  // Index: category share / expected share. >1.3 = over-represented
  const samIndex = expectedSamShare > 0 ? catSamShare / expectedSamShare : 0
  const charlieIndex = expectedCharlieShare > 0 ? catCharlieShare / expectedCharlieShare : 0

  const modeLabel = dominanceMode.value === 'revenue' ? 'rev share' : 'merchant share'

  if (samIndex > 1.3 && samIndex > charlieIndex) {
    return {
      label: `Sam over-indexed (${samIndex.toFixed(1)}x vs ${modeLabel})`,
      type: 'sam',
      samIndex,
      charlieIndex
    }
  }
  if (charlieIndex > 1.3 && charlieIndex > samIndex) {
    return {
      label: `Charlie over-indexed (${charlieIndex.toFixed(1)}x vs ${modeLabel})`,
      type: 'charlie',
      samIndex,
      charlieIndex
    }
  }
  return {
    label: `Proportional demand (relative to ${modeLabel})`,
    type: 'mixed',
    samIndex,
    charlieIndex
  }
}

// Feedback over time chart (line graph, 3 series)
const activityChartData = computed(() => {
  const series = activitySeries.value
  if (!series.length) return null
  return {
    labels: series.map(s => s.month),
    datasets: [
      { label: 'Charlie', data: series.map(s => s.charlie), borderColor: 'rgba(59, 130, 246, 1)', backgroundColor: 'rgba(59, 130, 246, 0.1)', fill: true, tension: 0.3, pointRadius: 3 },
      { label: 'Sam', data: series.map(s => s.sam), borderColor: 'rgba(245, 158, 11, 1)', backgroundColor: 'rgba(245, 158, 11, 0.1)', fill: true, tension: 0.3, pointRadius: 3 },
      { label: 'Transitional', data: series.map(s => s.transitional), borderColor: 'rgba(139, 92, 246, 1)', backgroundColor: 'rgba(139, 92, 246, 0.1)', fill: true, tension: 0.3, pointRadius: 3 }
    ]
  }
})

const activityChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: 'top', labels: { font: { size: 12 } } }
  },
  scales: {
    x: { ticks: { font: { size: 10 } } },
    y: { beginAtZero: true, title: { display: true, text: 'Tickets' } }
  }
}

// Cluster breakdown chart — reacts to dominanceMode
const clusterChartData = computed(() => {
  const top = clusters.value.slice(0, 12)
  if (!top.length) return null
  const labels = top.map(c => c.category.length > 30 ? c.category.slice(0, 30) + '...' : c.category)

  if (dominanceMode.value === 'unadjusted') {
    // Original stacked bar: raw ticket counts
    return {
      labels,
      datasets: [
        { label: 'Sam', data: top.map(c => c.sam), backgroundColor: 'rgba(245, 158, 11, 0.7)' },
        { label: 'Charlie', data: top.map(c => c.charlie), backgroundColor: 'rgba(59, 130, 246, 0.7)' },
        { label: 'Transitional', data: top.map(c => c.transitional), backgroundColor: 'rgba(139, 92, 246, 0.7)' }
      ]
    }
  }

  // Adjusted mode: show Sam/Charlie index as grouped bars + baseline reference
  return {
    labels,
    datasets: [
      {
        label: 'Sam Index',
        data: top.map(c => {
          const d = getDominance(c)
          return Math.round(d.samIndex * 100) / 100
        }),
        backgroundColor: top.map(c => {
          const d = getDominance(c)
          return d.samIndex > 1.3 ? 'rgba(245, 158, 11, 0.8)' : 'rgba(245, 158, 11, 0.35)'
        }),
        borderColor: 'rgba(245, 158, 11, 1)',
        borderWidth: 1
      },
      {
        label: 'Charlie Index',
        data: top.map(c => {
          const d = getDominance(c)
          return Math.round(d.charlieIndex * 100) / 100
        }),
        backgroundColor: top.map(c => {
          const d = getDominance(c)
          return d.charlieIndex > 1.3 ? 'rgba(59, 130, 246, 0.8)' : 'rgba(59, 130, 246, 0.35)'
        }),
        borderColor: 'rgba(59, 130, 246, 1)',
        borderWidth: 1
      },
      {
        label: 'Expected (1.0x)',
        data: top.map(() => 1),
        type: 'line',
        borderColor: 'rgba(100, 116, 139, 0.6)',
        borderDash: [6, 4],
        borderWidth: 2,
        pointRadius: 0,
        fill: false,
        order: 0
      }
    ]
  }
})

const clusterChartOptions = computed(() => {
  if (dominanceMode.value === 'unadjusted') {
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { font: { size: 12 } } }
      },
      scales: {
        x: { stacked: true, ticks: { font: { size: 10 } } },
        y: { stacked: true, beginAtZero: true, title: { display: true, text: 'Tickets' } }
      }
    }
  }
  // Adjusted mode: grouped bar with index values
  const modeLabel = dominanceMode.value === 'revenue' ? 'subscription revenue' : 'merchant count'
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: 'top', labels: { font: { size: 12 } } },
      tooltip: {
        callbacks: {
          label: (ctx) => {
            if (ctx.dataset.label === 'Expected (1.0x)') return null
            const cluster = clusters.value[ctx.dataIndex]
            const d = getDominance(cluster)
            const idx = ctx.dataset.label.startsWith('Sam') ? d.samIndex : d.charlieIndex
            return `${ctx.dataset.label}: ${idx.toFixed(2)}x (${idx > 1.3 ? 'over' : idx < 0.77 ? 'under' : 'proportional'} vs ${modeLabel})`
          }
        }
      }
    },
    scales: {
      x: { ticks: { font: { size: 10 } } },
      y: {
        beginAtZero: true,
        title: { display: true, text: `Index vs ${modeLabel} share (1.0 = expected)` },
        ticks: { callback: v => v.toFixed(1) + 'x' }
      }
    }
  }
})

// Impact priority chart
const impactChartData = computed(() => {
  if (!feedbackStore.impactData?.length) return null
  const top = feedbackStore.impactData.slice(0, 15)
  return {
    labels: top.map(c => c.category.length > 25 ? c.category.slice(0, 25) + '...' : c.category),
    datasets: [{
      label: 'Priority Score',
      data: top.map(c => c.priorityScore),
      backgroundColor: top.map(c => {
        const d = getDominance(c)
        if (d.type === 'sam') return 'rgba(245, 158, 11, 0.7)'
        if (d.type === 'charlie') return 'rgba(59, 130, 246, 0.7)'
        return 'rgba(139, 92, 246, 0.7)'
      })
    }]
  }
})

const impactChartOptions = {
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => {
          const c = feedbackStore.impactData[ctx.dataIndex]
          return [
            `Priority: ${c.priorityScore}`,
            `Revenue at Risk: $${c.revenueAtRisk.toLocaleString()}/mo`,
            `Churn Risk: ${c.churnRiskPct}%`,
            `Volume: ${c.volume} tickets`
          ]
        }
      }
    }
  },
  scales: {
    x: { beginAtZero: true, max: 100, title: { display: true, text: 'Priority Score' } },
    y: { ticks: { font: { size: 11 } } }
  }
}

// Total tickets count (excluding unclassified)
const totalTickets = computed(() => clusters.value.reduce((s, c) => s + (c.sam + c.charlie + (c.transitional || 0)), 0))

// Help tooltip state
const activeTooltip = ref(null)
function toggleTooltip(name) {
  activeTooltip.value = activeTooltip.value === name ? null : name
}
function closeTooltip() {
  activeTooltip.value = null
}

// Impact sort
const impactSort = ref('priority')
const sortedImpact = computed(() => {
  if (!feedbackStore.impactData) return []
  const data = [...feedbackStore.impactData]
  if (impactSort.value === 'volume') return data.sort((a, b) => b.volume - a.volume)
  if (impactSort.value === 'revenue') return data.sort((a, b) => b.revenueAtRisk - a.revenueAtRisk)
  if (impactSort.value === 'churn') return data.sort((a, b) => b.churnRiskPct - a.churnRiskPct)
  return data.sort((a, b) => b.priorityScore - a.priorityScore)
})

function formatCurrency(val) {
  if (!val) return '$0'
  return '$' + Math.round(val).toLocaleString()
}
</script>

<template>
  <div class="view">
    <div class="view-header">
      <div>
        <h2>Feedback Analysis</h2>
        <p class="view-desc">Feature requests grouped by category with Sam/Charlie persona split.</p>
      </div>
      <div class="filter-bar">
        <div class="filter-group search-group" v-if="activeTab === 'volume'">
          <label>Search</label>
          <input type="text" v-model="searchTerm" placeholder="Search ticket text..." class="filter-input search-input" />
        </div>
        <div class="filter-group">
          <label>From</label>
          <MonthPicker v-model="startDate" />
        </div>
        <div class="filter-group">
          <label>To</label>
          <MonthPicker v-model="endDate" />
        </div>
        <div class="filter-group" v-if="activeTab === 'volume'">
          <label>Category</label>
          <select v-model="selectedCategory" class="filter-input">
            <option value="">All Categories</option>
            <option v-for="cat in categories" :key="cat" :value="cat">{{ cat }}</option>
          </select>
        </div>
        <div class="filter-group" v-if="activeTab === 'volume' && subcategories.length > 0">
          <label>Subcategory</label>
          <select v-model="selectedSubcategory" class="filter-input">
            <option value="">All Subcategories</option>
            <option v-for="sub in subcategories" :key="sub" :value="sub">{{ sub }}</option>
          </select>
        </div>
        <div class="filter-group" v-if="activeTab === 'impact'">
          <label>Persona</label>
          <select v-model="impactPersona" class="filter-input">
            <option value="">All Personas</option>
            <option value="Sam">Sam</option>
            <option value="Charlie">Charlie</option>
            <option value="Transitional">Transitional</option>
          </select>
        </div>
        <span class="result-count" v-if="activeTab === 'volume'">{{ totalTickets }} tickets</span>
      </div>
    </div>

    <!-- Tab Navigation -->
    <div class="tab-bar">
      <button class="tab-btn" :class="{ active: activeTab === 'volume' }" @click="activeTab = 'volume'">Volume View</button>
      <button class="tab-btn" :class="{ active: activeTab === 'impact' }" @click="activeTab = 'impact'">Impact View</button>
    </div>

    <div v-if="loading && activeTab === 'volume'" class="loading">Analyzing feedback...</div>
    <div v-if="feedbackStore.impactLoading && activeTab === 'impact'" class="loading">Computing impact scores...</div>

    <!-- ===== VOLUME TAB ===== -->
    <template v-if="activeTab === 'volume' && !loading">
      <div v-if="activityChartData" class="chart-card">
        <h3>Feedback Over Time</h3>
        <div class="chart-wrapper tall">
          <Line :data="activityChartData" :options="activityChartOptions" />
        </div>
      </div>

      <div v-if="clusterChartData" class="chart-card">
        <div class="chart-title-row">
          <h3>Feedback by Category (Sam/Charlie Split)</h3>
          <div class="dominance-toggle">
            <label class="toggle-label">View:</label>
            <button
              class="toggle-btn"
              :class="{ active: dominanceMode === 'unadjusted' }"
              @click="dominanceMode = 'unadjusted'"
            >Unadjusted</button>
            <button
              class="toggle-btn"
              :class="{ active: dominanceMode === 'revenue' }"
              @click="dominanceMode = 'revenue'"
            >vs Revenue</button>
            <button
              class="toggle-btn"
              :class="{ active: dominanceMode === 'merchant' }"
              @click="dominanceMode = 'merchant'"
            >vs Merchants</button>
          </div>
        </div>
        <p class="chart-hint" v-if="dominanceMode === 'unadjusted'">
          Raw ticket counts per category. Tags use a simple 2:1 ratio threshold.
        </p>
        <p class="chart-hint" v-else>
          Index shows over/under-representation vs {{ dominanceMode === 'revenue' ? 'subscription revenue' : 'merchant count' }} share. Bars above 1.3x are highlighted.
          Sam baseline: {{ personaBaseline.Sam?.[dominanceMode === 'revenue' ? 'revenueShare' : 'merchantShare']?.toFixed(1) || 0 }}%,
          Charlie: {{ personaBaseline.Charlie?.[dominanceMode === 'revenue' ? 'revenueShare' : 'merchantShare']?.toFixed(1) || 0 }}%
        </p>
        <div class="chart-wrapper">
          <Bar :key="dominanceMode" :data="clusterChartData" :options="clusterChartOptions" />
        </div>
      </div>

      <div class="clusters-list">
        <div
          v-for="cluster in clusters"
          :key="cluster.category"
          class="cluster-card"
          @click="expandedCluster = expandedCluster === cluster.category ? null : cluster.category"
        >
          <div class="cluster-header">
            <div class="cluster-name">{{ cluster.category }}</div>
            <div class="cluster-count">{{ cluster.total }} tickets</div>
          </div>

          <div class="cluster-stats">
            <span class="stat sam">Sam: {{ cluster.sam }}</span>
            <span class="stat charlie">Charlie: {{ cluster.charlie }}</span>
            <span v-if="cluster.transitional" class="stat transitional">Trans: {{ cluster.transitional }}</span>
          </div>

          <div class="cluster-meta">
            <span v-if="cluster.avgScore !== null">Avg Score: {{ cluster.avgScore }}</span>
            <span v-if="cluster.totalRevenue">Revenue: {{ formatCurrency(cluster.totalRevenue) }}</span>
          </div>

          <div class="cluster-insight" v-if="cluster.sam + cluster.charlie > 0">
            <span
              class="insight"
              :class="getDominance(cluster).type === 'sam' ? 'sam-heavy' : getDominance(cluster).type === 'charlie' ? 'charlie-heavy' : 'mixed'"
            >{{ getDominance(cluster).label }}</span>
          </div>

          <div v-if="expandedCluster === cluster.category" class="cluster-tickets">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Key</th>
                  <th>Summary</th>
                  <th>Persona</th>
                  <th>Score</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="t in cluster.tickets" :key="t.jira_key">
                  <td class="key-cell">{{ t.jira_key }}</td>
                  <td>{{ t.summary || t.title }}</td>
                  <td>
                    <span v-if="t.persona" class="persona-tag" :class="'persona-' + t.persona.toLowerCase()">{{ t.persona }}</span>
                    <span v-else class="persona-tag unknown">-</span>
                  </td>
                  <td>{{ t.score || '-' }}</td>
                  <td>{{ t.status }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div v-if="clusters.length === 0" class="empty-state">
        No feedback data for this date range. Import Jira feedback on the <router-link to="/import">Data Import</router-link> page.
      </div>
    </template>

    <!-- ===== IMPACT TAB ===== -->
    <template v-if="activeTab === 'impact' && !feedbackStore.impactLoading">
      <!-- Broad / Detailed Toggle -->
      <div class="detail-toggle-bar">
        <div class="detail-toggle">
          <label class="toggle-label">Granularity:</label>
          <button
            class="toggle-btn"
            :class="{ active: impactDetail === 'broad' }"
            @click="impactDetail = 'broad'"
          >Broad</button>
          <button
            class="toggle-btn"
            :class="{ active: impactDetail === 'detailed' }"
            @click="impactDetail = 'detailed'"
          >Detailed</button>
        </div>
        <span class="detail-hint">{{ impactDetail === 'broad' ? 'Top-level categories' : 'Subcategory breakdown' }}</span>
      </div>

      <!-- Weight Configuration -->
      <div class="config-card">
        <h3>Priority Weights</h3>
        <p class="config-hint">Adjust how revenue-at-risk, churn risk, and volume contribute to the priority score. Must sum to 100.</p>
        <div class="weight-row">
          <div class="weight-group">
            <label>Revenue at Risk: {{ revWeight }}%</label>
            <input type="range" v-model.number="revWeight" min="0" max="100" step="5" />
          </div>
          <div class="weight-group">
            <label>Churn Risk: {{ churnWeight }}%</label>
            <input type="range" v-model.number="churnWeight" min="0" max="100" step="5" />
          </div>
          <div class="weight-group">
            <label>Volume: {{ volWeight }}%</label>
            <input type="range" v-model.number="volWeight" min="0" max="100" step="5" />
          </div>
          <div class="weight-actions">
            <span class="weight-total" :class="{ invalid: !weightsValid }">Total: {{ weightsTotal }}%</span>
            <button class="apply-btn" :disabled="!weightsValid" @click="applyWeights">Apply</button>
          </div>
        </div>
      </div>

      <!-- Priority Chart -->
      <div v-if="impactChartData" class="chart-card">
        <h3>Impact Priority Ranking</h3>
        <p class="chart-hint">Categories ranked by composite priority score. Color: {{ dominanceMode === 'unadjusted' ? 'Sam-dominant (orange), Charlie-dominant (blue), Mixed (purple) — raw 2:1 ratio.' : `Over-indexed vs ${dominanceMode === 'revenue' ? 'subscription revenue' : 'merchant count'} share: Sam (orange), Charlie (blue), Proportional (purple).` }}</p>
        <div class="chart-wrapper-tall">
          <Bar :data="impactChartData" :options="impactChartOptions" />
        </div>
      </div>

      <!-- Impact Ranking Table -->
      <div class="table-card" v-if="feedbackStore.impactData?.length">
        <div class="table-header">
          <h3>Impact Scoring Details</h3>
          <div class="sort-group">
            <label>Sort by:</label>
            <select v-model="impactSort" class="filter-input">
              <option value="priority">Priority Score</option>
              <option value="volume">Volume</option>
              <option value="revenue">Revenue at Risk</option>
              <option value="churn">Churn Risk</option>
            </select>
          </div>
        </div>
        <div class="table-scroll">
          <table class="data-table impact-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Volume</th>
                <th>Vol Rank</th>
                <th>Rev at Risk</th>
                <th class="th-help">Churn Risk <button class="help-icon" @click.stop="toggleTooltip('churn')" title="How is Churn Risk calculated?">?</button></th>
                <th class="th-help">Priority <button class="help-icon" @click.stop="toggleTooltip('priority')" title="How is Priority calculated?">?</button></th>
                <th class="th-help">Impact Rank <button class="help-icon" @click.stop="toggleTooltip('impact')" title="How is Impact Rank calculated?">?</button></th>
                <th class="th-help">Rank Delta <button class="help-icon" @click.stop="toggleTooltip('delta')" title="What does Rank Delta mean?">?</button></th>
                <th>Sam</th>
                <th>Charlie</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in sortedImpact" :key="c.category">
                <td class="cat-cell">{{ c.category }}</td>
                <td>{{ c.volume }}</td>
                <td>#{{ c.volumeRank }}</td>
                <td>{{ formatCurrency(c.revenueAtRisk) }}/mo</td>
                <td>
                  <span class="risk-badge" :class="c.churnRiskPct > 30 ? 'high' : c.churnRiskPct > 15 ? 'mid' : 'low'">
                    {{ c.churnRiskPct }}%
                  </span>
                </td>
                <td><strong>{{ c.priorityScore }}</strong></td>
                <td>#{{ c.impactRank }}</td>
                <td>
                  <span v-if="c.rankDelta > 3" class="delta-badge up">+{{ c.rankDelta }}</span>
                  <span v-else-if="c.rankDelta < -3" class="delta-badge down">{{ c.rankDelta }}</span>
                  <span v-else class="delta-badge neutral">{{ c.rankDelta > 0 ? '+' : '' }}{{ c.rankDelta }}</span>
                </td>
                <td><span class="persona-count sam">{{ c.sam }}</span></td>
                <td><span class="persona-count charlie">{{ c.charlie }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-if="!feedbackStore.impactData?.length" class="empty-state">
        No feedback data available for impact scoring.
      </div>
    </template>

    <!-- Help Tooltip Overlay -->
    <Teleport to="body">
      <div v-if="activeTooltip" class="tooltip-overlay" @click="closeTooltip">
        <div class="tooltip-popup" @click.stop>
          <button class="tooltip-close" @click="closeTooltip">&times;</button>

          <template v-if="activeTooltip === 'churn'">
            <h4>Churn Risk %</h4>
            <p>Measures the proportion of feedback submitters in a category who are at elevated risk of churning.</p>
            <div class="tooltip-detail">
              <strong>How it works:</strong>
              <ol>
                <li>All merchants are scored using the active scoring profile (weighted or simple mode).</li>
                <li>For each persona (Sam, Charlie, Transitional), the <em>25th percentile score</em> is calculated — this is the "at-risk" threshold for that persona.</li>
                <li>For each feedback category, every classified submitter whose score falls at or below their persona's 25th percentile is flagged as "at-risk."</li>
                <li><strong>Churn Risk % = at-risk submitters / total classified submitters &times; 100</strong></li>
              </ol>
              <p class="tooltip-note">A high churn risk means many submitters in this category are already underperforming relative to their peers — addressing their concerns may reduce churn.</p>
            </div>
          </template>

          <template v-if="activeTooltip === 'priority'">
            <h4>Priority Score</h4>
            <p>A composite score (0–100) combining three normalized dimensions, weighted by the sliders above.</p>
            <div class="tooltip-detail">
              <strong>Calculation steps:</strong>
              <ol>
                <li>Each dimension is <em>normalized</em> to 0–100 by dividing by the maximum value across all categories:<br>
                  &bull; <strong>Revenue Norm</strong> = (category revenue at risk / max revenue at risk) &times; 100<br>
                  &bull; <strong>Churn Norm</strong> = (category churn risk % / max churn risk %) &times; 100<br>
                  &bull; <strong>Volume Norm</strong> = (category ticket count / max ticket count) &times; 100
                </li>
                <li>The final score is a weighted sum:<br>
                  <strong>Priority = (Revenue Weight &times; Revenue Norm) + (Churn Weight &times; Churn Norm) + (Volume Weight &times; Volume Norm)</strong>
                </li>
              </ol>
              <p>Current weights: <strong>Revenue {{ revWeight }}%</strong>, <strong>Churn {{ churnWeight }}%</strong>, <strong>Volume {{ volWeight }}%</strong></p>
              <p class="tooltip-note">The category with the highest raw value in each dimension scores 100 for that dimension. All others are proportional to that maximum.</p>
            </div>
          </template>

          <template v-if="activeTooltip === 'impact'">
            <h4>Impact Rank</h4>
            <p>The category's rank when sorted by the composite Priority Score (highest score = rank #1).</p>
            <div class="tooltip-detail">
              <strong>How it differs from Volume Rank:</strong>
              <p>Volume Rank (#) sorts categories purely by ticket count. Impact Rank re-ranks them using the weighted Priority Score, which also factors in revenue at risk and churn risk.</p>
              <p class="tooltip-note">A category with fewer tickets but high revenue at risk and high churn risk can rank higher in Impact than in Volume — highlighting issues that are more business-critical than volume alone suggests.</p>
            </div>
          </template>

          <template v-if="activeTooltip === 'delta'">
            <h4>Rank Delta</h4>
            <p>Shows how a category's rank shifted after applying the impact scoring model compared to a simple volume ranking.</p>
            <div class="tooltip-detail">
              <strong>Formula:</strong>
              <p><strong>Rank Delta = Volume Rank &minus; Impact Rank</strong></p>
              <ul>
                <li><span class="delta-badge up">+N</span> <strong>Positive (green):</strong> This category moved <em>up</em> in importance after considering revenue and churn risk. It was undervalued by volume alone.</li>
                <li><span class="delta-badge down">-N</span> <strong>Negative (red):</strong> This category moved <em>down</em>. It has high ticket volume but lower business impact.</li>
                <li><span class="delta-badge neutral">0</span> <strong>Neutral (gray):</strong> The category ranks similarly whether measured by volume or composite impact.</li>
              </ul>
              <p class="tooltip-note">Large positive deltas highlight "hidden priority" categories that would be missed by simply counting tickets.</p>
            </div>
          </template>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.view-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 12px;
  flex-wrap: wrap;
  gap: 12px;
}

.view-desc { color: var(--color-text-secondary); margin-top: 2px; font-size: 14px; }

.filter-bar {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  flex-wrap: wrap;
}

.filter-group {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.filter-group label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  font-weight: 600;
}

.filter-input {
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  background: var(--color-surface);
  color: var(--color-text);
}

.search-input { min-width: 200px; }

.result-count {
  font-size: 13px;
  color: var(--color-text-secondary);
  padding-bottom: 6px;
}

/* Tab bar */
.tab-bar {
  display: flex;
  gap: 0;
  margin-bottom: 20px;
  border-bottom: 2px solid var(--color-border);
}

.tab-btn {
  padding: 10px 20px;
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  margin-bottom: -2px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
  color: var(--color-text-secondary);
  transition: all 0.15s;
}

.tab-btn:hover { color: var(--color-text); }
.tab-btn.active {
  color: var(--color-primary);
  border-bottom-color: var(--color-primary);
}

.loading { text-align: center; padding: 60px; color: var(--color-text-secondary); }
.empty-state { text-align: center; padding: 40px; color: var(--color-text-secondary); }
.empty-state a { color: var(--color-primary); }

.chart-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  margin-bottom: 24px;
}

.chart-card h3 { font-size: 15px; margin-bottom: 4px; }
.chart-hint { font-size: 12px; color: var(--color-text-secondary); margin-bottom: 12px; }
.chart-wrapper { height: 300px; position: relative; }
.chart-wrapper.tall { height: 350px; }
.chart-wrapper-tall { height: 420px; position: relative; }

/* Volume view styles */
.clusters-list { display: flex; flex-direction: column; gap: 12px; }

.cluster-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
  cursor: pointer;
  transition: box-shadow 0.15s;
}

.cluster-card:hover { box-shadow: 0 2px 8px rgba(0,0,0,0.08); }

.cluster-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.cluster-name { font-weight: 600; font-size: 14px; }
.cluster-count { font-size: 13px; color: var(--color-text-secondary); }

.cluster-stats { display: flex; gap: 12px; margin-bottom: 6px; }

.stat { font-size: 12px; padding: 2px 8px; border-radius: 4px; font-weight: 500; }
.stat.sam { background: #fef3c7; color: #92400e; }
.stat.charlie { background: #dbeafe; color: #1e40af; }
.stat.transitional { background: #ede9fe; color: #5b21b6; }

.cluster-meta { font-size: 12px; color: var(--color-text-secondary); display: flex; gap: 16px; }
.cluster-insight { margin-top: 6px; }

.insight { font-size: 12px; padding: 3px 8px; border-radius: 4px; font-weight: 500; }
.insight.sam-heavy { background: #fef3c7; color: #92400e; }
.insight.charlie-heavy { background: #dbeafe; color: #1e40af; }
.insight.mixed { background: #f0fdf4; color: #166534; }

.cluster-tickets { margin-top: 12px; border-top: 1px solid var(--color-border); padding-top: 12px; }

.data-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.data-table th, .data-table td { padding: 6px 10px; text-align: left; border-bottom: 1px solid var(--color-border); }
.data-table th { font-weight: 600; color: var(--color-text-secondary); font-size: 10px; text-transform: uppercase; }

.key-cell { color: var(--color-primary); font-weight: 600; }

.persona-tag { font-size: 10px; padding: 2px 6px; border-radius: 10px; font-weight: 500; }
.persona-tag.persona-sam { background: #fef3c7; color: #92400e; }
.persona-tag.persona-charlie { background: #dbeafe; color: #1e40af; }
.persona-tag.persona-transitional { background: #ede9fe; color: #5b21b6; }
.persona-tag.unknown { background: #f1f5f9; color: #64748b; }

/* Impact view styles */
.config-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  margin-bottom: 24px;
}

.config-card h3 { font-size: 15px; margin-bottom: 4px; }
.config-hint { font-size: 12px; color: var(--color-text-secondary); margin-bottom: 12px; }

.weight-row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  flex-wrap: wrap;
}

.weight-group {
  flex: 1;
  min-width: 150px;
}

.weight-group label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text);
  margin-bottom: 4px;
}

.weight-group input[type="range"] {
  width: 100%;
  cursor: pointer;
}

.weight-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.weight-total {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-success);
}

.weight-total.invalid { color: var(--color-danger); }

.apply-btn {
  padding: 6px 16px;
  background: var(--color-primary);
  color: #fff;
  border: none;
  border-radius: var(--radius);
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
}

.apply-btn:disabled { opacity: 0.5; cursor: not-allowed; }

.table-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  margin-bottom: 24px;
}

.table-card h3 { font-size: 15px; }

.table-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  gap: 12px;
}

.table-header h3 { margin: 0; }

.sort-group {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.sort-group label {
  color: var(--color-text-secondary);
  font-weight: 500;
}

.table-scroll { overflow-x: auto; }

.impact-table td { font-size: 13px; }
.cat-cell { font-weight: 600; white-space: nowrap; }

.risk-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
}

.risk-badge.high { background: #fef2f2; color: #991b1b; }
.risk-badge.mid { background: #fef3c7; color: #92400e; }
.risk-badge.low { background: #dcfce7; color: #166534; }

.delta-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 10px;
  font-size: 11px;
  font-weight: 600;
}

.delta-badge.up { background: #dcfce7; color: #166534; }
.delta-badge.down { background: #fef2f2; color: #991b1b; }
.delta-badge.neutral { background: #f1f5f9; color: #64748b; }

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

/* Detail granularity toggle */
.detail-toggle-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
  padding: 10px 16px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.detail-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
}

.detail-hint {
  font-size: 12px;
  color: var(--color-text-secondary);
  font-style: italic;
}

/* Dominance toggle */
.chart-title-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 4px;
}

.dominance-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
}

.toggle-label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  font-weight: 600;
}

.toggle-btn {
  padding: 4px 12px;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-secondary);
  border-radius: var(--radius);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}

.toggle-btn:hover {
  border-color: var(--color-primary);
  color: var(--color-text);
}

.toggle-btn.active {
  background: var(--color-primary);
  color: #fff;
  border-color: var(--color-primary);
}

/* Help icon in table headers */
.th-help {
  white-space: nowrap;
}

.help-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1px solid var(--color-text-secondary);
  background: none;
  color: var(--color-text-secondary);
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  margin-left: 3px;
  padding: 0;
  vertical-align: middle;
  line-height: 1;
  transition: all 0.15s;
}

.help-icon:hover {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: #fff;
}

/* Tooltip overlay + popup */
.tooltip-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.3);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
}

.tooltip-popup {
  background: var(--color-surface, #fff);
  border: 1px solid var(--color-border, #e2e8f0);
  border-radius: 8px;
  padding: 24px 28px;
  max-width: 520px;
  width: 90%;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.15);
  position: relative;
  max-height: 80vh;
  overflow-y: auto;
}

.tooltip-popup h4 {
  font-size: 17px;
  font-weight: 700;
  margin-bottom: 6px;
  color: var(--color-text);
}

.tooltip-popup > p {
  font-size: 14px;
  color: var(--color-text-secondary);
  margin-bottom: 14px;
  line-height: 1.5;
}

.tooltip-close {
  position: absolute;
  top: 12px;
  right: 14px;
  background: none;
  border: none;
  font-size: 22px;
  cursor: pointer;
  color: var(--color-text-secondary);
  line-height: 1;
  padding: 0 4px;
}

.tooltip-close:hover { color: var(--color-text); }

.tooltip-detail {
  background: var(--color-bg, #f8f9fa);
  border: 1px solid var(--color-border, #e2e8f0);
  border-radius: 6px;
  padding: 16px;
  font-size: 13px;
  line-height: 1.6;
}

.tooltip-detail strong {
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
  color: var(--color-text);
}

.tooltip-detail ol,
.tooltip-detail ul {
  padding-left: 20px;
  margin: 6px 0;
}

.tooltip-detail li {
  margin-bottom: 6px;
}

.tooltip-detail p {
  margin: 8px 0 0;
}

.tooltip-note {
  font-style: italic;
  color: var(--color-text-secondary);
  margin-top: 10px !important;
  font-size: 12px;
  border-top: 1px solid var(--color-border, #e2e8f0);
  padding-top: 8px;
}
</style>
