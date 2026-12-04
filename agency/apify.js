'use strict';
// Apify REST: bir actor'ı senkron çalıştırıp dataset öğelerini döndürür.
// Kullanım: Google Search ve Google Maps scraper'ları (ücretsiz plan kredisi sınırlı: APIFY_MAX_ITEMS).
const cfg = require('./config');

const enabled = () => Boolean(cfg.apify.token);

async function runActor(actorId, input) {
  if (!enabled()) throw new Error('APIFY_TOKEN is not set');
  const url = `${cfg.apify.baseUrl}/acts/${actorId}/run-sync-get-dataset-items?timeout=${cfg.apify.timeoutSec}&limit=${cfg.apify.maxItems}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apify.token}` },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout((cfg.apify.timeoutSec + 15) * 1000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Apify ${res.status}: ${text.slice(0, 300)}`);
  const items = JSON.parse(text);
  return Array.isArray(items) ? items.slice(0, cfg.apify.maxItems) : [];
}

// apify/google-search-scraper -> organik sonuçlar
async function googleSearch(query) {
  const pages = await runActor(cfg.apify.actors.googleSearch, {
    queries: query,
    maxPagesPerQuery: 1,
    resultsPerPage: Math.min(10, cfg.apify.maxItems),
  });
  const out = [];
  for (const p of pages) for (const r of p.organicResults || []) out.push({ title: r.title, url: r.url, description: r.description });
  return out.slice(0, cfg.apify.maxItems);
}

// compass/crawler-google-places -> işletmeler (aday/şirket sourcing için)
async function googleMaps(query, location) {
  const items = await runActor(cfg.apify.actors.googleMaps, {
    searchStringsArray: [query],
    ...(location ? { locationQuery: location } : {}),
    maxCrawledPlacesPerSearch: cfg.apify.maxItems,
    language: 'en',
  });
  return items.map((i) => ({ title: i.title, category: i.categoryName, address: i.address, website: i.website, phone: i.phone, rating: i.totalScore }));
}

module.exports = { enabled, runActor, googleSearch, googleMaps };
