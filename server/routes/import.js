const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const router = express.Router();

const salesImporter = require('../services/importers/sales');
const merchantsImporter = require('../services/importers/merchants');
const feedbackImporter = require('../services/importers/feedback');
const saasImporter = require('../services/importers/saas');
const acctPerfImporter = require('../services/importers/account-performance');
const cancellationsImporter = require('../services/importers/cancellations');

const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 50 * 1024 * 1024 }
});

// POST /api/import/sales
router.post('/sales', upload.single('file'), (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'CSV file is required' });
    }
    const result = salesImporter.importFile(req.file.path);
    fs.unlinkSync(req.file.path);
    res.json({ success: true, ...result });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    next(err);
  }
});

// POST /api/import/merchants
router.post('/merchants', upload.single('file'), (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'CSV file is required' });
    }
    const result = merchantsImporter.importFile(req.file.path);
    fs.unlinkSync(req.file.path);
    res.json({ success: true, ...result });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    next(err);
  }
});

// POST /api/import/merchants-sync (HubSpot API sync)
router.post('/merchants-sync', async (req, res, next) => {
  try {
    const result = await merchantsImporter.syncFromHubSpot();
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST /api/import/feedback
router.post('/feedback', upload.single('file'), (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'CSV file is required' });
    }
    const result = feedbackImporter.importFile(req.file.path);
    fs.unlinkSync(req.file.path);
    res.json({ success: true, ...result });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    next(err);
  }
});

// POST /api/import/feedback-sync (Jira API sync)
router.post('/feedback-sync', async (req, res, next) => {
  try {
    const result = await feedbackImporter.syncFromJira();
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST /api/import/saas-metrics
router.post('/saas-metrics', upload.single('file'), (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'XLSX file is required' });
    }
    const result = saasImporter.importFile(req.file.path);
    fs.unlinkSync(req.file.path);
    res.json({ success: true, ...result });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    next(err);
  }
});

// POST /api/import/account-performance
router.post('/account-performance', upload.single('file'), (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'CSV file is required' });
    }
    const result = acctPerfImporter.importFile(req.file.path);
    fs.unlinkSync(req.file.path);
    res.json({ success: true, ...result });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    next(err);
  }
});

// POST /api/import/account-performance-sync (HubSpot API sync)
router.post('/account-performance-sync', async (req, res, next) => {
  try {
    const result = await acctPerfImporter.syncFromHubSpot();
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST /api/import/cancellations
router.post('/cancellations', upload.single('file'), (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'CSV file is required' });
    }
    const result = cancellationsImporter.importFile(req.file.path);
    fs.unlinkSync(req.file.path);
    res.json({ success: true, ...result });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    next(err);
  }
});

module.exports = router;
