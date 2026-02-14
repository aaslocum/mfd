<script setup>
import { ref, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import api from '@/api.js'

const router = useRouter()
const merchants = ref([])
const total = ref(0)
const page = ref(1)
const totalPages = ref(1)
const loading = ref(false)
const search = ref('')
const personaFilter = ref('')
const packageFilter = ref('')
const posFilter = ref('')
const posSystems = ref([])
const sortField = ref('score')
const sortOrder = ref('desc')

async function fetchMerchants() {
  loading.value = true
  try {
    const params = {
      page: page.value,
      limit: 50,
      sort: sortField.value,
      order: sortOrder.value
    }
    if (search.value) params.search = search.value
    if (personaFilter.value) params.persona = personaFilter.value
    if (packageFilter.value) params.package = packageFilter.value
    if (posFilter.value) params.pos = posFilter.value

    const { data } = await api.get('/merchants', { params })
    merchants.value = data.merchants
    total.value = data.total
    totalPages.value = data.totalPages
    if (data.posSystems) posSystems.value = data.posSystems
  } finally {
    loading.value = false
  }
}

onMounted(fetchMerchants)

let searchTimer = null
watch(search, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { page.value = 1; fetchMerchants() }, 300)
})
watch([personaFilter, packageFilter, posFilter], () => { page.value = 1; fetchMerchants() })

function toggleSort(field) {
  if (sortField.value === field) {
    sortOrder.value = sortOrder.value === 'desc' ? 'asc' : 'desc'
  } else {
    sortField.value = field
    sortOrder.value = 'desc'
  }
  fetchMerchants()
}

function goToMerchant(id) {
  router.push(`/merchants/${id}`)
}

function formatCurrency(val) {
  if (!val) return '$0'
  return '$' + Math.round(val).toLocaleString()
}
</script>

<template>
  <div class="view">
    <h2>Merchants</h2>

    <div class="filters-bar">
      <input v-model="search" placeholder="Search by name, domain, or MID..." class="search-input" />
      <select v-model="personaFilter" class="filter-select">
        <option value="">All Personas</option>
        <option value="Sam">Sam</option>
        <option value="Charlie">Charlie</option>
        <option value="Transitional">Transitional</option>
      </select>
      <select v-model="packageFilter" class="filter-select">
        <option value="">All Packages</option>
        <option value="Professional">Professional</option>
        <option value="Local">Local</option>
        <option value="Lite">Lite</option>
        <option value="Basic">Basic</option>
      </select>
      <select v-model="posFilter" class="filter-select">
        <option value="">All POS Systems</option>
        <option v-for="pos in posSystems" :key="pos" :value="pos">{{ pos }}</option>
      </select>
      <span class="result-count">{{ total }} merchants</span>
    </div>

    <div v-if="loading" class="loading">Loading merchants...</div>

    <table v-else class="data-table">
      <thead>
        <tr>
          <th class="sortable" @click="toggleSort('name')">
            Name {{ sortField === 'name' ? (sortOrder === 'asc' ? '^' : 'v') : '' }}
          </th>
          <th class="sortable" @click="toggleSort('score')">
            Score {{ sortField === 'score' ? (sortOrder === 'asc' ? '^' : 'v') : '' }}
          </th>
          <th>Persona</th>
          <th>Package</th>
          <th>POS System</th>
          <th>Subscription</th>
          <th>Locations</th>
          <th class="sortable" @click="toggleSort('revenue')">
            Avg Revenue/Mo (12 Mo) {{ sortField === 'revenue' ? (sortOrder === 'asc' ? '^' : 'v') : '' }}
          </th>
          <th>Avg Txn/Mo (12 Mo)</th>
          <th>Avg Feedback Tix/Mo (12 Mo)</th>
          <th>Mismatch</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="m in merchants" :key="m.merchant_id" class="clickable-row" @click="goToMerchant(m.merchant_id)">
          <td>
            <div class="merchant-name">{{ m.name || `MID ${m.merchant_id}` }}</div>
            <div v-if="m.domain" class="merchant-domain">{{ m.domain }}</div>
          </td>
          <td>
            <span class="score-badge" :class="'persona-' + m.persona.toLowerCase()">{{ m.score }}</span>
          </td>
          <td>
            <span class="persona-tag" :class="'persona-' + m.persona.toLowerCase()">{{ m.persona }}</span>
          </td>
          <td>{{ m.billing_package || '-' }}</td>
          <td>{{ m.pos_system || '-' }}</td>
          <td>{{ m.subscription_amount ? formatCurrency(m.subscription_amount) : '-' }}</td>
          <td>{{ m.store_count || '-' }}</td>
          <td>{{ formatCurrency(m.avgOnlineSalesPerMonth) }}</td>
          <td>{{ (m.avgOnlineTxnPerMonth || 0).toLocaleString() }}</td>
          <td>{{ m.avgFeedbackTixPerMonth || 0 }}</td>
          <td>
            <span v-if="m.mismatch" class="mismatch-tag" :class="m.mismatch">
              {{ m.mismatch === 'undermonetized' ? 'Upgrade' : 'At risk' }}
            </span>
          </td>
        </tr>
      </tbody>
    </table>

    <div v-if="totalPages > 1" class="pagination">
      <button :disabled="page <= 1" @click="page--; fetchMerchants()">Prev</button>
      <span>Page {{ page }} of {{ totalPages }}</span>
      <button :disabled="page >= totalPages" @click="page++; fetchMerchants()">Next</button>
    </div>
  </div>
</template>

<style scoped>
.filters-bar {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.search-input {
  flex: 1;
  min-width: 200px;
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
}

.filter-select {
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  background: var(--color-surface);
}

.result-count {
  font-size: 13px;
  color: var(--color-text-secondary);
  margin-left: auto;
}

.loading { text-align: center; padding: 40px; color: var(--color-text-secondary); }

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.data-table th, .data-table td {
  padding: 10px 14px;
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
}

.sortable { cursor: pointer; user-select: none; }
.sortable:hover { color: var(--color-primary); }

.clickable-row { cursor: pointer; transition: background 0.1s; }
.clickable-row:hover { background: #f8fafc; }

.merchant-name { font-weight: 500; }
.merchant-domain { font-size: 11px; color: var(--color-text-secondary); }

.score-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 10px;
  font-weight: 600;
  font-size: 12px;
  color: #fff;
}

.score-badge.persona-sam { background: var(--color-sam); }
.score-badge.persona-charlie { background: var(--color-charlie); }
.score-badge.persona-transitional { background: var(--color-transitional); }

.persona-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 12px;
  font-weight: 500;
}

.persona-tag.persona-sam { background: #fef3c7; color: #92400e; }
.persona-tag.persona-charlie { background: #dbeafe; color: #1e40af; }
.persona-tag.persona-transitional { background: #ede9fe; color: #5b21b6; }

.mismatch-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  font-weight: 500;
}

.mismatch-tag.undermonetized { background: #dcfce7; color: #166534; }
.mismatch-tag.overpaying { background: #fef2f2; color: #991b1b; }

.pagination {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
  font-size: 13px;
}

.pagination button {
  padding: 6px 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  cursor: pointer;
  font-size: 13px;
}

.pagination button:disabled { opacity: 0.4; cursor: not-allowed; }
</style>
