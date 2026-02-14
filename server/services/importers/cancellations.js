const fs = require('fs');
const { parse } = require('csv-parse/sync');
const { getDb, saveDb } = require('../../db');

// Map CSV headers (case-insensitive, partial match) → DB columns
const COLUMN_MAP = {
  'company': 'company_name',
  'billing package': 'billing_package',
  'cancellation date': 'cancellation_date',
  'cancellation notes': 'cancellation_notes',
  'time as client': 'time_as_client',
  'number of times canceled': 'times_canceled',
  'marketing agency client': 'marketing_agency_client',
  'digital ads client': 'digital_ads_client',
  'workstand iq client': 'workstand_iq_client',
  'pos current': 'pos_current',
  'average monthly online sales': 'avg_monthly_online_sales',
  'online sales last 12': 'online_sales_last_12mo',
  'online sales last $': 'online_sales_last_dollar',
  'go live date': 'go_live_date',
  'last admin login': 'last_admin_login',
  'shopping cart active': 'shopping_cart_active',
  'ideal customer profile': 'icp_tier',
  'website solution': 'website_solution'
};

const NUMERIC_COLS = new Set(['avg_monthly_online_sales', 'online_sales_last_12mo', 'online_sales_last_dollar']);
const INTEGER_COLS = new Set(['times_canceled']);

function matchColumn(header) {
  const h = header.toLowerCase().trim();
  for (const [pattern, dbCol] of Object.entries(COLUMN_MAP)) {
    if (h.includes(pattern)) return dbCol;
  }
  return null;
}

function parseNumber(val) {
  if (!val || val === '-' || val === 'N/A') return null;
  const cleaned = String(val).replace(/[$,]/g, '').trim();
  if (!cleaned) return null;
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

function parseDate(val) {
  if (!val || val === '-' || val === 'NULL' || val === 'null' || val === '--') return null;
  return String(val).trim();
}

function importFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const records = parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
    bom: true
  });

  if (records.length === 0) {
    return { imported: 0, skipped: 0, errors: ['No records found in CSV'] };
  }

  // Build column mapping from actual CSV headers
  const csvHeaders = Object.keys(records[0]);
  const headerMap = {};
  for (const header of csvHeaders) {
    const dbCol = matchColumn(header);
    if (dbCol) {
      headerMap[header] = dbCol;
    }
  }

  const db = getDb();
  let imported = 0;
  let skipped = 0;
  const errors = [];

  // Wipe all existing cancellation data on import (full replacement)
  db.run('DELETE FROM cancellations');

  for (const row of records) {
    try {
      const mapped = {};
      for (const [csvHeader, dbCol] of Object.entries(headerMap)) {
        let val = row[csvHeader];
        if (val === undefined || val === null || val === '') {
          mapped[dbCol] = null;
          continue;
        }

        if (NUMERIC_COLS.has(dbCol)) {
          mapped[dbCol] = parseNumber(val);
        } else if (INTEGER_COLS.has(dbCol)) {
          const n = parseNumber(val);
          mapped[dbCol] = n !== null ? Math.round(n) : null;
        } else if (dbCol === 'cancellation_date' || dbCol === 'go_live_date' || dbCol === 'last_admin_login') {
          mapped[dbCol] = parseDate(val);
        } else {
          mapped[dbCol] = String(val).trim() || null;
        }
      }

      // Skip rows with no company name
      if (!mapped.company_name) {
        skipped++;
        continue;
      }

      const cols = Object.keys(mapped);
      const vals = cols.map(c => mapped[c]);
      const placeholders = cols.map(() => '?').join(', ');

      db.run(
        `INSERT INTO cancellations (${cols.join(', ')}) VALUES (${placeholders})`,
        vals
      );
      imported++;
    } catch (e) {
      skipped++;
      errors.push(`Row error: ${e.message}`);
    }
  }

  saveDb();
  return { imported, skipped, errors: errors.slice(0, 10) };
}

module.exports = { importFile };
