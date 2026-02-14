// Quick test: pass token as CLI arg to test HubSpot API connectivity
// Usage: node _test_hubspot.js pat-na1-xxxxx
process.chdir(__dirname);
const token = process.argv[2];

if (!token) {
  console.log('Usage: node _test_hubspot.js <hubspot-access-token>');
  console.log('This is a quick connectivity test — run it after you save your token in Settings.');
  process.exit(0);
}

(async () => {
  try {
    // Test basic connectivity
    const r1 = await fetch('https://api.hubapi.com/crm/v3/objects/companies?limit=1', {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
    });
    console.log('Companies endpoint:', r1.status);
    const d1 = await r1.json();
    console.log('Total companies:', d1.total);

    // Test properties endpoint
    const r2 = await fetch('https://api.hubapi.com/crm/v3/properties/companies', {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
    });
    console.log('Properties endpoint:', r2.status);
    const d2 = await r2.json();
    console.log('Total properties:', d2.results.length);

    // Look for key custom properties
    const lookFor = ['MID - Merchant ID', 'Billing Package', 'Billing Options', 'Company Category',
      'Ideal Customer Profile Tier', 'Paid Client', 'Website Admin URL', 'Marketing Agency Client',
      'Workstand IQ Client', 'Digital Ads Client', 'Digital Ads Manager', 'Agency Rep',
      'Using Retail POS', 'Point of Sale (POS) System', 'Payment Gateway',
      'Supplier Fulfillment Suppliers', 'Online Sales Last 12 Months $', 'Company owner'];
    console.log('\nProperty discovery:');
    for (const prop of d2.results) {
      if (lookFor.includes(prop.label)) {
        console.log(`  "${prop.label}" => ${prop.name}`);
      }
    }
  } catch (e) {
    console.error('Error:', e.message);
    if (e.cause) console.error('Cause:', e.cause.message);
  }
  process.exit(0);
})();
