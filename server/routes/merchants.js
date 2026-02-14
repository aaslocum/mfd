const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
const { computeScores, computeSimpleScores, computeActiveScores, getActiveProfileSettings } = require('../services/scoring-engine');

// GET /api/merchants — list with computed scores
router.get('/', (req, res, next) => {
  try {
    const { search, persona, package: pkg, pos, sort = 'score', order = 'desc', page = 1, limit = 50 } = req.query;

    // Use active profile settings as baseline, allow query param overrides
    const active = getActiveProfileSettings();
    let result;

    if (active.scoringMode === 'simple') {
      result = computeSimpleScores(active.simpleMetric, active.simpleThreshold, active.simpleTransitionalEnabled, active.simpleTransitional);
    } else {
      let weights = active.weights;
      let threshold = active.threshold;
      if (req.query.weights) {
        try { weights = JSON.parse(req.query.weights); } catch (e) {}
      }
      if (req.query.threshold) threshold = parseFloat(req.query.threshold);

      const transitionalEnabled = req.query.transitional_enabled !== undefined
        ? req.query.transitional_enabled === 'true'
        : active.transitionalEnabled;
      const transitionalLower = req.query.transitional_lower ? parseFloat(req.query.transitional_lower) : active.transitionalLower;
      const transitionalUpper = req.query.transitional_upper ? parseFloat(req.query.transitional_upper) : active.transitionalUpper;

      result = computeScores(weights, threshold, transitionalEnabled, transitionalLower, transitionalUpper);
    }
    let merchants = result.merchants;

    // Apply filters
    if (search) {
      const q = search.toLowerCase();
      merchants = merchants.filter(m =>
        (m.name && m.name.toLowerCase().includes(q)) ||
        (m.domain && m.domain.toLowerCase().includes(q)) ||
        String(m.merchant_id).includes(q)
      );
    }
    if (persona) {
      merchants = merchants.filter(m => m.persona === persona);
    }
    if (pkg) {
      merchants = merchants.filter(m => m.billing_package && m.billing_package.toLowerCase().includes(pkg.toLowerCase()));
    }
    if (pos) {
      merchants = merchants.filter(m => m.pos_system && m.pos_system.toLowerCase() === pos.toLowerCase());
    }

    // Sort
    const sortKey = sort === 'name' ? 'name' : sort === 'revenue' ? 'avgOnlineSalesPerMonth' : 'score';
    const sortDir = order === 'asc' ? 1 : -1;
    merchants.sort((a, b) => {
      let aVal, bVal;
      if (sortKey === 'avgOnlineSalesPerMonth') {
        aVal = a.avgOnlineSalesPerMonth || 0;
        bVal = b.avgOnlineSalesPerMonth || 0;
      } else if (sortKey === 'name') {
        aVal = (a.name || '').toLowerCase();
        bVal = (b.name || '').toLowerCase();
        return aVal < bVal ? -sortDir : aVal > bVal ? sortDir : 0;
      } else {
        aVal = a[sortKey] || 0;
        bVal = b[sortKey] || 0;
      }
      return (aVal - bVal) * sortDir;
    });

    // Paginate
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const offset = (pageNum - 1) * limitNum;
    const total = merchants.length;
    const paginated = merchants.slice(offset, offset + limitNum);

    // Slim down the response (remove full signal data for list view)
    const slim = paginated.map(m => ({
      merchant_id: m.merchant_id,
      name: m.name,
      domain: m.domain,
      billing_package: m.billing_package,
      tier: m.tier,
      subscription_amount: m.subscription_amount,
      store_count: m.store_count,
      pos_system: m.pos_system,
      score: m.score,
      persona: m.persona,
      mismatch: m.mismatch,
      online_revenue: m.signals.online_revenue ? m.signals.online_revenue.raw : 0,
      avgOnlineSalesPerMonth: m.avgOnlineSalesPerMonth || 0,
      avgOnlineTxnPerMonth: m.avgOnlineTxnPerMonth || 0,
      avgFeedbackTixPerMonth: m.avgFeedbackTixPerMonth || 0
    }));

    // Collect distinct POS systems from ALL merchants (before filtering) for the filter dropdown
    const allPosSystems = [...new Set(
      result.merchants
        .map(m => m.pos_system)
        .filter(Boolean)
    )].sort();

    res.json({
      merchants: slim,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
      posSystems: allPosSystems
    });
  } catch (err) { next(err); }
});

// GET /api/merchants/:id — full detail
router.get('/:id', (req, res, next) => {
  try {
    const merchantId = parseInt(req.params.id);
    const db = getDb();

    // Get merchant profile
    const profileResult = db.exec('SELECT * FROM merchants WHERE merchant_id = ?', [merchantId]);
    let profile = null;
    if (profileResult.length > 0 && profileResult[0].values.length > 0) {
      profile = {};
      profileResult[0].columns.forEach((col, i) => {
        profile[col] = profileResult[0].values[0][i];
      });
    }

    // Get all sales data (all months)
    const salesResult = db.exec(
      'SELECT * FROM sales_activity WHERE merchant_id = ? ORDER BY month, category, channel',
      [merchantId]
    );
    let salesData = [];
    if (salesResult.length > 0) {
      salesData = salesResult[0].values.map(row => {
        const obj = {};
        salesResult[0].columns.forEach((col, i) => { obj[col] = row[i]; });
        return obj;
      });
    }

    // Get feedback
    const feedbackResult = db.exec(
      'SELECT * FROM feedback WHERE merchant_id = ? ORDER BY created_date DESC',
      [merchantId]
    );
    let feedbackData = [];
    if (feedbackResult.length > 0) {
      feedbackData = feedbackResult[0].values.map(row => {
        const obj = {};
        feedbackResult[0].columns.forEach((col, i) => { obj[col] = row[i]; });
        return obj;
      });
    }

    // Compute this merchant's score using active profile
    const allScores = computeActiveScores();
    const merchantScore = allScores.merchants.find(m => m.merchant_id === merchantId);

    // Build monthly sales trend
    const monthlyData = {};
    for (const row of salesData) {
      const m = row.month || 'unknown';
      if (!monthlyData[m]) monthlyData[m] = { month: m, revenue: 0, transactions: 0, products: 0 };
      if (row.category === 'sales') {
        monthlyData[m].revenue += (row.record_count || 0) * (row.avg_amount || 0) / 100;
        monthlyData[m].transactions += row.record_count || 0;
      }
      if (row.category === 'products') {
        monthlyData[m].products += row.record_count || 0;
      }
    }
    const salesTrend = Object.values(monthlyData).sort((a, b) => a.month.localeCompare(b.month));

    // Build fulfillment mix for latest month
    const latestMonth = salesTrend.length > 0 ? salesTrend[salesTrend.length - 1].month : null;
    const fulfillmentMix = salesData
      .filter(r => r.month === latestMonth && r.category === 'fulfillments')
      .map(r => ({ sub_group: r.sub_group || 'unknown', count: r.record_count || 0 }));

    // Build payment methods for latest month
    const paymentMethods = salesData
      .filter(r => r.month === latestMonth && r.category === 'payments')
      .map(r => ({
        method: r.sub_group || 'unknown',
        count: r.record_count || 0,
        avg_amount: (r.avg_amount || 0) / 100,
        channel: r.channel
      }));

    // Get account performance time series
    const perfResult = db.exec(
      'SELECT * FROM hubspot_account_performance WHERE merchant_id = ? ORDER BY month',
      [merchantId]
    );
    let accountPerformance = [];
    if (perfResult.length > 0) {
      accountPerformance = perfResult[0].values.map(row => {
        const obj = {};
        perfResult[0].columns.forEach((col, i) => { obj[col] = row[i]; });
        return obj;
      });
    }

    res.json({
      profile,
      score: merchantScore || null,
      salesTrend,
      fulfillmentMix,
      paymentMethods,
      feedback: feedbackData,
      salesData,
      accountPerformance
    });
  } catch (err) { next(err); }
});

module.exports = router;
