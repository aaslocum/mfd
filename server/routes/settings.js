const express = require('express');
const router = express.Router();
const { getDb, saveDb } = require('../db');

// GET /api/settings — return all settings (mask token)
router.get('/', (req, res) => {
  const db = getDb();
  const rows = db.exec('SELECT key, value FROM settings');
  const settings = {};
  if (rows.length > 0) {
    for (const row of rows[0].values) {
      const [key, value] = row;
      if (key === 'jira_api_token' || key === 'hubspot_access_token') {
        settings[key] = value ? true : false;
      } else {
        settings[key] = value;
      }
    }
  }
  res.json(settings);
});

// PUT /api/settings — upsert settings
router.put('/', (req, res) => {
  const db = getDb();
  const allowed = ['jira_email', 'jira_api_token', 'jira_site', 'jira_project', 'hubspot_access_token'];
  const body = req.body;
  let updated = 0;

  for (const key of allowed) {
    if (body[key] !== undefined) {
      db.run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, body[key]]
      );
      updated++;
    }
  }

  saveDb();
  res.json({ success: true, updated });
});

// POST /api/settings/test-connection — test Jira credentials
router.post('/test-connection', async (req, res, next) => {
  try {
    const db = getDb();
    const emailRow = db.exec("SELECT value FROM settings WHERE key = 'jira_email'");
    const tokenRow = db.exec("SELECT value FROM settings WHERE key = 'jira_api_token'");
    const siteRow = db.exec("SELECT value FROM settings WHERE key = 'jira_site'");

    const email = emailRow.length > 0 ? emailRow[0].values[0][0] : null;
    const token = tokenRow.length > 0 ? tokenRow[0].values[0][0] : null;
    const site = siteRow.length > 0 ? siteRow[0].values[0][0] : 'workstand.atlassian.net';

    if (!email || !token) {
      return res.status(400).json({ success: false, error: 'Jira email and API token are required. Save credentials first.' });
    }

    const auth = Buffer.from(`${email}:${token}`).toString('base64');
    const response = await fetch(`https://${site}/rest/api/3/myself`, {
      headers: { 'Authorization': `Basic ${auth}`, 'Accept': 'application/json' }
    });

    if (!response.ok) {
      const text = await response.text();
      return res.json({ success: false, error: `Jira returned ${response.status}: ${text}` });
    }

    const data = await response.json();
    res.json({ success: true, displayName: data.displayName, email: data.emailAddress });
  } catch (err) {
    next(err);
  }
});

// POST /api/settings/test-hubspot — test HubSpot credentials
router.post('/test-hubspot', async (req, res, next) => {
  try {
    const db = getDb();
    const tokenRow = db.exec("SELECT value FROM settings WHERE key = 'hubspot_access_token'");
    const token = tokenRow.length > 0 ? tokenRow[0].values[0][0] : null;

    if (!token) {
      return res.status(400).json({ success: false, error: 'HubSpot access token is required. Save it first.' });
    }

    const response = await fetch('https://api.hubapi.com/crm/v3/objects/companies?limit=1', {
      headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' }
    });

    if (!response.ok) {
      const text = await response.text();
      return res.json({ success: false, error: `HubSpot returned ${response.status}: ${text}` });
    }

    const data = await response.json();
    res.json({ success: true, total: data.total, message: `Connected. ${data.total} companies found.` });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
