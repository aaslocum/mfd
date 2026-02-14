const fs = require('fs');
const { parse } = require('csv-parse/sync');
const { getDb, saveDb } = require('../../db');

// --- ADF to plain text ---
function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';

  let text = '';
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      text += adfToText(child);
    }
  }

  // Add line breaks after block-level nodes
  if (['paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'rule'].includes(node.type)) {
    text += '\n';
  }

  return text;
}

// --- Description extraction (shared by CSV and Jira sync) ---
function extractFromDescription(description) {
  if (!description) return {};

  const result = {};

  // Extract MID
  const midMatch = description.match(/MID\s*(\d+)/i);
  if (midMatch) result.merchant_id = parseInt(midMatch[1]);

  // Extract merchant name — text before first (
  const nameMatch = description.match(/^([^(]+)\s*\(/);
  if (nameMatch) result.merchant_name = nameMatch[1].trim();

  // Extract domain — text in first () before /
  const domainMatch = description.match(/\(([^)]+)\)/);
  if (domainMatch) {
    const insideParens = domainMatch[1];
    const domainPart = insideParens.split('/')[0].trim();
    if (domainPart.includes('.')) result.merchant_domain = domainPart;
  }

  // Extract summary — text after "Summary:" up to next line break
  const summaryMatch = description.match(/Summary:\s*([^\n]+)/i);
  if (summaryMatch) result.summary = summaryMatch[1].trim();

  // Extract details — text after "Details:" up to "Hubspot ticket" or end
  const detailsMatch = description.match(/Details:\s*([\s\S]*?)(?=Hubspot ticket|$)/i);
  if (detailsMatch) result.details = detailsMatch[1].trim();

  // Extract HubSpot URL
  const urlMatch = description.match(/(https?:\/\/app\.hubspot\.com\/[^\s\n"]+)/i);
  if (urlMatch) result.hubspot_url = urlMatch[1].trim();

  return result;
}

// --- Insight status detection ---
const INSIGHT_STATUSES_LOWER = ['insight', "didn't advance", 'product team discussion', 'roadmap candidate', 'done'];
function isInsightStatus(status) {
  if (!status) return false;
  return INSIGHT_STATUSES_LOWER.includes(status.toLowerCase());
}

// --- Parse Insight description into sections + linked FREP tickets ---
function parseInsightDescription(descText) {
  if (!descText) return { sections: [], linkedKeys: [] };

  const sections = [];
  const linkedKeys = [];
  const lines = descText.split('\n');

  let currentSection = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Detect section headers: numbered (e.g. "1. Title") or emoji-prefixed bold-like headers
    const sectionMatch = trimmed.match(/^(?:\d+\.\s+|[^\w\s]\s*)([A-Z][\w &',\-/:]+.*)$/);
    if (sectionMatch && trimmed.length < 120 && !trimmed.match(/^FREP-/)) {
      // Start new section
      currentSection = {
        title: trimmed.replace(/^\d+\.\s+/, '').trim(),
        description: '',
        tickets: []
      };
      sections.push(currentSection);
      continue;
    }

    // Extract FREP references from lines
    const frepMatches = trimmed.match(/FREP-\d+/g);
    if (frepMatches) {
      for (const key of frepMatches) {
        if (!linkedKeys.includes(key)) linkedKeys.push(key);
        // Extract summary text after the FREP references
        const afterRefs = trimmed.replace(/FREP-\d+[\s,]*/g, '').trim();
        if (currentSection && afterRefs) {
          currentSection.tickets.push({ key, summary: afterRefs });
        } else if (currentSection) {
          currentSection.tickets.push({ key, summary: '' });
        }
      }
    } else if (currentSection) {
      // Regular text line — append to section description
      if (currentSection.description) {
        currentSection.description += ' ' + trimmed;
      } else {
        currentSection.description = trimmed;
      }
    }
  }

  // Deduplicate tickets within sections
  for (const section of sections) {
    const seen = new Set();
    section.tickets = section.tickets.filter(t => {
      if (seen.has(t.key)) return false;
      seen.add(t.key);
      return true;
    });
  }

  return { sections, linkedKeys: [...new Set(linkedKeys)] };
}

// --- Extract Jira native issue links ("relates to" relationships) ---
function extractIssueLinks(issuelinks, projectPrefix) {
  if (!Array.isArray(issuelinks)) return [];
  const links = [];
  for (const link of issuelinks) {
    const typeName = link.type?.name?.toLowerCase();
    if (typeName !== 'relates') continue;
    const linkedIssue = link.outwardIssue || link.inwardIssue;
    if (!linkedIssue) continue;
    const linkedKey = linkedIssue.key;
    if (!linkedKey || !linkedKey.startsWith(projectPrefix + '-')) continue;
    links.push({
      key: linkedKey,
      summary: linkedIssue.fields?.summary || ''
    });
  }
  return links;
}

// --- Extract custom field value (handles string, object with .value, array of objects with .value) ---
function extractCustomFieldValue(value) {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return value;
  if (Array.isArray(value)) {
    return value.map(v => (v && v.value) ? v.value : String(v)).join(', ');
  }
  if (typeof value === 'object' && value.value) return value.value;
  return String(value);
}

// --- Jira API helpers ---
function getJiraAuth() {
  const db = getDb();
  const get = (key) => {
    const r = db.exec('SELECT value FROM settings WHERE key = ?', [key]);
    return r.length > 0 ? r[0].values[0][0] : null;
  };

  const email = get('jira_email');
  const token = get('jira_api_token');
  const site = get('jira_site') || 'workstand.atlassian.net';
  const project = get('jira_project') || 'FREP';
  const fieldMap = get('jira_field_map');

  if (!email || !token) throw new Error('Jira credentials not configured. Go to Settings to set them up.');

  return {
    email,
    token,
    site,
    project,
    fieldMap: fieldMap ? JSON.parse(fieldMap) : null,
    basic: Buffer.from(`${email}:${token}`).toString('base64')
  };
}

async function jiraFetch(auth, path) {
  const url = `https://${auth.site}${path}`;
  const response = await fetch(url, {
    headers: { 'Authorization': `Basic ${auth.basic}`, 'Accept': 'application/json' }
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Jira API error ${response.status}: ${text}`);
  }
  return response.json();
}

// --- Discover custom field IDs ---
const CUSTOM_FIELD_NAMES = [
  'Company Type',
  'Feedback channel',
  'Store Count',
  'Feedback Categories',
  'Account Type',
  'Billing Package',
  'Global tags'
];

async function discoverCustomFields(auth) {
  const fields = await jiraFetch(auth, '/rest/api/3/field');
  const mapping = {};

  for (const field of fields) {
    if (CUSTOM_FIELD_NAMES.includes(field.name)) {
      mapping[field.name] = field.id;
    }
  }

  // Store in settings
  const db = getDb();
  db.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ['jira_field_map', JSON.stringify(mapping)]
  );
  saveDb();

  return mapping;
}

// --- Main sync function ---
async function syncFromJira() {
  const auth = getJiraAuth();

  // Discover custom fields if not cached
  let fieldMap = auth.fieldMap;
  if (!fieldMap) {
    fieldMap = await discoverCustomFields(auth);
  }

  const db = getDb();

  // Build set of known merchant IDs for matching
  const knownMerchants = new Set();
  const merchantRows = db.exec('SELECT merchant_id FROM merchants');
  if (merchantRows.length > 0) {
    for (const row of merchantRows[0].values) {
      knownMerchants.add(row[0]);
    }
  }

  let imported = 0;
  let matched = 0;
  let unmatched = 0;
  let insightsImported = 0;

  const jql = `project = ${auth.project} ORDER BY created DESC`;
  const customFieldIds = Object.values(fieldMap).join(',');
  const fields = `key,summary,status,created,reporter,description,issuelinks,${customFieldIds}`;
  let nextPageToken = null;

  // Use the new /rest/api/3/search/jql endpoint (cursor-based pagination)
  while (true) {
    let url = `/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&maxResults=100&fields=${fields}`;
    if (nextPageToken) {
      url += `&nextPageToken=${encodeURIComponent(nextPageToken)}`;
    }

    const data = await jiraFetch(auth, url);

    for (const issue of data.issues) {
      const f = issue.fields;
      const jiraKey = issue.key;
      const statusName = f.status ? f.status.name : null;

      // Convert ADF description to plain text
      const descText = f.description ? adfToText(f.description) : '';

      // Extract custom fields (shared between feedback and insights)
      const feedbackCategories = fieldMap['Feedback Categories'] ? extractCustomFieldValue(f[fieldMap['Feedback Categories']]) : null;

      // Route: Insight tickets go to insights table, everything else to feedback
      if (isInsightStatus(statusName)) {
        // Parse the structured insight description
        const { sections, linkedKeys } = parseInsightDescription(descText);

        // Clean title: strip emoji prefix like "💡"
        let title = f.summary || '';
        title = title.replace(/^[^\w\s]+\s*/, '').trim();
        // Strip "legacy: " prefix if present
        if (title.toLowerCase().startsWith('legacy:')) {
          title = title.slice(7).trim();
        }

        // Preserve existing scores if re-syncing
        let existingScores = {};
        try {
          const existing = db.exec('SELECT frequency_score, ux_impact_score, business_impact_score, strategic_alignment_score FROM insights WHERE jira_key = ?', [jiraKey]);
          if (existing.length > 0 && existing[0].values.length > 0) {
            const [fs, ux, bi, sa] = existing[0].values[0];
            existingScores = { frequency_score: fs, ux_impact_score: ux, business_impact_score: bi, strategic_alignment_score: sa };
          }
        } catch (e) {}

        // Upsert into insights table
        db.run('DELETE FROM insights WHERE jira_key = ?', [jiraKey]);
        db.run(
          `INSERT INTO insights (jira_key, title, status, description, feedback_categories, reporter, created_date,
            frequency_score, ux_impact_score, business_impact_score, strategic_alignment_score, sections)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            jiraKey,
            title,
            statusName,
            descText || null,
            feedbackCategories,
            f.reporter ? f.reporter.displayName : null,
            f.created || null,
            existingScores.frequency_score || null,
            existingScores.ux_impact_score || null,
            existingScores.business_impact_score || null,
            existingScores.strategic_alignment_score || null,
            JSON.stringify(sections)
          ]
        );

        // Store links to referenced feedback tickets (from description parsing)
        db.run('DELETE FROM insight_links WHERE insight_jira_key = ?', [jiraKey]);
        for (const section of sections) {
          for (const ticket of section.tickets) {
            try {
              db.run(
                `INSERT OR IGNORE INTO insight_links (insight_jira_key, feedback_jira_key, section_title, link_summary, link_source)
                 VALUES (?, ?, ?, ?, 'description')`,
                [jiraKey, ticket.key, section.title, ticket.summary || null]
              );
            } catch (e) {}
          }
        }

        // Also store links from Jira native issuelinks ("relates to" relationships)
        const insightJiraLinks = extractIssueLinks(f.issuelinks, auth.project);
        for (const jiraLink of insightJiraLinks) {
          try {
            db.run(
              `INSERT OR IGNORE INTO insight_links (insight_jira_key, feedback_jira_key, section_title, link_summary, link_source)
               VALUES (?, ?, ?, ?, 'jira')`,
              [jiraKey, jiraLink.key, null, jiraLink.summary || null]
            );
          } catch (e) {}
        }

        // Also remove from feedback table if it was previously stored there
        db.run('DELETE FROM feedback WHERE jira_key = ?', [jiraKey]);

        insightsImported++;
      } else {
        // Regular feedback ticket
        const extracted = extractFromDescription(descText);

        const companyType = fieldMap['Company Type'] ? extractCustomFieldValue(f[fieldMap['Company Type']]) : null;
        const feedbackChannel = fieldMap['Feedback channel'] ? extractCustomFieldValue(f[fieldMap['Feedback channel']]) : null;
        const storeCount = fieldMap['Store Count'] ? f[fieldMap['Store Count']] : null;
        const accountType = fieldMap['Account Type'] ? extractCustomFieldValue(f[fieldMap['Account Type']]) : null;
        const billingPackage = fieldMap['Billing Package'] ? extractCustomFieldValue(f[fieldMap['Billing Package']]) : null;
        const globalTags = fieldMap['Global tags'] ? extractCustomFieldValue(f[fieldMap['Global tags']]) : null;

        const isMatched = extracted.merchant_id && knownMerchants.has(extracted.merchant_id) ? 1 : 0;
        if (isMatched) matched++;
        else unmatched++;

        let summary = extracted.summary;
        if (!summary && f.summary) {
          const colonIdx = f.summary.indexOf(':');
          summary = colonIdx > -1 ? f.summary.slice(colonIdx + 1).trim() : f.summary;
        }

        // Upsert into feedback table
        db.run('DELETE FROM feedback WHERE jira_key = ?', [jiraKey]);
        db.run(
          `INSERT INTO feedback (jira_key, title, status, company_type, feedback_channel, created_date,
            store_count, feedback_categories, reporter, account_type, billing_package, global_tags,
            merchant_id, merchant_name, merchant_domain, summary, details, hubspot_url, matched, description)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            jiraKey,
            f.summary || null,
            statusName,
            companyType,
            feedbackChannel,
            f.created || null,
            storeCount != null ? parseInt(storeCount) || null : null,
            feedbackCategories,
            f.reporter ? f.reporter.displayName : null,
            accountType,
            billingPackage,
            globalTags,
            extracted.merchant_id || null,
            extracted.merchant_name || null,
            extracted.merchant_domain || null,
            summary || null,
            extracted.details || null,
            extracted.hubspot_url || null,
            isMatched,
            descText || null
          ]
        );

        // Store reverse links from feedback -> insight via Jira issuelinks
        const fbJiraLinks = extractIssueLinks(f.issuelinks, auth.project);
        for (const jiraLink of fbJiraLinks) {
          try {
            db.run(
              `INSERT OR IGNORE INTO insight_links (insight_jira_key, feedback_jira_key, section_title, link_summary, link_source)
               VALUES (?, ?, ?, ?, 'jira')`,
              [jiraLink.key, jiraKey, null, jiraLink.summary || null]
            );
          } catch (e) {}
        }

        imported++;
      }
    }

    // Cursor-based pagination: stop when isLast is true or no nextPageToken
    if (data.isLast || !data.nextPageToken) break;
    nextPageToken = data.nextPageToken;
  }

  // Clean up insight_links where insight_jira_key is not actually an insight
  // (handles cases where a feedback ticket linked to another feedback ticket)
  db.run('DELETE FROM insight_links WHERE insight_jira_key NOT IN (SELECT jira_key FROM insights)');

  // Save last sync time
  db.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ['jira_last_sync', new Date().toISOString()]
  );

  saveDb();
  return { imported, matched, unmatched, insights: insightsImported, total_in_jira: imported + insightsImported };
}

// --- CSV import (kept as fallback) ---
function importFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const records = parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
    relax_quotes: true
  });

  const db = getDb();
  let imported = 0;
  let skipped = 0;
  let matched = 0;
  let unmatched = 0;
  const errors = [];

  // Build set of known merchant IDs for matching
  const knownMerchants = new Set();
  const merchantRows = db.exec('SELECT merchant_id FROM merchants');
  if (merchantRows.length > 0) {
    for (const row of merchantRows[0].values) {
      knownMerchants.add(row[0]);
    }
  }

  for (const row of records) {
    try {
      const jiraKey = row['Issue key'];
      if (!jiraKey) {
        skipped++;
        continue;
      }

      // Extract fields from description
      const extracted = extractFromDescription(row['Description'] || '');

      // Check if MID matches a known merchant
      const isMatched = extracted.merchant_id && knownMerchants.has(extracted.merchant_id) ? 1 : 0;
      if (isMatched) matched++;
      else unmatched++;

      // Use summary from extraction or from CSV title (after colon)
      let summary = extracted.summary;
      if (!summary && row['Summary']) {
        const colonIdx = row['Summary'].indexOf(':');
        summary = colonIdx > -1 ? row['Summary'].slice(colonIdx + 1).trim() : row['Summary'];
      }

      // Delete existing if re-importing
      db.run('DELETE FROM feedback WHERE jira_key = ?', [jiraKey]);

      db.run(
        `INSERT INTO feedback (jira_key, title, status, company_type, feedback_channel, created_date,
          store_count, feedback_categories, reporter, account_type, billing_package, global_tags,
          merchant_id, merchant_name, merchant_domain, summary, details, hubspot_url, matched, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          jiraKey,
          row['Summary'] || null,
          row['Status'] || null,
          row['Company Type'] || null,
          row['Feedback channel'] || null,
          row['Created'] || null,
          row['Store Count'] ? parseInt(row['Store Count']) : null,
          row['Feedback Categories'] || null,
          row['Reporter'] || null,
          row['Account Type'] || null,
          row['Billing Package'] || null,
          row['Global tags'] || null,
          extracted.merchant_id || null,
          extracted.merchant_name || null,
          extracted.merchant_domain || null,
          summary || null,
          extracted.details || null,
          extracted.hubspot_url || null,
          isMatched,
          row['Description'] || null
        ]
      );
      imported++;
    } catch (e) {
      skipped++;
      errors.push(`${row['Issue key'] || 'unknown'}: ${e.message}`);
    }
  }

  saveDb();
  return { imported, skipped, matched, unmatched, errors: errors.slice(0, 10) };
}

module.exports = { importFile, syncFromJira, extractFromDescription };
