<script setup>
import { ref, onMounted } from 'vue'
import axios from 'axios'
import FileUploader from '@/components/FileUploader.vue'

const importResults = ref([])

// Jira sync state
const jiraConfigured = ref(false)
const jiraSyncing = ref(false)
const jiraSyncResult = ref(null)
const jiraLastSync = ref(null)
const showCsvFallback = ref(false)

// HubSpot sync state (merchants)
const hubspotConfigured = ref(false)
const hubspotSyncing = ref(false)
const hubspotSyncResult = ref(null)
const hubspotLastSync = ref(null)
const showMerchantCsvFallback = ref(false)

// HubSpot sync state (account performance)
const perfSyncing = ref(false)
const perfSyncResult = ref(null)
const perfLastSync = ref(null)
const showPerfCsvFallback = ref(false)

async function checkIntegrationConfig() {
  try {
    const { data } = await axios.get('/api/settings')
    jiraConfigured.value = !!(data.jira_email && data.jira_api_token)
    jiraLastSync.value = data.jira_last_sync || null
    hubspotConfigured.value = !!data.hubspot_access_token
    hubspotLastSync.value = data.hubspot_last_sync || null
    perfLastSync.value = data.hubspot_perf_last_sync || null
  } catch (e) {
    jiraConfigured.value = false
    hubspotConfigured.value = false
  }
}

async function syncFromJira() {
  jiraSyncing.value = true
  jiraSyncResult.value = null
  try {
    const { data } = await axios.post('/api/import/feedback-sync')
    jiraSyncResult.value = data
    jiraLastSync.value = new Date().toISOString()
    importResults.value.unshift({
      source: 'Jira Sync',
      imported: data.imported,
      matched: data.matched,
      unmatched: data.unmatched,
      timestamp: new Date().toLocaleString()
    })
  } catch (e) {
    jiraSyncResult.value = { success: false, error: e.response?.data?.error || e.message }
  } finally {
    jiraSyncing.value = false
  }
}

async function syncFromHubSpot() {
  hubspotSyncing.value = true
  hubspotSyncResult.value = null
  try {
    const { data } = await axios.post('/api/import/merchants-sync')
    hubspotSyncResult.value = data
    hubspotLastSync.value = new Date().toISOString()
    importResults.value.unshift({
      source: 'HubSpot Sync',
      imported: data.imported,
      skipped: data.skipped,
      timestamp: new Date().toLocaleString()
    })
  } catch (e) {
    hubspotSyncResult.value = { success: false, error: e.response?.data?.error || e.message }
  } finally {
    hubspotSyncing.value = false
  }
}

async function syncPerfFromHubSpot() {
  perfSyncing.value = true
  perfSyncResult.value = null
  try {
    const { data } = await axios.post('/api/import/account-performance-sync')
    perfSyncResult.value = data
    perfLastSync.value = new Date().toISOString()
    importResults.value.unshift({
      source: 'HubSpot Acct Perf Sync',
      imported: data.imported,
      skipped: data.skipped,
      months: data.months,
      timestamp: new Date().toLocaleString()
    })
  } catch (e) {
    perfSyncResult.value = { success: false, error: e.response?.data?.error || e.message }
  } finally {
    perfSyncing.value = false
  }
}

function handleUploaded(source, data) {
  importResults.value.unshift({ source, ...data, timestamp: new Date().toLocaleString() })
}

onMounted(checkIntegrationConfig)
</script>

<template>
  <div class="view">
    <h2>Data Import</h2>
    <p class="view-desc">Upload data files to populate the system. Import merchants first, then sales and feedback data.</p>

    <div class="import-grid">
      <div class="import-card">
        <h3>Merchant Profiles</h3>
        <p class="card-desc">Sync company data from HubSpot CRM</p>

        <template v-if="hubspotConfigured">
          <button class="btn btn-sync" @click="syncFromHubSpot" :disabled="hubspotSyncing">
            {{ hubspotSyncing ? 'Syncing...' : 'Sync from HubSpot' }}
          </button>
          <div v-if="hubspotSyncing" class="spinner-wrap">
            <span class="spinner"></span> Fetching companies from HubSpot...
          </div>

          <div v-if="hubspotSyncResult && hubspotSyncResult.success !== false" class="sync-result success">
            Imported {{ hubspotSyncResult.imported }} merchants
            ({{ hubspotSyncResult.updated }} updated, {{ hubspotSyncResult.skipped }} skipped)
          </div>
          <div v-if="hubspotSyncResult && hubspotSyncResult.success === false" class="sync-result error">
            Sync failed: {{ hubspotSyncResult.error }}
          </div>

          <p v-if="hubspotLastSync" class="last-sync">Last synced: {{ new Date(hubspotLastSync).toLocaleString() }}</p>
        </template>

        <div v-else class="jira-not-configured">
          <p>HubSpot access token not configured.</p>
          <router-link to="/settings" class="settings-link">Go to Settings</router-link>
        </div>

        <div class="csv-fallback">
          <button class="btn-link" @click="showMerchantCsvFallback = !showMerchantCsvFallback">
            {{ showMerchantCsvFallback ? 'Hide CSV import' : 'Import from CSV instead' }}
          </button>
          <div v-if="showMerchantCsvFallback" class="csv-uploader">
            <FileUploader
              accept=".csv"
              endpoint="/import/merchants"
              label="Import Merchants CSV"
              @uploaded="(d) => handleUploaded('Merchants (CSV)', d)"
            />
          </div>
        </div>
      </div>

      <div class="import-card">
        <h3>Sales Activity</h3>
        <p class="card-desc">Monthly transaction data (CSV with month column). Replaces all existing sales data.</p>
        <FileUploader
          accept=".csv"
          endpoint="/import/sales"
          label="Import Sales"
          @uploaded="(d) => handleUploaded('Sales', d)"
        />
      </div>

      <div class="import-card">
        <h3>Product Feedback</h3>
        <p class="card-desc">Sync feature requests from Jira (FREP project)</p>

        <template v-if="jiraConfigured">
          <button class="btn btn-sync" @click="syncFromJira" :disabled="jiraSyncing">
            {{ jiraSyncing ? 'Syncing...' : 'Sync from Jira' }}
          </button>
          <div v-if="jiraSyncing" class="spinner-wrap">
            <span class="spinner"></span> Fetching issues from Jira...
          </div>

          <div v-if="jiraSyncResult && jiraSyncResult.success !== false" class="sync-result success">
            Imported {{ jiraSyncResult.imported }} issues
            ({{ jiraSyncResult.matched }} matched, {{ jiraSyncResult.unmatched }} unmatched)
            — {{ jiraSyncResult.total_in_jira }} total in Jira
          </div>
          <div v-if="jiraSyncResult && jiraSyncResult.success === false" class="sync-result error">
            Sync failed: {{ jiraSyncResult.error }}
          </div>

          <p v-if="jiraLastSync" class="last-sync">Last synced: {{ new Date(jiraLastSync).toLocaleString() }}</p>
        </template>

        <div v-else class="jira-not-configured">
          <p>Jira credentials not configured.</p>
          <router-link to="/settings" class="settings-link">Go to Settings</router-link>
        </div>

        <div class="csv-fallback">
          <button class="btn-link" @click="showCsvFallback = !showCsvFallback">
            {{ showCsvFallback ? 'Hide CSV import' : 'Import from CSV instead' }}
          </button>
          <div v-if="showCsvFallback" class="csv-uploader">
            <FileUploader
              accept=".csv"
              endpoint="/import/feedback"
              label="Import Feedback CSV"
              @uploaded="(d) => handleUploaded('Feedback (CSV)', d)"
            />
          </div>
        </div>
      </div>

      <div class="import-card">
        <h3>Account Performance</h3>
        <p class="card-desc">Sync account metrics from HubSpot (with history)</p>

        <template v-if="hubspotConfigured">
          <button class="btn btn-sync" @click="syncPerfFromHubSpot" :disabled="perfSyncing">
            {{ perfSyncing ? 'Syncing...' : 'Sync from HubSpot' }}
          </button>
          <div v-if="perfSyncing" class="spinner-wrap">
            <span class="spinner"></span> Fetching account performance from HubSpot...
          </div>

          <div v-if="perfSyncResult && perfSyncResult.success !== false" class="sync-result success">
            Imported {{ perfSyncResult.imported }} current snapshots
            + {{ perfSyncResult.historicalRows }} historical rows
            ({{ perfSyncResult.skipped }} skipped)
            <span v-if="perfSyncResult.months?.length"> | Months: {{ perfSyncResult.months.join(', ') }}</span>
          </div>
          <div v-if="perfSyncResult && perfSyncResult.success === false" class="sync-result error">
            Sync failed: {{ perfSyncResult.error }}
          </div>

          <p v-if="perfLastSync" class="last-sync">Last synced: {{ new Date(perfLastSync).toLocaleString() }}</p>
        </template>

        <div v-else class="jira-not-configured">
          <p>HubSpot access token not configured.</p>
          <router-link to="/settings" class="settings-link">Go to Settings</router-link>
        </div>

        <div class="csv-fallback">
          <button class="btn-link" @click="showPerfCsvFallback = !showPerfCsvFallback">
            {{ showPerfCsvFallback ? 'Hide CSV import' : 'Import from CSV instead' }}
          </button>
          <div v-if="showPerfCsvFallback" class="csv-uploader">
            <FileUploader
              accept=".csv"
              endpoint="/import/account-performance"
              label="Import Performance CSV"
              @uploaded="(d) => handleUploaded('Account Performance (CSV)', d)"
            />
            <p class="card-hint">Columns: MID, Month, Online Sales Last Month $, Online Sales Last Month #, Online Sales YTD $, Sessions Last Month, Avg Order Value, Conversion Rate, etc.</p>
          </div>
        </div>
      </div>

      <div class="import-card">
        <h3>SaaS Metrics</h3>
        <p class="card-desc">The One Report (XLSX)</p>
        <FileUploader
          accept=".xlsx,.xls"
          endpoint="/import/saas-metrics"
          label="Import Metrics"
          @uploaded="(d) => handleUploaded('SaaS Metrics', d)"
        />
      </div>

      <div class="import-card">
        <h3>Cancellation Report</h3>
        <p class="card-desc">Cancellation data CSV. Replaces all existing cancellation data on import.</p>
        <FileUploader
          accept=".csv"
          endpoint="/import/cancellations"
          label="Import Cancellations"
          @uploaded="(d) => handleUploaded('Cancellations', d)"
        />
      </div>
    </div>

    <div v-if="importResults.length > 0" class="import-history">
      <h3>Import History (this session)</h3>
      <table class="data-table">
        <thead>
          <tr>
            <th>Time</th>
            <th>Source</th>
            <th>Imported</th>
            <th>Skipped</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, i) in importResults" :key="i">
            <td>{{ r.timestamp }}</td>
            <td>{{ r.source }}</td>
            <td>{{ r.imported || r.months?.length || 0 }}</td>
            <td>{{ r.skipped || 0 }}</td>
            <td class="details-cell">
              <span v-if="r.matched !== undefined">Matched: {{ r.matched }}</span>
              <span v-if="r.months"> | Months: {{ r.months.join(', ') }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.view-desc {
  color: var(--color-text-secondary);
  margin-bottom: 24px;
  font-size: 14px;
}

.import-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
  gap: 20px;
  margin-bottom: 32px;
}

.import-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
  box-shadow: var(--shadow);
}

.import-card h3 { font-size: 16px; margin-bottom: 4px; }

.card-desc {
  font-size: 13px;
  color: var(--color-text-secondary);
  margin-bottom: 12px;
}

.card-hint {
  font-size: 11px;
  color: var(--color-text-secondary);
  margin-top: 10px;
  line-height: 1.5;
}

.import-history {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 20px;
}

.import-history h3 { font-size: 16px; margin-bottom: 12px; }

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.data-table th, .data-table td {
  padding: 8px 12px;
  text-align: left;
  border-bottom: 1px solid var(--color-border);
}

.data-table th {
  font-weight: 600;
  color: var(--color-text-secondary);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.details-cell { font-size: 12px; color: var(--color-text-secondary); }

.btn-sync {
  padding: 8px 18px;
  border-radius: var(--radius);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  border: none;
  background: var(--color-primary);
  color: #fff;
  margin-bottom: 10px;
}

.btn-sync:hover:not(:disabled) { opacity: 0.9; }
.btn-sync:disabled { opacity: 0.6; cursor: not-allowed; }

.spinner-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--color-text-secondary);
  margin-bottom: 10px;
}

.spinner {
  display: inline-block;
  width: 16px;
  height: 16px;
  border: 2px solid var(--color-border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }

.sync-result {
  font-size: 13px;
  padding: 8px 12px;
  border-radius: var(--radius);
  margin-bottom: 8px;
}

.sync-result.success { background: #d1fae5; color: #065f46; }
.sync-result.error { background: #fee2e2; color: #991b1b; }

.last-sync {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-bottom: 10px;
}

.jira-not-configured {
  font-size: 13px;
  margin-bottom: 10px;
}

.settings-link {
  color: var(--color-primary);
  font-weight: 500;
}

.csv-fallback {
  border-top: 1px solid var(--color-border);
  padding-top: 10px;
  margin-top: 10px;
}

.btn-link {
  background: none;
  border: none;
  color: var(--color-text-secondary);
  font-size: 12px;
  cursor: pointer;
  text-decoration: underline;
  padding: 0;
}

.btn-link:hover { color: var(--color-text); }

.csv-uploader { margin-top: 10px; }
</style>
