'use strict';
// Bağımlılıksız HTTP katmanı (Node yerleşik). server.js ve Vercel api/index.js aynı handler'ı kullanır.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const llm = require('./llm');
const apify = require('./apify');
const ledger = require('./ledger');
const { agents, find, agency } = require('./agents');
const { submit } = require('./orchestrator');

const PUBLIC = path.join(cfg.root, 'dashboard', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

const send = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
};

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body; // Vercel önceden ayrıştırır
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 1e6) throw new Error('Body too large');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { return {}; }
}

// DASHBOARD_TOKEN tanımlıysa HTTP Basic (parola = token). Tarayıcı kendisi sorar.
function authorized(req) {
  if (!cfg.dashboardToken) return true;
  const h = req.headers.authorization || '';
  let given = '';
  if (h.startsWith('Basic ')) given = Buffer.from(h.slice(6), 'base64').toString().split(':').slice(1).join(':');
  else if (h.startsWith('Bearer ')) given = h.slice(7);
  const a = Buffer.from(given), b = Buffer.from(cfg.dashboardToken);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function chat(message) {
  const text = String(message || '').trim();
  if (!text) return { reply: 'Message is empty.' };
  // "@sales-employee Riga'da 5 yazılım şirketi bul" -> doğrudan görev ataması (patronun ekstra komutu)
  const m = text.match(/^@([\w-]+)\s+([\s\S]+)/);
  if (m) {
    const a = find(m[1]);
    if (a) {
      const r = await submit({ employee: a.slug, instruction: m[2], query: m[2], source: 'boss-chat' });
      return { reply: `${a.role} accepted the task (id ${r.id.slice(0, 8)}). The result will appear in the ledger.`, taskId: r.id };
    }
  }
  const rows = ledger.tasks(40).map((t) => `${t.ts} | ${t.agent} | ${t.task} | ${t.status}`).join('\n');
  const r = await llm.chat(cfg.models.default, [
    { role: 'system', content: `You are the Project Manager (Chief of Staff) of ${agency}. Answer the boss only from the LEDGER below; never invent information that is not in it. Be short and clear. Always answer in English.\n\nEmployees: ${agents.map((a) => a.role).join('; ')}\n\nLEDGER:\n${rows || '(no records yet)'}` },
    { role: 'user', content: text },
  ]);
  return { reply: r.content };
}

async function api(req, res, url) {
  const p = url.pathname;
  if (req.method === 'GET' && p === '/api/health') {
    return send(res, 200, { agency, litellm: await llm.health(), apify: apify.enabled(), sheet: Boolean(cfg.sheet.webhook), council: cfg.council.enabled ? cfg.council.members : false, scheduler: cfg.schedulerEnabled, ledger: ledger.summary() });
  }
  if (req.method === 'GET' && p === '/api/agents') return send(res, 200, agents.map(({ slug, role, focus, tool, council, outbound }) => ({ slug, role, focus, tool, council, outbound })));
  if (req.method === 'GET' && p === '/api/ledger') return send(res, 200, ledger.tasks(Number(url.searchParams.get('limit') || 100)).map(({ output, ...r }) => ({ ...r, hasOutput: Boolean(output) })));
  const one = p.match(/^\/api\/tasks\/([\w-]+)$/);
  if (req.method === 'GET' && one) {
    const t = ledger.tasks(1000).find((x) => x.id === one[1]);
    return t ? send(res, 200, t) : send(res, 404, { error: 'Task not found' });
  }
  if (req.method === 'POST' && p === '/api/tasks') {
    const b = await readBody(req);
    try {
      const r = await submit({ employee: b.employee, instruction: b.task_description, query: b.query, location: b.location, council: b.council });
      return send(res, 202, { success: true, ...r });
    } catch (e) {
      return send(res, 400, { success: false, error: e.message });
    }
  }
  if (req.method === 'POST' && p === '/api/chat') {
    const b = await readBody(req);
    try { return send(res, 200, await chat(b.message)); }
    catch (e) { return send(res, 502, { reply: `Model error: ${e.message}` }); }
  }
  return send(res, 404, { error: 'Endpoint not found' });
}

function serveStatic(res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const full = path.normalize(path.join(PUBLIC, rel));
  if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
}

async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/ping') return send(res, 200, { ok: true }); // yük dengeleyici/Docker healthcheck
    if (!authorized(req)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Boss Command Center"' });
      return res.end('Authentication required');
    }
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return serveStatic(res, url.pathname);
  } catch (e) {
    console.error('[http]', e);
    if (!res.headersSent) send(res, 500, { error: 'Internal error' });
  }
}

module.exports = { handler, chat };
