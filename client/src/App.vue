<script setup>
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const sidebarCollapsed = ref(false)

const navGroups = [
  {
    key: 'merchants',
    label: 'Merchants',
    icon: '\u{1F465}',
    children: [
      { path: '/', label: 'Personas' },
      { path: '/scoring', label: 'Scoring Console' },
      { path: '/merchants', label: 'Merchant List' }
    ]
  },
  {
    key: 'insights',
    label: 'Insights',
    icon: '\u{1F4AC}',
    children: [
      { path: '/feedback', label: 'Feedback' },
      { path: '/triage', label: 'Feedback Triage' },
      { path: '/insight-review', label: 'Insight Review' },
      { path: '/cancellations', label: 'Cancellations' },
      { path: '/mismatches', label: 'Mismatches' }
    ]
  },
  {
    key: 'strategy',
    label: 'Strategy',
    icon: '\u{1F3AF}',
    children: [
      { path: '/economics', label: 'Economics' },
      { path: '/pricing', label: 'Pricing' },
      { path: '/scenarios', label: 'Scenarios' },
      { path: '/strategic', label: 'Tensions' }
    ]
  },
  {
    key: 'settings',
    label: 'Settings',
    icon: '\u2699',
    children: [
      { path: '/import', label: 'Data Import' },
      { path: '/settings', label: 'API Settings' }
    ]
  }
]

// Track which groups are expanded — auto-expand the group containing the active route
const expandedGroups = ref(new Set(['merchants']))

function isGroupActive(group) {
  return group.children.some(c => {
    if (c.path === '/') return route.path === '/'
    return route.path.startsWith(c.path)
  })
}

function toggleGroup(key) {
  if (sidebarCollapsed.value) {
    sidebarCollapsed.value = false
    expandedGroups.value.add(key)
    return
  }
  if (expandedGroups.value.has(key)) {
    expandedGroups.value.delete(key)
  } else {
    expandedGroups.value.add(key)
  }
}

// Auto-expand the group that contains the current route on navigation
const activeGroupKey = computed(() => {
  for (const g of navGroups) {
    if (isGroupActive(g)) return g.key
  }
  return null
})

// Ensure the active group is always expanded
import { watch } from 'vue'
watch(activeGroupKey, (key) => {
  if (key) expandedGroups.value.add(key)
}, { immediate: true })
</script>

<template>
  <div class="app-layout" :class="{ 'sidebar-collapsed': sidebarCollapsed }">
    <aside class="sidebar">
      <div class="sidebar-header">
        <h1 v-if="!sidebarCollapsed">Merchant Insight</h1>
        <h1 v-else>MI</h1>
        <button class="collapse-btn" @click="sidebarCollapsed = !sidebarCollapsed">
          {{ sidebarCollapsed ? '\u{25B6}' : '\u{25C0}' }}
        </button>
      </div>
      <nav class="sidebar-nav">
        <div v-for="group in navGroups" :key="group.key" class="nav-group">
          <button
            class="nav-group-header"
            :class="{ active: isGroupActive(group) }"
            @click="toggleGroup(group.key)"
          >
            <span class="nav-icon">{{ group.icon }}</span>
            <template v-if="!sidebarCollapsed">
              <span class="nav-label">{{ group.label }}</span>
              <span class="nav-chevron" :class="{ open: expandedGroups.has(group.key) }">&#x25B8;</span>
            </template>
          </button>
          <div
            v-if="!sidebarCollapsed && expandedGroups.has(group.key)"
            class="nav-group-children"
          >
            <router-link
              v-for="child in group.children"
              :key="child.path"
              :to="child.path"
              class="nav-child"
              active-class="active"
              :exact="child.path === '/'"
            >
              {{ child.label }}
            </router-link>
          </div>
        </div>
      </nav>
      <div class="sidebar-footer">
        <span v-if="!sidebarCollapsed" class="brand">Workstand</span>
      </div>
    </aside>
    <main class="main-content">
      <router-view />
    </main>
  </div>
</template>

<style>
:root {
  --sidebar-width: 220px;
  --sidebar-collapsed-width: 56px;
  --color-bg: #f8f9fa;
  --color-surface: #ffffff;
  --color-border: #e2e8f0;
  --color-text: #1a202c;
  --color-text-secondary: #64748b;
  --color-primary: #3b82f6;
  --color-sam: #f59e0b;
  --color-charlie: #3b82f6;
  --color-transitional: #8b5cf6;
  --color-success: #10b981;
  --color-danger: #ef4444;
  --radius: 6px;
  --shadow: 0 1px 3px rgba(0,0,0,0.08);
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: var(--color-bg);
  color: var(--color-text);
  line-height: 1.5;
}

.app-layout {
  display: flex;
  min-height: 100vh;
}

.sidebar {
  width: var(--sidebar-width);
  background: var(--color-text);
  color: #fff;
  display: flex;
  flex-direction: column;
  transition: width 0.2s ease;
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  z-index: 100;
}

.sidebar-collapsed .sidebar {
  width: var(--sidebar-collapsed-width);
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 12px;
  border-bottom: 1px solid rgba(255,255,255,0.1);
}

.sidebar-header h1 {
  font-size: 16px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
}

.collapse-btn {
  background: none;
  border: none;
  color: rgba(255,255,255,0.6);
  cursor: pointer;
  font-size: 12px;
  padding: 4px;
}

.collapse-btn:hover { color: #fff; }

.sidebar-nav {
  flex: 1;
  padding: 8px 0;
  overflow-y: auto;
}

/* Group header (top-level) */
.nav-group {
  margin-bottom: 2px;
}

.nav-group-header {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 16px;
  background: none;
  border: none;
  border-left: 3px solid transparent;
  color: rgba(255,255,255,0.55);
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  cursor: pointer;
  transition: all 0.15s;
  text-align: left;
}

.nav-group-header:hover {
  background: rgba(255,255,255,0.06);
  color: rgba(255,255,255,0.85);
}

.nav-group-header.active {
  color: rgba(255,255,255,0.9);
  border-left-color: rgba(255,255,255,0.2);
}

.nav-icon { font-size: 16px; flex-shrink: 0; }
.nav-label { white-space: nowrap; flex: 1; }

.nav-chevron {
  font-size: 10px;
  transition: transform 0.2s ease;
  color: rgba(255,255,255,0.35);
}

.nav-chevron.open {
  transform: rotate(90deg);
}

/* Child items (second level) */
.nav-group-children {
  overflow: hidden;
}

.nav-child {
  display: block;
  padding: 7px 16px 7px 45px;
  color: rgba(255,255,255,0.65);
  text-decoration: none;
  font-size: 13px;
  transition: all 0.15s;
  border-left: 3px solid transparent;
}

.nav-child:hover {
  background: rgba(255,255,255,0.08);
  color: #fff;
}

.nav-child.active {
  background: rgba(255,255,255,0.12);
  color: #fff;
  border-left-color: var(--color-primary);
}

.sidebar-footer {
  padding: 12px 16px;
  border-top: 1px solid rgba(255,255,255,0.1);
  font-size: 12px;
  color: rgba(255,255,255,0.4);
}

.main-content {
  flex: 1;
  margin-left: var(--sidebar-width);
  padding: 24px;
  transition: margin-left 0.2s ease;
  min-width: 0;
}

.sidebar-collapsed .main-content {
  margin-left: var(--sidebar-collapsed-width);
}
</style>
