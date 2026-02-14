const express = require('express');
const router = express.Router();
const { getDb } = require('../db');

// Helper: parse "X months" or "X.Y months" tenure string to months
function parseMonthsTenure(val) {
  if (!val) return null;
  const match = String(val).match(/([\d.]+)\s*month/i);
  if (match) return parseFloat(match[1]);
  // Try "X years" format
  const yearMatch = String(val).match(/([\d.]+)\s*year/i);
  if (yearMatch) return parseFloat(yearMatch[1]) * 12;
  return null;
}

// Tenure bucket from months
function tenureBucket(months) {
  if (months === null) return 'Unknown';
  if (months < 6) return '< 6 months';
  if (months < 12) return '6-12 months';
  if (months < 24) return '1-2 years';
  if (months < 60) return '2-5 years';
  return '5+ years';
}

// Revenue bucket from avg monthly online sales
function revenueBucket(val) {
  if (val === null || val === undefined) return 'Unknown';
  if (val <= 0) return '$0';
  if (val < 100) return '$1-$99';
  if (val < 500) return '$100-$499';
  if (val < 1000) return '$500-$999';
  if (val < 5000) return '$1K-$5K';
  return '$5K+';
}

// GET /api/cancellations — all rows for table display
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const { search, startDate, endDate } = req.query;

    let query = 'SELECT * FROM cancellations WHERE 1=1';
    const params = [];

    if (search) {
      query += ' AND (company_name LIKE ? OR cancellation_notes LIKE ? OR billing_package LIKE ?)';
      const q = `%${search}%`;
      params.push(q, q, q);
    }
    if (startDate) {
      query += ' AND cancellation_date >= ?';
      params.push(startDate);
    }
    if (endDate) {
      query += ' AND cancellation_date <= ?';
      params.push(endDate + '-31');
    }

    query += ' ORDER BY cancellation_date DESC';

    const result = db.exec(query, params);
    if (result.length === 0) return res.json([]);

    const rows = result[0].values.map(row => {
      const obj = {};
      result[0].columns.forEach((col, i) => { obj[col] = row[i]; });
      return obj;
    });

    res.json(rows);
  } catch (err) { next(err); }
});

// GET /api/cancellations/analytics — pre-computed analytics
router.get('/analytics', (req, res, next) => {
  try {
    const db = getDb();
    const { startDate, endDate } = req.query;

    let query = 'SELECT * FROM cancellations WHERE 1=1';
    const params = [];
    if (startDate) {
      query += ' AND cancellation_date >= ?';
      params.push(startDate);
    }
    if (endDate) {
      query += ' AND cancellation_date <= ?';
      params.push(endDate + '-31');
    }

    const result = db.exec(query, params);
    if (result.length === 0) {
      return res.json({
        totals: { count: 0, avgRevenue: 0, avgTenureMonths: 0, repeatCancellers: 0 },
        byPackage: [], byMonth: [], byIcpTier: [], byWebsiteSolution: [],
        serviceUsage: [], tenureDistribution: [], revenueDistribution: []
      });
    }

    const rows = result[0].values.map(row => {
      const obj = {};
      result[0].columns.forEach((col, i) => { obj[col] = row[i]; });
      return obj;
    });

    const total = rows.length;

    // Totals
    let totalRevenue = 0;
    let revenueCount = 0;
    let totalTenure = 0;
    let tenureCount = 0;
    let repeatCancellers = 0;

    for (const r of rows) {
      if (r.avg_monthly_online_sales != null) {
        totalRevenue += r.avg_monthly_online_sales;
        revenueCount++;
      }
      const months = parseMonthsTenure(r.time_as_client);
      if (months !== null) {
        totalTenure += months;
        tenureCount++;
      }
      if (r.times_canceled && r.times_canceled > 1) {
        repeatCancellers++;
      }
    }

    const totals = {
      count: total,
      avgRevenue: revenueCount > 0 ? Math.round(totalRevenue / revenueCount) : 0,
      avgTenureMonths: tenureCount > 0 ? Math.round(totalTenure / tenureCount * 10) / 10 : 0,
      repeatCancellers
    };

    // By Package
    const packageMap = {};
    for (const r of rows) {
      const pkg = r.billing_package || 'Unknown';
      if (!packageMap[pkg]) packageMap[pkg] = { count: 0, revenue: 0, revenueN: 0, tenure: 0, tenureN: 0 };
      packageMap[pkg].count++;
      if (r.avg_monthly_online_sales != null) {
        packageMap[pkg].revenue += r.avg_monthly_online_sales;
        packageMap[pkg].revenueN++;
      }
      const months = parseMonthsTenure(r.time_as_client);
      if (months !== null) {
        packageMap[pkg].tenure += months;
        packageMap[pkg].tenureN++;
      }
    }
    const byPackage = Object.entries(packageMap)
      .map(([pkg, v]) => ({
        package: pkg,
        count: v.count,
        avgRevenue: v.revenueN > 0 ? Math.round(v.revenue / v.revenueN) : 0,
        avgTenureMonths: v.tenureN > 0 ? Math.round(v.tenure / v.tenureN * 10) / 10 : 0
      }))
      .sort((a, b) => b.count - a.count);

    // By Month
    const monthMap = {};
    for (const r of rows) {
      if (!r.cancellation_date) continue;
      // Extract YYYY-MM from date string (handles M/D/YYYY, YYYY-MM-DD, etc.)
      let month;
      const parts = r.cancellation_date.split('/');
      if (parts.length === 3) {
        // M/D/YYYY format
        const yr = parts[2].length === 2 ? '20' + parts[2] : parts[2];
        month = `${yr}-${parts[0].padStart(2, '0')}`;
      } else if (r.cancellation_date.includes('-')) {
        month = r.cancellation_date.substring(0, 7);
      } else {
        continue;
      }
      monthMap[month] = (monthMap[month] || 0) + 1;
    }
    const byMonth = Object.entries(monthMap)
      .map(([month, count]) => ({ month, count }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // By ICP Tier
    const tierMap = {};
    for (const r of rows) {
      const tier = r.icp_tier || 'Unknown';
      tierMap[tier] = (tierMap[tier] || 0) + 1;
    }
    const byIcpTier = Object.entries(tierMap)
      .map(([tier, count]) => ({ tier, count }))
      .sort((a, b) => b.count - a.count);

    // By Website Solution
    const solutionMap = {};
    for (const r of rows) {
      const sol = r.website_solution || 'Unknown';
      solutionMap[sol] = (solutionMap[sol] || 0) + 1;
    }
    const byWebsiteSolution = Object.entries(solutionMap)
      .map(([solution, count]) => ({ solution, count }))
      .sort((a, b) => b.count - a.count);

    // Service Usage at cancellation — % with each service active
    const services = [
      { key: 'marketing_agency_client', label: 'Marketing Agency' },
      { key: 'digital_ads_client', label: 'Digital Ads' },
      { key: 'workstand_iq_client', label: 'Workstand IQ' },
      { key: 'pos_current', label: 'POS' },
      { key: 'shopping_cart_active', label: 'Shopping Cart' }
    ];
    const serviceUsage = services.map(svc => {
      const yesCount = rows.filter(r => {
        const val = r[svc.key];
        return val && String(val).toLowerCase() === 'yes';
      }).length;
      return {
        service: svc.label,
        count: yesCount,
        pct: total > 0 ? Math.round(yesCount / total * 100) : 0
      };
    });

    // Tenure distribution
    const tenureBuckets = {};
    const bucketOrder = ['< 6 months', '6-12 months', '1-2 years', '2-5 years', '5+ years', 'Unknown'];
    for (const b of bucketOrder) tenureBuckets[b] = 0;
    for (const r of rows) {
      const months = parseMonthsTenure(r.time_as_client);
      const bucket = tenureBucket(months);
      tenureBuckets[bucket] = (tenureBuckets[bucket] || 0) + 1;
    }
    const tenureDistribution = bucketOrder
      .filter(b => tenureBuckets[b] > 0)
      .map(b => ({ bucket: b, count: tenureBuckets[b] }));

    // Revenue distribution
    const revBuckets = {};
    const revOrder = ['$0', '$1-$99', '$100-$499', '$500-$999', '$1K-$5K', '$5K+', 'Unknown'];
    for (const b of revOrder) revBuckets[b] = 0;
    for (const r of rows) {
      const bucket = revenueBucket(r.avg_monthly_online_sales);
      revBuckets[bucket] = (revBuckets[bucket] || 0) + 1;
    }
    const revenueDistribution = revOrder
      .filter(b => revBuckets[b] > 0)
      .map(b => ({ bucket: b, count: revBuckets[b] }));

    res.json({
      totals,
      byPackage,
      byMonth,
      byIcpTier,
      byWebsiteSolution,
      serviceUsage,
      tenureDistribution,
      revenueDistribution
    });
  } catch (err) { next(err); }
});

module.exports = router;
