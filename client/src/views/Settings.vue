<script setup>
import { ref, onMounted } from 'vue'
import axios from 'axios'

// --- Jira state ---
const jiraForm = ref({
  jira_email: '',
  jira_api_token: '',
  jira_site: 'workstand.atlassian.net',
  jira_project: 'FREP'
})
const jiraTokenConfigured = ref(false)
const showJiraToken = ref(false)
const jiraSaving = ref(false)
const jiraTesting = ref(false)
const jiraSaveMsg = ref('')
const jiraTestResult = ref(null)

// --- HubSpot state ---
const hubspotForm = ref({
  hubspot_access_token: ''
})
const hubspotTokenConfigured = ref(false)
const showHubspotToken = ref(false)
const hubspotSaving = ref(false)
const hubspotTesting = ref(false)
const hubspotSaveMsg = ref('')
const hubspotTestResult = ref(null)

async function loadSettings() {
  try {
    const { data } = await axios.get('/api/settings')
    // Jira
    jiraForm.value.jira_email = data.jira_email || ''
    jiraForm.value.jira_site = data.jira_site || 'workstand.atlassian.net'
    jiraForm.value.jira_project = data.jira_project || 'FREP'
    jiraTokenConfigured.value = !!data.jira_api_token
    jiraForm.value.jira_api_token = ''
    // HubSpot
    hubspotTokenConfigured.value = !!data.hubspot_access_token
    hubspotForm.value.hubspot_access_token = ''
  } catch (e) {
    console.error('Failed to load settings', e)
  }
}

// --- Jira actions ---
async function saveJira() {
  jiraSaving.value = true
  jiraSaveMsg.value = ''
  try {
    const payload = {
      jira_email: jiraForm.value.jira_email,
      jira_site: jiraForm.value.jira_site,
      jira_project: jiraForm.value.jira_project
    }
    if (jiraForm.value.jira_api_token) {
      payload.jira_api_token = jiraForm.value.jira_api_token
    }
    await axios.put('/api/settings', payload)
    jiraSaveMsg.value = 'Settings saved.'
    if (jiraForm.value.jira_api_token) {
      jiraTokenConfigured.value = true
      jiraForm.value.jira_api_token = ''
    }
  } catch (e) {
    jiraSaveMsg.value = 'Failed to save: ' + (e.response?.data?.error || e.message)
  } finally {
    jiraSaving.value = false
  }
}

async function testJira() {
  jiraTesting.value = true
  jiraTestResult.value = null
  try {
    const { data } = await axios.post('/api/settings/test-connection')
    jiraTestResult.value = data
  } catch (e) {
    jiraTestResult.value = { success: false, error: e.response?.data?.error || e.message }
  } finally {
    jiraTesting.value = false
  }
}

// --- HubSpot actions ---
async function saveHubspot() {
  hubspotSaving.value = true
  hubspotSaveMsg.value = ''
  try {
    const payload = {}
    if (hubspotForm.value.hubspot_access_token) {
      payload.hubspot_access_token = hubspotForm.value.hubspot_access_token
    }
    await axios.put('/api/settings', payload)
    hubspotSaveMsg.value = 'Settings saved.'
    if (hubspotForm.value.hubspot_access_token) {
      hubspotTokenConfigured.value = true
      hubspotForm.value.hubspot_access_token = ''
    }
  } catch (e) {
    hubspotSaveMsg.value = 'Failed to save: ' + (e.response?.data?.error || e.message)
  } finally {
    hubspotSaving.value = false
  }
}

async function testHubspot() {
  hubspotTesting.value = true
  hubspotTestResult.value = null
  try {
    const { data } = await axios.post('/api/settings/test-hubspot')
    hubspotTestResult.value = data
  } catch (e) {
    hubspotTestResult.value = { success: false, error: e.response?.data?.error || e.message }
  } finally {
    hubspotTesting.value = false
  }
}

onMounted(loadSettings)
</script>

<template>
  <div class="view">
    <h2>Settings</h2>
    <p class="view-desc">Configure integrations and system preferences.</p>

    <div class="settings-cards">
      <!-- Jira Integration -->
      <div class="settings-card">
        <h3>Jira Integration</h3>
        <p class="card-desc">Connect to Jira to sync product feedback directly from the FREP project.</p>

        <div class="status-badge" :class="jiraTokenConfigured ? 'configured' : 'not-configured'">
          {{ jiraTokenConfigured ? 'Credentials configured' : 'Not configured' }}
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label>Email</label>
            <input type="email" v-model="jiraForm.jira_email" placeholder="you@company.com" />
          </div>

          <div class="form-group">
            <label>API Token</label>
            <div class="token-input">
              <input
                :type="showJiraToken ? 'text' : 'password'"
                v-model="jiraForm.jira_api_token"
                :placeholder="jiraTokenConfigured ? '(saved — enter new value to change)' : 'Paste your Jira API token'"
              />
              <button class="toggle-btn" type="button" @click="showJiraToken = !showJiraToken">
                {{ showJiraToken ? 'Hide' : 'Show' }}
              </button>
            </div>
            <p class="help-text">
              Generate a token at
              <a href="https://id.atlassian.com/manage-profile/security/api-tokens" target="_blank" rel="noopener">
                id.atlassian.com/manage-profile/security/api-tokens
              </a>
            </p>
          </div>

          <div class="form-group">
            <label>Jira Site</label>
            <input type="text" v-model="jiraForm.jira_site" placeholder="yoursite.atlassian.net" />
          </div>

          <div class="form-group">
            <label>Project Key</label>
            <input type="text" v-model="jiraForm.jira_project" placeholder="FREP" />
          </div>
        </div>

        <div class="actions">
          <button class="btn btn-primary" @click="saveJira" :disabled="jiraSaving">
            {{ jiraSaving ? 'Saving...' : 'Save' }}
          </button>
          <button class="btn btn-secondary" @click="testJira" :disabled="jiraTesting">
            {{ jiraTesting ? 'Testing...' : 'Test Connection' }}
          </button>
        </div>

        <p v-if="jiraSaveMsg" class="save-msg">{{ jiraSaveMsg }}</p>

        <div v-if="jiraTestResult" class="test-result" :class="jiraTestResult.success ? 'success' : 'error'">
          <template v-if="jiraTestResult.success">
            Connected as <strong>{{ jiraTestResult.displayName }}</strong> ({{ jiraTestResult.email }})
          </template>
          <template v-else>
            Connection failed: {{ jiraTestResult.error }}
          </template>
        </div>
      </div>

      <!-- HubSpot Integration -->
      <div class="settings-card">
        <h3>HubSpot Integration</h3>
        <p class="card-desc">Connect to HubSpot to sync merchant company data directly from your CRM.</p>

        <div class="status-badge" :class="hubspotTokenConfigured ? 'configured' : 'not-configured'">
          {{ hubspotTokenConfigured ? 'Token configured' : 'Not configured' }}
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label>Access Token</label>
            <div class="token-input">
              <input
                :type="showHubspotToken ? 'text' : 'password'"
                v-model="hubspotForm.hubspot_access_token"
                :placeholder="hubspotTokenConfigured ? '(saved — enter new value to change)' : 'Paste your HubSpot private app access token'"
              />
              <button class="toggle-btn" type="button" @click="showHubspotToken = !showHubspotToken">
                {{ showHubspotToken ? 'Hide' : 'Show' }}
              </button>
            </div>
            <p class="help-text">
              Create a private app at
              <a href="https://app.hubspot.com/private-apps/" target="_blank" rel="noopener">
                HubSpot Private Apps
              </a>
              — requires <code>crm.objects.companies.read</code> scope
            </p>
          </div>
        </div>

        <div class="actions">
          <button class="btn btn-primary" @click="saveHubspot" :disabled="hubspotSaving">
            {{ hubspotSaving ? 'Saving...' : 'Save' }}
          </button>
          <button class="btn btn-secondary" @click="testHubspot" :disabled="hubspotTesting">
            {{ hubspotTesting ? 'Testing...' : 'Test Connection' }}
          </button>
        </div>

        <p v-if="hubspotSaveMsg" class="save-msg">{{ hubspotSaveMsg }}</p>

        <div v-if="hubspotTestResult" class="test-result" :class="hubspotTestResult.success ? 'success' : 'error'">
          <template v-if="hubspotTestResult.success">
            {{ hubspotTestResult.message }}
          </template>
          <template v-else>
            Connection failed: {{ hubspotTestResult.error }}
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.view-desc {
  color: var(--color-text-secondary);
  margin-bottom: 24px;
  font-size: 14px;
}

.settings-cards {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 640px;
}

.settings-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 24px;
  box-shadow: var(--shadow);
}

.settings-card h3 {
  font-size: 16px;
  margin-bottom: 4px;
}

.card-desc {
  font-size: 13px;
  color: var(--color-text-secondary);
  margin-bottom: 16px;
}

.status-badge {
  display: inline-block;
  font-size: 12px;
  font-weight: 500;
  padding: 3px 10px;
  border-radius: 12px;
  margin-bottom: 16px;
}

.status-badge.configured {
  background: #d1fae5;
  color: #065f46;
}

.status-badge.not-configured {
  background: #fef3c7;
  color: #92400e;
}

.form-grid {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-bottom: 16px;
}

.form-group label {
  display: block;
  font-size: 13px;
  font-weight: 500;
  margin-bottom: 4px;
}

.form-group input {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-size: 13px;
}

.form-group code {
  font-size: 11px;
  background: var(--color-bg);
  padding: 1px 4px;
  border-radius: 3px;
}

.token-input {
  display: flex;
  gap: 6px;
}

.token-input input {
  flex: 1;
}

.toggle-btn {
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-bg);
  font-size: 12px;
  cursor: pointer;
}

.toggle-btn:hover {
  background: var(--color-border);
}

.help-text {
  font-size: 12px;
  color: var(--color-text-secondary);
  margin-top: 4px;
}

.help-text a {
  color: var(--color-primary);
}

.actions {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}

.btn {
  padding: 8px 18px;
  border-radius: var(--radius);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid transparent;
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--color-primary);
  color: #fff;
}

.btn-primary:hover:not(:disabled) {
  opacity: 0.9;
}

.btn-secondary {
  background: var(--color-surface);
  color: var(--color-text);
  border-color: var(--color-border);
}

.btn-secondary:hover:not(:disabled) {
  background: var(--color-bg);
}

.save-msg {
  font-size: 13px;
  color: var(--color-success);
  margin-bottom: 8px;
}

.test-result {
  font-size: 13px;
  padding: 10px 14px;
  border-radius: var(--radius);
}

.test-result.success {
  background: #d1fae5;
  color: #065f46;
}

.test-result.error {
  background: #fee2e2;
  color: #991b1b;
}
</style>
