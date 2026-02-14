const express = require('express');
const router = express.Router();
const { getDb, saveDb } = require('../db');
const { aggregateRevenue, PACKAGE_PRICING, PACKAGE_SHORT } = require('../services/revenue-aggregator');

/**
 * GET /api/scenarios/baseline
 * Current merchant distribution and revenue by package tier
 */
router.get('/baseline', (req, res, next) => {
  try {
    const { merchants, byPackage, byPersona, totals } = aggregateRevenue();

    // Build baseline tiers — subscription revenue only (Workstand's revenue)
    const tiers = byPackage.map(pkg => ({
      package: pkg.package,
      shortName: pkg.shortName,
      price: pkg.price,
      count: pkg.count,
      sam: pkg.sam,
      charlie: pkg.charlie,
      transitional: pkg.transitional,
      monthlyTotalRevenue: pkg.totalSubscriptionRevenue,
      annualTotalRevenue: Math.round(pkg.totalSubscriptionRevenue * 12)
    }));

    const personaSummary = {};
    for (const [key, p] of Object.entries(byPersona)) {
      personaSummary[key] = {
        count: p.count,
        merchantShare: p.merchantShare,
        revenueShare: p.subscriptionRevenueShare,
        annualRevenue: Math.round(p.totalSubscriptionRevenue * 12)
      };
    }

    res.json({
      tiers,
      personaSummary,
      totals: {
        totalMerchants: totals.totalMerchants,
        monthlyRevenue: totals.totalSubscriptionRevenue,
        annualRevenue: Math.round(totals.totalSubscriptionRevenue * 12)
      },
      pricing: PACKAGE_PRICING,
      pricingShort: PACKAGE_SHORT
    });
  } catch (err) { next(err); }
});

/**
 * POST /api/scenarios/calculate
 * Body: { priceChanges: { "Professional Website Package": 749, ... },
 *         elasticity: { Sam: 0.05, Charlie: 0.02, Transitional: 0.03 },
 *         newTier: { name, price, scoreMin, scoreMax } (optional) }
 *
 * Elasticity = fraction of merchants lost per 10% price increase
 */
router.post('/calculate', (req, res, next) => {
  try {
    const { priceChanges = {}, elasticity = {}, newTier } = req.body;
    const { merchants, byPackage, totals } = aggregateRevenue();

    const defaultElasticity = { Sam: 0.05, Charlie: 0.02, Transitional: 0.03 };
    const elas = { ...defaultElasticity, ...elasticity };

    // Group merchants by package
    const merchantsByPkg = {};
    for (const m of merchants) {
      const pkg = m.billing_package || 'Unknown';
      if (!merchantsByPkg[pkg]) merchantsByPkg[pkg] = [];
      merchantsByPkg[pkg].push(m);
    }

    const projectedTiers = [];
    let totalProjectedMonthly = 0;
    let totalProjectedMerchants = 0;
    const merchantChanges = {};

    for (const pkg of byPackage) {
      const oldPrice = pkg.price;
      const newPrice = priceChanges[pkg.package] !== undefined
        ? priceChanges[pkg.package]
        : oldPrice;
      const pctChange = oldPrice > 0 ? (newPrice - oldPrice) / oldPrice : 0;

      const pkgMerchants = merchantsByPkg[pkg.package] || [];

      // Project per-persona churn based on elasticity
      let projectedSam = pkg.sam;
      let projectedCharlie = pkg.charlie;
      let projectedTransitional = pkg.transitional;

      if (pctChange !== 0) {
        // elasticity * pctChange * 10 gives the fraction lost
        // e.g. 5% elasticity * 15% price increase * 10 = 7.5% churn
        projectedSam = Math.max(0, Math.round(pkg.sam * (1 - elas.Sam * pctChange * 10)));
        projectedCharlie = Math.max(0, Math.round(pkg.charlie * (1 - elas.Charlie * pctChange * 10)));
        projectedTransitional = Math.max(0, Math.round(pkg.transitional * (1 - elas.Transitional * pctChange * 10)));
      }

      const projectedCount = projectedSam + projectedCharlie + projectedTransitional;

      // Projected subscription revenue = projected merchants * new price
      const projectedSubRevenue = projectedCount * newPrice;

      totalProjectedMonthly += projectedSubRevenue;
      totalProjectedMerchants += projectedCount;

      merchantChanges[pkg.package] = {
        lost: pkg.count - projectedCount,
        retained: projectedCount
      };

      projectedTiers.push({
        package: pkg.package,
        shortName: pkg.shortName,
        oldPrice,
        newPrice,
        priceChange: newPrice - oldPrice,
        priceChangePct: oldPrice > 0 ? Math.round(pctChange * 1000) / 10 : 0,
        originalCount: pkg.count,
        projectedCount,
        sam: projectedSam,
        charlie: projectedCharlie,
        transitional: projectedTransitional,
        originalSam: pkg.sam,
        originalCharlie: pkg.charlie,
        originalTransitional: pkg.transitional,
        monthlyTotalRevenue: projectedSubRevenue,
        annualTotalRevenue: Math.round(projectedSubRevenue * 12),
        originalMonthlyRevenue: pkg.totalSubscriptionRevenue,
        revenueDelta: projectedSubRevenue - pkg.totalSubscriptionRevenue
      });
    }

    // Handle new tier (optional)
    let newTierResult = null;
    if (newTier && newTier.name && newTier.price != null) {
      const { name, price, scoreMin = 0, scoreMax = 100 } = newTier;

      // Find merchants in adjacent tiers whose scores fall in range
      const eligibleMerchants = merchants.filter(
        m => m.score >= scoreMin && m.score <= scoreMax
      );

      // Model: 15% of eligible merchants migrate to new tier
      const migrationRate = 0.15;
      const migratingCount = Math.round(eligibleMerchants.length * migrationRate);

      // Sort eligible by score proximity to midpoint of range
      const midpoint = (scoreMin + scoreMax) / 2;
      const sorted = eligibleMerchants
        .map(m => ({ ...m, dist: Math.abs(m.score - midpoint) }))
        .sort((a, b) => a.dist - b.dist);
      const migrating = sorted.slice(0, migratingCount);

      const migratedSam = migrating.filter(m => m.persona === 'Sam').length;
      const migratedCharlie = migrating.filter(m => m.persona === 'Charlie').length;
      const migratedTransitional = migrating.filter(m => m.persona === 'Transitional').length;

      const newTierSubRevenue = migratingCount * price;

      // Calculate cannibalization from existing tiers (subscription revenue only)
      const cannibalization = {};
      for (const m of migrating) {
        const pkg = m.billing_package || 'Unknown';
        if (!cannibalization[pkg]) cannibalization[pkg] = { lost: 0, lostRevenue: 0 };
        cannibalization[pkg].lost++;
        cannibalization[pkg].lostRevenue += m.subscriptionRevenue;
      }

      // Net impact: new tier subscription revenue minus lost subscription revenue
      const totalCannibalized = Object.values(cannibalization).reduce((s, c) => s + c.lostRevenue, 0);

      newTierResult = {
        name,
        price,
        scoreRange: [scoreMin, scoreMax],
        eligibleMerchants: eligibleMerchants.length,
        projectedMigrants: migratingCount,
        sam: migratedSam,
        charlie: migratedCharlie,
        transitional: migratedTransitional,
        monthlyRevenue: newTierSubRevenue,
        annualRevenue: Math.round(newTierSubRevenue * 12),
        cannibalization,
        netMonthlyImpact: Math.round(newTierSubRevenue - totalCannibalized)
      };

      totalProjectedMonthly += newTierResult.netMonthlyImpact;
      totalProjectedMerchants += migratingCount;
    }

    const baselineMonthly = totals.totalSubscriptionRevenue;

    res.json({
      tiers: projectedTiers,
      newTier: newTierResult,
      totals: {
        baselineMonthlyRevenue: baselineMonthly,
        baselineAnnualRevenue: Math.round(baselineMonthly * 12),
        projectedMonthlyRevenue: Math.round(totalProjectedMonthly),
        projectedAnnualRevenue: Math.round(totalProjectedMonthly * 12),
        deltaMonthly: Math.round(totalProjectedMonthly - baselineMonthly),
        deltaAnnual: Math.round((totalProjectedMonthly - baselineMonthly) * 12),
        deltaPct: baselineMonthly > 0
          ? Math.round((totalProjectedMonthly - baselineMonthly) / baselineMonthly * 1000) / 10
          : 0,
        baselineMerchants: totals.totalMerchants,
        projectedMerchants: totalProjectedMerchants,
        merchantDelta: totalProjectedMerchants - totals.totalMerchants
      },
      merchantChanges,
      config: { priceChanges, elasticity: elas, newTier: newTier || null }
    });
  } catch (err) { next(err); }
});

/**
 * GET /api/scenarios — list saved scenarios
 */
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const results = db.exec('SELECT id, name, config, results, created_at FROM pricing_scenarios ORDER BY created_at DESC');
    if (!results.length) return res.json([]);

    const rows = results[0].values.map(r => ({
      id: r[0],
      name: r[1],
      config: JSON.parse(r[2]),
      results: r[3] ? JSON.parse(r[3]) : null,
      created_at: r[4]
    }));
    res.json(rows);
  } catch (err) { next(err); }
});

/**
 * POST /api/scenarios — save a scenario
 */
router.post('/', (req, res, next) => {
  try {
    const { name, config, results } = req.body;
    if (!name || !config) {
      return res.status(400).json({ error: 'name and config are required' });
    }
    const db = getDb();
    db.run(
      'INSERT INTO pricing_scenarios (name, config, results) VALUES (?, ?, ?)',
      [name, JSON.stringify(config), results ? JSON.stringify(results) : null]
    );
    saveDb();

    const idResult = db.exec('SELECT last_insert_rowid()');
    const id = idResult[0].values[0][0];

    res.json({ id, name, created_at: new Date().toISOString() });
  } catch (err) { next(err); }
});

/**
 * DELETE /api/scenarios/:id — delete a saved scenario
 */
router.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    db.run('DELETE FROM pricing_scenarios WHERE id = ?', [parseInt(req.params.id)]);
    saveDb();
    res.json({ success: true });
  } catch (err) { next(err); }
});

module.exports = router;
