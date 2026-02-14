const { computeActiveScores } = require('./scoring-engine');

// Monthly subscription costs by package name (shared with pricing route)
const PACKAGE_PRICING = {
  'Professional Website Package': 649,
  'Local Website Package': 359,
  'Basic Website Package': 249,
  'Retail Package': 199,
  'Lite Website Package': 49,
  'Free Buy Local Now Services Account': 0
};

const PACKAGE_SHORT = {
  'Professional Website Package': 'Professional',
  'Local Website Package': 'Local',
  'Basic Website Package': 'Basic',
  'Retail Package': 'Retail / E-bike',
  'Lite Website Package': 'Lite',
  'Free Buy Local Now Services Account': 'Free'
};

function getPackagePrice(packageName) {
  if (!packageName) return 0;
  return PACKAGE_PRICING[packageName] ?? 0;
}

/**
 * Aggregate revenue data across all scored merchants.
 * Revenue = subscription (subscription_amount or PACKAGE_PRICING fallback) + online sales (avgOnlineSalesPerMonth)
 * Returns { merchants, byPersona, byPackage, totals }
 */
function aggregateRevenue() {
  const result = computeActiveScores();

  const merchants = result.merchants.map(m => {
    const subscriptionRevenue = m.subscription_amount || getPackagePrice(m.billing_package);
    const onlineRevenue = m.avgOnlineSalesPerMonth || 0;
    const totalRevenue = subscriptionRevenue + onlineRevenue;
    const feedbackPerMonth = m.avgFeedbackTixPerMonth || 0;
    const ticketsPer1kRevenue = totalRevenue > 0
      ? (feedbackPerMonth * 1000) / totalRevenue
      : 0;

    return {
      merchant_id: m.merchant_id,
      name: m.name,
      domain: m.domain,
      billing_package: m.billing_package,
      persona: m.persona,
      score: m.score,
      mismatch: m.mismatch,
      store_count: m.store_count,
      subscriptionRevenue,
      onlineRevenue,
      totalRevenue,
      feedbackPerMonth,
      ticketsPer1kRevenue,
      avgOnlineSalesPerMonth: m.avgOnlineSalesPerMonth || 0,
      avgOnlineTxnPerMonth: m.avgOnlineTxnPerMonth || 0,
      signals: m.signals
    };
  });

  // Aggregate by persona
  const byPersona = {};
  for (const persona of ['Sam', 'Charlie', 'Transitional']) {
    const group = merchants.filter(m => m.persona === persona);
    const totalSubscription = group.reduce((s, m) => s + m.subscriptionRevenue, 0);
    const totalOnline = group.reduce((s, m) => s + m.onlineRevenue, 0);
    const totalRev = totalSubscription + totalOnline;
    const totalFeedback = group.reduce((s, m) => s + m.feedbackPerMonth, 0);
    const count = group.length;

    byPersona[persona] = {
      persona,
      count,
      totalSubscriptionRevenue: Math.round(totalSubscription),
      totalOnlineRevenue: Math.round(totalOnline),
      totalRevenue: Math.round(totalRev),
      avgRevenuePerMerchant: count > 0 ? Math.round(totalRev / count) : 0,
      avgSubscriptionPerMerchant: count > 0 ? Math.round(totalSubscription / count) : 0,
      avgOnlinePerMerchant: count > 0 ? Math.round(totalOnline / count) : 0,
      avgFeedbackPerMerchant: count > 0 ? Math.round(totalFeedback / count * 10) / 10 : 0,
      ticketsPer1kRevenue: totalRev > 0
        ? Math.round((totalFeedback * 1000) / totalRev * 10) / 10
        : 0,
      ticketsPer1kSubscription: totalSubscription > 0
        ? Math.round((totalFeedback * 1000) / totalSubscription * 10) / 10
        : 0
    };
  }

  // Aggregate by package
  const byPackage = {};
  for (const m of merchants) {
    const pkg = m.billing_package || 'Unknown';
    if (!byPackage[pkg]) {
      byPackage[pkg] = {
        package: pkg,
        shortName: PACKAGE_SHORT[pkg] || pkg,
        price: getPackagePrice(pkg),
        count: 0,
        sam: 0,
        charlie: 0,
        transitional: 0,
        totalSubscriptionRevenue: 0,
        totalOnlineRevenue: 0,
        totalRevenue: 0,
        totalFeedback: 0
      };
    }
    const p = byPackage[pkg];
    p.count++;
    if (m.persona === 'Sam') p.sam++;
    else if (m.persona === 'Charlie') p.charlie++;
    else p.transitional++;
    p.totalSubscriptionRevenue += m.subscriptionRevenue;
    p.totalOnlineRevenue += m.onlineRevenue;
    p.totalRevenue += m.totalRevenue;
    p.totalFeedback += m.feedbackPerMonth;
  }

  // Compute per-package averages
  const packageArray = Object.values(byPackage).map(p => ({
    ...p,
    totalSubscriptionRevenue: Math.round(p.totalSubscriptionRevenue),
    totalOnlineRevenue: Math.round(p.totalOnlineRevenue),
    totalRevenue: Math.round(p.totalRevenue),
    avgRevenuePerMerchant: p.count > 0 ? Math.round(p.totalRevenue / p.count) : 0,
    avgFeedbackPerMerchant: p.count > 0 ? Math.round(p.totalFeedback / p.count * 10) / 10 : 0,
    ticketsPer1kRevenue: p.totalRevenue > 0
      ? Math.round((p.totalFeedback * 1000) / p.totalRevenue * 10) / 10
      : 0,
    revenueCostRatio: p.price > 0
      ? Math.round((p.totalRevenue / p.count) / p.price)
      : null
  })).sort((a, b) => (b.price || 0) - (a.price || 0));

  // Totals
  const totalRevenue = merchants.reduce((s, m) => s + m.totalRevenue, 0);
  const totalSubscriptionRevenue = merchants.reduce((s, m) => s + m.subscriptionRevenue, 0);
  const totalMerchants = merchants.length;

  // Add revenueShare to persona (subscription-based for Workstand revenue context)
  for (const persona of Object.values(byPersona)) {
    persona.subscriptionRevenueShare = totalSubscriptionRevenue > 0
      ? Math.round(persona.totalSubscriptionRevenue / totalSubscriptionRevenue * 1000) / 10
      : 0;
    // Combined revenueShare kept for economics page context
    persona.revenueShare = totalRevenue > 0
      ? Math.round(persona.totalRevenue / totalRevenue * 1000) / 10
      : 0;
    persona.merchantShare = totalMerchants > 0
      ? Math.round(persona.count / totalMerchants * 1000) / 10
      : 0;
  }

  return {
    merchants,
    byPersona,
    byPackage: packageArray,
    totals: {
      totalRevenue: Math.round(totalRevenue),
      totalSubscriptionRevenue: Math.round(totalSubscriptionRevenue),
      totalMerchants,
      avgRevenuePerMerchant: totalMerchants > 0 ? Math.round(totalRevenue / totalMerchants) : 0,
      avgSubscriptionPerMerchant: totalMerchants > 0 ? Math.round(totalSubscriptionRevenue / totalMerchants) : 0
    },
    scoringMeta: {
      latestMonth: result.latestMonth,
      segments: result.segments
    }
  };
}

module.exports = { aggregateRevenue, PACKAGE_PRICING, PACKAGE_SHORT, getPackagePrice };
