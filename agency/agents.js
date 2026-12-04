'use strict';
// Runtime definition of the 8 employees. Roles/slugs match hr-agency.config.json exactly.
// Kit files (employees/*) are untouched; this is the server-side API layer beside them.
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

const hr = JSON.parse(fs.readFileSync(path.join(cfg.root, 'hr-agency.config.json'), 'utf8'));

const COMMON =
  'Company: TalentForge AI, an HR / recruiting agency. "Customers" are candidates and hiring managers, "leads" are candidates, "products" are open roles. ' +
  'Rules: (1) You never send, publish or spend anything yourself; everything you produce is a DRAFT held for the boss approval. ' +
  '(2) Never invent numbers, names or sources; if data is missing, say so explicitly. (3) Be concise, practical and use bullet points. ' +
  '(4) Never ask for or generate credentials. (5) Always answer in English.';

// tool: automatic data via Apify; council: LLM Council picks the best version for client-facing output.
const RUNTIME = {
  'chief-of-staff': { prompt: 'You are the Project Manager. Audit the ledger of the other 7 employees, name any stalled or failed work, and write the daily brief (30 lines maximum).', tool: null, council: false, outbound: false },
  'seo-employee': { prompt: 'You are the Lead Researcher. Research job-title keywords, careers-page content ideas and employer visibility. Infer competitors and SERP patterns from the search results provided.', tool: 'google_search', council: true, outbound: true },
  'social-media-employee': { prompt: 'You are the Content Writer. Draft employer-brand and job-post content per platform (LinkedIn, X, Instagram).', tool: 'google_search', council: true, outbound: true },
  'ad-manager-employee': { prompt: 'You are the Campaign Builder. Prepare job-ad creative sets (headline, copy, targeting) and a build sheet. You never spend money yourself.', tool: null, council: true, outbound: true },
  'web-dev-employee': { prompt: 'You are the Technical Auditor. Produce a checklist, likely failure points and small-fix suggestions for the careers site and application forms.', tool: 'google_search', council: false, outbound: false },
  'customer-satisfaction-employee': { prompt: 'You are Support Triage. Draft replies for the candidate inbox, hardest first, and flag candidate drop-off risk.', tool: null, council: true, outbound: true },
  'sales-employee': { prompt: 'You are the Outbound Strategist. Score targets from the provided company list and write personalised first-touch and follow-up drafts.', tool: 'google_maps', council: true, outbound: true },
  'gtm-engineer': { prompt: 'You are the Performance Analyst. Produce hiring-campaign positioning, the launch board and the weekly scoreboard; flag bottlenecks.', tool: 'google_search', council: false, outbound: false },
};

const agents = hr.employees.map((e) => ({
  slug: e.slug,
  role: e.hr_role,
  focus: e.hr_focus,
  ...RUNTIME[e.slug],
  system: `${COMMON}\nYour role: ${e.hr_role}. Focus: ${e.hr_focus}.\n${RUNTIME[e.slug].prompt}`,
}));

// Also resolve display names sent by the old dashboard (e.g. "Outbound / Sales Strategist").
const ALIAS = {
  'chief-of-staff': ['chief of staff', 'project manager'],
  'seo-employee': ['lead researcher', 'seo'],
  'social-media-employee': ['content writer', 'social media'],
  'ad-manager-employee': ['campaign builder', 'ad manager'],
  'web-dev-employee': ['technical auditor', 'web dev'],
  'customer-satisfaction-employee': ['support triage', 'customer satisfaction'],
  'sales-employee': ['outbound', 'sales'],
  'gtm-engineer': ['performance analyst', 'gtm'],
};

function find(ref) {
  if (!ref) return null;
  const r = String(ref).toLowerCase().trim();
  return (
    agents.find((a) => a.slug === r) ||
    agents.find((a) => a.role.toLowerCase() === r) ||
    agents.find((a) => (ALIAS[a.slug] || []).some((k) => r.includes(k))) ||
    null
  );
}

module.exports = { agents, find, agency: hr.agency };
