<script setup>
import { ref, onMounted, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import api from '@/api.js'
import ScoreBreakdown from '@/components/ScoreBreakdown.vue'
import { Pie, Line, Bar } from 'vue-chartjs'
import { Chart as ChartJS, ArcElement, LineElement, BarElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend, Filler } from 'chart.js'

ChartJS.register(ArcElement, LineElement, BarElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend, Filler)

const route = useRoute()
const props = defineProps({ id: String })
const data = ref(null)
const loading = ref(true)
const signalDefs = ref([])

// Account Performance metric selector
const PERF_METRICS = [
  { key: 'online_sales_last_month', label: 'Online Sales Last Month ($)', format: 'currency' },
  { key: 'online_sales_last_month_count', label: 'Online Sales Last Month (#)', format: 'number' },
  { key: 'online_sales_last_week', label: 'Online Sales Last Week ($)', format: 'currency' },
  { key: 'online_sales_mom_pct_change', label: 'Online Sales MOM % Change', format: 'percent' },
  { key: 'online_sales_ytd', label: 'Online Sales YTD ($)', format: 'currency' },
  { key: 'online_sales_ytd_count', label: 'Online Sales YTD (#)', format: 'number' },
  { key: 'online_sales_last_year', label: 'Online Sales Last Year ($)', format: 'currency' },
  { key: 'sessions_last_month', label: 'Sessions Last Month', format: 'number' },
  { key: 'revenue_per_session', label: 'Revenue Per Session', format: 'currency' },
  { key: 'avg_order_value', label: 'Average Order Value', format: 'currency' },
  { key: 'conversion_rate', label: 'Conversion Rate', format: 'percent' },
  { key: 'abandoned_cart_rate', label: 'Abandoned Cart Rate', format: 'percent' }
]
const selectedPerfMetric = ref('online_sales_last_month')

onMounted(async () => {
  const [detailRes, sigRes] = await Promise.all([
    api.get(`/merchants/${route.params.id || props.id}`),
    api.get('/scoring/signals')
  ])
  data.value = detailRes.data
  signalDefs.value = sigRes.data.signals || sigRes.data
  loading.value = false
})

const fulfillmentChartData = computed(() => {
  if (!data.value?.fulfillmentMix?.length) return null
  return {
    labels: data.value.fulfillmentMix.map(f => f.sub_group),
    datasets: [{
      data: data.value.fulfillmentMix.map(f => f.count),
      backgroundColor: ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#6b7280']
    }]
  }
})

const salesTrendData = computed(() => {
  if (!data.value?.salesTrend?.length) return null
  return {
    labels: data.value.salesTrend.map(s => s.month),
    datasets: [{
      label: 'Revenue',
      data: data.value.salesTrend.map(s => s.revenue),
      borderColor: '#3b82f6',
      backgroundColor: 'rgba(59,130,246,0.1)',
      fill: true,
      tension: 0.3
    }]
  }
})

const paymentChartData = computed(() => {
  if (!data.value?.paymentMethods?.length) return null
  return {
    labels: data.value.paymentMethods.map(p => p.method),
    datasets: [{
      label: 'Transaction Count',
      data: data.value.paymentMethods.map(p => p.count),
      backgroundColor: 'rgba(59,130,246,0.6)',
      borderColor: '#3b82f6',
      borderWidth: 1
    }]
  }
})

// Account Performance chart — reactive to dropdown selection
const perfChartKey = ref(0)
const perfChartData = computed(() => {
  const rows = data.value?.accountPerformance
  if (!rows?.length) return null
  const metric = selectedPerfMetric.value
  const metaDef = PERF_METRICS.find(m => m.key === metric)

  // Filter rows that have a value for this metric
  const filtered = rows.filter(r => r[metric] !== null && r[metric] !== undefined)
  if (!filtered.length) return null

  return {
    labels: filtered.map(r => r.month),
    datasets: [{
      label: metaDef?.label || metric,
      data: filtered.map(r => r[metric]),
      borderColor: '#8b5cf6',
      backgroundColor: 'rgba(139,92,246,0.1)',
      fill: true,
      tension: 0.3,
      pointRadius: 3
    }]
  }
})

const perfChartOptions = computed(() => {
  const metric = selectedPerfMetric.value
  const metaDef = PERF_METRICS.find(m => m.key === metric)
  const fmt = metaDef?.format || 'number'

  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      y: {
        beginAtZero: fmt !== 'percent',
        ticks: {
          callback: (val) => {
            if (fmt === 'currency') return '$' + val.toLocaleString()
            if (fmt === 'percent') return val + '%'
            return val.toLocaleString()
          }
        }
      }
    }
  }
})

// Force chart re-render when metric changes
watch(selectedPerfMetric, () => { perfChartKey.value++ })

function formatCurrency(val) {
  if (!val) return '$0'
  return '$' + Math.round(val).toLocaleString()
}

function formatDate(val) {
  if (!val) return null
  const d = new Date(val)
  if (isNaN(d)) return val
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function boolLabel(val) {
  return val ? 'Yes' : 'No'
}

function semicolonToComma(val) {
  if (!val) return null
  return String(val).replace(/;/g, ', ')
}
</script>

<template>
  <div class="view">
    <router-link to="/merchants" class="back-link">Back to Merchants</router-link>

    <div v-if="loading" class="loading">Loading merchant details...</div>

    <template v-else-if="data">
      <div class="merchant-header">
        <div class="header-info">
          <h2>{{ data.profile?.name || `Merchant ${route.params.id}` }}</h2>
          <div class="header-meta">
            <span v-if="data.profile?.domain">{{ data.profile.domain }}</span>
            <span v-if="data.profile?.billing_package" class="pkg-badge">{{ data.profile.billing_package }}</span>
            <span v-if="data.score" class="persona-tag" :class="'persona-' + data.score.persona.toLowerCase()">
              {{ data.score.persona }}
            </span>
          </div>
        </div>
        <div v-if="data.score" class="score-display">
          <div class="score-circle" :class="'persona-' + data.score.persona.toLowerCase()">
            {{ data.score.score }}
          </div>
          <div v-if="data.score.mismatch" class="mismatch-indicator" :class="data.score.mismatch">
            {{ data.score.mismatch === 'undermonetized' ? 'Upgrade opportunity' : 'Cancellation risk' }}
          </div>
        </div>
      </div>

      <div class="detail-grid">
        <div class="card profile-card" v-if="data.profile">
          <h3>Account Summary</h3>
          <div class="profile-grid two-col">
            <div class="profile-field" v-if="data.profile.workstand_account_type">
              <label>Account Type</label>
              <span>{{ data.profile.workstand_account_type }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.client_since">
              <label>Client Since</label>
              <span>{{ formatDate(data.profile.client_since) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.city || data.profile.state">
              <label>Location</label>
              <span>{{ [data.profile.city, data.profile.state].filter(Boolean).join(', ') }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.company_owner">
              <label>Owner</label>
              <span>{{ data.profile.company_owner }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.dealer_subcategory">
              <label>Dealer Subcategory</label>
              <span>{{ data.profile.dealer_subcategory }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.store_count">
              <label>Store Count</label>
              <span>{{ data.profile.store_count }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.ideal_customer_profile_tier">
              <label>ICP Tier</label>
              <span>{{ data.profile.ideal_customer_profile_tier }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.cs_tickets_last_12mo">
              <label>CS Tickets (12mo)</label>
              <span>{{ data.profile.cs_tickets_last_12mo }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.online_sales_last_12mo">
              <label>Online Sales (12mo)</label>
              <span>{{ formatCurrency(data.profile.online_sales_last_12mo) }}</span>
            </div>
            <div class="profile-field">
              <label>Services</label>
              <span>
                {{ [
                  data.profile.marketing_agency_client ? 'Marketing Agency' : null,
                  data.profile.workstand_iq_client ? 'Workstand IQ' : null,
                  data.profile.digital_ads_client ? 'Digital Ads' : null,
                  data.profile.using_retail_pos ? 'Retail POS' : null
                ].filter(Boolean).join(', ') || 'None' }}
              </span>
            </div>
          </div>
        </div>

        <div class="card" v-if="data.profile && (data.profile.agency_rep || data.profile.digital_ads_manager || data.profile.marketing_agency_program || data.profile.digital_ads_services)">
          <h3>Agency & Paid Search</h3>
          <div class="profile-grid two-col">
            <div class="profile-field" v-if="data.profile.agency_rep">
              <label>Agency Rep</label>
              <span>{{ data.profile.agency_rep }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.marketing_agency_program">
              <label>Agency Program</label>
              <span>{{ data.profile.marketing_agency_program }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.marketing_agency_client_since">
              <label>Agency Client Since</label>
              <span>{{ formatDate(data.profile.marketing_agency_client_since) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.digital_ads_manager">
              <label>Digital Ads Manager</label>
              <span>{{ data.profile.digital_ads_manager }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.digital_ads_services">
              <label>Digital Ads Services</label>
              <span>{{ semicolonToComma(data.profile.digital_ads_services) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.digital_ads_client_since">
              <label>DA Client Since</label>
              <span>{{ formatDate(data.profile.digital_ads_client_since) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.web_performance_report_link">
              <label>Performance Report</label>
              <a :href="data.profile.web_performance_report_link" target="_blank" class="field-link">View Report</a>
            </div>
          </div>
        </div>

        <div class="card" v-if="data.profile">
          <h3>Integrations & Options</h3>
          <div class="profile-grid two-col">
            <div class="profile-field" v-if="data.profile.payment_gateways">
              <label>Payment Gateways</label>
              <span>{{ semicolonToComma(data.profile.payment_gateways) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.fulfillment_methods">
              <label>Fulfillment Methods</label>
              <span>{{ semicolonToComma(data.profile.fulfillment_methods) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.pos_system">
              <label>POS System</label>
              <span>{{ data.profile.pos_system }}</span>
            </div>
            <div class="profile-field">
              <label>POS Current</label>
              <span>{{ boolLabel(data.profile.pos_current) }}</span>
            </div>
            <div class="profile-field">
              <label>Shopping Cart Active</label>
              <span>{{ boolLabel(data.profile.shopping_cart_active) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.supplier_sync_suppliers">
              <label>Supplier Sync</label>
              <span>{{ semicolonToComma(data.profile.supplier_sync_suppliers) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.supplier_fulfillment">
              <label>Supplier Fulfillment</label>
              <span>{{ semicolonToComma(data.profile.supplier_fulfillment) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.last_admin_login">
              <label>Last Admin Login</label>
              <span>{{ formatDate(data.profile.last_admin_login) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.last_homepage_update">
              <label>Last Homepage Update</label>
              <span>{{ formatDate(data.profile.last_homepage_update) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.last_ada_review_completed">
              <label>Last ADA Review</label>
              <span>{{ formatDate(data.profile.last_ada_review_completed) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.custom_website">
              <label>Custom Website</label>
              <span>{{ data.profile.custom_website }}</span>
            </div>
            <div class="profile-field">
              <label>Conversations</label>
              <span>{{ boolLabel(data.profile.conversations_enabled) }}</span>
            </div>
          </div>
        </div>

        <div class="card" v-if="data.profile && (data.profile.billing_start_date || data.profile.last_invoice_total || data.profile.stripe_customer_id)">
          <h3>Billing Info</h3>
          <div class="profile-grid two-col">
            <div class="profile-field" v-if="data.profile.billing_start_date">
              <label>Billing Start</label>
              <span>{{ formatDate(data.profile.billing_start_date) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.next_invoice_date">
              <label>Next Invoice</label>
              <span>{{ formatDate(data.profile.next_invoice_date) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.last_invoice_total">
              <label>Last Invoice Total</label>
              <span>{{ formatCurrency(data.profile.last_invoice_total) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.subscription_billing_after_coupon">
              <label>Subscription (after coupon)</label>
              <span>{{ formatCurrency(data.profile.subscription_billing_after_coupon) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.has_coupon">
              <label>Has Coupon</label>
              <span>{{ boolLabel(data.profile.has_coupon) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.coupon_category">
              <label>Coupon Category</label>
              <span>{{ data.profile.coupon_category }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.coupon_amount">
              <label>Coupon Amount</label>
              <span>{{ formatCurrency(data.profile.coupon_amount) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.coupon_duration_months">
              <label>Coupon Duration</label>
              <span>{{ data.profile.coupon_duration_months }} months</span>
            </div>
            <div class="profile-field" v-if="data.profile.coupon_expiration_month">
              <label>Coupon Expiration</label>
              <span>{{ formatDate(data.profile.coupon_expiration_month) }}</span>
            </div>
            <div class="profile-field" v-if="data.profile.stripe_customer_id">
              <label>Stripe Customer</label>
              <a v-if="data.profile.stripe_customer_url" :href="data.profile.stripe_customer_url" target="_blank" class="field-link">{{ data.profile.stripe_customer_id }}</a>
              <span v-else>{{ data.profile.stripe_customer_id }}</span>
            </div>
          </div>
        </div>

        <div class="card" v-if="data.score?.signals">
          <h3>Score Breakdown</h3>
          <ScoreBreakdown :signals="data.score.signals" :signalDefinitions="signalDefs" />
        </div>

        <div class="card" v-if="fulfillmentChartData">
          <h3>Fulfillment Mix</h3>
          <div class="chart-wrapper small">
            <Pie :data="fulfillmentChartData" :options="{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } } }" />
          </div>
        </div>

        <div class="card" v-if="salesTrendData">
          <h3>Sales Trend</h3>
          <div class="chart-wrapper">
            <Line :data="salesTrendData" :options="{ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }" />
          </div>
        </div>

        <div class="card perf-card" v-if="perfChartData">
          <div class="perf-header">
            <h3>Account Performance</h3>
            <select v-model="selectedPerfMetric" class="perf-select">
              <option v-for="m in PERF_METRICS" :key="m.key" :value="m.key">{{ m.label }}</option>
            </select>
          </div>
          <div class="chart-wrapper">
            <Line :key="perfChartKey" :data="perfChartData" :options="perfChartOptions" />
          </div>
        </div>

        <div class="card" v-if="paymentChartData">
          <h3>Payment Methods</h3>
          <div class="chart-wrapper">
            <Bar :data="paymentChartData" :options="{ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }" />
          </div>
        </div>

        <div class="card feedback-card" v-if="data.feedback?.length">
          <h3>Feedback ({{ data.feedback.length }} tickets)</h3>
          <div v-for="fb in data.feedback" :key="fb.jira_key" class="feedback-item">
            <div class="fb-header">
              <span class="fb-key">{{ fb.jira_key }}</span>
              <span class="fb-status" :class="fb.status?.toLowerCase().replace(/\s+/g, '-')">{{ fb.status }}</span>
            </div>
            <div class="fb-title">{{ fb.summary || fb.title }}</div>
            <div v-if="fb.feedback_categories" class="fb-category">{{ fb.feedback_categories }}</div>
          </div>
        </div>
      </div>
    </template>

    <div v-else class="empty-state">Merchant not found.</div>
  </div>
</template>

<style scoped>
.back-link {
  color: var(--color-primary);
  text-decoration: none;
  font-size: 13px;
  display: inline-block;
  margin-bottom: 12px;
}

.loading, .empty-state { text-align: center; padding: 60px; color: var(--color-text-secondary); }

.merchant-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--color-border);
}

.header-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  font-size: 13px;
  color: var(--color-text-secondary);
}

.pkg-badge {
  background: #f1f5f9;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
}

.persona-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 12px;
  font-weight: 500;
}

.persona-tag.persona-sam { background: #fef3c7; color: #92400e; }
.persona-tag.persona-charlie { background: #dbeafe; color: #1e40af; }
.persona-tag.persona-transitional { background: #ede9fe; color: #5b21b6; }

.score-display { text-align: center; }

.score-circle {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  font-weight: 700;
  color: #fff;
}

.score-circle.persona-sam { background: var(--color-sam); }
.score-circle.persona-charlie { background: var(--color-charlie); }
.score-circle.persona-transitional { background: var(--color-transitional); }

.mismatch-indicator {
  margin-top: 6px;
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 4px;
  font-weight: 500;
}

.mismatch-indicator.undermonetized { background: #dcfce7; color: #166534; }
.mismatch-indicator.overpaying { background: #fef2f2; color: #991b1b; }

.detail-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
  gap: 16px;
}

.card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 16px;
}

.card h3 { font-size: 14px; margin-bottom: 12px; }

.profile-grid { display: grid; gap: 10px; }
.profile-grid.two-col { grid-template-columns: 1fr 1fr; }

.profile-field label {
  display: block;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
}

.profile-field span { font-size: 13px; }
.field-link { font-size: 13px; color: var(--color-primary); text-decoration: none; }
.field-link:hover { text-decoration: underline; }

.chart-wrapper { height: 220px; position: relative; }
.chart-wrapper.small { height: 200px; max-width: 300px; }

.perf-card { grid-column: 1 / -1; }

.perf-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.perf-header h3 { margin-bottom: 0; }

.perf-select {
  font-size: 12px;
  padding: 4px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  cursor: pointer;
}

.feedback-card { grid-column: 1 / -1; }

.feedback-item {
  padding: 10px 0;
  border-bottom: 1px solid var(--color-border);
}

.feedback-item:last-child { border-bottom: none; }

.fb-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
.fb-key { font-weight: 600; font-size: 12px; color: var(--color-primary); }

.fb-status {
  font-size: 10px;
  padding: 2px 8px;
  border-radius: 4px;
  text-transform: uppercase;
  font-weight: 500;
  background: #f1f5f9;
  color: var(--color-text-secondary);
}

.fb-status.new { background: #dbeafe; color: #1e40af; }
.fb-status.in-progress { background: #fef3c7; color: #92400e; }

.fb-title { font-size: 13px; }

.fb-category {
  font-size: 11px;
  color: var(--color-text-secondary);
  margin-top: 4px;
}
</style>
