'use strict';
// Tek yapılandırma noktası. Sırlar yalnızca ortam değişkenlerinden okunur (dosyaya yazılmaz).
const fs = require('fs');
const path = require('path');

// Bağımlılıksız minik .env yükleyici (zaten tanımlı ortam değişkenlerini ezmez).
function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (!m || line.trim().startsWith('#')) continue;
    // satır sonu yorumunu (boşluk + #) at, tırnakları temizle
    const val = m[2].replace(/\s+#.*$/, '').replace(/^#.*$/, '').trim().replace(/^['"]|['"]$/g, '');
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}
loadDotEnv(path.join(__dirname, '..', '.env'));

const list = (v, d) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : d);

module.exports = {
  root: path.join(__dirname, '..'),
  port: Number(process.env.PORT || 3000),
  dataDir: process.env.DATA_DIR || (process.env.VERCEL ? require('os').tmpdir() : path.join(__dirname, '..', 'data')),

  // LiteLLM proxy (OpenAI uyumlu). Tüm model çağrıları buradan geçer.
  litellm: {
    baseUrl: (process.env.LITELLM_BASE_URL || 'http://localhost:4000').replace(/\/$/, ''),
    key: process.env.LITELLM_MASTER_KEY || '',
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS || 120000),
  },
  // LiteLLM config.yaml içindeki model_name takma adları
  models: {
    default: process.env.MODEL_DEFAULT || 'smart',
    fast: process.env.MODEL_FAST || 'fast',
    chairman: process.env.MODEL_CHAIRMAN || 'chairman',
  },
  council: {
    members: list(process.env.COUNCIL_MEMBERS, ['council-a', 'council-b', 'council-c']),
    enabled: (process.env.COUNCIL_ENABLED || 'true') !== 'false',
  },

  apify: {
    token: process.env.APIFY_TOKEN || '',
    baseUrl: (process.env.APIFY_BASE_URL || 'https://api.apify.com/v2').replace(/\/$/, ''),
    maxItems: Number(process.env.APIFY_MAX_ITEMS || 15), // ücretsiz kredi korunsun
    timeoutSec: Number(process.env.APIFY_TIMEOUT_SEC || 120),
    actors: {
      googleSearch: process.env.APIFY_ACTOR_SEARCH || 'apify~google-search-scraper',
      googleMaps: process.env.APIFY_ACTOR_MAPS || 'compass~crawler-google-places',
    },
  },

  sheet: {
    webhook: process.env.HR_SHEET_WEBHOOK || '',
    token: process.env.HR_WEBHOOK_TOKEN || '',
  },
  dashboardToken: process.env.DASHBOARD_TOKEN || '',
  schedulerEnabled: (process.env.SCHEDULER_ENABLED || 'true') !== 'false',
  timezone: process.env.TZ || 'UTC',
};
