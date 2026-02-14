const { getDb } = require('../db');

// Signal definitions — 6 consolidated signals for Sam/Charlie scoring
const SIGNAL_DEFINITIONS = [
  { name: 'online_revenue', label: 'Online Revenue', category: 'Scale',
    description: 'Total dollar volume of online sales.' },
  { name: 'shipping_sophistication', label: 'Shipping Sophistication', category: 'Fulfillment',
    description: 'Composite: ship-to-consumer ratio, fulfillment diversity, and premium shipping options (0-10).' },
  { name: 'payment_sophistication', label: 'Payment Sophistication', category: 'Payments',
    description: 'Composite: payment method count, modern payments, financing, gateway, minus legacy penalty (0-9).' },
  { name: 'instore_dependence', label: 'In-Store Dependence', category: 'Channel',
    description: 'Ratio of online to total sales. Higher = more online-focused (Charlie-leaning).' },
  { name: 'platform_engagement', label: 'Platform Engagement', category: 'Engagement',
    description: 'Count of Workstand services and integrations used (0-6).' },
  { name: 'avg_order_value', label: 'Average Order Value', category: 'Scale',
    description: 'Average dollar amount per online sale.' },
  { name: 'location_count', label: 'Number of Locations', category: 'Scale',
    description: 'Number of physical store locations. More locations indicates a larger retail footprint.' }
];

function getSignalDefinitions() {
  return SIGNAL_DEFINITIONS;
}

function deriveSignalsForMerchant(merchantId, salesRows, merchantProfile) {
  const signals = {};

  // --- Online Revenue ---
  const onlineSales = salesRows.filter(r => r.category === 'sales' && r.channel === 'Online');
  signals.online_revenue = onlineSales.reduce((sum, r) => sum + ((r.record_count || 0) * (r.avg_amount || 0)), 0) / 100;

  // --- Shipping Sophistication (0-10 composite) ---
  const fulfillments = salesRows.filter(r => r.category === 'fulfillments');
  const totalFulfillments = fulfillments.reduce((sum, r) => sum + (r.record_count || 0), 0);

  // Ship ratio component (0-5 points)
  const shippedCount = fulfillments
    .filter(r => r.sub_group && (r.sub_group.startsWith('ship_') || r.sub_group === 'home_delivery'))
    .reduce((sum, r) => sum + (r.record_count || 0), 0);
  const shipRatioPoints = totalFulfillments > 0 ? (shippedCount / totalFulfillments) * 5 : 0;

  // Diversity component (0-3 points)
  const distinctMethods = new Set(fulfillments.map(r => r.sub_group).filter(Boolean));
  const diversityPoints = Math.min(3, distinctMethods.size);

  // Premium shipping bonus (0-2 points)
  const hasExpedited = fulfillments.some(r => r.sub_group && r.sub_group.startsWith('ship_air'));
  const hasHomeDelivery = fulfillments.some(r => r.sub_group === 'home_delivery' && r.record_count > 0);
  const premiumPoints = (hasExpedited ? 1 : 0) + (hasHomeDelivery ? 1 : 0);

  signals.shipping_sophistication = shipRatioPoints + diversityPoints + premiumPoints;

  // --- Payment Sophistication (0-9 composite) ---
  const payments = salesRows.filter(r => r.category === 'payments');
  const distinctPayments = new Set(payments.map(r => r.sub_group).filter(Boolean));
  const paymentNames = Array.from(distinctPayments).map(p => p.toLowerCase());

  const methodPoints = Math.min(3, distinctPayments.size / 2);
  const modernPoints = paymentNames.some(p => p.includes('apple pay') || p.includes('google pay')) ? 2 : 0;
  const financingPoints = paymentNames.some(p => p.includes('financ') || p.includes('synchrony')) ? 2 : 0;
  const authnetPoints = paymentNames.some(p => p.includes('authorize') || p.includes('auth.net') || p.includes('authnet')) ? 2 : 0;

  const manualPatterns = ['call with card', 'pay at pickup', 'balance due'];
  const hasManual = paymentNames.some(p => manualPatterns.some(m => p.includes(m)));
  const totalPaymentCount = payments.reduce((s, r) => s + (r.record_count || 0), 0);
  const cashRow = payments.find(r => r.sub_group && r.sub_group.toLowerCase() === 'cash');
  const cashDominant = cashRow && totalPaymentCount > 0 && (cashRow.record_count || 0) / totalPaymentCount > 0.5;
  const legacyPenalty = (hasManual || cashDominant) ? -1 : 0;

  signals.payment_sophistication = Math.max(0, methodPoints + modernPoints + financingPoints + authnetPoints + legacyPenalty);

  // --- In-Store Dependence (inverted: 1 = all online, 0 = all in-store) ---
  const allSales = salesRows.filter(r => r.category === 'sales');
  const totalSalesCount = allSales.reduce((sum, r) => sum + (r.record_count || 0), 0);
  const instoreSalesCount = allSales
    .filter(r => r.channel === 'Instore')
    .reduce((sum, r) => sum + (r.record_count || 0), 0);
  signals.instore_dependence = totalSalesCount > 0 ? 1 - (instoreSalesCount / totalSalesCount) : 0;

  // --- Platform Engagement (0-6 count) ---
  if (merchantProfile) {
    const serviceCount = [
      merchantProfile.marketing_agency_client,
      merchantProfile.workstand_iq_client,
      merchantProfile.digital_ads_client,
      merchantProfile.using_retail_pos
    ].filter(v => v === 1 || v === true).length;

    const hasExternalPos = (merchantProfile.pos_system && merchantProfile.pos_system.trim()) ? 1 : 0;
    const hasSupplierFulfillment = (merchantProfile.supplier_fulfillment &&
      merchantProfile.supplier_fulfillment.trim() &&
      merchantProfile.supplier_fulfillment !== 'NULL') ? 1 : 0;

    signals.platform_engagement = serviceCount + hasExternalPos + hasSupplierFulfillment;
  } else {
    signals.platform_engagement = 0;
  }

  // --- Average Order Value (online only) ---
  signals.avg_order_value = onlineSales.length > 0
    ? onlineSales.reduce((sum, r) => sum + (r.avg_amount || 0), 0) / onlineSales.length / 100
    : 0;

  // --- Number of Locations ---
  signals.location_count = merchantProfile ? (merchantProfile.store_count || 0) : 0;

  return signals;
}

function computeScores(weights, threshold, transitionalEnabled, transitionalLower, transitionalUpper) {
  const db = getDb();

  // Get the most recent month of sales data
  const monthResult = db.exec('SELECT DISTINCT month FROM sales_activity ORDER BY month DESC LIMIT 1');
  const latestMonth = monthResult.length > 0 && monthResult[0].values.length > 0
    ? monthResult[0].values[0][0]
    : null;

  // Score all paid clients (merchants with paid_client = 1 in HubSpot)
  const allMerchantIds = new Set();

  const paidMids = db.exec('SELECT merchant_id FROM merchants WHERE paid_client = 1');
  if (paidMids.length > 0) {
    paidMids[0].values.forEach(r => allMerchantIds.add(r[0]));
  }

  // Derive raw signals for all merchants
  const allSignals = {};
  for (const mid of allMerchantIds) {
    // Get sales rows for this merchant (latest month if available)
    const salesResult = latestMonth
      ? db.exec(
          'SELECT category, channel, sub_group, record_count, avg_amount FROM sales_activity WHERE merchant_id = ? AND month = ?',
          [mid, latestMonth]
        )
      : db.exec(
          'SELECT category, channel, sub_group, record_count, avg_amount FROM sales_activity WHERE merchant_id = ?',
          [mid]
        );
    const salesRows = salesResult.length > 0
      ? salesResult[0].values.map(r => ({
          category: r[0], channel: r[1], sub_group: r[2], record_count: r[3], avg_amount: r[4]
        }))
      : [];

    // Get merchant profile
    const profileResult = db.exec('SELECT * FROM merchants WHERE merchant_id = ?', [mid]);
    let profile = null;
    if (profileResult.length > 0 && profileResult[0].values.length > 0) {
      const cols = profileResult[0].columns;
      const vals = profileResult[0].values[0];
      profile = {};
      cols.forEach((col, i) => { profile[col] = vals[i]; });
    }

    allSignals[mid] = deriveSignalsForMerchant(mid, salesRows, profile);
  }

  // Normalize signals across the population (min-max)
  const signalNames = SIGNAL_DEFINITIONS.map(s => s.name);
  const normalizedSignals = {};
  const signalRanges = {};

  for (const sigName of signalNames) {
    const values = Object.values(allSignals).map(s => s[sigName] || 0);
    const min = Math.min(...values);
    const max = Math.max(...values);
    signalRanges[sigName] = { min, max };

    for (const mid of allMerchantIds) {
      if (!normalizedSignals[mid]) normalizedSignals[mid] = {};
      const raw = allSignals[mid][sigName] || 0;
      normalizedSignals[mid][sigName] = max > min ? (raw - min) / (max - min) : 0;
    }
  }

  // Compute weighted scores
  const scoredMerchants = [];
  for (const mid of allMerchantIds) {
    let weightedSum = 0;
    let weightTotal = 0;
    const signalContributions = {};

    for (const sigName of signalNames) {
      const weight = weights[sigName] !== undefined ? weights[sigName] : 5;
      if (weight === 0) continue;

      const normalizedVal = normalizedSignals[mid][sigName] || 0;
      const contribution = normalizedVal * weight;
      weightedSum += contribution;
      weightTotal += weight;

      signalContributions[sigName] = {
        raw: allSignals[mid][sigName] || 0,
        normalized: normalizedVal,
        weight,
        contribution
      };
    }

    const score = weightTotal > 0 ? (weightedSum / weightTotal) * 100 : 0;

    // Classify
    let persona;
    if (transitionalEnabled && transitionalLower !== undefined && transitionalUpper !== undefined) {
      if (score >= transitionalUpper) persona = 'Charlie';
      else if (score <= transitionalLower) persona = 'Sam';
      else persona = 'Transitional';
    } else {
      persona = score >= threshold ? 'Charlie' : 'Sam';
    }

    // Get merchant name and package
    const profileResult = db.exec(
      'SELECT name, domain, billing_package, ideal_customer_profile_tier, subscription_billing_after_coupon, store_count, pos_system FROM merchants WHERE merchant_id = ?',
      [mid]
    );
    let name = `Merchant ${mid}`;
    let domain = null;
    let billingPackage = null;
    let tier = null;
    let subscriptionAmount = null;
    let storeCount = null;
    let posSystem = null;
    if (profileResult.length > 0 && profileResult[0].values.length > 0) {
      const v = profileResult[0].values[0];
      name = v[0] || name;
      domain = v[1];
      billingPackage = v[2];
      tier = v[3];
      subscriptionAmount = v[4];
      storeCount = v[5];
      posSystem = v[6];
    }

    // Detect mismatch between score/persona and billing package
    let mismatch = null;
    if (billingPackage) {
      const pkgLower = billingPackage.toLowerCase();
      const isHighTierPkg = pkgLower.includes('professional') || pkgLower.includes('pro');
      const isLowTierPkg = pkgLower.includes('lite') || pkgLower.includes('local') || pkgLower.includes('basic');

      if (persona === 'Charlie' && isLowTierPkg) {
        mismatch = 'undermonetized';
      } else if (persona === 'Sam' && isHighTierPkg) {
        mismatch = 'overpaying';
      }
    }

    // Compute per-month averages for online sales volume and shipped orders
    const merchantSalesResult = latestMonth
      ? db.exec(
          'SELECT month, category, channel, sub_group, record_count, avg_amount FROM sales_activity WHERE merchant_id = ?',
          [mid]
        )
      : db.exec(
          'SELECT month, category, channel, sub_group, record_count, avg_amount FROM sales_activity WHERE merchant_id = ?',
          [mid]
        );
    const allSalesRows = merchantSalesResult.length > 0
      ? merchantSalesResult[0].values.map(r => ({
          month: r[0], category: r[1], channel: r[2], sub_group: r[3], record_count: r[4], avg_amount: r[5]
        }))
      : [];

    // Determine 12-month cutoff from latest month in this merchant's data
    const allMonths = allSalesRows.map(r => r.month).filter(Boolean).sort();
    const merchantLatest = allMonths.length > 0 ? allMonths[allMonths.length - 1] : null;
    let cutoff12mo = null;
    if (merchantLatest) {
      const [y, m] = merchantLatest.split('-').map(Number);
      const cutoffDate = new Date(y, m - 1 - 11, 1); // 12 months back (inclusive of latest)
      cutoff12mo = `${cutoffDate.getFullYear()}-${String(cutoffDate.getMonth() + 1).padStart(2, '0')}`;
    }
    const last12moRows = cutoff12mo
      ? allSalesRows.filter(r => r.month && r.month >= cutoff12mo)
      : allSalesRows;

    // Online sales volume per month (last 12 months)
    const onlineVolByMonth = {};
    last12moRows
      .filter(r => r.category === 'sales' && r.channel === 'Online')
      .forEach(r => {
        const m = r.month || '_none';
        onlineVolByMonth[m] = (onlineVolByMonth[m] || 0) + (r.record_count || 0) * (r.avg_amount || 0) / 100;
      });
    const onlineVolMonths = Object.keys(onlineVolByMonth);
    const avgOnlineSalesPerMonth = onlineVolMonths.length > 0
      ? onlineVolMonths.reduce((s, m) => s + onlineVolByMonth[m], 0) / onlineVolMonths.length
      : 0;

    // Online transactions per month (last 12 months)
    const onlineTxnByMonth = {};
    last12moRows
      .filter(r => r.category === 'sales' && r.channel === 'Online')
      .forEach(r => {
        const m = r.month || '_none';
        onlineTxnByMonth[m] = (onlineTxnByMonth[m] || 0) + (r.record_count || 0);
      });
    const onlineTxnMonths = Object.keys(onlineTxnByMonth);
    const avgOnlineTxnPerMonth = onlineTxnMonths.length > 0
      ? onlineTxnMonths.reduce((s, m) => s + onlineTxnByMonth[m], 0) / onlineTxnMonths.length
      : 0;

    // Shipped orders per month (last 12 months, fulfillments with ship_ sub_groups only)
    const shippedByMonth = {};
    last12moRows
      .filter(r => r.category === 'fulfillments' && r.sub_group && r.sub_group.startsWith('ship_'))
      .forEach(r => {
        const m = r.month || '_none';
        shippedByMonth[m] = (shippedByMonth[m] || 0) + (r.record_count || 0);
      });
    const shippedMonths = Object.keys(shippedByMonth);
    const avgShippedOrdersPerMonth = shippedMonths.length > 0
      ? shippedMonths.reduce((s, m) => s + shippedByMonth[m], 0) / shippedMonths.length
      : 0;

    // Feedback tickets per month (last 12 months)
    const fbResult = db.exec(
      "SELECT created_date FROM feedback WHERE merchant_id = ? AND created_date IS NOT NULL",
      [mid]
    );
    const fbDates = fbResult.length > 0 ? fbResult[0].values.map(r => r[0]) : [];
    const fbByMonth = {};
    const fbCutoff12mo = cutoff12mo; // reuse same 12-month cutoff
    fbDates.forEach(d => {
      const m = d ? d.substring(0, 7) : null;
      if (!m) return;
      if (fbCutoff12mo && m < fbCutoff12mo) return;
      fbByMonth[m] = (fbByMonth[m] || 0) + 1;
    });
    const fbMonths = Object.keys(fbByMonth);
    const avgFeedbackTixPerMonth = fbMonths.length > 0
      ? fbMonths.reduce((s, m) => s + fbByMonth[m], 0) / fbMonths.length
      : 0;

    scoredMerchants.push({
      merchant_id: mid,
      name,
      domain,
      billing_package: billingPackage,
      tier,
      subscription_amount: subscriptionAmount,
      store_count: storeCount,
      pos_system: posSystem,
      score: Math.round(score * 10) / 10,
      persona,
      mismatch,
      avgOnlineSalesPerMonth: Math.round(avgOnlineSalesPerMonth),
      avgOnlineTxnPerMonth: Math.round(avgOnlineTxnPerMonth),
      avgShippedOrdersPerMonth: Math.round(avgShippedOrdersPerMonth),
      avgFeedbackTixPerMonth: Math.round(avgFeedbackTixPerMonth * 10) / 10,
      signals: signalContributions
    });
  }

  // Sort by score descending
  scoredMerchants.sort((a, b) => b.score - a.score);

  // Build distribution histogram (10 buckets of width 10)
  const buckets = [];
  for (let i = 0; i < 10; i++) {
    const lower = i * 10;
    const upper = (i + 1) * 10;
    const count = scoredMerchants.filter(m => m.score >= lower && (i === 9 ? m.score <= upper : m.score < upper)).length;
    buckets.push({
      label: `${lower}-${upper}`,
      lower,
      upper,
      midpoint: lower + 5,
      count
    });
  }

  // Segment summaries
  const segments = {};
  for (const personaType of ['Sam', 'Charlie', 'Transitional']) {
    const group = scoredMerchants.filter(m => m.persona === personaType);
    const totalRevenue = group.reduce((sum, m) => {
      const vol = m.signals.online_revenue ? m.signals.online_revenue.raw : 0;
      return sum + vol;
    }, 0);
    segments[personaType] = {
      count: group.length,
      totalRevenue,
      avgRevenue: group.length > 0 ? totalRevenue / group.length : 0,
      avgScore: group.length > 0 ? group.reduce((s, m) => s + m.score, 0) / group.length : 0
    };
  }

  return {
    merchants: scoredMerchants,
    distribution: { buckets },
    segments,
    latestMonth,
    signalRanges
  };
}

function getDefaultWeights() {
  return {
    online_revenue: 7,
    shipping_sophistication: 8,
    payment_sophistication: 6,
    instore_dependence: 7,
    platform_engagement: 5,
    avg_order_value: 3,
    location_count: 4
  };
}

/**
 * Simple scoring: classify merchants by a single metric + threshold.
 * metric: 'avgOnlineSalesPerMonth' | 'avgShippedOrdersPerMonth' | 'avgOnlineTxnPerMonth'
 * threshold: numeric cutoff — above = Charlie, below = Sam
 */
function computeSimpleScores(metric, metricThreshold, transitionalEnabled, transitionalThreshold) {
  // Use the weighted engine to get all merchant data (with uniform weights — doesn't matter, we ignore scores)
  const fullResult = computeScores(getDefaultWeights(), 50, false);
  const merchants = fullResult.merchants;
  const latestMonth = fullResult.latestMonth;

  // Re-classify each merchant based on the simple metric + threshold
  const scoredMerchants = merchants.map(m => {
    const value = m[metric] || 0;
    let persona;
    if (transitionalEnabled && transitionalThreshold != null) {
      if (value >= metricThreshold) persona = 'Charlie';
      else if (value >= transitionalThreshold) persona = 'Transitional';
      else persona = 'Sam';
    } else {
      persona = value >= metricThreshold ? 'Charlie' : 'Sam';
    }

    // Mismatch detection
    let mismatch = null;
    if (m.billing_package) {
      const pkgLower = m.billing_package.toLowerCase();
      const isHighTierPkg = pkgLower.includes('professional') || pkgLower.includes('pro');
      const isLowTierPkg = pkgLower.includes('lite') || pkgLower.includes('local') || pkgLower.includes('basic');
      if (persona === 'Charlie' && isLowTierPkg) mismatch = 'undermonetized';
      else if (persona === 'Sam' && isHighTierPkg) mismatch = 'overpaying';
    }

    return {
      ...m,
      score: Math.round(value * 10) / 10,
      persona,
      mismatch,
      metricValue: value
    };
  });

  // Sort by metric value descending
  scoredMerchants.sort((a, b) => (b.metricValue || 0) - (a.metricValue || 0));

  // Build distribution histogram around the metric values
  const allValues = scoredMerchants.map(m => m.metricValue || 0);
  const maxVal = Math.max(...allValues, 1);
  const bucketWidth = Math.max(1, Math.ceil(maxVal / 10));
  const buckets = [];
  for (let i = 0; i < 10; i++) {
    const lower = i * bucketWidth;
    const upper = (i + 1) * bucketWidth;
    const count = scoredMerchants.filter(m => {
      const v = m.metricValue || 0;
      return v >= lower && (i === 9 ? v <= upper : v < upper);
    }).length;
    const fmtLower = Math.round(lower).toLocaleString();
    const fmtUpper = Math.round(upper).toLocaleString();
    buckets.push({
      label: `${fmtLower}-${fmtUpper}`,
      lower,
      upper,
      midpoint: lower + bucketWidth / 2,
      count
    });
  }

  // Segment summaries
  const segments = {};
  const personaTypes = transitionalEnabled ? ['Sam', 'Transitional', 'Charlie'] : ['Sam', 'Charlie'];
  for (const personaType of personaTypes) {
    const group = scoredMerchants.filter(m => m.persona === personaType);
    const totalRevenue = group.reduce((sum, m) => sum + (m.avgOnlineSalesPerMonth || 0), 0);
    segments[personaType] = {
      count: group.length,
      totalRevenue,
      avgRevenue: group.length > 0 ? totalRevenue / group.length : 0,
      avgScore: group.length > 0 ? group.reduce((s, m) => s + (m.metricValue || 0), 0) / group.length : 0
    };
  }

  return {
    merchants: scoredMerchants,
    distribution: { buckets },
    segments,
    latestMonth,
    metric,
    metricThreshold,
    transitionalEnabled: !!transitionalEnabled,
    transitionalThreshold: transitionalThreshold != null ? transitionalThreshold : null
  };
}

// Get the active scoring profile settings, or fall back to defaults
function getActiveProfileSettings() {
  const db = getDb();
  const result = db.exec('SELECT * FROM scoring_profiles WHERE is_active = 1 LIMIT 1');
  if (result.length > 0 && result[0].values.length > 0) {
    const profile = {};
    result[0].columns.forEach((col, i) => { profile[col] = result[0].values[0][i]; });
    return {
      scoringMode: profile.scoring_mode || 'weighted',
      simpleMetric: profile.simple_metric || 'avgOnlineSalesPerMonth',
      simpleThreshold: profile.simple_threshold != null ? profile.simple_threshold : 15000,
      simpleTransitionalEnabled: !!profile.simple_transitional_enabled,
      simpleTransitional: profile.simple_transitional != null ? profile.simple_transitional : null,
      weights: JSON.parse(profile.weights || '{}'),
      threshold: profile.sam_charlie_threshold || 50,
      transitionalEnabled: !!profile.transitional_zone_enabled,
      transitionalLower: profile.transitional_lower,
      transitionalUpper: profile.transitional_upper,
      profileId: profile.id,
      profileName: profile.name
    };
  }
  return {
    scoringMode: 'weighted',
    simpleMetric: 'avgOnlineSalesPerMonth',
    simpleThreshold: 15000,
    simpleTransitionalEnabled: false,
    simpleTransitional: null,
    weights: getDefaultWeights(),
    threshold: 50,
    transitionalEnabled: false,
    transitionalLower: undefined,
    transitionalUpper: undefined,
    profileId: null,
    profileName: null
  };
}

/**
 * Convenience: compute scores using the active profile settings.
 * Automatically picks weighted or simple mode based on the active profile.
 */
function computeActiveScores() {
  const active = getActiveProfileSettings();
  if (active.scoringMode === 'simple') {
    return computeSimpleScores(active.simpleMetric, active.simpleThreshold, active.simpleTransitionalEnabled, active.simpleTransitional);
  }
  return computeScores(active.weights, active.threshold, active.transitionalEnabled, active.transitionalLower, active.transitionalUpper);
}

module.exports = { computeScores, computeSimpleScores, computeActiveScores, getSignalDefinitions, getDefaultWeights, getActiveProfileSettings, deriveSignalsForMerchant };
