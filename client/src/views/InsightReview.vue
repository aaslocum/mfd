<script setup>
import { ref, onMounted } from 'vue'
import { useFeedbackStore } from '@/stores/feedback.js'
import KanbanBoard from '@/components/KanbanBoard.vue'
import TicketModal from '@/components/TicketModal.vue'

const store = useFeedbackStore()
const selectedTicket = ref(null)

const INSIGHT_STATUSES = ['Insight', 'Product team discussion', 'Roadmap Candidate', "Didn't Advance", 'Done']

onMounted(() => {
  store.fetchInsights()
})

function openTicket(ticket) {
  selectedTicket.value = ticket
}

function closeModal() {
  selectedTicket.value = null
}

function onTicketUpdated() {
  store.fetchInsights()
  selectedTicket.value = null
}
</script>

<template>
  <div class="view">
    <div class="view-header">
      <div>
        <h2>Insight Review</h2>
        <p class="view-desc">Score and advance insights through the product review pipeline. Click an insight to evaluate it.</p>
      </div>
      <span class="ticket-count" v-if="!store.insightLoading">{{ store.insightTotal }} insights</span>
    </div>

    <div v-if="store.insightLoading" class="loading">Loading insights...</div>

    <KanbanBoard
      v-if="!store.insightLoading"
      :columns="store.insightColumns"
      mode="insight"
      @card-click="openTicket"
    />

    <Teleport to="body">
      <TicketModal
        v-if="selectedTicket"
        :ticket="selectedTicket"
        mode="insight"
        :available-statuses="INSIGHT_STATUSES"
        @close="closeModal"
        @updated="onTicketUpdated"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.view-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 16px;
  flex-wrap: wrap;
  gap: 12px;
}

.view-desc {
  color: var(--color-text-secondary);
  margin-top: 2px;
  font-size: 14px;
}

.ticket-count {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-secondary);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  padding: 6px 14px;
  border-radius: var(--radius);
}

.loading {
  text-align: center;
  padding: 60px;
  color: var(--color-text-secondary);
}
</style>
