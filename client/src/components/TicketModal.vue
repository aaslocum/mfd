<script setup>
import { ref, onMounted } from 'vue'
import { useFeedbackStore } from '@/stores/feedback.js'

const props = defineProps({
  ticket: { type: Object, required: true },
  mode: { type: String, default: 'triage' },
  availableStatuses: { type: Array, default: () => [] }
})

const emit = defineEmits(['close', 'updated'])

const store = useFeedbackStore()
const saving = ref(false)
const saveMessage = ref('')

// Editable state
const editStatus = ref(props.ticket.status || '')
const editCategories = ref(
  props.ticket.feedback_categories
    ? props.ticket.feedback_categories.split(',').map(c => c.trim()).filter(Boolean)
    : []
)
const manualCategory = ref('')

// Insight scoring fields
const frequencyScore = ref(props.ticket.frequency_score || null)
const uxImpactScore = ref(props.ticket.ux_impact_score || null)
const businessImpactScore = ref(props.ticket.business_impact_score || null)
const strategicAlignmentScore = ref(props.ticket.strategic_alignment_score || null)

onMounted(() => {
  if (props.mode === 'triage') {
    store.fetchSuggestions(props.ticket.id)
  }
})

function addCategory(cat) {
  const trimmed = cat.trim()
  if (trimmed && !editCategories.value.includes(trimmed)) {
    editCategories.value.push(trimmed)
  }
}

function removeCategory(index) {
  editCategories.value.splice(index, 1)
}

function acceptSuggestion(suggestion) {
  addCategory(suggestion.category)
}

function addManualCategory() {
  if (manualCategory.value) {
    addCategory(manualCategory.value)
    manualCategory.value = ''
  }
}

async function save() {
  saving.value = true
  saveMessage.value = ''
  try {
    const fields = {
      status: editStatus.value,
      feedback_categories: editCategories.value.join(', ')
    }
    if (props.mode === 'insight') {
      if (frequencyScore.value) fields.frequency_score = parseInt(frequencyScore.value)
      if (uxImpactScore.value) fields.ux_impact_score = parseInt(uxImpactScore.value)
      if (businessImpactScore.value) fields.business_impact_score = parseInt(businessImpactScore.value)
      if (strategicAlignmentScore.value) fields.strategic_alignment_score = parseInt(strategicAlignmentScore.value)
    }
    const updated = props.mode === 'insight'
      ? await store.updateInsight(props.ticket.id, fields)
      : await store.updateTicket(props.ticket.id, fields)
    saveMessage.value = 'Saved'
    setTimeout(() => emit('updated', updated), 400)
  } catch (err) {
    saveMessage.value = 'Error: ' + (err.response?.data?.error || err.message)
  } finally {
    saving.value = false
  }
}

function formatDate(d) {
  if (!d) return '-'
  return d.substring(0, 10)
}

// Scale definitions for insight scoring
const scaleDefinitions = {
  frequency: [
    { value: 1, label: 'Isolated', desc: 'Single or anecdotal feedback' },
    { value: 2, label: 'Rare', desc: 'Occurs infrequently' },
    { value: 3, label: 'Occasional', desc: 'Noticeable but not widespread' },
    { value: 4, label: 'Common', desc: 'Regularly reported' },
    { value: 5, label: 'Widespread', desc: 'Affects a significant number of users' }
  ],
  ux_impact: [
    { value: 1, label: 'Cosmetic', desc: 'Visual issue or wording problem; no functional impact' },
    { value: 2, label: 'Minor friction', desc: 'Causes confusion or extra effort, but the task is still easy' },
    { value: 3, label: 'Moderate impact', desc: 'Slows task completion; users notice and complain' },
    { value: 4, label: 'Major blocker', desc: 'Prevents task completion unless a workaround exists' },
    { value: 5, label: 'Critical failure', desc: 'Task cannot be completed; data loss or system failure' }
  ],
  business_impact: [
    { value: 1, label: 'Negligible', desc: 'No measurable business impact' },
    { value: 2, label: 'Low', desc: 'Slight time loss or small operational friction' },
    { value: 3, label: 'Moderate', desc: 'Impacts productivity or some revenue' },
    { value: 4, label: 'High', desc: 'Lost sales, higher costs, or direct revenue impact' },
    { value: 5, label: 'Critical', desc: 'Significant revenue loss, compliance risk, or business disruption' }
  ],
  strategic_alignment: [
    { value: 1, label: 'Not aligned', desc: 'No connection to current goals or roadmap' },
    { value: 2, label: 'Weak alignment', desc: 'Indirect or opportunistic improvement' },
    { value: 3, label: 'Moderate alignment', desc: 'Supports a secondary objective' },
    { value: 4, label: 'Strong alignment', desc: 'Directly supports a primary goal' },
    { value: 5, label: 'Core to strategy', desc: 'Essential to delivering the strategy' }
  ]
}
</script>

<template>
  <div class="modal-overlay" @click="emit('close')">
    <div class="modal-content" @click.stop>
      <!-- Header -->
      <div class="modal-header">
        <div>
          <span class="modal-key">{{ ticket.jira_key }}</span>
          <span class="modal-status-badge">{{ ticket.status }}</span>
        </div>
        <button class="modal-close" @click="emit('close')">&times;</button>
      </div>

      <h3 class="modal-title">{{ ticket.title || ticket.summary }}</h3>

      <!-- Read-only info -->
      <div class="info-grid">
        <div class="info-item" v-if="ticket.merchant_name">
          <label>Merchant</label>
          <span>{{ ticket.merchant_name }}</span>
        </div>
        <div class="info-item" v-if="ticket.merchant_domain">
          <label>Domain</label>
          <span>{{ ticket.merchant_domain }}</span>
        </div>
        <div class="info-item" v-if="ticket.reporter">
          <label>Reporter</label>
          <span>{{ ticket.reporter }}</span>
        </div>
        <div class="info-item" v-if="ticket.created_date">
          <label>Created</label>
          <span>{{ formatDate(ticket.created_date) }}</span>
        </div>
        <div class="info-item" v-if="ticket.feedback_channel">
          <label>Channel</label>
          <span>{{ ticket.feedback_channel }}</span>
        </div>
        <div class="info-item" v-if="ticket.billing_package">
          <label>Package</label>
          <span>{{ ticket.billing_package }}</span>
        </div>
        <div class="info-item" v-if="ticket.company_type">
          <label>Company Type</label>
          <span>{{ ticket.company_type }}</span>
        </div>
        <div class="info-item" v-if="ticket.account_type">
          <label>Account Type</label>
          <span>{{ ticket.account_type }}</span>
        </div>
      </div>

      <!-- Summary / Details (triage mode) -->
      <template v-if="mode === 'triage'">
        <div class="text-section" v-if="ticket.summary">
          <label>Summary</label>
          <p>{{ ticket.summary }}</p>
        </div>
        <div class="text-section" v-if="ticket.details">
          <label>Details</label>
          <p>{{ ticket.details }}</p>
        </div>

        <!-- Linked insights (reverse lookup) -->
        <div class="linked-insights-section" v-if="ticket.linkedInsights && ticket.linkedInsights.length">
          <label>Referenced by Insights ({{ ticket.linkedInsights.length }})</label>
          <div class="linked-insight-list">
            <div v-for="ins in ticket.linkedInsights" :key="ins.jira_key" class="linked-insight-item">
              <span class="li-key">{{ ins.jira_key }}</span>
              <span class="li-title">{{ ins.title }}</span>
              <span class="li-status">{{ ins.status }}</span>
            </div>
          </div>
        </div>
      </template>

      <!-- Insight sections & linked tickets -->
      <template v-if="mode === 'insight'">
        <div class="text-section" v-if="ticket.description">
          <label>Description</label>
          <p>{{ ticket.description }}</p>
        </div>

        <div class="insight-sections" v-if="ticket.sections && ticket.sections.length">
          <label class="section-label">Sections ({{ ticket.sections.length }})</label>
          <div v-for="(section, idx) in ticket.sections" :key="idx" class="insight-section">
            <div class="section-header">
              <span class="section-number">{{ idx + 1 }}</span>
              <span class="section-title">{{ section.title }}</span>
            </div>
            <p v-if="section.description" class="section-desc">{{ section.description }}</p>
            <div class="linked-tickets" v-if="section.tickets && section.tickets.length">
              <div v-for="lt in section.tickets" :key="lt.key" class="linked-ticket">
                <span class="lt-key">{{ lt.key }}</span>
                <span class="lt-summary">{{ lt.summary }}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="linked-count" v-if="ticket.linkedTicketCount">
          {{ ticket.linkedTicketCount }} linked feedback ticket{{ ticket.linkedTicketCount === 1 ? '' : 's' }}
        </div>

        <!-- Linked merchants from feedback tickets -->
        <div class="linked-merchants-section" v-if="ticket.linkedMerchants && ticket.linkedMerchants.length">
          <label>Linked Merchants ({{ ticket.linkedMerchants.length }})</label>

          <!-- Persona breakdown bar + legend -->
          <div v-if="ticket.personaBreakdown && (ticket.personaBreakdown.sam + ticket.personaBreakdown.transitional + ticket.personaBreakdown.charlie) > 0" class="persona-breakdown">
            <div class="persona-bar-large">
              <div
                v-if="ticket.personaBreakdown.sam"
                class="pb-segment sam"
                :style="{ width: (ticket.personaBreakdown.sam / (ticket.personaBreakdown.sam + ticket.personaBreakdown.transitional + ticket.personaBreakdown.charlie) * 100) + '%' }"
              ></div>
              <div
                v-if="ticket.personaBreakdown.transitional"
                class="pb-segment transitional"
                :style="{ width: (ticket.personaBreakdown.transitional / (ticket.personaBreakdown.sam + ticket.personaBreakdown.transitional + ticket.personaBreakdown.charlie) * 100) + '%' }"
              ></div>
              <div
                v-if="ticket.personaBreakdown.charlie"
                class="pb-segment charlie"
                :style="{ width: (ticket.personaBreakdown.charlie / (ticket.personaBreakdown.sam + ticket.personaBreakdown.transitional + ticket.personaBreakdown.charlie) * 100) + '%' }"
              ></div>
            </div>
            <div class="persona-legend">
              <span v-if="ticket.personaBreakdown.sam" class="legend-item"><span class="legend-dot sam"></span>Sam: {{ ticket.personaBreakdown.sam }}</span>
              <span v-if="ticket.personaBreakdown.transitional" class="legend-item"><span class="legend-dot transitional"></span>Transitional: {{ ticket.personaBreakdown.transitional }}</span>
              <span v-if="ticket.personaBreakdown.charlie" class="legend-item"><span class="legend-dot charlie"></span>Charlie: {{ ticket.personaBreakdown.charlie }}</span>
              <span v-if="ticket.personaBreakdown.unclassified" class="legend-item"><span class="legend-dot unclassified"></span>Unclassified: {{ ticket.personaBreakdown.unclassified }}</span>
            </div>
          </div>

          <div class="linked-merchant-list">
            <div v-for="m in ticket.linkedMerchants" :key="m.merchant_id || m.merchant_name" class="linked-merchant-item">
              <span v-if="m.persona" class="lm-persona" :class="m.persona.toLowerCase()">{{ m.persona }}</span>
              <span class="lm-name">{{ m.merchant_name }}</span>
              <span v-if="m.merchant_domain" class="lm-domain">{{ m.merchant_domain }}</span>
              <span v-if="m.billing_package" class="lm-package">{{ m.billing_package }}</span>
            </div>
          </div>
        </div>
      </template>

      <hr class="divider" />

      <!-- Editable: Status -->
      <div class="edit-section">
        <label>Status</label>
        <select v-model="editStatus" class="edit-select">
          <option v-for="s in availableStatuses" :key="s" :value="s">{{ s }}</option>
        </select>
      </div>

      <!-- Triage: Category editor -->
      <template v-if="mode === 'triage'">
        <div class="edit-section">
          <label>Categories</label>
          <div class="category-chips">
            <span
              v-for="(cat, i) in editCategories"
              :key="cat"
              class="category-chip"
            >
              {{ cat }}
              <button class="chip-remove" @click="removeCategory(i)">&times;</button>
            </span>
            <span v-if="editCategories.length === 0" class="no-categories">None assigned</span>
          </div>
        </div>

        <!-- Suggestions -->
        <div class="edit-section" v-if="store.suggestions.length > 0">
          <label>Suggested Categories</label>
          <p class="section-hint">Based on keyword matches and frequency across all feedback.</p>
          <div class="suggestion-list">
            <div
              v-for="s in store.suggestions"
              :key="s.category"
              class="suggestion-item"
              :class="{ applied: editCategories.includes(s.category) }"
            >
              <div class="suggestion-info">
                <span class="suggestion-name">{{ s.category }}</span>
                <span class="suggestion-meta">
                  {{ s.frequency }} uses
                  <template v-if="s.matchedKeywords.length"> &middot; matched: {{ s.matchedKeywords.join(', ') }}</template>
                </span>
              </div>
              <button
                v-if="!editCategories.includes(s.category)"
                class="suggestion-btn accept"
                @click="acceptSuggestion(s)"
              >+ Add</button>
              <span v-else class="suggestion-applied">Added</span>
            </div>
          </div>
        </div>
        <div class="edit-section" v-if="store.suggestionsLoading">
          <p class="section-hint">Loading suggestions...</p>
        </div>

        <!-- Manual add -->
        <div class="edit-section">
          <label>Add Category Manually</label>
          <div class="manual-add-row">
            <select v-model="manualCategory" class="edit-select flex-1">
              <option value="">Select a category...</option>
              <option
                v-for="cat in store.allCategories"
                :key="cat"
                :value="cat"
                :disabled="editCategories.includes(cat)"
              >{{ cat }}</option>
            </select>
            <button class="add-btn" @click="addManualCategory" :disabled="!manualCategory">Add</button>
          </div>
        </div>
      </template>

      <!-- Insight: Scoring fields -->
      <template v-if="mode === 'insight'">
        <div class="scoring-section">
          <h4>Evaluation Scores</h4>

          <div class="score-field">
            <label>Frequency (1-5)</label>
            <div class="score-options">
              <label
                v-for="opt in scaleDefinitions.frequency"
                :key="opt.value"
                class="score-option"
                :class="{ selected: frequencyScore == opt.value }"
                :title="opt.desc"
              >
                <input type="radio" :value="opt.value" v-model="frequencyScore" />
                <span class="score-value">{{ opt.value }}</span>
                <span class="score-label">{{ opt.label }}</span>
              </label>
            </div>
          </div>

          <div class="score-field">
            <label>UX Impact (1-5)</label>
            <div class="score-options">
              <label
                v-for="opt in scaleDefinitions.ux_impact"
                :key="opt.value"
                class="score-option"
                :class="{ selected: uxImpactScore == opt.value }"
                :title="opt.desc"
              >
                <input type="radio" :value="opt.value" v-model="uxImpactScore" />
                <span class="score-value">{{ opt.value }}</span>
                <span class="score-label">{{ opt.label }}</span>
              </label>
            </div>
          </div>

          <div class="score-field">
            <label>Business Impact (1-5)</label>
            <div class="score-options">
              <label
                v-for="opt in scaleDefinitions.business_impact"
                :key="opt.value"
                class="score-option"
                :class="{ selected: businessImpactScore == opt.value }"
                :title="opt.desc"
              >
                <input type="radio" :value="opt.value" v-model="businessImpactScore" />
                <span class="score-value">{{ opt.value }}</span>
                <span class="score-label">{{ opt.label }}</span>
              </label>
            </div>
          </div>

          <div class="score-field">
            <label>Strategic Alignment (1-5)</label>
            <div class="score-options">
              <label
                v-for="opt in scaleDefinitions.strategic_alignment"
                :key="opt.value"
                class="score-option"
                :class="{ selected: strategicAlignmentScore == opt.value }"
                :title="opt.desc"
              >
                <input type="radio" :value="opt.value" v-model="strategicAlignmentScore" />
                <span class="score-value">{{ opt.value }}</span>
                <span class="score-label">{{ opt.label }}</span>
              </label>
            </div>
          </div>
        </div>
      </template>

      <!-- Save -->
      <div class="modal-footer">
        <span v-if="saveMessage" class="save-message" :class="{ error: saveMessage.startsWith('Error') }">{{ saveMessage }}</span>
        <button class="save-btn" @click="save" :disabled="saving">
          {{ saving ? 'Saving...' : 'Save Changes' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  z-index: 1000;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 40px 20px;
  overflow-y: auto;
}

.modal-content {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 24px;
  width: 100%;
  max-width: 680px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.2);
  position: relative;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.modal-key {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-primary);
  margin-right: 8px;
}

.modal-status-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 10px;
  background: #e0e7ff;
  color: #3730a3;
  font-weight: 600;
}

.modal-close {
  background: none;
  border: none;
  font-size: 24px;
  cursor: pointer;
  color: var(--color-text-secondary);
  line-height: 1;
  padding: 0 4px;
}

.modal-close:hover { color: var(--color-text); }

.modal-title {
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 16px;
  line-height: 1.3;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 8px 16px;
  margin-bottom: 16px;
}

.info-item label {
  display: block;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  font-weight: 600;
  margin-bottom: 1px;
}

.info-item span {
  font-size: 13px;
  color: var(--color-text);
}

.text-section {
  margin-bottom: 12px;
}

.text-section label {
  display: block;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  font-weight: 600;
  margin-bottom: 4px;
}

.text-section p {
  font-size: 13px;
  line-height: 1.5;
  color: var(--color-text);
  background: var(--color-bg);
  padding: 8px 12px;
  border-radius: var(--radius);
  max-height: 120px;
  overflow-y: auto;
  white-space: pre-wrap;
}

.divider {
  border: none;
  border-top: 1px solid var(--color-border);
  margin: 16px 0;
}

.edit-section {
  margin-bottom: 14px;
}

.edit-section > label {
  display: block;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  font-weight: 600;
  margin-bottom: 6px;
}

.section-hint {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-bottom: 8px;
}

.edit-select {
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
  background: var(--color-surface);
  color: var(--color-text);
  min-width: 180px;
}

/* Category chips */
.category-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.category-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  padding: 3px 8px;
  border-radius: 12px;
  background: #e0e7ff;
  color: #3730a3;
  font-weight: 500;
}

.chip-remove {
  background: none;
  border: none;
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
  color: #6366f1;
  padding: 0 2px;
}

.chip-remove:hover { color: #ef4444; }

.no-categories {
  font-size: 12px;
  color: var(--color-text-secondary);
  font-style: italic;
}

/* Suggestions */
.suggestion-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.suggestion-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  transition: background 0.1s;
}

.suggestion-item.applied {
  background: #f0fdf4;
  border-color: #86efac;
}

.suggestion-info {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.suggestion-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text);
}

.suggestion-meta {
  font-size: 11px;
  color: var(--color-text-secondary);
}

.suggestion-btn {
  padding: 3px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-primary);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.suggestion-btn:hover {
  background: var(--color-primary);
  color: #fff;
  border-color: var(--color-primary);
}

.suggestion-applied {
  font-size: 11px;
  color: var(--color-success);
  font-weight: 600;
}

/* Manual add row */
.manual-add-row {
  display: flex;
  gap: 8px;
}

.flex-1 { flex: 1; }

.add-btn {
  padding: 6px 14px;
  background: var(--color-primary);
  color: #fff;
  border: none;
  border-radius: var(--radius);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.add-btn:disabled { opacity: 0.5; cursor: not-allowed; }

/* Insight scoring */
.scoring-section {
  margin-top: 4px;
}

.scoring-section h4 {
  font-size: 14px;
  font-weight: 700;
  margin-bottom: 14px;
}

.score-field {
  margin-bottom: 14px;
}

.score-field > label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text);
  margin-bottom: 6px;
}

.score-options {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.score-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 6px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  cursor: pointer;
  min-width: 80px;
  text-align: center;
  transition: all 0.15s;
  background: var(--color-surface);
}

.score-option:hover {
  border-color: var(--color-primary);
}

.score-option.selected {
  border-color: var(--color-primary);
  background: #eff6ff;
}

.score-option input[type="radio"] {
  display: none;
}

.score-value {
  font-size: 16px;
  font-weight: 700;
  color: var(--color-primary);
}

.score-label {
  font-size: 10px;
  color: var(--color-text-secondary);
  margin-top: 2px;
}

/* Footer */
.modal-footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--color-border);
}

.save-message {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-success);
}

.save-message.error { color: var(--color-danger); }

.save-btn {
  padding: 8px 20px;
  background: var(--color-primary);
  color: #fff;
  border: none;
  border-radius: var(--radius);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.save-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.save-btn:hover:not(:disabled) { filter: brightness(1.1); }

/* Insight sections */
.insight-sections {
  margin-bottom: 12px;
}

.insight-sections > .section-label {
  display: block;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  font-weight: 600;
  margin-bottom: 8px;
}

.insight-section {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 10px 12px;
  margin-bottom: 8px;
  background: var(--color-bg);
}

.section-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.section-number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--color-primary);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
}

.section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
}

.section-desc {
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.4;
  margin: 4px 0 6px 28px;
}

.linked-tickets {
  margin-left: 28px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.linked-ticket {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 12px;
}

.lt-key {
  font-weight: 600;
  color: var(--color-primary);
  white-space: nowrap;
}

.lt-summary {
  color: var(--color-text);
}

.linked-count {
  font-size: 12px;
  color: var(--color-text-secondary);
  font-weight: 500;
  margin-bottom: 8px;
}

/* Linked insights (reverse lookup in triage mode) */
.linked-insights-section {
  margin-bottom: 12px;
}

.linked-insights-section > label {
  display: block;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  font-weight: 600;
  margin-bottom: 6px;
}

.linked-insight-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.linked-insight-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  border-radius: var(--radius);
  font-size: 12px;
}

.li-key {
  font-weight: 700;
  color: var(--color-primary);
  white-space: nowrap;
}

.li-title {
  flex: 1;
  color: var(--color-text);
}

.li-status {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 8px;
  background: #e0e7ff;
  color: #3730a3;
  font-weight: 600;
  white-space: nowrap;
}

/* Linked merchants (insight mode) */
.linked-merchants-section {
  margin-top: 10px;
  margin-bottom: 8px;
}

.linked-merchants-section > label {
  display: block;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  font-weight: 600;
  margin-bottom: 6px;
}

.linked-merchant-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.linked-merchant-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 12px;
}

.lm-name {
  font-weight: 600;
  color: var(--color-text);
}

.lm-domain {
  color: var(--color-text-secondary);
  font-size: 11px;
}

.lm-package {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 6px;
  background: #fef3c7;
  color: #92400e;
  font-weight: 600;
  white-space: nowrap;
}

.lm-persona {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 6px;
  font-weight: 600;
  white-space: nowrap;
}

.lm-persona.sam {
  background: #fef3c7;
  color: #92400e;
}

.lm-persona.charlie {
  background: #dbeafe;
  color: #1e40af;
}

.lm-persona.transitional {
  background: #ede9fe;
  color: #5b21b6;
}

/* Persona breakdown bar + legend */
.persona-breakdown {
  margin-bottom: 10px;
}

.persona-bar-large {
  display: flex;
  height: 10px;
  border-radius: 5px;
  overflow: hidden;
  background: var(--color-bg);
  margin-bottom: 6px;
}

.pb-segment {
  min-width: 4px;
}

.pb-segment.sam {
  background: var(--color-sam);
}

.pb-segment.transitional {
  background: var(--color-transitional);
}

.pb-segment.charlie {
  background: var(--color-charlie);
}

.persona-legend {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.legend-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.legend-dot.sam {
  background: var(--color-sam);
}

.legend-dot.transitional {
  background: var(--color-transitional);
}

.legend-dot.charlie {
  background: var(--color-charlie);
}

.legend-dot.unclassified {
  background: #9ca3af;
}
</style>
