const fs = require('fs');
const { parse } = require('csv-parse/sync');
const { getDb, saveDb } = require('../../db');

function importFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const records = parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true
  });

  const db = getDb();
  let imported = 0;
  let skipped = 0;
  const errors = [];
  const months = new Set();

  // Wipe all existing sales_activity data on import
  db.run('DELETE FROM sales_activity');

  for (const row of records) {
    try {
      const merchantId = parseInt(row.merchant_id);
      if (!merchantId) {
        skipped++;
        errors.push('Missing or invalid merchant_id');
        continue;
      }

      const month = row.month || null;
      if (month) months.add(month);

      const recordCount = row.record_count ? parseInt(row.record_count) : 0;
      const avgAmount = row.avg_amount ? parseFloat(row.avg_amount) : null;

      db.run(
        `INSERT INTO sales_activity (merchant_id, month, category, channel, sub_group, record_count, avg_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [merchantId, month, row.category || null, row.channel || null, row.sub_group || null, recordCount, avgAmount]
      );
      imported++;
    } catch (e) {
      skipped++;
      errors.push(`Row error: ${e.message}`);
    }
  }

  saveDb();
  return { imported, skipped, errors: errors.slice(0, 10), months: Array.from(months).sort() };
}

module.exports = { importFile };
