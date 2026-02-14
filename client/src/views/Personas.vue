<script setup>
// Static informational page — no API calls needed
</script>

<template>
  <div class="personas-page">
    <header class="page-header">
      <h1>Customer Personas</h1>
      <p class="page-subtitle">Understanding our two core customer archetypes helps align product, pricing, and support strategies.</p>
    </header>

    <div class="persona-cards">
      <!-- SAM -->
      <div class="persona-card sam">
        <div class="persona-header">
          <div class="avatar sam-avatar">S</div>
          <div class="persona-identity">
            <h2>Sam</h2>
            <div class="persona-meta">
              <span>Age: 50</span>
              <span>Mobile, AL</span>
            </div>
            <div class="persona-role">Bike Shop Owner &middot; Full-time</div>
            <div class="persona-biz">Single-location retail shop</div>
          </div>
          <span class="persona-badge sam-badge">Sam</span>
        </div>

        <div class="persona-traits">
          <span class="trait">Low technical knowledge</span>
          <span class="trait">Practical</span>
          <span class="trait">Cautious with change</span>
          <span class="trait">Appreciates guidance from trusted experts</span>
        </div>

        <blockquote class="persona-quote">
          &ldquo;I want tools that help me run my shop without needing to become a tech expert.&rdquo;
        </blockquote>

        <div class="persona-section">
          <h3>Motivation</h3>
          <p>Sam owns and operates a local bike shop. He's deeply invested in quality and customer relationships, but he doesn't enjoy dealing with software. He wants technology to support his business — not become another job. His goal is simple: stable, trustworthy operations.</p>
        </div>

        <div class="persona-section">
          <h3>Goals</h3>
          <ul>
            <li>Run a profitable, sustainable business</li>
            <li>Deliver a reliable customer experience</li>
            <li>Control costs while growing revenue</li>
            <li>Make confident decisions with limited time</li>
          </ul>
        </div>

        <div class="persona-section">
          <h3>Frustrations</h3>
          <ul class="frustrations">
            <li>Rising costs and shrinking margins</li>
            <li>Difficulty standing out from competitors</li>
            <li>Fragmented systems and inefficient workflows</li>
            <li>Too much time reacting, instead of planning</li>
            <li>Systems generating noise or irrelevant information</li>
          </ul>
        </div>
      </div>

      <!-- CHARLIE -->
      <div class="persona-card charlie">
        <div class="persona-header">
          <div class="avatar charlie-avatar">C</div>
          <div class="persona-identity">
            <h2>Charlie</h2>
            <div class="persona-meta">
              <span>Age: 30</span>
              <span>Philadelphia, PA</span>
            </div>
            <div class="persona-role">Ecommerce Manager &middot; Full-time</div>
            <div class="persona-biz">Multi-location retail shop (2 locations)</div>
          </div>
          <span class="persona-badge charlie-badge">Charlie</span>
        </div>

        <div class="persona-traits">
          <span class="trait">Medium technical knowledge</span>
          <span class="trait">Medium business knowledge</span>
          <span class="trait">Comfort with tools, dashboards, and integrations</span>
          <span class="trait">Outcome-driven</span>
        </div>

        <blockquote class="persona-quote">
          &ldquo;I need our online store to perform, stay accurate, and scale without constant firefighting.&rdquo;
        </blockquote>

        <div class="persona-section">
          <h3>Motivation</h3>
          <p>Charlie is responsible for the online store's success. She feels direct pressure to keep everything running smoothly — revenue, inventory, site performance, and customer experience all roll up to her. She's comfortable working across systems but frustrated when tools don't communicate clearly. She wants confidence that what customers see online reflects reality.</p>
        </div>

        <div class="persona-section">
          <h3>Goals</h3>
          <ul>
            <li>Deliver a seamless customer journey from website to fulfillment</li>
            <li>Increase online revenue year over year</li>
            <li>Maintain accurate inventory, pricing, and availability</li>
            <li>Quickly identify and isolate issues</li>
            <li>Build a scalable ecommerce foundation for growth</li>
          </ul>
        </div>

        <div class="persona-section">
          <h3>Frustrations</h3>
          <ul class="frustrations">
            <li>Shoppers abandoning due to poor checkout experience</li>
            <li>Inventory inaccuracies that damage trust and conversion</li>
            <li>Fragmented systems that don't sync reliably</li>
            <li>Manual workarounds and operational overhead</li>
            <li>Limited visibility into where issues originate</li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.personas-page {
  max-width: 1200px;
  margin: 0 auto;
}

.page-header {
  margin-bottom: 32px;
}

.page-header h1 {
  font-size: 24px;
  font-weight: 700;
  margin-bottom: 6px;
}

.page-subtitle {
  color: var(--color-text-secondary);
  font-size: 15px;
}

.persona-cards {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 28px;
}

@media (max-width: 900px) {
  .persona-cards {
    grid-template-columns: 1fr;
  }
}

.persona-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 28px;
  box-shadow: var(--shadow);
  border-top: 4px solid transparent;
}

.persona-card.sam {
  border-top-color: var(--color-sam);
}

.persona-card.charlie {
  border-top-color: var(--color-charlie);
}

/* Header */
.persona-header {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  margin-bottom: 18px;
  position: relative;
}

.avatar {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: 700;
  color: #fff;
  flex-shrink: 0;
}

.sam-avatar {
  background: var(--color-sam);
}

.charlie-avatar {
  background: var(--color-charlie);
}

.persona-identity h2 {
  font-size: 20px;
  font-weight: 700;
  margin-bottom: 2px;
}

.persona-meta {
  display: flex;
  gap: 12px;
  font-size: 13px;
  color: var(--color-text-secondary);
}

.persona-role {
  font-size: 14px;
  font-weight: 600;
  margin-top: 4px;
}

.persona-biz {
  font-size: 13px;
  color: var(--color-text-secondary);
  margin-top: 1px;
}

.persona-badge {
  position: absolute;
  top: 0;
  right: 0;
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 12px;
  color: #fff;
}

.sam-badge {
  background: var(--color-sam);
}

.charlie-badge {
  background: var(--color-charlie);
}

/* Traits */
.persona-traits {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 18px;
}

.trait {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 12px;
  background: var(--color-bg);
  color: var(--color-text-secondary);
  border: 1px solid var(--color-border);
}

/* Quote */
.persona-quote {
  font-style: italic;
  font-size: 14px;
  color: var(--color-text-secondary);
  border-left: 3px solid var(--color-border);
  padding: 10px 16px;
  margin-bottom: 22px;
  background: var(--color-bg);
  border-radius: 0 var(--radius) var(--radius) 0;
  line-height: 1.6;
}

.sam .persona-quote {
  border-left-color: var(--color-sam);
}

.charlie .persona-quote {
  border-left-color: var(--color-charlie);
}

/* Sections */
.persona-section {
  margin-bottom: 18px;
}

.persona-section:last-child {
  margin-bottom: 0;
}

.persona-section h3 {
  font-size: 14px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-secondary);
  margin-bottom: 8px;
}

.persona-section p {
  font-size: 14px;
  line-height: 1.65;
  color: var(--color-text);
}

.persona-section ul {
  list-style: none;
  padding: 0;
}

.persona-section ul li {
  font-size: 14px;
  padding: 5px 0 5px 22px;
  position: relative;
  line-height: 1.5;
}

.persona-section ul li::before {
  content: '✓';
  position: absolute;
  left: 0;
  color: var(--color-success);
  font-weight: 600;
  font-size: 13px;
}

.persona-section ul.frustrations li::before {
  content: '✕';
  color: var(--color-danger);
}
</style>
