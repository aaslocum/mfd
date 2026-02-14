import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  {
    path: '/',
    name: 'personas',
    component: () => import('@/views/Personas.vue'),
    meta: { title: 'Personas' }
  },
  {
    path: '/scoring',
    name: 'scoring',
    component: () => import('@/views/ScoringConsole.vue'),
    meta: { title: 'Scoring Console' }
  },
  {
    path: '/merchants',
    name: 'merchants',
    component: () => import('@/views/MerchantList.vue'),
    meta: { title: 'Merchants' }
  },
  {
    path: '/merchants/:id',
    name: 'merchant-detail',
    component: () => import('@/views/MerchantDetail.vue'),
    meta: { title: 'Merchant Detail' },
    props: true
  },
  {
    path: '/mismatches',
    name: 'mismatches',
    component: () => import('@/views/MismatchReport.vue'),
    meta: { title: 'Mismatch Report' }
  },
  {
    path: '/feedback',
    name: 'feedback',
    component: () => import('@/views/FeedbackAnalysis.vue'),
    meta: { title: 'Feedback Analysis' }
  },
  {
    path: '/triage',
    name: 'feedback-triage',
    component: () => import('@/views/FeedbackTriage.vue'),
    meta: { title: 'Feedback Triage' }
  },
  {
    path: '/insight-review',
    name: 'insight-review',
    component: () => import('@/views/InsightReview.vue'),
    meta: { title: 'Insight Review' }
  },
  {
    path: '/pricing',
    name: 'pricing',
    component: () => import('@/views/PricingAssessment.vue'),
    meta: { title: 'Pricing Assessment' }
  },
  {
    path: '/economics',
    name: 'economics',
    component: () => import('@/views/SegmentEconomics.vue'),
    meta: { title: 'Segment Economics' }
  },
  {
    path: '/scenarios',
    name: 'scenarios',
    component: () => import('@/views/PricingScenarios.vue'),
    meta: { title: 'Pricing Scenarios' }
  },
  {
    path: '/strategic',
    name: 'strategic',
    component: () => import('@/views/StrategicScorecard.vue'),
    meta: { title: 'Tensions' }
  },
  {
    path: '/cancellations',
    name: 'cancellations',
    component: () => import('@/views/CancellationAnalysis.vue'),
    meta: { title: 'Cancellation Analysis' }
  },
  {
    path: '/import',
    name: 'import',
    component: () => import('@/views/DataImport.vue'),
    meta: { title: 'Data Import' }
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('@/views/Settings.vue'),
    meta: { title: 'Settings' }
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

router.beforeEach((to) => {
  document.title = `${to.meta.title || 'Merchant Insight'} | Workstand`
})

export default router
