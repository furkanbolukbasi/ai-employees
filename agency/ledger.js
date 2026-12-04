'use strict';
// Defter (ledger): Timestamp | Agent Name | Task Performed | Output Status
// Yerel: data/ledger.jsonl (olay günlüğü, tam çıktı dahil). Uzak: Google Sheet webhook (4 sütun).
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

const file = () => path.join(cfg.dataDir, 'ledger.jsonl');
fs.mkdirSync(cfg.dataDir, { recursive: true });

async function toSheet(rec) {
  if (!cfg.sheet.webhook) return;
  try {
    await fetch(cfg.sheet.webhook, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: cfg.sheet.token, action: 'log', rows: [[rec.ts, rec.agent, rec.task, rec.status]] }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    console.error('[ledger] Sheet write failed:', e.message); // yerel kayıt zaten var
  }
}

async function append(rec) {
  const row = { ts: new Date().toISOString(), ...rec };
  fs.appendFileSync(file(), JSON.stringify(row) + '\n');
  await toSheet(row);
  return row;
}

// Aynı id'li olaylar tek göreve indirgenir (son durum kazanır).
function tasks(limit = 100) {
  if (!fs.existsSync(file())) return [];
  const byId = new Map();
  for (const line of fs.readFileSync(file(), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      const prev = byId.get(r.id);
      byId.set(r.id, prev ? { ...prev, ...r, started: prev.started || prev.ts } : { ...r, started: r.ts });
    } catch {}
  }
  return [...byId.values()].sort((a, b) => (a.ts < b.ts ? 1 : -1)).slice(0, limit);
}

const summary = () => {
  const t = tasks(500);
  const by = {};
  for (const r of t) by[r.status] = (by[r.status] || 0) + 1;
  return { total: t.length, byStatus: by };
};

module.exports = { append, tasks, summary };
