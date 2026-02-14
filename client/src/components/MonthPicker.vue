<script setup>
import { computed } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' } // 'YYYY-MM' format
})
const emit = defineEmits(['update:modelValue'])

const currentYear = new Date().getFullYear()
const years = computed(() => {
  const list = []
  for (let y = currentYear; y >= 2020; y--) list.push(y)
  return list
})

const months = [
  { value: '01', label: 'Jan' },
  { value: '02', label: 'Feb' },
  { value: '03', label: 'Mar' },
  { value: '04', label: 'Apr' },
  { value: '05', label: 'May' },
  { value: '06', label: 'Jun' },
  { value: '07', label: 'Jul' },
  { value: '08', label: 'Aug' },
  { value: '09', label: 'Sep' },
  { value: '10', label: 'Oct' },
  { value: '11', label: 'Nov' },
  { value: '12', label: 'Dec' }
]

const selectedYear = computed({
  get: () => props.modelValue ? props.modelValue.substring(0, 4) : '',
  set: (val) => {
    const mm = selectedMonth.value || '01'
    emit('update:modelValue', val ? `${val}-${mm}` : '')
  }
})

const selectedMonth = computed({
  get: () => props.modelValue ? props.modelValue.substring(5, 7) : '',
  set: (val) => {
    const yyyy = selectedYear.value || String(currentYear)
    emit('update:modelValue', val ? `${yyyy}-${val}` : '')
  }
})
</script>

<template>
  <div class="month-picker">
    <select v-model="selectedYear" class="mp-select mp-year">
      <option v-for="y in years" :key="y" :value="String(y)">{{ y }}</option>
    </select>
    <select v-model="selectedMonth" class="mp-select mp-month">
      <option v-for="m in months" :key="m.value" :value="m.value">{{ m.label }}</option>
    </select>
  </div>
</template>

<style scoped>
.month-picker {
  display: flex;
  gap: 4px;
}

.mp-select {
  padding: 6px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  background: var(--color-surface);
  color: var(--color-text);
  cursor: pointer;
}

.mp-year {
  width: 80px;
}

.mp-month {
  width: 64px;
}
</style>
