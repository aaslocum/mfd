const fs = require('fs');
const { parse } = require('csv-parse/sync');
const { getDb, saveDb } = require('../../db');

// Map CSV column headers to database fields
// Flexible matching: tries exact match first, then normalized lowercase comparison
const COLUMN_MAP = {
  'MID - Merchant ID': 'merchant_id',
  'MID': 'merchant_id',
  'merchant_id': 'merchant_id',
  'Month': 'month',
  'month': 'month',
  'Online Sales Last Week $': 'online_sales_last_week',
  'Online Sales Last Week': 'online_sales_last_week',
  'Online Sales Last Month $': 'online_sales_last_month',
  'Online Sales Last Month': 'online_sales_last_month',
  'Online Sales Last Month #': 'online_sales_last_month_count',
  'Online Sales Last Month Count': 'online_sales_last_month_count',
  'Online Sales $ MOM % Change': 'online_sales_mom_pct_change',
  'Online Sales MOM % Change': 'online_sales_mom_pct_change',
  'Online Sales YTD $': 'online_sales_ytd',
  'Online Sales YTD': 'online_sales_ytd',
  'Online Sales YTD #': 'online_sales_ytd_count',
  'Online Sales YTD Count': 'online_sales_ytd_count',
  'Online Sales Last Year $': 'online_sales_last_year',
  'Online Sales Last Year': 'online_sales_last_year',
  'Sessions Last Month': 'sessions_last_month',
  'Revenue Per Session (Last Month)': 'revenue_per_session',
  'Revenue Per Session': 'revenue_per_session',
  'Average Order Value (Last Month)': 'avg_order_value',
  'Average Order Value': 'avg_order_value',
  'Conversion Rate (Last Month)': 'conversion_rate',
  'Conversion Rate': 'conversion_rate',
  'Abandoned Cart Rate (Last Month)': 'abandoned_cart_rate',
  'Abandoned Cart Rate': 'abandoned_cart_rate'
};

// All numeric DB columns (for parsing)
const NUMERIC_FIELDS = [
  'online_sales_last_week', 'online_sales_last_month', 'online_sales_last_month_count',
  'online_sales_mom_pct_change', 'online_sales_ytd', 'online_sales_ytd_count',
  'online_sales_last_year', 'sessions_last_month', 'revenue_per_session',
  'avg_order_value', 'conversion_rate', 'abandoned_cart_rate'
];

function parseNumeric(val) {
  if (val === null || val === undefined || val === '' || val === 'NULL' || val === '--') return null;
  // Remove $, commas, % signs
  const cleaned = String(val).replace(/[$,%]/g, '').replace(/,/g, '').trim();
  if (cleaned === '' || cleaned === '-') return null;
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

function importFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const records = parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true
  });

  if (records.length === 0) {
    return { imported: 0, skipped: 0, months: [], errors: ['No data rows found'] };
  }

  // Discover column mapping from CSV headers
  const csvHeaders = Object.keys(records[0]);
  const headerMap = {}; // csvHeader → dbColumn
  for (const csvH of csvHeaders) {
    // Try exact match
    if (COLUMN_MAP[csvH]) {
      headerMap[csvH] = COLUMN_MAP[csvH];
      continue;
    }
    // Try case-insensitive match
    const lower = csvH.toLowerCase().trim();
    for (const [mapKey, dbCol] of Object.entries(COLUMN_MAP)) {
      if (mapKey.toLowerCase() === lower) {
        headerMap[csvH] = dbCol;
        break;
      }
    }
  }

  if (!Object.values(headerMap).includes('merchant_id')) {
    return { imported: 0, skipped: 0, months: [], errors: ['No merchant_id column found. Expected "MID - Merchant ID", "MID", or "merchant_id".'] };
  }
  if (!Object.values(headerMap).includes('month')) {
    return { imported: 0, skipped: 0, months: [], errors: ['No month column found. Expected "Month" or "month".'] };
  }

  const db = getDb();
  let imported = 0;
  let skipped = 0;
  const errors = [];
  const monthsSeen = new Set();

  for (const row of records) {
    try {
      // Map row to DB columns
      const mapped = {};
      for (const [csvH, dbCol] of Object.entries(headerMap)) {
        if (row[csvH] !== undefined) {
          mapped[dbCol] = row[csvH];
        }
      }

      const merchantId = parseInt(mapped.merchant_id);
      if (!merchantId) {
        skipped++;
        continue;
      }

      const month = mapped.month;
      if (!month) {
        skipped++;
        errors.push(`Row missing month for merchant ${merchantId}`);
        continue;
      }

      monthsSeen.add(month);

      // Parse all numeric fields
      for (const f of NUMERIC_FIELDS) {
        if (mapped[f] !== undefined) {
          mapped[f] = parseNumeric(mapped[f]);
        }
      }

      // Upsert: INSERT OR REPLACE on (merchant_id, month) unique constraint
      const dbCols = ['merchant_id', 'month'];
      const dbVals = [merchantId, month];
      const placeholders = ['?', '?'];

      for (const f of NUMERIC_FIELDS) {
        if (mapped[f] !== undefined) {
          dbCols.push(f);
          dbVals.push(mapped[f]);
          placeholders.push('?');
        }
      }

      // Check if row exists
      const existing = db.exec(
        'SELECT id FROM hubspot_account_performance WHERE merchant_id = ? AND month = ?',
        [merchantId, month]
      );

      if (existing.length > 0 && existing[0].values.length > 0) {
        // Update
        const setClauses = [];
        const updateVals = [];
        for (const f of NUMERIC_FIELDS) {
          if (mapped[f] !== undefined) {
            setClauses.push(`${f} = ?`);
            updateVals.push(mapped[f]);
          }
        }
        if (setClauses.length > 0) {
          updateVals.push(merchantId, month);
          db.run(
            `UPDATE hubspot_account_performance SET ${setClauses.join(', ')} WHERE merchant_id = ? AND month = ?`,
            updateVals
          );
        }
      } else {
        // Insert
        db.run(
          `INSERT INTO hubspot_account_performance (${dbCols.join(', ')}) VALUES (${placeholders.join(', ')})`,
          dbVals
        );
      }

      imported++;
    } catch (e) {
      skipped++;
      errors.push(`Row error: ${e.message}`);
    }
  }

  saveDb();
  return {
    imported,
    skipped,
    months: [...monthsSeen].sort(),
    errors: errors.slice(0, 10)
  };
}

// --- HubSpot API sync ---

// HubSpot display labels → DB columns for account performance properties
const HUBSPOT_PERF_LABELS = {
  'Online Sales Last Week $': 'online_sales_last_week',
  'Online Sales Last Month $': 'online_sales_last_month',
  'Online Sales Last Month #': 'online_sales_last_month_count',
  'Online Sales $ MOM % Change': 'online_sales_mom_pct_change',
  'Online Sales YTD $': 'online_sales_ytd',
  'Online Sales YTD #': 'online_sales_ytd_count',
  'Online Sales Last Year $': 'online_sales_last_year',
  'Sessions Last Month': 'sessions_last_month',
  'Revenue Per Session (Last Month)': 'revenue_per_session',
  'Average Order Value (Last Month)': 'avg_order_value',
  'Conversion Rate (Last Month)': 'conversion_rate',
  'Abandoned Cart Rate (Last Month)': 'abandoned_cart_rate'
};

// We also need the MID property to link companies to merchants
const MID_LABELS = {
  'MID - Merchant ID': 'merchant_id'
};

function getHubSpotToken() {
  const db = getDb();
  const r = db.exec("SELECT value FROM settings WHERE key = 'hubspot_access_token'");
  const token = r.length > 0 ? r[0].values[0][0] : null;
  if (!token) throw new Error('HubSpot access token not configured. Go to Settings to set it up.');
  return token;
}

async function hubspotFetch(token, url) {
  const response = await fetch(url, {
    headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' }
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`HubSpot API error ${response.status}: ${text}`);
  }
  return response.json();
}

// Discover HubSpot internal property names by matching labels
async function discoverPerfProperties(token) {
  const data = await hubspotFetch(token, 'https://api.hubapi.com/crm/v3/properties/companies');

  const labelToInternal = {};
  for (const prop of data.results) {
    labelToInternal[prop.label] = prop.name;
  }

  // Build mapping: internal HubSpot name → DB column
  const propertyMap = {};  // hsName → dbCol
  const midProperty = null;

  // Find all performance properties
  for (const [label, dbCol] of Object.entries(HUBSPOT_PERF_LABELS)) {
    const internalName = labelToInternal[label];
    if (internalName) {
      propertyMap[internalName] = dbCol;
    }
  }

  // Find MID property
  let midPropName = null;
  for (const [label] of Object.entries(MID_LABELS)) {
    const internalName = labelToInternal[label];
    if (internalName) {
      midPropName = internalName;
      break;
    }
  }

  // Cache the discovered map
  const db = getDb();
  db.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ['hubspot_perf_property_map', JSON.stringify({ propertyMap, midPropName })]
  );
  saveDb();

  return { propertyMap, midPropName };
}

// Convert a timestamp to YYYY-MM format
function timestampToMonth(ts) {
  const d = new Date(ts);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

// Upsert a single performance row
function upsertPerfRow(db, merchantId, month, metrics) {
  const existing = db.exec(
    'SELECT id FROM hubspot_account_performance WHERE merchant_id = ? AND month = ?',
    [merchantId, month]
  );

  if (existing.length > 0 && existing[0].values.length > 0) {
    const setClauses = [];
    const vals = [];
    for (const [col, val] of Object.entries(metrics)) {
      if (val !== undefined) {
        setClauses.push(`${col} = ?`);
        vals.push(val);
      }
    }
    if (setClauses.length > 0) {
      vals.push(merchantId, month);
      db.run(
        `UPDATE hubspot_account_performance SET ${setClauses.join(', ')} WHERE merchant_id = ? AND month = ?`,
        vals
      );
    }
  } else {
    const cols = ['merchant_id', 'month'];
    const vals = [merchantId, month];
    const placeholders = ['?', '?'];
    for (const [col, val] of Object.entries(metrics)) {
      if (val !== undefined) {
        cols.push(col);
        vals.push(val);
        placeholders.push('?');
      }
    }
    db.run(
      `INSERT INTO hubspot_account_performance (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`,
      vals
    );
  }
}

async function syncFromHubSpot() {
  const token = getHubSpotToken();
  const db = getDb();

  // Get or discover property map
  const mapRow = db.exec("SELECT value FROM settings WHERE key = 'hubspot_perf_property_map'");
  let discovered = mapRow.length > 0 && mapRow[0].values[0][0]
    ? JSON.parse(mapRow[0].values[0][0])
    : null;

  if (!discovered) {
    discovered = await discoverPerfProperties(token);
  }

  const { propertyMap, midPropName } = discovered;

  if (!midPropName) {
    throw new Error('Could not find MID property in HubSpot. Make sure "MID - Merchant ID" exists as a company property.');
  }

  if (Object.keys(propertyMap).length === 0) {
    throw new Error('No account performance properties found in HubSpot. Expected properties like "Online Sales Last Month $".');
  }

  const hsProperties = Object.keys(propertyMap);
  const currentMonth = timestampToMonth(new Date().toISOString());

  let imported = 0;
  let skipped = 0;
  let historicalRows = 0;
  const errors = [];
  const monthsSeen = new Set();
  let after = undefined;

  // Paginate through all companies, requesting propertiesWithHistory
  while (true) {
    let url = `https://api.hubapi.com/crm/v3/objects/companies?limit=50`;
    url += `&properties=${midPropName},${hsProperties.join(',')}`;
    url += `&propertiesWithHistory=${hsProperties.join(',')}`;
    if (after) {
      url += `&after=${after}`;
    }

    const data = await hubspotFetch(token, url);

    for (const company of data.results) {
      try {
        const props = company.properties || {};
        const merchantId = parseInt(props[midPropName]);
        if (!merchantId) {
          skipped++;
          continue;
        }

        // 1) Store current values as a snapshot for current month
        const currentMetrics = {};
        for (const [hsName, dbCol] of Object.entries(propertyMap)) {
          const val = props[hsName];
          if (val !== undefined && val !== null) {
            currentMetrics[dbCol] = parseNumeric(val);
          }
        }

        if (Object.keys(currentMetrics).length > 0) {
          monthsSeen.add(currentMonth);
          upsertPerfRow(db, merchantId, currentMonth, currentMetrics);
          imported++;
        }

        // 2) Extract historical values if available
        const historyData = company.propertiesWithHistory;
        if (historyData) {
          // Group historical entries by month, then upsert each month's data
          const monthlyData = {}; // month → { dbCol: value }

          for (const [hsName, dbCol] of Object.entries(propertyMap)) {
            const entries = historyData[hsName];
            if (!entries || !Array.isArray(entries)) continue;

            for (const entry of entries) {
              if (!entry.timestamp || entry.value === null || entry.value === undefined || entry.value === '') continue;
              const month = timestampToMonth(entry.timestamp);

              // Skip current month (already handled above)
              if (month === currentMonth) continue;

              if (!monthlyData[month]) monthlyData[month] = {};
              monthlyData[month][dbCol] = parseNumeric(entry.value);
            }
          }

          // Upsert each historical month
          for (const [month, metrics] of Object.entries(monthlyData)) {
            if (Object.keys(metrics).length > 0) {
              monthsSeen.add(month);
              upsertPerfRow(db, merchantId, month, metrics);
              historicalRows++;
            }
          }
        }
      } catch (e) {
        skipped++;
        errors.push(`Company ${company.id}: ${e.message}`);
      }
    }

    // Pagination
    if (data.paging && data.paging.next && data.paging.next.after) {
      after = data.paging.next.after;
    } else {
      break;
    }
  }

  // Save last sync time
  db.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ['hubspot_perf_last_sync', new Date().toISOString()]
  );

  saveDb();
  return {
    imported,
    historicalRows,
    skipped,
    months: [...monthsSeen].sort(),
    errors: errors.slice(0, 10)
  };
}

module.exports = { importFile, syncFromHubSpot };
