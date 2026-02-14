const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const DB_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DB_DIR, 'workstand.db');

let db = null;
let dbReady = null;

function initDb() {
  if (dbReady) return dbReady;

  dbReady = initSqlJs().then(SQL => {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }

    if (fs.existsSync(DB_PATH)) {
      const buffer = fs.readFileSync(DB_PATH);
      db = new SQL.Database(buffer);
    } else {
      db = new SQL.Database();
    }

    db.run('PRAGMA journal_mode = WAL');
    db.run('PRAGMA foreign_keys = ON');
    runMigrations();
    saveDb();
    return db;
  });

  return dbReady;
}

function getDb() {
  if (!db) throw new Error('Database not initialized. Call initDb() first.');
  return db;
}

function saveDb() {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

function runMigrations() {
  db.run(`
    CREATE TABLE IF NOT EXISTS merchants (
      merchant_id INTEGER PRIMARY KEY,
      name TEXT,
      domain TEXT,
      website_admin_url TEXT,
      hubspot_record_id TEXT,
      street_address TEXT,
      city TEXT,
      state TEXT,
      postal_code TEXT,
      country TEXT,
      billing_package TEXT,
      billing_options TEXT,
      company_category TEXT,
      ideal_customer_profile_tier TEXT,
      paid_client BOOLEAN,
      company_owner TEXT,
      marketing_agency_client BOOLEAN DEFAULT 0,
      agency_rep TEXT,
      workstand_iq_client BOOLEAN DEFAULT 0,
      digital_ads_client BOOLEAN DEFAULT 0,
      digital_ads_manager TEXT,
      using_retail_pos BOOLEAN DEFAULT 0,
      pos_system TEXT,
      payment_gateways TEXT,
      supplier_fulfillment TEXT,
      online_sales_last_12mo REAL,
      phone TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS sales_activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      merchant_id INTEGER,
      month TEXT,
      category TEXT,
      channel TEXT,
      sub_group TEXT,
      record_count INTEGER,
      avg_amount REAL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jira_key TEXT UNIQUE,
      title TEXT,
      status TEXT,
      company_type TEXT,
      feedback_channel TEXT,
      created_date TEXT,
      store_count INTEGER,
      feedback_categories TEXT,
      reporter TEXT,
      account_type TEXT,
      billing_package TEXT,
      global_tags TEXT,
      merchant_id INTEGER,
      merchant_name TEXT,
      merchant_domain TEXT,
      summary TEXT,
      details TEXT,
      hubspot_url TEXT,
      matched BOOLEAN DEFAULT 0,
      FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS saas_metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      month TEXT UNIQUE,
      client_count INTEGER,
      retention_rate_monthly REAL,
      retention_rate_6mo_rolling REAL,
      churn_rate REAL,
      cancellation_store_closing_pct REAL,
      hosted_subscription_arr REAL,
      all_subscription_arr REAL,
      total_monthly_recurring_revenue REAL,
      hosted_monthly_revenue REAL,
      online_sales_per_client REAL,
      total_online_dollars REAL,
      total_online_transactions INTEGER,
      avg_instore_sales REAL,
      total_instore_dollars REAL,
      total_instore_transactions INTEGER,
      pro_count INTEGER,
      ebike_count INTEGER,
      local_count INTEGER,
      basic_count INTEGER,
      lite_count INTEGER,
      total_count INTEGER
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS hubspot_account_performance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      merchant_id INTEGER,
      month TEXT,
      online_sales_last_week REAL,
      online_sales_last_month REAL,
      online_sales_last_month_count INTEGER,
      online_sales_mom_pct_change REAL,
      online_sales_ytd REAL,
      online_sales_ytd_count INTEGER,
      online_sales_last_year REAL,
      sessions_last_month INTEGER,
      revenue_per_session REAL,
      avg_order_value REAL,
      conversion_rate REAL,
      abandoned_cart_rate REAL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(merchant_id),
      UNIQUE(merchant_id, month)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS scoring_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      weights TEXT,
      sam_charlie_threshold REAL,
      transitional_zone_enabled BOOLEAN DEFAULT 0,
      transitional_lower REAL,
      transitional_upper REAL,
      scoring_mode TEXT DEFAULT 'weighted',
      simple_metric TEXT,
      simple_threshold REAL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      is_active BOOLEAN DEFAULT 0
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS cancellations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_name TEXT,
      billing_package TEXT,
      cancellation_date TEXT,
      cancellation_notes TEXT,
      time_as_client TEXT,
      times_canceled INTEGER,
      marketing_agency_client TEXT,
      digital_ads_client TEXT,
      workstand_iq_client TEXT,
      pos_current TEXT,
      avg_monthly_online_sales REAL,
      online_sales_last_12mo REAL,
      online_sales_last_dollar REAL,
      go_live_date TEXT,
      last_admin_login TEXT,
      shopping_cart_active TEXT,
      icp_tier TEXT,
      website_solution TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS pricing_scenarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      config TEXT NOT NULL,
      results TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Insights table — synthesized from multiple feedback tickets
  db.run(`
    CREATE TABLE IF NOT EXISTS insights (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jira_key TEXT UNIQUE,
      title TEXT,
      status TEXT,
      description TEXT,
      feedback_categories TEXT,
      reporter TEXT,
      created_date TEXT,
      frequency_score INTEGER,
      ux_impact_score INTEGER,
      business_impact_score INTEGER,
      strategic_alignment_score INTEGER,
      sections TEXT
    )
  `);

  // Links between insights and the feedback tickets they reference
  db.run(`
    CREATE TABLE IF NOT EXISTS insight_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      insight_jira_key TEXT NOT NULL,
      feedback_jira_key TEXT NOT NULL,
      section_title TEXT,
      link_summary TEXT,
      UNIQUE(insight_jira_key, feedback_jira_key)
    )
  `);

  // Add description column to feedback table (ALTER TABLE for existing DBs)
  try { db.run('ALTER TABLE feedback ADD COLUMN description TEXT'); } catch (e) {}

  // Add new Account Info columns to merchants table (ALTER TABLE for existing DBs)
  const newMerchantCols = [
    // Account Summary
    ['workstand_account_type', 'TEXT'],
    ['client_since', 'TEXT'],
    ['store_count', 'INTEGER'],
    ['dealer_subcategory', 'TEXT'],
    ['cs_tickets_last_12mo', 'INTEGER'],
    // Agency & Paid Search
    ['marketing_agency_program', 'TEXT'],
    ['marketing_agency_client_since', 'TEXT'],
    ['digital_ads_services', 'TEXT'],
    ['digital_ads_client_since', 'TEXT'],
    ['web_performance_report_link', 'TEXT'],
    // Integrations & Options
    ['shopping_cart_active', 'INTEGER DEFAULT 0'],
    ['fulfillment_methods', 'TEXT'],
    ['pos_current', 'INTEGER DEFAULT 0'],
    ['supplier_sync_suppliers', 'TEXT'],
    ['conversations_enabled', 'INTEGER DEFAULT 0'],
    ['last_admin_login', 'TEXT'],
    ['custom_website', 'TEXT'],
    ['last_homepage_update', 'TEXT'],
    ['last_ada_review_completed', 'TEXT'],
    // Billing Info
    ['billing_start_date', 'TEXT'],
    ['next_invoice_date', 'TEXT'],
    ['last_invoice_total', 'REAL'],
    ['subscription_billing_after_coupon', 'REAL'],
    ['has_coupon', 'INTEGER DEFAULT 0'],
    ['coupon_category', 'TEXT'],
    ['coupon_amount', 'REAL'],
    ['coupon_duration_months', 'INTEGER'],
    ['coupon_expiration_month', 'TEXT'],
    ['stripe_customer_id', 'TEXT'],
    ['stripe_customer_url', 'TEXT']
  ];
  for (const [col, type] of newMerchantCols) {
    try { db.run(`ALTER TABLE merchants ADD COLUMN ${col} ${type}`); } catch (e) {}
  }

  // Add simple scoring columns to scoring_profiles (ALTER TABLE for existing DBs)
  try { db.run("ALTER TABLE scoring_profiles ADD COLUMN scoring_mode TEXT DEFAULT 'weighted'"); } catch (e) {}
  try { db.run('ALTER TABLE scoring_profiles ADD COLUMN simple_metric TEXT'); } catch (e) {}
  try { db.run('ALTER TABLE scoring_profiles ADD COLUMN simple_threshold REAL'); } catch (e) {}
  try { db.run('ALTER TABLE scoring_profiles ADD COLUMN simple_transitional_enabled BOOLEAN DEFAULT 0'); } catch (e) {}
  try { db.run('ALTER TABLE scoring_profiles ADD COLUMN simple_transitional REAL'); } catch (e) {}

  // Insight scoring columns for feedback table
  try { db.run('ALTER TABLE feedback ADD COLUMN frequency_score INTEGER'); } catch (e) {}
  try { db.run('ALTER TABLE feedback ADD COLUMN ux_impact_score INTEGER'); } catch (e) {}
  try { db.run('ALTER TABLE feedback ADD COLUMN business_impact_score INTEGER'); } catch (e) {}
  try { db.run('ALTER TABLE feedback ADD COLUMN strategic_alignment_score INTEGER'); } catch (e) {}

  // Create indexes (using IF NOT EXISTS via try/catch since sql.js doesn't support IF NOT EXISTS on indexes consistently)
  try { db.run('CREATE INDEX idx_sales_merchant_month ON sales_activity(merchant_id, month)'); } catch (e) {}
  try { db.run('CREATE INDEX idx_feedback_merchant ON feedback(merchant_id)'); } catch (e) {}
  try { db.run('CREATE INDEX idx_saas_month ON saas_metrics(month)'); } catch (e) {}
  try { db.run('CREATE INDEX idx_acct_perf_merchant_month ON hubspot_account_performance(merchant_id, month)'); } catch (e) {}
  try { db.run('CREATE INDEX idx_feedback_status ON feedback(status)'); } catch (e) {}

  // insight_links: add link_source column and indexes for efficient lookups
  try { db.run("ALTER TABLE insight_links ADD COLUMN link_source TEXT DEFAULT 'description'"); } catch (e) {}
  try { db.run('CREATE INDEX idx_insight_links_feedback ON insight_links(feedback_jira_key)'); } catch (e) {}
  try { db.run('CREATE INDEX idx_insight_links_insight ON insight_links(insight_jira_key)'); } catch (e) {}
}

module.exports = { initDb, getDb, saveDb };
