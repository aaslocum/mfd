<script setup>
import { ref, onMounted } from 'vue'
import { useFeedbackStore } from '@/stores/feedback.js'
import KanbanBoard from '@/components/KanbanBoard.vue'
import TicketModal from '@/components/TicketModal.vue'

const store = useFeedbackStore()
const selectedTicket = ref(null)

const TRIAGE_STATUSES = ['New', 'Under review', 'Reviewed']

onMounted(() => {
  store.fetchTriage()
})

function openTicket(ticket) {
  selectedTicket.value = ticket
}

function closeModal() {
  selectedTicket.value = null
}

function onTicketUpdated() {
  store.fetchTriage()
  selectedTicket.value = null
}
</script>

<template>
  <div class="view">
    <div class="view-header">
      <div>
        <h2>Feedback Triage</h2>
        <p class="view-desc">Review and categorize incoming feedback tickets. Click a ticket to review details and assign categories.</p>
      </div>
      <span class="ticket-count" v-if="!store.triageLoading">{{ store.triageTotal }} tickets</span>
    </div>

    <div v-if="store.triageLoading" class="loading">Loading feedback tickets...</div>

    <KanbanBoard
      v-if="!store.triageLoading"
      :columns="store.triageColumns"
      mode="triage"
      @card-click="openTicket"
    />

    <Teleport to="body">
      <TicketModal
        v-if="selectedTicket"
        :ticket="selectedTicket"
        mode="triage"
        :available-statuses="TRIAGE_STATUSES"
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
