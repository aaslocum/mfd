const express = require('express');
const cors = require('cors');
const path = require('path');
const { initDb } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Initialize database before starting server
initDb().then(() => {
  // API routes
  app.use('/api/import', require('./routes/import'));
  app.use('/api/dashboard', require('./routes/dashboard'));
  app.use('/api/merchants', require('./routes/merchants'));
  app.use('/api/scoring', require('./routes/scoring'));
  app.use('/api/mismatches', require('./routes/mismatches'));
  app.use('/api/feedback', require('./routes/feedback'));
  app.use('/api/pricing', require('./routes/pricing'));
  app.use('/api/settings', require('./routes/settings'));
  app.use('/api/cancellations', require('./routes/cancellations'));
  app.use('/api/economics', require('./routes/economics'));
  app.use('/api/scenarios', require('./routes/scenarios'));
  app.use('/api/strategic', require('./routes/strategic'));

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Serve static frontend in production
  app.use(express.static(path.join(__dirname, 'public')));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: 'API endpoint not found' });
    }
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  // Error handler
  app.use((err, req, res, next) => {
    console.error('Server error:', err.message);
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  });

  app.listen(PORT, () => {
    console.log(`Merchant Insight Tool running at http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});
