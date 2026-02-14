const XLSX = require('xlsx');
const { getDb, saveDb } = require('../../db');

// Map row labels from the "2025-on data" sheet to database columns
const METRIC_MAP = {
  'Client count': 'client_count',
  'Current month retention': 'retention_rate_monthly',
  '6-month rolling retention': 'retention_rate_6mo_rolling',
  'Churn rate': 'churn_rate',
  'Cancel % store closing': 'cancellation_store_closing_pct',
  'Hosted subscription ARR': 'hosted_subscription_arr',
  'All subscription ARR': 'all_subscription_arr',
  'Total MRR': 'total_monthly_recurring_revenue',
  'Hosted monthly revenue': 'hosted_monthly_revenue',
  'Online sales per client': 'online_sales_per_client',
  'Total online $': 'total_online_dollars',
  'Total online txns': 'total_online_transactions',
  'Avg instore sales': 'avg_instore_sales',
  'Total instore $': 'total_instore_dollars',
  'Total instore txns': 'total_instore_transactions'
};

// Map for subscriber count sheet
const SUBSCRIBER_MAP = {
  'Total': 'total_count',
  'Pro': 'pro_count',
  'E-bike': 'ebike_count',
  'Local': 'local_count',
  'Basic': 'basic_count',
  'Lite': 'lite_count'
};

function excelDateToMonth(serial) {
  if (typeof serial === 'string') {
    // Already a date string, try to parse
    const d = new Date(serial);
    if (!isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }
    return serial;
  }
  if (typeof serial !== 'number') return null;

  // Excel serial date to JS date
  // Excel epoch is 1900-01-01 with the 1900 leap year bug
  const utcDays = Math.floor(serial - 25569);
  const date = new Date(utcDays * 86400 * 1000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function fuzzyMatch(label, map) {
  label = label.toLowerCase().trim();
  for (const [key, col] of Object.entries(map)) {
    if (label.includes(key.toLowerCase())) return col;
  }
  return null;
}

function importFile(filePath) {
  const workbook = XLSX.readFile(filePath);
  const db = getDb();
  let imported = 0;
  const errors = [];
  const monthsData = {}; // month -> { col: value }

  // Process "2025-on data" sheet (or similar name)
  const dataSheetName = workbook.SheetNames.find(s =>
    s.toLowerCase().includes('2025') || s.toLowerCase().includes('data')
  );

  if (dataSheetName) {
    const sheet = workbook.Sheets[dataSheetName];
    const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

    // Find the header row with dates (row 4 in spec, index 3)
    let dateRowIdx = -1;
    let dateColumns = []; // { colIdx, month }

    for (let r = 0; r < Math.min(raw.length, 10); r++) {
      const row = raw[r];
      if (!row) continue;
      let dateCount = 0;
      for (let c = 1; c < row.length; c++) {
        const val = row[c];
        if (val && (typeof val === 'number' && val > 40000 && val < 60000)) {
          dateCount++;
        }
      }
      if (dateCount >= 3) {
        dateRowIdx = r;
        break;
      }
    }

    if (dateRowIdx === -1) {
      // Try string dates
      for (let r = 0; r < Math.min(raw.length, 10); r++) {
        const row = raw[r];
        if (!row) continue;
        let dateCount = 0;
        for (let c = 1; c < row.length; c++) {
          const val = row[c];
          if (val && typeof val === 'string' && /\d{4}[-/]\d{2}/.test(val)) {
            dateCount++;
          }
        }
        if (dateCount >= 3) {
          dateRowIdx = r;
          break;
        }
      }
    }

    if (dateRowIdx >= 0) {
      const headerRow = raw[dateRowIdx];
      for (let c = 1; c < headerRow.length; c++) {
        const month = excelDateToMonth(headerRow[c]);
        if (month && /^\d{4}-\d{2}$/.test(month)) {
          dateColumns.push({ colIdx: c, month });
          if (!monthsData[month]) monthsData[month] = {};
        }
      }

      // Process metric rows
      for (let r = dateRowIdx + 1; r < raw.length; r++) {
        const row = raw[r];
        if (!row || !row[0]) continue;
        const label = String(row[0]).trim();
        const dbCol = fuzzyMatch(label, METRIC_MAP);
        if (!dbCol) continue;

        for (const { colIdx, month } of dateColumns) {
          let val = row[colIdx];
          if (val === null || val === undefined || val === '' || val === 'NaN' || (typeof val === 'number' && isNaN(val))) {
            continue;
          }
          if (typeof val === 'string') {
            val = parseFloat(val.replace(/[,$K]/g, '')) || null;
          }
          if (val !== null) {
            // Handle $K values (ARR is typically in thousands)
            if (dbCol.includes('arr') && val < 10000) val = val * 1000;
            monthsData[month][dbCol] = val;
          }
        }
      }
    } else {
      errors.push('Could not find date header row in data sheet');
    }
  }

  // Process "Subscriber Count" sheet
  const subSheetName = workbook.SheetNames.find(s =>
    s.toLowerCase().includes('subscriber')
  );

  if (subSheetName) {
    const sheet = workbook.Sheets[subSheetName];
    const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

    // Find date header row
    let dateRowIdx = -1;
    let dateColumns = [];

    for (let r = 0; r < Math.min(raw.length, 10); r++) {
      const row = raw[r];
      if (!row) continue;
      let dateCount = 0;
      for (let c = 1; c < row.length; c++) {
        const val = row[c];
        if (val && ((typeof val === 'number' && val > 40000) || (typeof val === 'string' && /\d{4}/.test(val)))) {
          dateCount++;
        }
      }
      if (dateCount >= 3) {
        dateRowIdx = r;
        break;
      }
    }

    if (dateRowIdx >= 0) {
      const headerRow = raw[dateRowIdx];
      for (let c = 1; c < headerRow.length; c++) {
        const month = excelDateToMonth(headerRow[c]);
        if (month && /^\d{4}-\d{2}$/.test(month)) {
          dateColumns.push({ colIdx: c, month });
          if (!monthsData[month]) monthsData[month] = {};
        }
      }

      for (let r = dateRowIdx + 1; r < raw.length; r++) {
        const row = raw[r];
        if (!row || !row[0]) continue;
        const label = String(row[0]).trim();
        const dbCol = fuzzyMatch(label, SUBSCRIBER_MAP);
        if (!dbCol) continue;

        for (const { colIdx, month } of dateColumns) {
          let val = row[colIdx];
          if (val === null || val === undefined || val === '') continue;
          if (typeof val === 'string') val = parseInt(val.replace(/[,]/g, '')) || null;
          if (val !== null) {
            monthsData[month][dbCol] = val;
          }
        }
      }
    }
  }

  // Upsert into saas_metrics by month
  const allCols = [
    'client_count', 'retention_rate_monthly', 'retention_rate_6mo_rolling', 'churn_rate',
    'cancellation_store_closing_pct', 'hosted_subscription_arr', 'all_subscription_arr',
    'total_monthly_recurring_revenue', 'hosted_monthly_revenue', 'online_sales_per_client',
    'total_online_dollars', 'total_online_transactions', 'avg_instore_sales',
    'total_instore_dollars', 'total_instore_transactions',
    'pro_count', 'ebike_count', 'local_count', 'basic_count', 'lite_count', 'total_count'
  ];

  for (const [month, data] of Object.entries(monthsData)) {
    try {
      // Check if month exists
      const existing = db.exec('SELECT id FROM saas_metrics WHERE month = ?', [month]);
      if (existing.length > 0 && existing[0].values.length > 0) {
        // Update
        const setClauses = [];
        const values = [];
        for (const col of allCols) {
          if (data[col] !== undefined) {
            setClauses.push(`${col} = ?`);
            values.push(data[col]);
          }
        }
        if (setClauses.length > 0) {
          values.push(month);
          db.run(`UPDATE saas_metrics SET ${setClauses.join(', ')} WHERE month = ?`, values);
        }
      } else {
        // Insert
        const cols = ['month'];
        const vals = [month];
        const placeholders = ['?'];
        for (const col of allCols) {
          if (data[col] !== undefined) {
            cols.push(col);
            vals.push(data[col]);
            placeholders.push('?');
          }
        }
        db.run(`INSERT INTO saas_metrics (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`, vals);
      }
      imported++;
    } catch (e) {
      errors.push(`Month ${month}: ${e.message}`);
    }
  }

  saveDb();
  return { imported, months: Object.keys(monthsData).sort(), errors: errors.slice(0, 10) };
}

module.exports = { importFile };
