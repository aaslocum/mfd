const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
const { computeActiveScores } = require('../services/scoring-engine');

// GET /api/dashboard — SaaS health summary + trends
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const { startDate, endDate } = req.query;

    // Latest SaaS metrics
    const latestResult = db.exec('SELECT * FROM saas_metrics ORDER BY month DESC LIMIT 1');
    let latestMetrics = null;
    if (latestResult.length > 0 && latestResult[0].values.length > 0) {
      latestMetrics = {};
      latestResult[0].columns.forEach((col, i) => {
        latestMetrics[col] = latestResult[0].values[0][i];
      });
    }

    // Trailing 12 months of SaaS metrics for sparklines
    const trendsResult = db.exec('SELECT * FROM saas_metrics ORDER BY month DESC LIMIT 12');
    let trends = [];
    if (trendsResult.length > 0) {
      trends = trendsResult[0].values.map(row => {
        const obj = {};
        trendsResult[0].columns.forEach((col, i) => { obj[col] = row[i]; });
        return obj;
      }).reverse();
    }

    // Subscriber breakdown by package — from merchants table (billing_package)
    const pkgResult = db.exec(`
      SELECT billing_package, COUNT(*) as cnt FROM merchants
      WHERE billing_package IS NOT NULL AND billing_package != ''
      GROUP BY billing_package
    `);
    let subscriberBreakdown = null;
    if (pkgResult.length > 0 && pkgResult[0].values.length > 0) {
      const pkgCounts = {};
      for (const row of pkgResult[0].values) {
        const pkg = (row[0] || '').toLowerCase();
        const count = row[1];
        if (pkg.includes('pro')) pkgCounts.pro = (pkgCounts.pro || 0) + count;
        else if (pkg.includes('ebike') || pkg.includes('e-bike')) pkgCounts.ebike = (pkgCounts.ebike || 0) + count;
        else if (pkg.includes('local')) pkgCounts.local = (pkgCounts.local || 0) + count;
        else if (pkg.includes('basic')) pkgCounts.basic = (pkgCounts.basic || 0) + count;
        else if (pkg.includes('lite')) pkgCounts.lite = (pkgCounts.lite || 0) + count;
        else pkgCounts.other = (pkgCounts.other || 0) + count;
      }
      const total = Object.values(pkgCounts).reduce((a, b) => a + b, 0);
      if (total > 0) {
        subscriberBreakdown = {
          pro: pkgCounts.pro || 0,
          ebike: pkgCounts.ebike || 0,
          local: pkgCounts.local || 0,
          basic: pkgCounts.basic || 0,
          lite: pkgCounts.lite || 0,
          other: pkgCounts.other || 0,
          total
        };
      }
    }

    // Merchant counts
    const merchantCountResult = db.exec('SELECT COUNT(*) FROM merchants');
    const merchantCount = merchantCountResult.length > 0 ? merchantCountResult[0].values[0][0] : 0;

    // Sales activity summary for latest month (within date range if given)
    let salesMonthQuery = 'SELECT DISTINCT month FROM sales_activity';
    const salesMonthParams = [];
    if (startDate || endDate) {
      const clauses = [];
      if (startDate) { clauses.push('month >= ?'); salesMonthParams.push(startDate); }
      if (endDate) { clauses.push('month <= ?'); salesMonthParams.push(endDate); }
      salesMonthQuery += ' WHERE ' + clauses.join(' AND ');
    }
    salesMonthQuery += ' ORDER BY month DESC LIMIT 1';
    const salesMonthResult = db.exec(salesMonthQuery, salesMonthParams);
    let salesSummary = null;
    if (salesMonthResult.length > 0 && salesMonthResult[0].values.length > 0) {
      const month = salesMonthResult[0].values[0][0];
      const merchantsWithSales = db.exec(
        'SELECT COUNT(DISTINCT merchant_id) FROM sales_activity WHERE month = ?', [month]
      );
      const totalSalesResult = db.exec(
        `SELECT SUM(record_count * COALESCE(avg_amount, 0)) as total_volume,
                SUM(record_count) as total_txns
         FROM sales_activity WHERE month = ? AND category = 'sales'`, [month]
      );
      salesSummary = {
        month,
        activeMerchants: merchantsWithSales.length > 0 ? merchantsWithSales[0].values[0][0] : 0,
        totalVolume: totalSalesResult.length > 0 ? Math.round((totalSalesResult[0].values[0][0] || 0) / 100) : 0,
        totalTransactions: totalSalesResult.length > 0 ? totalSalesResult[0].values[0][1] : 0
      };
    }

    // Score distribution summary (using default weights)
    let scoresSummary = null;
    try {
      const scores = computeActiveScores();
      scoresSummary = scores.segments;
    } catch (e) {
      // No scoring data yet
    }

    // Feedback summary (within date range if given)
    let fbQuery = 'SELECT COUNT(*) as total, SUM(CASE WHEN matched = 1 THEN 1 ELSE 0 END) as matched FROM feedback';
    const fbParams = [];
    if (startDate || endDate) {
      const clauses = [];
      if (startDate) { clauses.push("created_date >= ?"); fbParams.push(startDate); }
      if (endDate) { clauses.push("created_date <= ?"); fbParams.push(endDate + '-31'); }
      fbQuery += ' WHERE ' + clauses.join(' AND ');
    }
    const feedbackResult = db.exec(fbQuery, fbParams);
    let feedbackSummary = { total: 0, matched: 0 };
    if (feedbackResult.length > 0) {
      feedbackSummary = {
        total: feedbackResult[0].values[0][0] || 0,
        matched: feedbackResult[0].values[0][1] || 0
      };
    }

    res.json({
      latestMetrics,
      trends,
      subscriberBreakdown,
      merchantCount,
      salesSummary,
      scoresSummary,
      feedbackSummary
    });
  } catch (err) { next(err); }
});

// GET /api/dashboard/feedback-activity — feedback over time by persona
router.get('/feedback-activity', (req, res, next) => {
  try {
    const db = getDb();
    const { startDate, endDate, category } = req.query;

    // Get all feedback within date range
    let query = "SELECT id, merchant_id, created_date, feedback_categories FROM feedback WHERE created_date IS NOT NULL";
    const params = [];
    if (startDate) { query += " AND created_date >= ?"; params.push(startDate); }
    if (endDate) { query += " AND created_date <= ?"; params.push(endDate + '-31'); }
    if (category) { query += " AND feedback_categories LIKE ?"; params.push('%' + category + '%'); }
    query += " ORDER BY created_date";

    const result = db.exec(query, params);
    const feedbackRows = result.length > 0
      ? result[0].values.map(r => ({ id: r[0], merchant_id: r[1], created_date: r[2], feedback_categories: r[3] }))
      : [];

    // Get persona map from scoring engine
    let merchantScores = {};
    try {
      const scores = computeActiveScores();
      for (const m of scores.merchants) {
        merchantScores[m.merchant_id] = m.persona;
      }
    } catch (e) {}

    // Group by month with persona breakdown
    const monthly = {};
    for (const fb of feedbackRows) {
      const month = fb.created_date ? fb.created_date.substring(0, 7) : null;
      if (!month) continue;

      if (!monthly[month]) monthly[month] = { month, sam: 0, charlie: 0, transitional: 0, unclassified: 0 };

      const persona = fb.merchant_id ? merchantScores[fb.merchant_id] : null;
      if (persona === 'Sam') monthly[month].sam++;
      else if (persona === 'Charlie') monthly[month].charlie++;
      else if (persona === 'Transitional') monthly[month].transitional++;
      else monthly[month].unclassified++;
    }

    const series = Object.values(monthly).sort((a, b) => a.month.localeCompare(b.month));

    // Get distinct feedback categories for filter dropdown
    const catResult = db.exec("SELECT DISTINCT feedback_categories FROM feedback WHERE feedback_categories IS NOT NULL AND feedback_categories != ''");
    const categories = catResult.length > 0
      ? [...new Set(catResult[0].values.map(r => r[0]).filter(Boolean))].sort()
      : [];

    res.json({ series, categories });
  } catch (err) { next(err); }
});

module.exports = router;
