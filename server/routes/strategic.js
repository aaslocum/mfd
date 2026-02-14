const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
// scoring-engine imported via revenue-aggregator
const { aggregateRevenue, PACKAGE_PRICING, PACKAGE_SHORT } = require('../services/revenue-aggregator');

/**
 * Extract high-level categories from feedback_categories field.
 * Takes everything before ":", splits on comma, deduplicates.
 * Returns an ARRAY of unique categories (ticket attributed to each).
 * e.g. "Website, Website: feature request" → ["Website"]
 *      "Website, POS: feature request"     → ["Website", "POS"]
 */
function parseCategories(raw) {
  if (!raw) return ['Uncategorized'];
  const beforeColon = raw.includes(':') ? raw.split(':')[0].trim() : raw.trim();
  const parts = beforeColon.split(',').map(p => p.trim()).filter(Boolean);
  const seen = new Set();
  const unique = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (!seen.has(key)) { seen.add(key); unique.push(p); }
  }
  return unique.length > 0 ? unique : ['Uncategorized'];
}

/**
 * GET /api/strategic/overview
 * Executive-level synthesis: revenue split, investment demand, strategic quadrant, auto-narrative
 */
router.get('/overview', (req, res, next) => {
  try {
    const db = getDb();
    const { merchants, byPersona, byPackage, totals } = aggregateRevenue();

    // ── 1. Revenue & Retention Split (subscription revenue = Workstand's revenue) ──
    const revenueSplit = {};
    for (const [persona, data] of Object.entries(byPersona)) {
      const subShare = data.subscriptionRevenueShare;
      const overIndex = subShare > data.merchantShare;
      revenueSplit[persona] = {
        count: data.count,
        merchantShare: data.merchantShare,
        revenueShare: subShare,
        totalRevenue: data.totalSubscriptionRevenue,
        avgRevenuePerMerchant: data.avgSubscriptionPerMerchant,
        avgFeedbackPerMerchant: data.avgFeedbackPerMerchant,
        ticketsPer1kRevenue: data.totalSubscriptionRevenue > 0
          ? Math.round((data.count * data.avgFeedbackPerMerchant * 1000) / data.totalSubscriptionRevenue * 10) / 10
          : 0,
        overContributing: overIndex,
        indexRatio: data.merchantShare > 0
          ? Math.round(subShare / data.merchantShare * 100) / 100
          : 0
      };
    }

    // ── 2. Investment Demand — feedback categories by persona alignment ──
    let feedbackQuery = 'SELECT * FROM feedback WHERE 1=1';
    const feedbackResult = db.exec(feedbackQuery);
    const feedbackRows = feedbackResult.length > 0
      ? feedbackResult[0].values.map(row => {
          const obj = {};
          feedbackResult[0].columns.forEach((col, i) => { obj[col] = row[i]; });
          return obj;
        })
      : [];

    // Build merchant persona map
    const merchantMap = {};
    for (const m of merchants) {
      merchantMap[m.merchant_id] = m;
    }

    // Calculate 25th percentile score per persona for churn risk
    const personaScores = { Sam: [], Charlie: [], Transitional: [] };
    for (const m of merchants) {
      if (personaScores[m.persona]) personaScores[m.persona].push(m.score);
    }
    const percentile25 = {};
    for (const [p, scores] of Object.entries(personaScores)) {
      const sorted = scores.slice().sort((a, b) => a - b);
      const idx = Math.floor(sorted.length * 0.25);
      percentile25[p] = sorted.length > 0 ? sorted[idx] : 0;
    }

    // Group feedback by category — multi-category tickets attributed to each
    const clusters = {};
    for (const fb of feedbackRows) {
      const cats = parseCategories(fb.feedback_categories);
      const scored = fb.merchant_id ? merchantMap[fb.merchant_id] : null;

      for (const cat of cats) {
        if (!clusters[cat]) {
          clusters[cat] = {
            category: cat,
            total: 0,
            sam: 0,
            charlie: 0,
            transitional: 0,
            unclassified: 0,
            merchantIds: new Set(),
            revenueAtRisk: 0,
            atRiskSubmitters: 0,
            scoredSubmitters: 0
          };
        }

        clusters[cat].total++;
        if (scored) {
          if (scored.persona === 'Sam') clusters[cat].sam++;
          else if (scored.persona === 'Charlie') clusters[cat].charlie++;
          else clusters[cat].transitional++;

          if (!clusters[cat].merchantIds.has(fb.merchant_id)) {
            clusters[cat].merchantIds.add(fb.merchant_id);
            clusters[cat].revenueAtRisk += scored.subscriptionRevenue || 0;
          }

          clusters[cat].scoredSubmitters++;
          if (scored.score <= (percentile25[scored.persona] || 0)) {
            clusters[cat].atRiskSubmitters++;
          }
        } else {
          clusters[cat].unclassified++;
        }
      }
    }

    // Get total subscription revenue per persona for revenue-normalized alignment
    const personaSubRevenue = {
      Sam: byPersona.Sam ? byPersona.Sam.totalSubscriptionRevenue : 0,
      Charlie: byPersona.Charlie ? byPersona.Charlie.totalSubscriptionRevenue : 0
    };

    // Compute persona alignment and T-shirt sizes
    const investmentDemand = Object.values(clusters).map(c => {
      const classified = c.sam + c.charlie + c.transitional;
      // Raw alignment: -100 = pure Sam, +100 = pure Charlie
      const personaAlignment = classified > 0
        ? Math.round(((c.charlie - c.sam) / classified) * 100)
        : 0;

      // Revenue-normalized alignment: compares tickets per $1K subscription revenue
      // This matches the Tix/$1K Rev metric shown in the exec cards above
      // samRate = sam tickets / (sam subscription rev / 1000), etc.
      let proportionAlignment = 0;
      const samRate = personaSubRevenue.Sam > 0 ? (c.sam / personaSubRevenue.Sam) * 1000 : 0;
      const charlieRate = personaSubRevenue.Charlie > 0 ? (c.charlie / personaSubRevenue.Charlie) * 1000 : 0;
      const rateSum = samRate + charlieRate;
      if (rateSum > 0) {
        proportionAlignment = Math.round(((charlieRate - samRate) / rateSum) * 100);
      }

      // T-shirt sizing
      let tshirtSize;
      if (c.total < 5) tshirtSize = 'XS';
      else if (c.total < 10) tshirtSize = 'S';
      else if (c.total < 20) tshirtSize = 'M';
      else if (c.total < 50) tshirtSize = 'L';
      else tshirtSize = 'XL';

      const churnRiskPct = c.scoredSubmitters > 0
        ? Math.round(c.atRiskSubmitters / c.scoredSubmitters * 100)
        : 0;

      return {
        category: c.category,
        total: c.total,
        sam: c.sam,
        charlie: c.charlie,
        transitional: c.transitional,
        personaAlignment,
        proportionAlignment,
        tshirtSize,
        revenueAtRisk: Math.round(c.revenueAtRisk),
        churnRiskPct,
        uniqueMerchants: c.merchantIds.size
      };
    }).sort((a, b) => b.total - a.total);

    // ── 3. Strategic Quadrant Data ──
    // X = persona alignment (-100 to +100), Y = business impact (0-100), size = revenue at risk
    const maxRevAtRisk = Math.max(...investmentDemand.map(c => c.revenueAtRisk), 1);
    const maxChurnRisk = Math.max(...investmentDemand.map(c => c.churnRiskPct), 1);

    const quadrantData = investmentDemand.map(c => {
      const revNorm = (c.revenueAtRisk / maxRevAtRisk) * 100;
      const churnNorm = (c.churnRiskPct / maxChurnRisk) * 100;
      const businessImpact = Math.round(revNorm * 0.6 + churnNorm * 0.4);

      return {
        category: c.category,
        x: c.personaAlignment,
        y: businessImpact,
        size: c.revenueAtRisk,
        total: c.total,
        sam: c.sam,
        charlie: c.charlie,
        tshirtSize: c.tshirtSize
      };
    });

    // ── 4. Cancellation persona matching ──
    let cancellationPersonaSplit = { Sam: 0, Charlie: 0, Transitional: 0, Unmatched: 0, total: 0 };
    try {
      const cancelResult = db.exec('SELECT company_name, billing_package, avg_monthly_online_sales FROM cancellations');
      if (cancelResult.length > 0) {
        const cancellations = cancelResult[0].values.map(r => ({
          company_name: r[0],
          billing_package: r[1],
          avg_monthly_online_sales: r[2]
        }));

        // Build name lookup (case-insensitive, trimmed)
        const merchantByName = {};
        for (const m of merchants) {
          if (m.name) merchantByName[m.name.toLowerCase().trim()] = m;
        }

        cancellationPersonaSplit.total = cancellations.length;
        for (const c of cancellations) {
          const key = c.company_name ? c.company_name.toLowerCase().trim() : '';
          const match = merchantByName[key];
          if (match) {
            cancellationPersonaSplit[match.persona]++;
          } else {
            cancellationPersonaSplit.Unmatched++;
          }
        }
      }
    } catch (e) {}

    // ── 5. Auto-narrative ──
    const narrative = generateNarrative(revenueSplit, investmentDemand, cancellationPersonaSplit, totals);

    // ── 6. Demand-per-dollar per persona (subscription revenue) ──
    const samDemand = byPersona.Sam;
    const charlieDemand = byPersona.Charlie;
    const demandPerDollar = {
      Sam: samDemand && samDemand.totalSubscriptionRevenue > 0
        ? Math.round(investmentDemand.filter(d => d.personaAlignment < 0).reduce((s, d) => s + d.total, 0) / samDemand.totalSubscriptionRevenue * 10000) / 10
        : 0,
      Charlie: charlieDemand && charlieDemand.totalSubscriptionRevenue > 0
        ? Math.round(investmentDemand.filter(d => d.personaAlignment > 0).reduce((s, d) => s + d.total, 0) / charlieDemand.totalSubscriptionRevenue * 10000) / 10
        : 0
    };

    res.json({
      revenueSplit,
      investmentDemand,
      quadrantData,
      cancellationPersonaSplit,
      demandPerDollar,
      narrative,
      totals: {
        totalMerchants: totals.totalMerchants,
        totalMonthlyRevenue: totals.totalSubscriptionRevenue,
        totalAnnualRevenue: Math.round(totals.totalSubscriptionRevenue * 12),
        totalFeedbackCategories: investmentDemand.length,
        totalFeedbackTickets: feedbackRows.length
      }
    });
  } catch (err) { next(err); }
});

function generateNarrative(revenueSplit, investmentDemand, cancelSplit, totals) {
  const paragraphs = [];

  // Revenue concentration
  const sam = revenueSplit.Sam || {};
  const charlie = revenueSplit.Charlie || {};

  if (sam.revenueShare && charlie.revenueShare) {
    const dominant = sam.revenueShare > charlie.revenueShare ? 'Sam' : 'Charlie';
    const dominantData = dominant === 'Sam' ? sam : charlie;
    paragraphs.push(
      `Revenue is ${dominantData.revenueShare > 60 ? 'heavily' : 'moderately'} concentrated in ${dominant} merchants, ` +
      `who represent ${dominantData.merchantShare}% of merchants but generate ${dominantData.revenueShare}% of revenue ` +
      `(${dominantData.indexRatio}x index).`
    );
  }

  // Cost asymmetry
  if (sam.ticketsPer1kRevenue != null && charlie.ticketsPer1kRevenue != null) {
    const higher = sam.ticketsPer1kRevenue > charlie.ticketsPer1kRevenue ? 'Sam' : 'Charlie';
    const higherVal = higher === 'Sam' ? sam.ticketsPer1kRevenue : charlie.ticketsPer1kRevenue;
    const lowerVal = higher === 'Sam' ? charlie.ticketsPer1kRevenue : sam.ticketsPer1kRevenue;
    if (lowerVal > 0) {
      const ratio = Math.round(higherVal / lowerVal * 10) / 10;
      paragraphs.push(
        `${higher} merchants generate ${ratio}x more support tickets per $1K revenue than ${higher === 'Sam' ? 'Charlie' : 'Sam'} merchants, ` +
        `indicating a higher cost-to-serve relative to their revenue contribution.`
      );
    }
  }

  // Key tensions — Sam-heavy vs Charlie-heavy categories
  const samAligned = investmentDemand.filter(d => d.sam > d.charlie * 2 && d.total >= 5);
  const charlieAligned = investmentDemand.filter(d => d.charlie >= d.sam * 0.75 && d.total >= 5);

  if (samAligned.length > 0 && charlieAligned.length > 0) {
    const topSam = samAligned.slice(0, 3).map(d => d.category).join(', ');
    const topCharlie = charlieAligned.slice(0, 3).map(d => d.category).join(', ');
    paragraphs.push(
      `Key tension: Sam-aligned demand centers on ${topSam}, while Charlie-aligned demand focuses on ${topCharlie}. ` +
      `These represent competing investment priorities that require strategic trade-offs.`
    );
  }

  // Cancellation signal
  if (cancelSplit.total > 0 && (cancelSplit.Sam > 0 || cancelSplit.Charlie > 0)) {
    const cancelDominant = cancelSplit.Sam > cancelSplit.Charlie ? 'Sam' : 'Charlie';
    const cancelPct = Math.round(cancelSplit[cancelDominant] / cancelSplit.total * 100);
    if (cancelPct > 40) {
      paragraphs.push(
        `Cancellation data suggests ${cancelDominant} merchants are overrepresented in churn ` +
        `(${cancelPct}% of matched cancellations), which may signal unmet needs in this segment.`
      );
    }
  }

  // Strategic implication
  if (paragraphs.length > 0) {
    paragraphs.push(
      `Strategic implication: Balancing investment between personas is critical. ` +
      `Prioritize features that serve the revenue-dominant segment while addressing ` +
      `cost-to-serve in the demand-heavy segment to improve overall platform economics.`
    );
  }

  return paragraphs;
}

module.exports = router;
