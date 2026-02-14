const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
const { computeActiveScores } = require('../services/scoring-engine');

// GET /api/mismatches — merchants where score doesn't match package tier
router.get('/', (req, res, next) => {
  try {
    const result = computeActiveScores();

    // Categorize mismatches
    const undermonetized = []; // High score (Charlie), low-tier package
    const overpaying = [];     // Low score (Sam), high-tier package
    const aligned = [];
    const transitional = [];

    for (const m of result.merchants) {
      if (!m.billing_package) {
        aligned.push(m); // No package info, can't classify
        continue;
      }

      const pkgLower = m.billing_package.toLowerCase();
      const isHighTierPkg = pkgLower.includes('professional') || pkgLower.includes('pro');
      const isLowTierPkg = pkgLower.includes('lite') || pkgLower.includes('local') || pkgLower.includes('basic');

      if (m.persona === 'Charlie' && isLowTierPkg) {
        undermonetized.push(m);
      } else if (m.persona === 'Sam' && isHighTierPkg) {
        overpaying.push(m);
      } else if (m.persona === 'Transitional') {
        transitional.push(m);
      } else {
        aligned.push(m);
      }
    }

    // Calculate revenue at risk/opportunity for each group
    const calcRevenue = (merchants) => merchants.reduce((sum, m) => {
      return sum + (m.signals.online_revenue ? m.signals.online_revenue.raw : 0);
    }, 0);

    res.json({
      undermonetized: {
        label: 'Undermonetized Charlies',
        description: 'High score, low-tier package — upgrade opportunity',
        count: undermonetized.length,
        revenue: calcRevenue(undermonetized),
        merchants: undermonetized
      },
      overpaying: {
        label: 'Overpaying Sams',
        description: 'Low score, high-tier package — downgrade/cancellation risk',
        count: overpaying.length,
        revenue: calcRevenue(overpaying),
        merchants: overpaying
      },
      aligned: {
        label: 'Aligned',
        description: 'Score matches package tier',
        count: aligned.length,
        revenue: calcRevenue(aligned),
        merchants: aligned
      },
      transitional: {
        label: 'Transitional',
        description: 'Middle zone — worth monitoring',
        count: transitional.length,
        revenue: calcRevenue(transitional),
        merchants: transitional
      },
      total: result.merchants.length
    });
  } catch (err) { next(err); }
});

module.exports = router;
