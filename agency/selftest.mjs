// Ağsız uçtan uca test: sahte LiteLLM + sahte Apify sunucusu ile tüm hattı doğrular.
//   node agency/selftest.mjs
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agency-'));
const calls = { llm: [], apify: [] };

const listen = (fn) => new Promise((r) => { const s = http.createServer(fn); s.listen(0, '127.0.0.1', () => r(s)); });
const body = (req) => new Promise((r) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => r(d ? JSON.parse(d) : {})); });

const llmSrv = await listen(async (req, res) => {
  if (req.url === '/health/liveliness') { res.end('"I\'m alive!"'); return; }
  const b = await body(req);
  calls.llm.push(b.model);
  const last = b.messages.at(-1).content;
  let content = `yanıt(${b.model})`;
  if (b.model === 'council-c' && !last.includes('FINAL RANKING')) { res.writeHead(500); res.end('boom'); return; } // bir üye düşsün
  if (last.includes('FINAL RANKING')) content = 'iyi.\nFINAL RANKING:\n1. Response B\n2. Response A';
  if (b.model === 'chairman') content = 'FINAL TEXT';
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ model: b.model, choices: [{ message: { content } }] }));
});
const apifySrv = await listen(async (req, res) => {
  const b = await body(req);
  calls.apify.push({ url: req.url, auth: req.headers.authorization, b });
  res.writeHead(200, { 'Content-Type': 'application/json' });
  if (req.url.includes('google-search')) res.end(JSON.stringify([{ organicResults: [{ title: 'T1', url: 'http://a', description: 'd' }] }]));
  else res.end(JSON.stringify([{ title: 'Acme', categoryName: 'IT', address: 'Riga', website: 'http://acme' }]));
});

Object.assign(process.env, {
  LITELLM_BASE_URL: `http://127.0.0.1:${llmSrv.address().port}`,
  APIFY_BASE_URL: `http://127.0.0.1:${apifySrv.address().port}/v2`,
  APIFY_TOKEN: 'tok', DATA_DIR: tmp, DASHBOARD_TOKEN: 's3cret', SCHEDULER_ENABLED: 'false', HR_SHEET_WEBHOOK: '',
});

const { parseRanking, runCouncil } = require('./council.js');
const apify = require('./apify.js');
const { handler } = require('./http.js');
const sched = require('./scheduler.js');

let n = 0;
const ok = (name) => console.log(`ok ${++n} ${name}`);

// 1) council
assert.deepEqual(parseRanking('x\nFINAL RANKING:\n1. Response B\n2. Response A', 3), ['B', 'A']);
const c = await runCouncil([{ role: 'system', content: 's' }, { role: 'user', content: 'soru' }]);
assert.equal(c.final, 'FINAL TEXT');
assert.equal(c.stage1.length, 2, 'düşen üye atlanmalı');
assert.equal(c.aggregate[0].label, 'B');
ok('council: 3 aşama, düşen üyeye dayanıklı, sıralama toplanıyor');

// 2) apify
const s = await apify.googleSearch('react dev');
assert.equal(s[0].title, 'T1');
const m = await apify.googleMaps('software', 'Riga');
assert.equal(m[0].title, 'Acme');
assert.match(calls.apify[0].url, /acts\/apify~google-search-scraper\/run-sync-get-dataset-items/);
assert.equal(calls.apify[0].auth, 'Bearer tok');
assert.equal(calls.apify[1].b.locationQuery, 'Riga');
ok('apify: actor çağrıları ve çıktı eşleme');

// 3) http + orkestrasyon
const srv = await listen(handler);
const base = `http://127.0.0.1:${srv.address().port}`;
const H = { Authorization: 'Basic ' + Buffer.from('boss:s3cret').toString('base64'), 'Content-Type': 'application/json' };
assert.equal((await fetch(base + '/api/ledger')).status, 401);
assert.equal((await fetch(base + '/api/ping')).status, 200);
assert.equal((await fetch(base + '/api/ledger', { headers: H })).status, 200);
ok('auth: tokensiz 401, ping açık, tokenlı 200');

const health = await (await fetch(base + '/api/health', { headers: H })).json();
assert.equal(health.litellm, true); assert.equal(health.apify, true);
assert.equal((await (await fetch(base + '/api/agents', { headers: H })).json()).length, 8);
assert.match(await (await fetch(base + '/', { headers: H })).text(), /Boss Command Center/);
assert.equal((await fetch(base + '/..%2f..%2fpackage.json', { headers: H })).status, 404);
ok('health, 8 çalışan, panel statik, path traversal engelli');

async function waitFor(id) {
  for (let i = 0; i < 60; i++) {
    const t = await (await fetch(`${base}/api/tasks/${id}`, { headers: H })).json();
    if (t.status && t.status !== 'In Progress') return t;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('zaman aşımı');
}
const post = (b) => fetch(base + '/api/tasks', { method: 'POST', headers: H, body: JSON.stringify(b) }).then((r) => r.json());

const t1 = await waitFor((await post({ employee: 'Outbound / Sales Strategist', task_description: 'Riga şirketleri', query: 'software', location: 'Riga' })).id);
assert.equal(t1.status, 'Draft Ready (held for boss)');
assert.equal(t1.output, 'FINAL TEXT');
assert.equal(t1.meta.council, true);
ok('sales: Apify Maps -> taslak -> council -> held (rol adıyla atama çalışıyor)');

const t2 = await waitFor((await post({ employee: 'web-dev-employee', task_description: 'site kontrol', query: 'careers' })).id);
assert.equal(t2.status, 'Completed'); assert.equal(t2.meta.council, false);
ok('web-dev: council yok, Completed');

const t3 = await waitFor((await post({ employee: 'seo-employee', task_description: 'kw', query: 'x', council: false })).id);
assert.equal(t3.meta.council, false);
ok('boss council=false ile konseyi kapatabiliyor');

assert.equal((await post({ employee: 'yok', task_description: 'x' })).success, false);
assert.equal((await post({ employee: 'sales-employee', task_description: ' ' })).success, false);
ok('geçersiz çalışan / boş görev reddedilir');

// Apify düşerse görev yine de bitmeli ve notta görünmeli
apifySrv.close(); apifySrv.closeAllConnections?.();
const t4 = await waitFor((await post({ employee: 'sales-employee', task_description: 'x', query: 'q', council: false })).id);
assert.match(t4.meta.note, /Apify error/); assert.equal(t4.status, 'Draft Ready (held for boss)');
ok('Apify hatasında görev düşmez, nota yazılır');

// chat
const ch = await (await fetch(base + '/api/chat', { method: 'POST', headers: H, body: JSON.stringify({ message: '@sales-employee bul' }) })).json();
assert.ok(ch.taskId);
const ch2 = await (await fetch(base + '/api/chat', { method: 'POST', headers: H, body: JSON.stringify({ message: 'durum?' }) })).json();
assert.match(ch2.reply, /yanıt\(smart\)/);
ok('chat: @komut görev atar, normal soru deftere dayalı model cevabı');

// ledger
const led = await (await fetch(base + '/api/ledger', { headers: H })).json();
assert.ok(led.length >= 5 && led.every((r) => !('output' in r)));
assert.ok(calls.llm.includes('chairman') && calls.llm.includes('council-a'));
ok('ledger listesi çıktı sızdırmıyor; LiteLLM takma adları kullanıldı');

// scheduler saat/gün hesabı
const p = sched.nowParts('Europe/Riga');
assert.match(p.hm, /^\d\d:\d\d$/); assert.ok(p.dow >= 1 && p.dow <= 7);
ok('scheduler zaman dilimi hesabı');

console.log(`\n${n} test geçti`);
process.exit(0);
