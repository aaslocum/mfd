const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
const { computeActiveScores } = require('../services/scoring-engine');
const { aggregateRevenue, getPackagePrice } = require('../services/revenue-aggregator');

/**
 * Extract high-level categories from feedback_categories field.
 * Takes everything before ":", splits on comma, deduplicates.
 * Returns an ARRAY of unique categories (ticket attributed to each).
 * e.g. "Website, Website: feature request" → ["Website"]
 *      "Website, POS: feature request"     → ["Website", "POS"]
 *      "Marketing: email"                  → ["Marketing"]
 */
function parseCategories(raw) {
  if (!raw) return ['Uncategorized'];
  const beforeColon = raw.includes(':') ? raw.split(':')[0].trim() : raw.trim();
  const parts = beforeColon.split(',').map(p => p.trim()).filter(Boolean);
  const seen = new Set();
  const unique = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(p);
    }
  }
  return unique.length > 0 ? unique : ['Uncategorized'];
}

/**
 * Extract subcategories from feedback_categories, optionally scoped to a parent category.
 * Each comma-separated segment like "Website: Page editor" yields subcategory "Page editor" under "Website".
 * Returns array of { category, subcategory } objects.
 */
function parseSegments(raw) {
  if (!raw) return [];
  const parts = raw.split(',').map(p => p.trim()).filter(Boolean);
  return parts.map(part => {
    if (part.includes(':')) {
      const [cat, ...rest] = part.split(':');
      return { category: cat.trim(), subcategory: rest.join(':').trim() };
    }
    return { category: part.trim(), subcategory: null };
  });
}

// GET /api/feedback — list all feedback, filterable
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const { status, category, matched: matchedFilter, search, page = 1, limit = 50 } = req.query;

    let query = 'SELECT * FROM feedback WHERE 1=1';
    const params = [];

    if (status) {
      query += ' AND status = ?';
      params.push(status);
    }
    if (category) {
      query += ' AND feedback_categories LIKE ?';
      params.push(`%${category}%`);
    }
    if (matchedFilter !== undefined) {
      query += ' AND matched = ?';
      params.push(matchedFilter === 'true' ? 1 : 0);
    }
    if (search) {
      query += ' AND (title LIKE ? OR summary LIKE ? OR description LIKE ? OR merchant_name LIKE ? OR jira_key LIKE ?)';
      const q = `%${search}%`;
      params.push(q, q, q, q, q);
    }

    query += ' ORDER BY created_date DESC';

    const result = db.exec(query, params);
    let feedback = [];
    if (result.length > 0) {
      feedback = result[0].values.map(row => {
        const obj = {};
        result[0].columns.forEach((col, i) => { obj[col] = row[i]; });
        return obj;
      });
    }

    // Paginate
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const total = feedback.length;
    const paginated = feedback.slice((pageNum - 1) * limitNum, pageNum * limitNum);

    res.json({
      feedback: paginated,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum)
    });
  } catch (err) { next(err); }
});

// GET /api/feedback/activity — feedback over time by persona (for chart)
router.get('/activity', (req, res, next) => {
  try {
    const db = getDb();
    const { startDate, endDate, category, subcategory } = req.query;

    let query = "SELECT id, merchant_id, created_date, feedback_categories FROM feedback WHERE created_date IS NOT NULL";
    const params = [];
    if (startDate) { query += " AND created_date >= ?"; params.push(startDate); }
    if (endDate) { query += " AND created_date <= ?"; params.push(endDate + '-31'); }
    if (category) { query += " AND feedback_categories LIKE ?"; params.push('%' + category + '%'); }
    if (subcategory) { query += " AND feedback_categories LIKE ?"; params.push('%' + subcategory + '%'); }
    if (req.query.search) {
      query += " AND (title LIKE ? OR summary LIKE ? OR details LIKE ? OR description LIKE ?)";
      const q = `%${req.query.search}%`;
      params.push(q, q, q, q);
    }
    query += " ORDER BY created_date";

    const result = db.exec(query, params);
    const feedbackRows = result.length > 0
      ? result[0].values.map(r => ({ id: r[0], merchant_id: r[1], created_date: r[2], feedback_categories: r[3] }))
      : [];

    // Get persona map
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

    // Get distinct high-level feedback categories for filter dropdown (everything before ":")
    const catResult = db.exec("SELECT DISTINCT feedback_categories FROM feedback WHERE feedback_categories IS NOT NULL AND feedback_categories != ''");
    const allRawCategories = catResult.length > 0 ? catResult[0].values.map(r => r[0]) : [];

    const categories = [...new Set(allRawCategories.flatMap(r => parseCategories(r)).filter(c => c !== 'Uncategorized'))].sort();

    // Get subcategories — scoped to selected category if provided
    const subcategories = [...new Set(
      allRawCategories.flatMap(raw => {
        const segs = parseSegments(raw);
        return segs
          .filter(s => s.subcategory && (!category || s.category.toLowerCase() === category.toLowerCase()))
          .map(s => s.subcategory);
      })
    )].sort();

    res.json({ series, categories, subcategories });
  } catch (err) { next(err); }
});

// GET /api/feedback/clusters — feedback grouped by category with persona split
router.get('/clusters', (req, res, next) => {
  try {
    const db = getDb();
    const { startDate, endDate, category, subcategory } = req.query;

    // Get feedback with optional date/category/subcategory/search filtering
    let query = 'SELECT * FROM feedback WHERE 1=1';
    const params = [];
    if (startDate) { query += ' AND created_date >= ?'; params.push(startDate); }
    if (endDate) { query += ' AND created_date <= ?'; params.push(endDate + '-31'); }
    if (category) { query += ' AND feedback_categories LIKE ?'; params.push('%' + category + '%'); }
    if (subcategory) { query += ' AND feedback_categories LIKE ?'; params.push('%' + subcategory + '%'); }
    if (req.query.search) {
      query += ' AND (title LIKE ? OR summary LIKE ? OR details LIKE ? OR description LIKE ?)';
      const q = `%${req.query.search}%`;
      params.push(q, q, q, q);
    }

    const result = db.exec(query, params);
    if (result.length === 0) return res.json([]);

    const feedbackRows = result[0].values.map(row => {
      const obj = {};
      result[0].columns.forEach((col, i) => { obj[col] = row[i]; });
      return obj;
    });

    // Get scores for persona classification
    let merchantScores = {};
    try {
      const scores = computeActiveScores();
      for (const m of scores.merchants) {
        merchantScores[m.merchant_id] = m;
      }
    } catch (e) {}

    // Group by high-level category — multi-category tickets attributed to each
    const clusters = {};
    for (const fb of feedbackRows) {
      const cats = parseCategories(fb.feedback_categories);
      const scored = fb.merchant_id ? merchantScores[fb.merchant_id] : null;
      const ticket = {
        jira_key: fb.jira_key,
        title: fb.title,
        summary: fb.summary,
        status: fb.status,
        merchant_id: fb.merchant_id,
        merchant_name: fb.merchant_name,
        persona: scored ? scored.persona : null,
        score: scored ? scored.score : null
      };

      for (const cat of cats) {
        if (!clusters[cat]) {
          clusters[cat] = {
            category: cat,
            total: 0,
            sam: 0,
            charlie: 0,
            transitional: 0,
            unclassified: 0,
            totalRevenue: 0,
            avgScore: 0,
            scoreSum: 0,
            scoredCount: 0,
            statuses: {},
            tickets: []
          };
        }

        clusters[cat].total++;

        if (scored) {
          if (scored.persona === 'Sam') clusters[cat].sam++;
          else if (scored.persona === 'Charlie') clusters[cat].charlie++;
          else clusters[cat].transitional++;
          clusters[cat].totalRevenue += scored.signals.online_revenue ? scored.signals.online_revenue.raw : 0;
          clusters[cat].scoreSum += scored.score;
          clusters[cat].scoredCount++;
        } else {
          clusters[cat].unclassified++;
        }

        const st = fb.status || 'Unknown';
        clusters[cat].statuses[st] = (clusters[cat].statuses[st] || 0) + 1;
        clusters[cat].tickets.push(ticket);
      }
    }

    // Calculate averages and sort
    const clusterArray = Object.values(clusters).map(c => {
      c.avgScore = c.scoredCount > 0 ? Math.round(c.scoreSum / c.scoredCount * 10) / 10 : null;
      delete c.scoreSum;
      delete c.scoredCount;
      return c;
    }).sort((a, b) => b.total - a.total);

    // Compute persona baseline distribution for relative dominance tags
    let personaBaseline = { Sam: { merchantShare: 0, revenueShare: 0 }, Charlie: { merchantShare: 0, revenueShare: 0 }, Transitional: { merchantShare: 0, revenueShare: 0 } };
    try {
      const { byPersona } = aggregateRevenue();
      for (const [persona, data] of Object.entries(byPersona)) {
        personaBaseline[persona] = {
          merchantShare: data.merchantShare,
          revenueShare: data.subscriptionRevenueShare
        };
      }
    } catch (e) {}

    res.json({ clusters: clusterArray, personaBaseline });
  } catch (err) { next(err); }
});

// GET /api/feedback/impact — feedback categories with revenue-at-risk, churn risk, and priority scoring
router.get('/impact', (req, res, next) => {
  try {
    const db = getDb();
    const { persona: personaFilter, startDate, endDate } = req.query;

    // Get all feedback (with optional date filtering)
    let query = 'SELECT * FROM feedback WHERE 1=1';
    const params = [];
    if (startDate) { query += ' AND created_date >= ?'; params.push(startDate); }
    if (endDate) { query += ' AND created_date <= ?'; params.push(endDate + '-31'); }

    const result = db.exec(query, params);
    if (result.length === 0) return res.json({ categories: [], config: { revenue: 40, churn: 30, volume: 30 } });

    const feedbackRows = result[0].values.map(row => {
      const obj = {};
      result[0].columns.forEach((col, i) => { obj[col] = row[i]; });
      return obj;
    });

    // Get scores for all merchants
    const scoreResult = computeActiveScores();
    const merchantMap = {};
    for (const m of scoreResult.merchants) {
      merchantMap[m.merchant_id] = m;
    }

    // Calculate 25th percentile score per persona
    const personaScores = { Sam: [], Charlie: [], Transitional: [] };
    for (const m of scoreResult.merchants) {
      if (personaScores[m.persona]) personaScores[m.persona].push(m.score);
    }
    const percentile25 = {};
    for (const [p, scores] of Object.entries(personaScores)) {
      const sorted = scores.slice().sort((a, b) => a - b);
      const idx = Math.floor(sorted.length * 0.25);
      percentile25[p] = sorted.length > 0 ? sorted[idx] : 0;
    }

    // Group feedback by category — multi-category tickets attributed to each
    // detail=subcategory → group by "Category: Subcategory" (granular)
    // default (broad) → group by top-level category only
    const detailMode = req.query.detail === 'subcategory';
    const clusters = {};
    for (const fb of feedbackRows) {
      const scored = fb.merchant_id ? merchantMap[fb.merchant_id] : null;

      // Apply persona filter
      if (personaFilter && scored && scored.persona !== personaFilter) continue;
      if (personaFilter && !scored) continue;

      // Determine grouping keys based on detail mode
      let groupKeys;
      if (detailMode) {
        const segs = parseSegments(fb.feedback_categories);
        if (segs.length === 0) {
          groupKeys = ['Uncategorized'];
        } else {
          // Use "Category: Subcategory" when subcategory exists, otherwise just "Category"
          groupKeys = [...new Set(segs.map(s => s.subcategory ? `${s.category}: ${s.subcategory}` : s.category))];
        }
      } else {
        groupKeys = parseCategories(fb.feedback_categories);
      }

      for (const cat of groupKeys) {
        if (!clusters[cat]) {
          clusters[cat] = {
            category: cat,
            volume: 0,
            sam: 0,
            charlie: 0,
            transitional: 0,
            merchantIds: new Set(),
            revenueAtRisk: 0,
            atRiskSubmitters: 0,
            scoredSubmitters: 0
          };
        }

        clusters[cat].volume++;
        if (scored) {
          if (scored.persona === 'Sam') clusters[cat].sam++;
          else if (scored.persona === 'Charlie') clusters[cat].charlie++;
          else clusters[cat].transitional++;

          // Track unique merchants for revenue-at-risk (subscription revenue = Workstand's revenue)
          if (!clusters[cat].merchantIds.has(fb.merchant_id)) {
            clusters[cat].merchantIds.add(fb.merchant_id);
            clusters[cat].revenueAtRisk += scored.subscription_amount || getPackagePrice(scored.billing_package);
          }

          // Churn risk: is this submitter in bottom 25% of their persona?
          clusters[cat].scoredSubmitters++;
          if (scored.score <= (percentile25[scored.persona] || 0)) {
            clusters[cat].atRiskSubmitters++;
          }
        }
      }
    }

    // Get impact weights from settings
    let config = { revenue: 40, churn: 30, volume: 30 };
    try {
      const settingsResult = db.exec("SELECT value FROM settings WHERE key = 'feedback_impact_weights'");
      if (settingsResult.length > 0 && settingsResult[0].values.length > 0) {
        config = JSON.parse(settingsResult[0].values[0][0]);
      }
    } catch (e) {}

    // Compute normalized values and priority scores
    const catArray = Object.values(clusters).map(c => {
      const churnRiskPct = c.scoredSubmitters > 0
        ? Math.round(c.atRiskSubmitters / c.scoredSubmitters * 100)
        : 0;
      return {
        category: c.category,
        volume: c.volume,
        sam: c.sam,
        charlie: c.charlie,
        transitional: c.transitional,
        uniqueMerchants: c.merchantIds.size,
        revenueAtRisk: Math.round(c.revenueAtRisk),
        churnRiskPct,
        atRiskCount: c.atRiskSubmitters,
        scoredCount: c.scoredSubmitters
      };
    });

    // Normalize for priority scoring
    const maxVolume = Math.max(...catArray.map(c => c.volume), 1);
    const maxRevenue = Math.max(...catArray.map(c => c.revenueAtRisk), 1);
    const maxChurn = Math.max(...catArray.map(c => c.churnRiskPct), 1);

    const wRev = config.revenue / 100;
    const wChurn = config.churn / 100;
    const wVol = config.volume / 100;

    for (const c of catArray) {
      const revNorm = (c.revenueAtRisk / maxRevenue) * 100;
      const churnNorm = (c.churnRiskPct / maxChurn) * 100;
      const volNorm = (c.volume / maxVolume) * 100;
      c.priorityScore = Math.round(wRev * revNorm + wChurn * churnNorm + wVol * volNorm);
    }

    // Sort by volume for volume rank, then by priority for impact rank
    const byVolume = catArray.slice().sort((a, b) => b.volume - a.volume);
    const byPriority = catArray.slice().sort((a, b) => b.priorityScore - a.priorityScore);

    for (const c of catArray) {
      c.volumeRank = byVolume.findIndex(x => x.category === c.category) + 1;
      c.impactRank = byPriority.findIndex(x => x.category === c.category) + 1;
      c.rankDelta = c.volumeRank - c.impactRank;
    }

    // Sort by priority score descending
    catArray.sort((a, b) => b.priorityScore - a.priorityScore);

    res.json({ categories: catArray, config, percentile25 });
  } catch (err) { next(err); }
});

// GET /api/feedback/impact/config — get impact scoring weights
router.get('/impact/config', (req, res, next) => {
  try {
    const db = getDb();
    let config = { revenue: 40, churn: 30, volume: 30 };
    const result = db.exec("SELECT value FROM settings WHERE key = 'feedback_impact_weights'");
    if (result.length > 0 && result[0].values.length > 0) {
      config = JSON.parse(result[0].values[0][0]);
    }
    res.json(config);
  } catch (err) { next(err); }
});

// PUT /api/feedback/impact/config — update impact scoring weights
router.put('/impact/config', (req, res, next) => {
  try {
    const db = getDb();
    const { saveDb } = require('../db');
    const config = req.body;
    if (!config || typeof config.revenue !== 'number') {
      return res.status(400).json({ error: 'Invalid config' });
    }
    db.run(
      "INSERT OR REPLACE INTO settings (key, value) VALUES ('feedback_impact_weights', ?)",
      [JSON.stringify(config)]
    );
    saveDb();
    res.json(config);
  } catch (err) { next(err); }
});

// ===== TRIAGE & INSIGHT REVIEW ENDPOINTS =====

// Insight statuses (lowercase for case-insensitive matching)
const INSIGHT_STATUSES_LOWER = ['insight', "didn't advance", 'product team discussion', 'roadmap candidate', 'done'];

function isInsightStatus(status) {
  if (!status) return false;
  return INSIGHT_STATUSES_LOWER.includes(status.toLowerCase());
}

// GET /api/feedback/triage — feedback tickets grouped by status (excluding Insight statuses)
router.get('/triage', (req, res, next) => {
  try {
    const db = getDb();
    const result = db.exec('SELECT * FROM feedback ORDER BY created_date DESC');
    let feedback = [];
    if (result.length > 0) {
      feedback = result[0].values.map(row => {
        const obj = {};
        result[0].columns.forEach((col, i) => { obj[col] = row[i]; });
        return obj;
      }).filter(fb => !isInsightStatus(fb.status));
    }

    // Batch lookup: which feedback tickets are linked to insights (reverse lookup)
    const linksResult = db.exec(`
      SELECT il.feedback_jira_key, il.insight_jira_key, i.title AS insight_title, i.status AS insight_status
      FROM insight_links il
      JOIN insights i ON i.jira_key = il.insight_jira_key
    `);
    const feedbackInsightMap = {};
    if (linksResult.length > 0) {
      for (const row of linksResult[0].values) {
        const [feedbackKey, insightKey, insightTitle, insightStatus] = row;
        if (!feedbackInsightMap[feedbackKey]) feedbackInsightMap[feedbackKey] = [];
        feedbackInsightMap[feedbackKey].push({
          jira_key: insightKey,
          title: insightTitle,
          status: insightStatus
        });
      }
    }

    // Build persona lookup from scoring engine
    let personaMap = {};
    try {
      const scoreResult = computeActiveScores();
      for (const m of scoreResult.merchants) {
        personaMap[m.merchant_id] = m.persona;
      }
    } catch (e) {}

    // Annotate each feedback ticket with linked insights and persona
    for (const fb of feedback) {
      fb.linkedInsights = feedbackInsightMap[fb.jira_key] || [];
      fb.linkedInsightCount = fb.linkedInsights.length;
      fb.persona = fb.merchant_id ? (personaMap[fb.merchant_id] || null) : null;
    }

    // Group by status with defined column order
    const TRIAGE_ORDER = ['New', 'Under review', 'Reviewed'];
    const columns = {};
    for (const s of TRIAGE_ORDER) {
      columns[s] = [];
    }
    for (const fb of feedback) {
      const status = fb.status || 'New';
      if (!columns[status]) columns[status] = [];
      columns[status].push(fb);
    }

    res.json({ columns, total: feedback.length });
  } catch (err) { next(err); }
});

// GET /api/feedback/insights — insight tickets from insights table, grouped by status
router.get('/insights', (req, res, next) => {
  try {
    const db = getDb();
    const result = db.exec('SELECT * FROM insights ORDER BY created_date DESC');
    let insights = [];

    // Get authoritative link counts from insight_links table
    const linkCountResult = db.exec('SELECT insight_jira_key, COUNT(*) AS cnt FROM insight_links GROUP BY insight_jira_key');
    const linkCounts = {};
    if (linkCountResult.length > 0) {
      for (const row of linkCountResult[0].values) {
        linkCounts[row[0]] = row[1];
      }
    }

    // Get unique merchants linked to each insight via feedback tickets
    const merchantResult = db.exec(`
      SELECT DISTINCT il.insight_jira_key, f.merchant_id, f.merchant_name, f.merchant_domain, f.billing_package
      FROM insight_links il
      JOIN feedback f ON f.jira_key = il.feedback_jira_key
      WHERE f.merchant_name IS NOT NULL AND f.merchant_name != ''
      ORDER BY f.merchant_name
    `);
    const insightMerchants = {};
    if (merchantResult.length > 0) {
      for (const row of merchantResult[0].values) {
        const [insightKey, mid, name, domain, pkg] = row;
        if (!insightMerchants[insightKey]) insightMerchants[insightKey] = [];
        // Deduplicate by merchant_id (or name if no id)
        const key = mid || name;
        if (!insightMerchants[insightKey].some(m => (m.merchant_id || m.merchant_name) === key)) {
          insightMerchants[insightKey].push({ merchant_id: mid, merchant_name: name, merchant_domain: domain, billing_package: pkg });
        }
      }
    }

    // Build persona lookup from scoring engine
    let personaMap = {};
    try {
      const scoreResult = computeActiveScores();
      for (const m of scoreResult.merchants) {
        personaMap[m.merchant_id] = m.persona;
      }
    } catch (e) {}

    if (result.length > 0) {
      insights = result[0].values.map(row => {
        const obj = {};
        result[0].columns.forEach((col, i) => { obj[col] = row[i]; });
        // Parse sections JSON
        if (obj.sections) {
          try { obj.sections = JSON.parse(obj.sections); } catch (e) { obj.sections = []; }
        } else {
          obj.sections = [];
        }
        // Count linked tickets from association table
        obj.linkedTicketCount = linkCounts[obj.jira_key] || 0;
        const merchants = insightMerchants[obj.jira_key] || [];
        // Enrich merchants with persona and compute breakdown
        const breakdown = { sam: 0, transitional: 0, charlie: 0, unclassified: 0 };
        for (const m of merchants) {
          const persona = m.merchant_id ? personaMap[m.merchant_id] : null;
          m.persona = persona || null;
          if (persona === 'Sam') breakdown.sam++;
          else if (persona === 'Charlie') breakdown.charlie++;
          else if (persona === 'Transitional') breakdown.transitional++;
          else breakdown.unclassified++;
        }
        obj.linkedMerchants = merchants;
        obj.personaBreakdown = breakdown;
        return obj;
      });
    }

    // Group by status
    const INSIGHT_ORDER = ['Insight', 'Product team discussion', 'Roadmap Candidate', "Didn't Advance", 'Done'];
    const columns = {};
    for (const s of INSIGHT_ORDER) {
      columns[s] = [];
    }
    for (const ins of insights) {
      const status = ins.status || 'Insight';
      if (!columns[status]) columns[status] = [];
      columns[status].push(ins);
    }

    res.json({ columns, total: insights.length });
  } catch (err) { next(err); }
});

// PUT /api/feedback/insights/:id — update an insight record
router.put('/insights/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { saveDb } = require('../db');
    const id = parseInt(req.params.id);

    const existing = db.exec('SELECT id FROM insights WHERE id = ?', [id]);
    if (existing.length === 0 || existing[0].values.length === 0) {
      return res.status(404).json({ error: 'Insight not found' });
    }

    const ALLOWED_FIELDS = [
      'status', 'feedback_categories',
      'frequency_score', 'ux_impact_score', 'business_impact_score', 'strategic_alignment_score'
    ];

    const updates = [];
    const params = [];
    for (const field of ALLOWED_FIELDS) {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = ?`);
        params.push(req.body[field]);
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    params.push(id);
    db.run(`UPDATE insights SET ${updates.join(', ')} WHERE id = ?`, params);
    saveDb();

    // Return updated record
    const result = db.exec('SELECT * FROM insights WHERE id = ?', [id]);
    const row = result[0].values[0];
    const obj = {};
    result[0].columns.forEach((col, i) => { obj[col] = row[i]; });
    if (obj.sections) {
      try { obj.sections = JSON.parse(obj.sections); } catch (e) { obj.sections = []; }
    }

    res.json(obj);
  } catch (err) { next(err); }
});

// GET /api/feedback/categories/suggest — auto-suggest categories for a ticket
router.get('/categories/suggest', (req, res, next) => {
  try {
    const db = getDb();
    const ticketId = parseInt(req.query.id);
    if (!ticketId) return res.status(400).json({ error: 'id query parameter required' });

    // Get the ticket's text fields
    const ticketResult = db.exec(
      'SELECT title, summary, details, description, feedback_categories FROM feedback WHERE id = ?',
      [ticketId]
    );
    if (ticketResult.length === 0 || ticketResult[0].values.length === 0) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    const [title, summary, details, description, currentCats] = ticketResult[0].values[0];
    const ticketText = [title, summary, details, description].filter(Boolean).join(' ').toLowerCase();

    // Get all distinct category segments with frequencies
    const catResult = db.exec("SELECT feedback_categories FROM feedback WHERE feedback_categories IS NOT NULL AND feedback_categories != ''");
    const segmentCounts = {};
    if (catResult.length > 0) {
      for (const [raw] of catResult[0].values) {
        const segments = parseSegments(raw);
        for (const seg of segments) {
          const fullKey = seg.subcategory ? `${seg.category}: ${seg.subcategory}` : seg.category;
          segmentCounts[fullKey] = (segmentCounts[fullKey] || 0) + 1;
        }
      }
    }

    // Also count top-level categories
    const topLevelCounts = {};
    if (catResult.length > 0) {
      for (const [raw] of catResult[0].values) {
        const cats = parseCategories(raw);
        for (const cat of cats) {
          topLevelCounts[cat] = (topLevelCounts[cat] || 0) + 1;
        }
      }
    }

    // Merge top-level and detailed segments for suggestion
    const allCounts = { ...segmentCounts };
    for (const [cat, count] of Object.entries(topLevelCounts)) {
      if (!allCounts[cat]) allCounts[cat] = count;
    }

    // Score each category by keyword match
    const currentSet = new Set(
      currentCats ? currentCats.split(',').map(c => c.trim().toLowerCase()) : []
    );

    const suggestions = [];
    for (const [segment, count] of Object.entries(allCounts)) {
      const isAlreadyApplied = currentSet.has(segment.toLowerCase());
      const keywords = segment.toLowerCase().split(/[\s:,\-/]+/).filter(w => w.length > 2);

      let matchCount = 0;
      const matchedKeywords = [];
      for (const kw of keywords) {
        if (ticketText.includes(kw)) {
          matchCount++;
          matchedKeywords.push(kw);
        }
      }

      const score = matchCount > 0
        ? matchCount * 10 + Math.log(count + 1) * 5
        : 0;

      if (score > 0 || count >= 5) {
        suggestions.push({
          category: segment,
          score: Math.round(score * 10) / 10,
          frequency: count,
          matchedKeywords,
          isAlreadyApplied
        });
      }
    }

    suggestions.sort((a, b) => b.score - a.score || b.frequency - a.frequency);

    const allCategories = Object.keys(allCounts).sort();

    res.json({
      suggestions: suggestions.slice(0, 15),
      allCategories,
      currentCategories: currentCats ? currentCats.split(',').map(c => c.trim()) : []
    });
  } catch (err) { next(err); }
});

// PUT /api/feedback/:id — update a feedback record (status, categories, insight scores)
router.put('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { saveDb } = require('../db');
    const id = parseInt(req.params.id);

    const existing = db.exec('SELECT id FROM feedback WHERE id = ?', [id]);
    if (existing.length === 0 || existing[0].values.length === 0) {
      return res.status(404).json({ error: 'Feedback not found' });
    }

    const ALLOWED_FIELDS = [
      'status', 'feedback_categories',
      'frequency_score', 'ux_impact_score', 'business_impact_score', 'strategic_alignment_score'
    ];

    const updates = [];
    const params = [];
    for (const field of ALLOWED_FIELDS) {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = ?`);
        params.push(req.body[field]);
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    params.push(id);
    db.run(`UPDATE feedback SET ${updates.join(', ')} WHERE id = ?`, params);
    saveDb();

    // Return updated record
    const result = db.exec('SELECT * FROM feedback WHERE id = ?', [id]);
    const row = result[0].values[0];
    const obj = {};
    result[0].columns.forEach((col, i) => { obj[col] = row[i]; });

    res.json(obj);
  } catch (err) { next(err); }
});

module.exports = router;
