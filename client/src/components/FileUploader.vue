<script setup>
import { ref } from 'vue'
import api from '@/api.js'

const props = defineProps({
  accept: { type: String, default: '.csv' },
  endpoint: { type: String, required: true },
  label: { type: String, default: 'Upload File' },
  extraFields: { type: Object, default: () => ({}) }
})

const emit = defineEmits(['uploaded', 'error'])

const file = ref(null)
const uploading = ref(false)
const result = ref(null)
const error = ref(null)
const dragOver = ref(false)

function handleDrop(e) {
  dragOver.value = false
  const dt = e.dataTransfer
  if (dt.files.length > 0) {
    file.value = dt.files[0]
  }
}

function handleFileSelect(e) {
  if (e.target.files.length > 0) {
    file.value = e.target.files[0]
  }
}

async function upload() {
  if (!file.value) return
  uploading.value = true
  result.value = null
  error.value = null

  try {
    const formData = new FormData()
    formData.append('file', file.value)
    for (const [key, val] of Object.entries(props.extraFields)) {
      if (val !== null && val !== undefined) {
        formData.append(key, val)
      }
    }
    const { data } = await api.post(props.endpoint, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    result.value = data
    emit('uploaded', data)
  } catch (err) {
    error.value = err.response?.data?.error || err.message
    emit('error', error.value)
  } finally {
    uploading.value = false
  }
}

function reset() {
  file.value = null
  result.value = null
  error.value = null
}
</script>

<template>
  <div class="file-uploader">
    <div
      class="drop-zone"
      :class="{ 'drag-over': dragOver, 'has-file': file }"
      @dragover.prevent="dragOver = true"
      @dragleave="dragOver = false"
      @drop.prevent="handleDrop"
    >
      <div v-if="!file" class="drop-message">
        <span class="drop-icon">+</span>
        <p>Drag & drop {{ accept }} file here or</p>
        <label class="file-label">
          Browse
          <input type="file" :accept="accept" @change="handleFileSelect" hidden />
        </label>
      </div>
      <div v-else class="file-info">
        <span class="file-name">{{ file.name }}</span>
        <span class="file-size">({{ (file.size / 1024).toFixed(1) }} KB)</span>
        <button class="btn-clear" @click="reset">X</button>
      </div>
    </div>

    <div class="upload-actions">
      <button class="btn-upload" @click="upload" :disabled="!file || uploading">
        {{ uploading ? 'Uploading...' : label }}
      </button>
    </div>

    <div v-if="result" class="upload-result success">
      <strong>Import successful</strong>
      <div v-if="result.imported !== undefined">Imported: {{ result.imported }} rows</div>
      <div v-if="result.skipped">Skipped: {{ result.skipped }} rows</div>
      <div v-if="result.matched !== undefined">Matched: {{ result.matched }} | Unmatched: {{ result.unmatched }}</div>
      <div v-if="result.months">Months: {{ result.months.join(', ') }}</div>
      <div v-if="result.merchants">Merchants: {{ result.merchants }}</div>
    </div>

    <div v-if="error" class="upload-result error">
      <strong>Import failed:</strong> {{ error }}
    </div>
  </div>
</template>

<style scoped>
.file-uploader { margin-bottom: 16px; }

.drop-zone {
  border: 2px dashed var(--color-border, #e2e8f0);
  border-radius: var(--radius, 6px);
  padding: 24px;
  text-align: center;
  transition: all 0.2s;
  background: var(--color-surface, #fff);
  cursor: pointer;
}

.drop-zone.drag-over {
  border-color: var(--color-primary, #3b82f6);
  background: #eff6ff;
}

.drop-zone.has-file {
  border-style: solid;
  border-color: var(--color-primary, #3b82f6);
}

.drop-icon { font-size: 28px; color: var(--color-text-secondary, #64748b); display: block; margin-bottom: 8px; }
.drop-message p { color: var(--color-text-secondary, #64748b); font-size: 14px; margin: 4px 0; }

.file-label {
  color: var(--color-primary, #3b82f6);
  cursor: pointer;
  font-weight: 500;
  text-decoration: underline;
}

.file-info {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.file-name { font-weight: 500; }
.file-size { color: var(--color-text-secondary, #64748b); font-size: 13px; }

.btn-clear {
  background: none;
  border: 1px solid var(--color-border, #e2e8f0);
  border-radius: 4px;
  padding: 2px 8px;
  cursor: pointer;
  font-size: 12px;
}

.upload-actions { margin-top: 12px; }

.btn-upload {
  background: var(--color-primary, #3b82f6);
  color: #fff;
  border: none;
  border-radius: var(--radius, 6px);
  padding: 8px 20px;
  font-size: 14px;
  cursor: pointer;
  font-weight: 500;
}

.btn-upload:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.upload-result {
  margin-top: 12px;
  padding: 12px;
  border-radius: var(--radius, 6px);
  font-size: 13px;
}

.upload-result.success {
  background: #f0fdf4;
  border: 1px solid #86efac;
  color: #166534;
}

.upload-result.error {
  background: #fef2f2;
  border: 1px solid #fca5a5;
  color: #991b1b;
}
</style>
