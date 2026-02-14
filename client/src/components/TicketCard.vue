<script setup>
defineProps({
  ticket: { type: Object, required: true },
  mode: { type: String, default: 'triage' }
})

function parseDisplayCategories(raw) {
  if (!raw) return []
  return raw.split(',').map(c => c.trim()).filter(Boolean).slice(0, 3)
}

function personaClass(persona) {
  if (persona === 'Sam') return 'persona-sam'
  if (persona === 'Charlie') return 'persona-charlie'
  if (persona === 'Transitional') return 'persona-transitional'
  return ''
}
</script>

<template>
  <div class="ticket-card">
    <div class="ticket-top">
      <span class="ticket-key">{{ ticket.jira_key }}</span>
      <span v-if="ticket.feedback_channel" class="ticket-channel">{{ ticket.feedback_channel }}</span>
      <span v-if="mode === 'insight' && ticket.reporter" class="ticket-channel">{{ ticket.reporter }}</span>
    </div>
    <div class="ticket-title">{{ ticket.title || ticket.summary || '(no title)' }}</div>

    <!-- Triage: merchant name + persona badge + linked insight badge -->
    <div class="ticket-meta" v-if="mode === 'triage' && (ticket.merchant_name || ticket.linkedInsightCount)">
      <span class="meta-merchant" v-if="ticket.merchant_name">{{ ticket.merchant_name }}</span>
      <span v-if="ticket.persona" class="persona-badge" :class="personaClass(ticket.persona)">{{ ticket.persona }}</span>
      <span v-if="ticket.linkedInsightCount > 0" class="linked-insight-badge">
        {{ ticket.linkedInsightCount }} insight{{ ticket.linkedInsightCount === 1 ? '' : 's' }}
      </span>
    </div>

    <!-- Insight: section count + linked tickets + merchants -->
    <div class="ticket-meta" v-if="mode === 'insight'">
      <span class="meta-merchant">
        {{ ticket.sections?.length || 0 }} sections &middot; {{ ticket.linkedTicketCount || 0 }} tickets &middot; {{ ticket.linkedMerchants?.length || 0 }} merchants
      </span>
    </div>

    <!-- Persona split bar (insight mode) -->
    <div v-if="mode === 'insight' && ticket.personaBreakdown && (ticket.personaBreakdown.sam + ticket.personaBreakdown.transitional + ticket.personaBreakdown.charlie) > 0" class="persona-bar-wrap">
      <div class="persona-bar">
        <div
          v-if="ticket.personaBreakdown.sam"
          class="persona-segment sam"
          :style="{ width: (ticket.personaBreakdown.sam / (ticket.personaBreakdown.sam + ticket.personaBreakdown.transitional + ticket.personaBreakdown.charlie) * 100) + '%' }"
          :title="'Sam: ' + ticket.personaBreakdown.sam"
        ></div>
        <div
          v-if="ticket.personaBreakdown.transitional"
          class="persona-segment transitional"
          :style="{ width: (ticket.personaBreakdown.transitional / (ticket.personaBreakdown.sam + ticket.personaBreakdown.transitional + ticket.personaBreakdown.charlie) * 100) + '%' }"
          :title="'Transitional: ' + ticket.personaBreakdown.transitional"
        ></div>
        <div
          v-if="ticket.personaBreakdown.charlie"
          class="persona-segment charlie"
          :style="{ width: (ticket.personaBreakdown.charlie / (ticket.personaBreakdown.sam + ticket.personaBreakdown.transitional + ticket.personaBreakdown.charlie) * 100) + '%' }"
          :title="'Charlie: ' + ticket.personaBreakdown.charlie"
        ></div>
      </div>
    </div>

    <div class="ticket-tags" v-if="ticket.feedback_categories">
      <span
        v-for="cat in parseDisplayCategories(ticket.feedback_categories)"
        :key="cat"
        class="category-tag"
      >{{ cat }}</span>
    </div>
    <div v-if="!ticket.feedback_categories && mode === 'triage'" class="ticket-tags">
      <span class="category-tag uncategorized">Uncategorized</span>
    </div>
    <div v-if="mode === 'insight' && (ticket.frequency_score || ticket.ux_impact_score || ticket.business_impact_score || ticket.strategic_alignment_score)" class="insight-scores-preview">
      <span title="Frequency">F:{{ ticket.frequency_score || '-' }}</span>
      <span title="UX Impact">UX:{{ ticket.ux_impact_score || '-' }}</span>
      <span title="Business Impact">B:{{ ticket.business_impact_score || '-' }}</span>
      <span title="Strategic Alignment">S:{{ ticket.strategic_alignment_score || '-' }}</span>
    </div>
  </div>
</template>

<style scoped>
.ticket-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 10px 12px;
  cursor: pointer;
  transition: box-shadow 0.15s, border-color 0.15s;
}

.ticket-card:hover {
  box-shadow: 0 2px 8px rgba(0,0,0,0.1);
  border-color: var(--color-primary);
}

.ticket-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.ticket-key {
  font-size: 11px;
  font-weight: 700;
  color: var(--color-primary);
}

.ticket-channel {
  font-size: 10px;
  color: var(--color-text-secondary);
  background: var(--color-bg);
  padding: 1px 6px;
  border-radius: 8px;
}

.ticket-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text);
  line-height: 1.3;
  margin-bottom: 6px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.ticket-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.meta-merchant {
  font-size: 11px;
  color: var(--color-text-secondary);
}

.persona-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 8px;
  font-weight: 600;
  white-space: nowrap;
}

.persona-sam { background: #fef3c7; color: #92400e; }
.persona-charlie { background: #dbeafe; color: #1e40af; }
.persona-transitional { background: #ede9fe; color: #5b21b6; }

.linked-insight-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 8px;
  background: #dcfce7;
  color: #166534;
  font-weight: 600;
  white-space: nowrap;
}

.ticket-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.category-tag {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 8px;
  background: #e0e7ff;
  color: #3730a3;
  white-space: nowrap;
}

.category-tag.uncategorized {
  background: #fef3c7;
  color: #92400e;
}

.persona-bar-wrap {
  margin-bottom: 6px;
}

.persona-bar {
  display: flex;
  height: 6px;
  border-radius: 3px;
  overflow: hidden;
  background: var(--color-bg);
}

.persona-segment {
  min-width: 3px;
}

.persona-segment.sam {
  background: var(--color-sam);
}

.persona-segment.transitional {
  background: var(--color-transitional);
}

.persona-segment.charlie {
  background: var(--color-charlie);
}

.insight-scores-preview {
  display: flex;
  gap: 6px;
  margin-top: 6px;
  font-size: 10px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.insight-scores-preview span {
  background: var(--color-bg);
  padding: 1px 5px;
  border-radius: 4px;
}
</style>
