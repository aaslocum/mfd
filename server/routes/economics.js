const express = require('express');
const router = express.Router();
const { aggregateRevenue } = require('../services/revenue-aggregator');

// GET /api/economics/summary — segment economics: revenue, cost-to-serve, margin by persona & package
router.get('/summary', (req, res, next) => {
  try {
    const { format } = req.query;
    const data = aggregateRevenue();

    if (format === 'csv') {
      // Build CSV rows from byPersona + byPackage
      const rows = [];

      // Persona section
      rows.push({ Section: 'By Persona', Name: '', Merchants: '', 'Merchant Share %': '', 'Subscription Rev': '', 'Revenue Share %': '', 'Avg Subscription/Merchant': '', 'Avg Online Sales': '', 'Avg Feedback/Mo': '', 'Tickets per $1K Sub Rev': '' });
      for (const p of Object.values(data.byPersona)) {
        rows.push({
          Section: '',
          Name: p.persona,
          Merchants: p.count,
          'Merchant Share %': p.merchantShare,
          'Subscription Rev': p.totalSubscriptionRevenue,
          'Revenue Share %': p.subscriptionRevenueShare,
          'Avg Subscription/Merchant': p.avgSubscriptionPerMerchant,
          'Avg Online Sales': p.avgOnlinePerMerchant,
          'Avg Feedback/Mo': p.avgFeedbackPerMerchant,
          'Tickets per $1K Sub Rev': p.ticketsPer1kSubscription
        });
      }

      // Package section
      rows.push({ Section: '', Name: '' });
      rows.push({ Section: 'By Package', Name: '', Price: '', Merchants: '', Sam: '', Charlie: '', Transitional: '', 'Subscription Rev': '', 'Annual Rev': '' });
      for (const p of data.byPackage) {
        rows.push({
          Section: '',
          Name: p.shortName,
          Price: p.price,
          Merchants: p.count,
          Sam: p.sam,
          Charlie: p.charlie,
          Transitional: p.transitional,
          'Subscription Rev': p.totalSubscriptionRevenue,
          'Annual Rev': Math.round(p.totalSubscriptionRevenue * 12)
        });
      }

      // Convert to CSV
      const allCols = [...new Set(rows.flatMap(r => Object.keys(r)))];
      const escapeCell = (val) => {
        if (val === null || val === undefined) return '';
        const str = String(val);
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return '"' + str.replace(/"/g, '""') + '"';
        }
        return str;
      };
      const header = allCols.map(escapeCell).join(',');
      const csvRows = rows.map(row => allCols.map(col => escapeCell(row[col])).join(','));
      const csv = [header, ...csvRows].join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="segment-economics.csv"');
      return res.send(csv);
    }

    res.json(data);
  } catch (err) { next(err); }
});

module.exports = router;
