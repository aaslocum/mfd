const express = require('express');
const router = express.Router();
const { getDb, saveDb } = require('../db');
const { computeScores, computeSimpleScores, getSignalDefinitions, getDefaultWeights, getActiveProfileSettings } = require('../services/scoring-engine');

// GET /api/scoring/signals — signal definitions + default weights for the UI
router.get('/signals', (req, res) => {
  res.json({ signals: getSignalDefinitions(), defaults: getDefaultWeights() });
});

// GET /api/scoring/profiles — list saved profiles
router.get('/profiles', (req, res, next) => {
  try {
    const db = getDb();
    const result = db.exec('SELECT * FROM scoring_profiles ORDER BY created_at DESC');
    if (result.length === 0) return res.json([]);
    const profiles = result[0].values.map(row => {
      const obj = {};
      result[0].columns.forEach((col, i) => { obj[col] = row[i]; });
      obj.weights = JSON.parse(obj.weights || '{}');
      return obj;
    });
    res.json(profiles);
  } catch (err) { next(err); }
});

// GET /api/scoring/profiles/:id
router.get('/profiles/:id', (req, res, next) => {
  try {
    const db = getDb();
    const result = db.exec('SELECT * FROM scoring_profiles WHERE id = ?', [parseInt(req.params.id)]);
    if (result.length === 0 || result[0].values.length === 0) {
      return res.status(404).json({ error: 'Profile not found' });
    }
    const obj = {};
    result[0].columns.forEach((col, i) => { obj[col] = result[0].values[0][i]; });
    obj.weights = JSON.parse(obj.weights || '{}');
    res.json(obj);
  } catch (err) { next(err); }
});

// POST /api/scoring/profiles — save new profile
router.post('/profiles', (req, res, next) => {
  try {
    const { name, weights, sam_charlie_threshold, transitional_zone_enabled, transitional_lower, transitional_upper,
            scoring_mode, simple_metric, simple_threshold, simple_transitional_enabled, simple_transitional } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'name is required' });
    }
    const db = getDb();
    db.run(
      `INSERT INTO scoring_profiles (name, weights, sam_charlie_threshold, transitional_zone_enabled, transitional_lower, transitional_upper, scoring_mode, simple_metric, simple_threshold, simple_transitional_enabled, simple_transitional)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, JSON.stringify(weights || {}), sam_charlie_threshold || 50, transitional_zone_enabled ? 1 : 0,
       transitional_lower || null, transitional_upper || null,
       scoring_mode || 'weighted', simple_metric || null, simple_threshold != null ? simple_threshold : null,
       simple_transitional_enabled ? 1 : 0, simple_transitional != null ? simple_transitional : null]
    );
    saveDb();
    const idResult = db.exec('SELECT last_insert_rowid()');
    const id = idResult[0].values[0][0];
    res.json({ id, name, weights, sam_charlie_threshold, transitional_zone_enabled, transitional_lower, transitional_upper,
               scoring_mode, simple_metric, simple_threshold, simple_transitional_enabled, simple_transitional });
  } catch (err) { next(err); }
});

// PUT /api/scoring/profiles/:id — update profile
router.put('/profiles/:id', (req, res, next) => {
  try {
    const { name, weights, sam_charlie_threshold, transitional_zone_enabled, transitional_lower, transitional_upper,
            scoring_mode, simple_metric, simple_threshold, simple_transitional_enabled, simple_transitional } = req.body;
    const db = getDb();
    db.run(
      `UPDATE scoring_profiles SET name = ?, weights = ?, sam_charlie_threshold = ?,
       transitional_zone_enabled = ?, transitional_lower = ?, transitional_upper = ?,
       scoring_mode = ?, simple_metric = ?, simple_threshold = ?,
       simple_transitional_enabled = ?, simple_transitional = ?
       WHERE id = ?`,
      [name, JSON.stringify(weights), sam_charlie_threshold, transitional_zone_enabled ? 1 : 0, transitional_lower, transitional_upper,
       scoring_mode || 'weighted', simple_metric || null, simple_threshold != null ? simple_threshold : null,
       simple_transitional_enabled ? 1 : 0, simple_transitional != null ? simple_transitional : null,
       parseInt(req.params.id)]
    );
    saveDb();
    res.json({ success: true });
  } catch (err) { next(err); }
});

// PUT /api/scoring/profiles/:id/activate — set a profile as the active one
router.put('/profiles/:id/activate', (req, res, next) => {
  try {
    const db = getDb();
    const id = parseInt(req.params.id);
    db.run('UPDATE scoring_profiles SET is_active = 0');
    db.run('UPDATE scoring_profiles SET is_active = 1 WHERE id = ?', [id]);
    saveDb();
    res.json({ success: true, activeProfileId: id });
  } catch (err) { next(err); }
});

// DELETE /api/scoring/profiles/active — deactivate all profiles (use defaults)
router.delete('/profiles/active', (req, res, next) => {
  try {
    const db = getDb();
    db.run('UPDATE scoring_profiles SET is_active = 0');
    saveDb();
    res.json({ success: true, activeProfileId: null });
  } catch (err) { next(err); }
});

// GET /api/scoring/active — get the active profile settings
router.get('/active', (req, res) => {
  res.json(getActiveProfileSettings());
});

// GET /api/scoring/distribution — compute scores with query params or defaults
router.get('/distribution', (req, res, next) => {
  try {
    const activeDefaults = getActiveProfileSettings();
    let weights = activeDefaults.weights;
    let threshold = activeDefaults.threshold;
    let transitionalEnabled = activeDefaults.transitionalEnabled;
    let transitionalLower = activeDefaults.transitionalLower;
    let transitionalUpper = activeDefaults.transitionalUpper;

    if (req.query.profile_id) {
      const db = getDb();
      const result = db.exec('SELECT * FROM scoring_profiles WHERE id = ?', [parseInt(req.query.profile_id)]);
      if (result.length > 0 && result[0].values.length > 0) {
        const cols = result[0].columns;
        const vals = result[0].values[0];
        const profile = {};
        cols.forEach((col, i) => { profile[col] = vals[i]; });
        weights = JSON.parse(profile.weights || '{}');
        threshold = profile.sam_charlie_threshold || 50;
        transitionalEnabled = !!profile.transitional_zone_enabled;
        transitionalLower = profile.transitional_lower;
        transitionalUpper = profile.transitional_upper;
      }
    } else if (req.query.weights) {
      weights = JSON.parse(req.query.weights);
      threshold = parseFloat(req.query.threshold) || 50;
      transitionalEnabled = req.query.transitional_enabled === 'true';
      transitionalLower = req.query.transitional_lower ? parseFloat(req.query.transitional_lower) : undefined;
      transitionalUpper = req.query.transitional_upper ? parseFloat(req.query.transitional_upper) : undefined;
    }

    const result = computeScores(weights, threshold, transitionalEnabled, transitionalLower, transitionalUpper);
    res.json(result);
  } catch (err) { next(err); }
});

// POST /api/scoring/compute — compute with request body (for real-time slider updates)
router.post('/compute', (req, res, next) => {
  try {
    const { weights, threshold = 50, transitional_enabled = false, transitional_lower, transitional_upper } = req.body;
    if (!weights) {
      return res.status(400).json({ error: 'weights object is required' });
    }
    const result = computeScores(weights, threshold, transitional_enabled, transitional_lower, transitional_upper);
    res.json(result);
  } catch (err) { next(err); }
});

// POST /api/scoring/compute-simple — simple threshold-based scoring
router.post('/compute-simple', (req, res, next) => {
  try {
    const { metric, threshold, transitional_enabled, transitional_threshold } = req.body;
    const validMetrics = ['avgOnlineSalesPerMonth', 'avgShippedOrdersPerMonth', 'avgOnlineTxnPerMonth'];
    if (!metric || !validMetrics.includes(metric)) {
      return res.status(400).json({ error: `metric must be one of: ${validMetrics.join(', ')}` });
    }
    if (threshold == null || isNaN(threshold)) {
      return res.status(400).json({ error: 'threshold is required and must be a number' });
    }
    const transEnabled = !!transitional_enabled;
    const transThreshold = transitional_threshold != null ? parseFloat(transitional_threshold) : null;
    const result = computeSimpleScores(metric, parseFloat(threshold), transEnabled, transThreshold);
    res.json(result);
  } catch (err) { next(err); }
});

module.exports = router;
