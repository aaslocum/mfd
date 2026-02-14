const fs = require('fs');
const { parse } = require('csv-parse/sync');
const { getDb, saveDb } = require('../../db');

// Map HubSpot CSV column headers to database fields
const COLUMN_MAP = {
  'MID - Merchant ID': 'merchant_id',
  'Name': 'name',
  'Domain': 'domain',
  'Website Admin URL': 'website_admin_url',
  'Record ID': 'hubspot_record_id',
  'Street Address': 'street_address',
  'City': 'city',
  'State/Region': 'state',
  'Postal Code': 'postal_code',
  'Country/Region': 'country',
  'Billing Package': 'billing_package',
  'Billing Options': 'billing_options',
  'Company Category': 'company_category',
  'Ideal Customer Profile Tier': 'ideal_customer_profile_tier',
  'Paid Client': 'paid_client',
  'Company Owner': 'company_owner',
  'Marketing Agency Client': 'marketing_agency_client',
  'Agency Rep': 'agency_rep',
  'Workstand IQ Client': 'workstand_iq_client',
  'Digital Ads Client': 'digital_ads_client',
  'Digital Ads Manager': 'digital_ads_manager',
  'Using Retail POS': 'using_retail_pos',
  'Point of Sale (POS) System': 'pos_system',
  'Payment Gateway': 'payment_gateways',
  'Supplier Fulfillment Suppliers': 'supplier_fulfillment',
  'Online Sales Last 12 Months $': 'online_sales_last_12mo',
  'Phone Number': 'phone',
  // Account Summary
  'Workstand Account Type': 'workstand_account_type',
  'Client Since': 'client_since',
  'Store Count': 'store_count',
  'Dealer Subcategory': 'dealer_subcategory',
  'Number of CS Tickets in Last 12 Months': 'cs_tickets_last_12mo',
  // Agency & Paid Search
  'Marketing Agency Program': 'marketing_agency_program',
  'Marketing Agency Client Since': 'marketing_agency_client_since',
  'Digital Ads Services': 'digital_ads_services',
  'Digital Ads Client Since': 'digital_ads_client_since',
  'Web Performance Report Link': 'web_performance_report_link',
  // Integrations & Options
  'Shopping Cart Active': 'shopping_cart_active',
  'Fulfillment Methods': 'fulfillment_methods',
  'POS Current': 'pos_current',
  'Supplier Sync Suppliers': 'supplier_sync_suppliers',
  'Conversations Yes/No': 'conversations_enabled',
  'Last Admin Login': 'last_admin_login',
  'Custom Website': 'custom_website',
  'Last Homepage Update': 'last_homepage_update',
  'Last ADA Site Review/Update Completed': 'last_ada_review_completed',
  // Billing Info
  'Billing Start Date': 'billing_start_date',
  'Next Invoice Date': 'next_invoice_date',
  'Last Invoice Total': 'last_invoice_total',
  'Subscription Billing After Coupon': 'subscription_billing_after_coupon',
  'Has Coupon': 'has_coupon',
  'Coupon Category': 'coupon_category',
  'Coupon Amount': 'coupon_amount',
  'Coupon Duration (Months)': 'coupon_duration_months',
  'Coupon Expiration Month': 'coupon_expiration_month',
  'Stripe Customer ID': 'stripe_customer_id',
  'Stripe Customer URL': 'stripe_customer_url'
};

// Map HubSpot display label → DB column (for property discovery via API)
// Some labels differ slightly from CSV headers (e.g. "Company owner" vs "Company Owner")
const HUBSPOT_LABEL_TO_DB = {
  'MID - Merchant ID': 'merchant_id',
  'Name': 'name',
  'Company Domain Name': 'domain',
  'Website Admin URL': 'website_admin_url',
  'Street Address': 'street_address',
  'City': 'city',
  'State/Region': 'state',
  'Postal Code': 'postal_code',
  'Country/Region': 'country',
  'Billing Package': 'billing_package',
  'Billing Options': 'billing_options',
  'Company Category': 'company_category',
  'Ideal Customer Profile Tier': 'ideal_customer_profile_tier',
  'Paid Client': 'paid_client',
  'Company owner': 'company_owner',
  'Marketing Agency Client': 'marketing_agency_client',
  'Agency Rep': 'agency_rep',
  'Workstand IQ Client': 'workstand_iq_client',
  'Digital Ads Client': 'digital_ads_client',
  'Digital Ads Manager': 'digital_ads_manager',
  'Using Retail POS': 'using_retail_pos',
  'Point of Sale (POS) System': 'pos_system',
  'Payment Gateway': 'payment_gateways',
  'Supplier Fulfillment Suppliers': 'supplier_fulfillment',
  'Online Sales Last 12 Months $': 'online_sales_last_12mo',
  'Phone Number': 'phone',
  // Account Summary
  'Workstand Account Type': 'workstand_account_type',
  'Client Since': 'client_since',
  'Store Count': 'store_count',
  'Dealer Subcategory': 'dealer_subcategory',
  'Number of CS Tickets in Last 12 Months': 'cs_tickets_last_12mo',
  // Agency & Paid Search
  'Marketing Agency Program': 'marketing_agency_program',
  'Marketing Agency Client Since': 'marketing_agency_client_since',
  'Digital Ads Services': 'digital_ads_services',
  'Digital Ads Client Since': 'digital_ads_client_since',
  'Web Performance Report Link': 'web_performance_report_link',
  // Integrations & Options
  'Shopping Cart Active': 'shopping_cart_active',
  'Fulfillment Methods': 'fulfillment_methods',
  'POS Current': 'pos_current',
  'Supplier Sync Suppliers': 'supplier_sync_suppliers',
  'Conversations Yes/No': 'conversations_enabled',
  'Last Admin Login': 'last_admin_login',
  'Custom Website': 'custom_website',
  'Last Homepage Update': 'last_homepage_update',
  'Last ADA Site Review/Update Completed': 'last_ada_review_completed',
  // Billing Info
  'Billing Start Date': 'billing_start_date',
  'Next Invoice Date': 'next_invoice_date',
  'Last Invoice Total': 'last_invoice_total',
  'Subscription Billing After Coupon': 'subscription_billing_after_coupon',
  'Has Coupon': 'has_coupon',
  'Coupon Category': 'coupon_category',
  'Coupon Amount': 'coupon_amount',
  'Coupon Duration (Months)': 'coupon_duration_months',
  'Coupon Expiration Month': 'coupon_expiration_month',
  'Stripe Customer ID': 'stripe_customer_id',
  'Stripe Customer URL': 'stripe_customer_url'
};

// Well-known HubSpot internal names we can map without discovery
const KNOWN_PROPERTIES = {
  'name': 'name',
  'domain': 'domain',
  'address': 'street_address',
  'city': 'city',
  'state': 'state',
  'zip': 'postal_code',
  'country': 'country',
  'phone': 'phone',
  'hs_object_id': 'hubspot_record_id'
};

const BOOL_FIELDS = [
  'paid_client', 'marketing_agency_client', 'workstand_iq_client', 'digital_ads_client', 'using_retail_pos',
  'shopping_cart_active', 'pos_current', 'conversations_enabled', 'has_coupon'
];

const NUMERIC_FIELDS = [
  'online_sales_last_12mo', 'store_count', 'cs_tickets_last_12mo',
  'last_invoice_total', 'subscription_billing_after_coupon', 'coupon_amount', 'coupon_duration_months'
];

const DATE_FIELDS = [
  'client_since', 'marketing_agency_client_since', 'digital_ads_client_since',
  'last_admin_login', 'last_homepage_update', 'last_ada_review_completed',
  'billing_start_date', 'next_invoice_date', 'coupon_expiration_month'
];

function parseBool(val) {
  if (val === null || val === undefined || val === '') return 0;
  const lower = String(val).toLowerCase().trim();
  return (lower === 'yes' || lower === 'true' || lower === '1') ? 1 : 0;
}

// --- HubSpot API helpers ---

function getHubSpotToken() {
  const db = getDb();
  const r = db.exec("SELECT value FROM settings WHERE key = 'hubspot_access_token'");
  const token = r.length > 0 ? r[0].values[0][0] : null;
  if (!token) throw new Error('HubSpot access token not configured. Go to Settings to set it up.');
  return token;
}

async function hubspotFetch(token, url) {
  const response = await fetch(url, {
    headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' }
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`HubSpot API error ${response.status}: ${text}`);
  }
  return response.json();
}

// Discover HubSpot company property internal names by matching labels
async function discoverProperties(token) {
  // Fetch all company properties from HubSpot
  const data = await hubspotFetch(token, 'https://api.hubapi.com/crm/v3/properties/companies');

  // Build label → internal name mapping
  const labelToInternal = {};
  for (const prop of data.results) {
    labelToInternal[prop.label] = prop.name;
  }

  // Build the mapping: internal HubSpot name → DB column
  const propertyMap = {};

  // First add well-known properties
  for (const [hsName, dbCol] of Object.entries(KNOWN_PROPERTIES)) {
    propertyMap[hsName] = dbCol;
  }

  // Then match by label for custom/non-obvious properties
  for (const [label, dbCol] of Object.entries(HUBSPOT_LABEL_TO_DB)) {
    if (Object.values(propertyMap).includes(dbCol)) continue; // already mapped
    const internalName = labelToInternal[label];
    if (internalName) {
      propertyMap[internalName] = dbCol;
    }
  }

  // Store discovered map in settings
  const db = getDb();
  db.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ['hubspot_property_map', JSON.stringify(propertyMap)]
  );
  saveDb();

  return propertyMap;
}

// --- Main sync function ---
async function syncFromHubSpot() {
  const token = getHubSpotToken();
  const db = getDb();

  // Get or discover property map — re-discover if cached map has fewer properties than expected
  const expectedDbCols = Object.values(HUBSPOT_LABEL_TO_DB).length;
  const mapRow = db.exec("SELECT value FROM settings WHERE key = 'hubspot_property_map'");
  let propertyMap = mapRow.length > 0 && mapRow[0].values[0][0]
    ? JSON.parse(mapRow[0].values[0][0])
    : null;

  if (!propertyMap || Object.keys(propertyMap).length < expectedDbCols - 5) {
    // Re-discover: cached map is missing or stale (new fields were added)
    propertyMap = await discoverProperties(token);
  }

  // Build the list of HubSpot property names to request
  const hsProperties = Object.keys(propertyMap);

  let imported = 0;
  let skipped = 0;
  let updated = 0;
  const errors = [];
  let after = undefined;

  // Paginate through all companies
  while (true) {
    let url = `https://api.hubapi.com/crm/v3/objects/companies?limit=100&properties=${hsProperties.join(',')}`;
    if (after) {
      url += `&after=${after}`;
    }

    const data = await hubspotFetch(token, url);

    for (const company of data.results) {
      try {
        const props = company.properties || {};

        // Build mapped row from HubSpot properties
        const mapped = {};
        for (const [hsName, dbCol] of Object.entries(propertyMap)) {
          const val = props[hsName];
          if (val !== undefined && val !== null) {
            mapped[dbCol] = val;
          }
        }

        const merchantId = parseInt(mapped.merchant_id);
        if (!merchantId) {
          skipped++;
          continue;
        }

        // Ensure hubspot_record_id is set
        if (!mapped.hubspot_record_id) {
          mapped.hubspot_record_id = company.id;
        }

        // Handle boolean fields
        for (const f of BOOL_FIELDS) {
          if (mapped[f] !== undefined) mapped[f] = parseBool(mapped[f]);
        }

        // Handle numeric fields
        for (const f of NUMERIC_FIELDS) {
          if (mapped[f] !== undefined && mapped[f] !== null) {
            mapped[f] = parseFloat(String(mapped[f]).replace(/[,$]/g, '')) || null;
          }
        }

        // Clean NULL strings
        for (const key of Object.keys(mapped)) {
          if (mapped[key] === 'NULL' || mapped[key] === 'null' || mapped[key] === '--') {
            mapped[key] = null;
          }
        }

        // Convert HubSpot epoch timestamps to ISO dates for date fields
        for (const f of DATE_FIELDS) {
          if (mapped[f] !== undefined && mapped[f] !== null) {
            const ts = Number(mapped[f]);
            if (!isNaN(ts) && ts > 1e12) {
              // HubSpot sends dates as epoch milliseconds
              mapped[f] = new Date(ts).toISOString().split('T')[0];
            }
          }
        }

        // Upsert
        const existing = db.exec('SELECT merchant_id FROM merchants WHERE merchant_id = ?', [merchantId]);
        if (existing.length > 0 && existing[0].values.length > 0) {
          const setClauses = [];
          const values = [];
          for (const [key, val] of Object.entries(mapped)) {
            if (key === 'merchant_id') continue;
            if (val !== undefined) {
              setClauses.push(`${key} = ?`);
              values.push(val === '' ? null : val);
            }
          }
          setClauses.push('updated_at = CURRENT_TIMESTAMP');
          values.push(merchantId);
          db.run(`UPDATE merchants SET ${setClauses.join(', ')} WHERE merchant_id = ?`, values);
          updated++;
        } else {
          const cols = ['merchant_id'];
          const vals = [merchantId];
          const placeholders = ['?'];
          for (const [key, val] of Object.entries(mapped)) {
            if (key === 'merchant_id') continue;
            if (val !== undefined) {
              cols.push(key);
              vals.push(val === '' ? null : val);
              placeholders.push('?');
            }
          }
          db.run(`INSERT INTO merchants (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`, vals);
        }
        imported++;
      } catch (e) {
        skipped++;
        errors.push(`Company ${company.id}: ${e.message}`);
      }
    }

    // HubSpot cursor pagination
    if (data.paging && data.paging.next && data.paging.next.after) {
      after = data.paging.next.after;
    } else {
      break;
    }
  }

  // Save last sync time
  db.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ['hubspot_last_sync', new Date().toISOString()]
  );

  saveDb();
  return { imported, updated, skipped, errors: errors.slice(0, 10) };
}

// --- CSV import (kept as fallback) ---
function importFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const records = parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true
  });

  const db = getDb();
  let imported = 0;
  let skipped = 0;
  const errors = [];

  for (const row of records) {
    try {
      // Build mapped row
      const mapped = {};
      for (const [csvCol, dbCol] of Object.entries(COLUMN_MAP)) {
        if (row[csvCol] !== undefined) {
          mapped[dbCol] = row[csvCol];
        }
      }

      const merchantId = parseInt(mapped.merchant_id);
      if (!merchantId) {
        skipped++;
        errors.push(`Missing merchant_id in row: ${JSON.stringify(row).slice(0, 100)}`);
        continue;
      }

      // Handle boolean fields
      for (const f of BOOL_FIELDS) {
        if (mapped[f] !== undefined) mapped[f] = parseBool(mapped[f]);
      }

      // Handle numeric fields
      for (const f of NUMERIC_FIELDS) {
        if (mapped[f] !== undefined && mapped[f] !== null) {
          mapped[f] = parseFloat(String(mapped[f]).replace(/[,$]/g, '')) || null;
        }
      }

      // Clean NULL strings
      for (const key of Object.keys(mapped)) {
        if (mapped[key] === 'NULL' || mapped[key] === 'null' || mapped[key] === '--') {
          mapped[key] = null;
        }
      }

      // Upsert
      const existing = db.exec('SELECT merchant_id FROM merchants WHERE merchant_id = ?', [merchantId]);
      if (existing.length > 0 && existing[0].values.length > 0) {
        // Update
        const setClauses = [];
        const values = [];
        const skipFields = ['merchant_id'];
        for (const [key, val] of Object.entries(mapped)) {
          if (skipFields.includes(key)) continue;
          if (val !== undefined) {
            setClauses.push(`${key} = ?`);
            values.push(val === '' ? null : val);
          }
        }
        setClauses.push('updated_at = CURRENT_TIMESTAMP');
        values.push(merchantId);
        db.run(`UPDATE merchants SET ${setClauses.join(', ')} WHERE merchant_id = ?`, values);
      } else {
        // Insert
        const cols = ['merchant_id'];
        const vals = [merchantId];
        const placeholders = ['?'];
        for (const [key, val] of Object.entries(mapped)) {
          if (key === 'merchant_id') continue;
          if (val !== undefined) {
            cols.push(key);
            vals.push(val === '' ? null : val);
            placeholders.push('?');
          }
        }
        db.run(`INSERT INTO merchants (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`, vals);
      }

      imported++;
    } catch (e) {
      skipped++;
      errors.push(`Row error: ${e.message}`);
    }
  }

  saveDb();
  return { imported, skipped, errors: errors.slice(0, 10) };
}

module.exports = { importFile, syncFromHubSpot };
