const express = require('express');
const router = express.Router();
const { computeActiveScores } = require('../services/scoring-engine');

// Monthly subscription costs by package name (from paid package breakdown)
const PACKAGE_PRICING = {
  'Professional Website Package': 649,
  'Local Website Package': 359,
  'Basic Website Package': 249,
  'Retail Package': 199,
  'Lite Website Package': 49,
  'Free Buy Local Now Services Account': 0
};

function getPackagePrice(packageName) {
  if (!packageName) return null;
  return PACKAGE_PRICING[packageName] ?? null;
}

// Simple linear regression helper: returns { slope, intercept, r2 }
function linearRegression(points, xKey, yKey) {
  const n = points.length;
  if (n < 2) return { slope: 0, intercept: 0, r2: 0 };

  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
  for (const p of points) {
    const x = p[xKey], y = p[yKey];
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumX2 += x * x;
  }
  const denom = n * sumX2 - sumX * sumX;
  const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const intercept = denom !== 0 ? (sumY - slope * sumX) / n : 0;

  const meanY = sumY / n;
  let ssTot = 0, ssRes = 0;
  for (const p of points) {
    const predicted = slope * p[xKey] + intercept;
    ssTot += (p[yKey] - meanY) ** 2;
    ssRes += (p[yKey] - predicted) ** 2;
  }
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;

  return { slope, intercept, r2: Math.round(r2 * 1000) / 1000 };
}

// GET /api/pricing/assessment — scatter: score (x) vs avg monthly revenue (y), grouped by package
router.get('/assessment', (req, res, next) => {
  try {
    const result = computeActiveScores();

    const points = [];
    for (const m of result.merchants) {
      const price = getPackagePrice(m.billing_package);
      if (price === null) continue;

      points.push({
        merchant_id: m.merchant_id,
        name: m.name,
        domain: m.domain,
        billing_package: m.billing_package,
        subscription_cost: price,
        avg_monthly_revenue: m.avgOnlineSalesPerMonth || 0,
        score: m.score,
        persona: m.persona,
        mismatch: m.mismatch
      });
    }

    // Overall regression: subscription_cost vs avg_monthly_revenue
    const overallRegression = linearRegression(points, 'subscription_cost', 'avg_monthly_revenue');

    // Per-package regressions: subscription_cost vs avg_monthly_revenue
    const byPackage = {};
    for (const p of points) {
      const pkg = p.billing_package;
      if (!byPackage[pkg]) byPackage[pkg] = [];
      byPackage[pkg].push(p);
    }

    const packageRegressions = {};
    const packageStats = {};
    for (const [pkg, pkgPoints] of Object.entries(byPackage)) {
      const reg = linearRegression(pkgPoints, 'subscription_cost', 'avg_monthly_revenue');
      const costs = pkgPoints.map(p => p.subscription_cost);
      packageRegressions[pkg] = {
        ...reg,
        minX: Math.min(...costs),
        maxX: Math.max(...costs),
        count: pkgPoints.length
      };

      const totalRev = pkgPoints.reduce((s, p) => s + p.avg_monthly_revenue, 0);
      packageStats[pkg] = {
        package: pkg,
        price: PACKAGE_PRICING[pkg],
        count: pkgPoints.length,
        totalRevenue: totalRev,
        avgRevenue: Math.round(totalRev / pkgPoints.length),
        sam: pkgPoints.filter(p => p.persona === 'Sam').length,
        charlie: pkgPoints.filter(p => p.persona === 'Charlie').length,
        transitional: pkgPoints.filter(p => p.persona === 'Transitional').length
      };
    }

    res.json({
      points,
      overallRegression,
      packageRegressions,
      packageStats: Object.values(packageStats).sort((a, b) => a.price - b.price),
      pricing: PACKAGE_PRICING
    });
  } catch (err) { next(err); }
});

module.exports = router;
