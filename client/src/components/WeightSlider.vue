<script setup>
const props = defineProps({
  modelValue: { type: Number, default: 5 },
  label: { type: String, required: true },
  description: { type: String, default: '' }
})

const emit = defineEmits(['update:modelValue'])

function update(e) {
  emit('update:modelValue', parseFloat(e.target.value))
}
</script>

<template>
  <div class="weight-slider">
    <div class="slider-header">
      <label class="slider-label" :title="description">{{ label }}</label>
      <span class="slider-value">{{ modelValue }}</span>
    </div>
    <input
      type="range"
      min="0"
      max="10"
      step="1"
      :value="modelValue"
      @input="update"
      class="slider-input"
    />
    <div class="slider-range">
      <span>0</span>
      <span>10</span>
    </div>
  </div>
</template>

<style scoped>
.weight-slider {
  margin-bottom: 12px;
}

.slider-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.slider-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text, #1a202c);
}

.slider-value {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-primary, #3b82f6);
  min-width: 20px;
  text-align: right;
}

.slider-input {
  width: 100%;
  height: 6px;
  -webkit-appearance: none;
  appearance: none;
  background: var(--color-border, #e2e8f0);
  border-radius: 3px;
  outline: none;
}

.slider-input::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--color-primary, #3b82f6);
  cursor: pointer;
  border: 2px solid #fff;
  box-shadow: 0 1px 3px rgba(0,0,0,0.2);
}

.slider-range {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: var(--color-text-secondary, #64748b);
  margin-top: 2px;
}
</style>
