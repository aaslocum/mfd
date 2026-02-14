<script setup>
defineProps({
  merchant: { type: Object, required: true }
})

function personaClass(persona) {
  if (persona === 'Sam') return 'persona-sam'
  if (persona === 'Charlie') return 'persona-charlie'
  return 'persona-transitional'
}

function formatCurrency(val) {
  if (!val) return '$0'
  return '$' + Math.round(val).toLocaleString()
}
</script>

<template>
  <div class="merchant-card">
    <div class="card-header">
      <div class="card-name">{{ merchant.name || `MID ${merchant.merchant_id}` }}</div>
      <span class="persona-badge" :class="personaClass(merchant.persona)">
        {{ merchant.persona }}
      </span>
    </div>
    <div class="card-score">
      <div class="score-circle" :class="personaClass(merchant.persona)">
        {{ merchant.score }}
      </div>
    </div>
    <div class="card-meta">
      <div v-if="merchant.domain" class="meta-item">{{ merchant.domain }}</div>
      <div v-if="merchant.billing_package" class="meta-item">{{ merchant.billing_package }}</div>
      <div class="meta-item">{{ formatCurrency(merchant.online_revenue) }} online revenue</div>
    </div>
    <div v-if="merchant.mismatch" class="mismatch-flag" :class="merchant.mismatch">
      {{ merchant.mismatch === 'undermonetized' ? 'Upgrade opportunity' : 'At risk' }}
    </div>
  </div>
</template>

<style scoped>
.merchant-card {
  background: var(--color-surface, #fff);
  border: 1px solid var(--color-border, #e2e8f0);
  border-radius: var(--radius, 6px);
  padding: 16px;
  cursor: pointer;
  transition: box-shadow 0.15s;
}

.merchant-card:hover {
  box-shadow: 0 2px 8px rgba(0,0,0,0.1);
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 8px;
}

.card-name {
  font-weight: 600;
  font-size: 14px;
  flex: 1;
  margin-right: 8px;
}

.persona-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 12px;
  font-weight: 500;
  white-space: nowrap;
}

.persona-sam { background: #fef3c7; color: #92400e; }
.persona-charlie { background: #dbeafe; color: #1e40af; }
.persona-transitional { background: #ede9fe; color: #5b21b6; }

.card-score { margin: 8px 0; }

.score-circle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  font-weight: 700;
  font-size: 14px;
  color: #fff;
}

.score-circle.persona-sam { background: var(--color-sam, #f59e0b); }
.score-circle.persona-charlie { background: var(--color-charlie, #3b82f6); }
.score-circle.persona-transitional { background: var(--color-transitional, #8b5cf6); }

.card-meta {
  font-size: 12px;
  color: var(--color-text-secondary, #64748b);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.mismatch-flag {
  margin-top: 8px;
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 4px;
  font-weight: 500;
}

.mismatch-flag.undermonetized {
  background: #dcfce7;
  color: #166534;
}

.mismatch-flag.overpaying {
  background: #fef2f2;
  color: #991b1b;
}
</style>
