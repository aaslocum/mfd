<script setup>
import TicketCard from './TicketCard.vue'

defineProps({
  columns: { type: Object, required: true },
  mode: { type: String, default: 'triage' }
})

const emit = defineEmits(['card-click'])
</script>

<template>
  <div class="kanban-board">
    <div
      v-for="(tickets, status) in columns"
      :key="status"
      class="kanban-column"
    >
      <div class="column-header">
        <h3>{{ status }}</h3>
        <span class="column-count">{{ tickets.length }}</span>
      </div>
      <div class="column-body">
        <TicketCard
          v-for="ticket in tickets"
          :key="ticket.id"
          :ticket="ticket"
          :mode="mode"
          @click="emit('card-click', ticket)"
        />
        <div v-if="tickets.length === 0" class="empty-column">
          No tickets
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.kanban-board {
  display: flex;
  gap: 16px;
  overflow-x: auto;
  padding-bottom: 12px;
  min-height: 400px;
}

.kanban-column {
  flex: 1 0 280px;
  min-width: 280px;
  max-width: 380px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  display: flex;
  flex-direction: column;
}

.column-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 14px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface);
  border-radius: var(--radius) var(--radius) 0 0;
}

.column-header h3 {
  font-size: 13px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text);
}

.column-count {
  font-size: 12px;
  font-weight: 600;
  background: var(--color-primary);
  color: #fff;
  padding: 1px 8px;
  border-radius: 10px;
  min-width: 24px;
  text-align: center;
}

.column-body {
  flex: 1;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 70vh;
}

.empty-column {
  text-align: center;
  padding: 24px 12px;
  color: var(--color-text-secondary);
  font-size: 13px;
  font-style: italic;
}
</style>
