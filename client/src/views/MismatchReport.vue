<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import api from '@/api.js'

const router = useRouter()
const data = ref(null)
const loading = ref(true)
const expandedGroup = ref('undermonetized')

onMounted(async () => {
  const { data: result } = await api.get('/mismatches')
  data.value = result
  loading.value = false
})

function formatCurrency(val) {
  if (!val) return '$0'
  return '$' + Math.round(val).toLocaleString()
}

const groups = ['undermonetized', 'overpaying', 'transitional', 'aligned']
</script>

<template>
  <div class="view">
    <h2>Mismatch Report</h2>
    <p class="view-desc">Cross-references persona score against billing package to identify upgrade opportunities and cancellation risks.</p>

    <div v-if="loading" class="loading">Analyzing mismatches...</div>

    <template v-else-if="data">
      <div class="summary-cards">
        <div v-for="group in groups" :key="group" class="summary-card" :class="group" @click="expandedGroup = group">
          <div class="card-label">{{ data[group]?.label }}</div>
          <div class="card-count">{{ data[group]?.count || 0 }}</div>
          <div class="card-revenue">{{ formatCurrency(data[group]?.revenue) }}</div>
          <div class="card-desc">{{ data[group]?.description }}</div>
        </div>
      </div>

      <div v-if="expandedGroup && data[expandedGroup]" class="group-detail">
        <h3>{{ data[expandedGroup].label }} ({{ data[expandedGroup].count }})</h3>

        <table v-if="data[expandedGroup].merchants.length > 0" class="data-table">
          <thead>
            <tr>
              <th>MID</th>
              <th>Name</th>
              <th>Score</th>
              <th>Persona</th>
              <th>Package</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="m in data[expandedGroup].merchants"
              :key="m.merchant_id"
              class="clickable-row"
              @click="router.push(`/merchants/${m.merchant_id}`)"
            >
              <td>{{ m.merchant_id }}</td>
              <td>{{ m.name }}</td>
              <td>
                <span class="score-badge" :class="'persona-' + m.persona.toLowerCase()">{{ m.score }}</span>
              </td>
              <td>
                <span class="persona-tag" :class="'persona-' + m.persona.toLowerCase()">{{ m.persona }}</span>
              </td>
              <td>{{ m.billing_package || '-' }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="empty-msg">No merchants in this group.</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.view-desc { color: var(--color-text-secondary); margin-bottom: 20px; font-size: 14px; }
.loading { text-align: center; padding: 60px; color: var(--color-text-secondary); }

.summary-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  margin-bottom: 24px;
}

.summary-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
  cursor: pointer;
  transition: box-shadow 0.15s;
  border-left: 4px solid;
}

.summary-card:hover { box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
.summary-card.undermonetized { border-left-color: #10b981; }
.summary-card.overpaying { border-left-color: #ef4444; }
.summary-card.transitional { border-left-color: #8b5cf6; }
.summary-card.aligned { border-left-color: #6b7280; }

.card-label { font-size: 13px; font-weight: 600; }
.card-count { font-size: 32px; font-weight: 700; margin: 4px 0; }
.card-revenue { font-size: 14px; color: var(--color-text-secondary); }
.card-desc { font-size: 12px; color: var(--color-text-secondary); margin-top: 4px; }

.group-detail {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
}

.group-detail h3 { font-size: 16px; margin-bottom: 12px; }

.data-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.data-table th, .data-table td { padding: 8px 12px; text-align: left; border-bottom: 1px solid var(--color-border); }
.data-table th { font-weight: 600; color: var(--color-text-secondary); font-size: 11px; text-transform: uppercase; }

.clickable-row { cursor: pointer; }
.clickable-row:hover { background: #f8fafc; }

.score-badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-weight: 600; font-size: 12px; color: #fff; }
.score-badge.persona-sam { background: var(--color-sam); }
.score-badge.persona-charlie { background: var(--color-charlie); }
.score-badge.persona-transitional { background: var(--color-transitional); }

.persona-tag { font-size: 11px; padding: 2px 8px; border-radius: 12px; font-weight: 500; }
.persona-tag.persona-sam { background: #fef3c7; color: #92400e; }
.persona-tag.persona-charlie { background: #dbeafe; color: #1e40af; }
.persona-tag.persona-transitional { background: #ede9fe; color: #5b21b6; }

.empty-msg { text-align: center; color: var(--color-text-secondary); padding: 20px; }
</style>
