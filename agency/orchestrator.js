'use strict';
// Bir görevin yaşam döngüsü: Apify (veri) -> LiteLLM taslak -> (müşteri çıktısıysa) LLM Council -> defter.
const crypto = require('crypto');
const cfg = require('./config');
const llm = require('./llm');
const apify = require('./apify');
const ledger = require('./ledger');
const { runCouncil } = require('./council');
const { find } = require('./agents');

// Ücretsiz katman hız sınırlarını aşmamak için aynı anda en fazla N görev.
const MAX_PARALLEL = Number(process.env.MAX_PARALLEL_TASKS || 2);
let active = 0;
const waiting = [];
const acquire = () => (active < MAX_PARALLEL ? (active++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
const release = () => { const n = waiting.shift(); if (n) n(); else active--; };

async function gatherData(agent, { query, location }) {
  if (!agent.tool || !query) return { data: null, note: agent.tool ? 'No Apify query given' : null };
  if (!apify.enabled()) return { data: null, note: 'APIFY_TOKEN missing: no live data fetched' };
  try {
    const data = agent.tool === 'google_maps' ? await apify.googleMaps(query, location) : await apify.googleSearch(query);
    return { data, note: `Apify (${agent.tool}) ${data.length} results` };
  } catch (e) {
    return { data: null, note: `Apify error: ${e.message}` };
  }
}

async function execute(task) {
  const { id, agent, instruction } = task;
  const { data, note } = await gatherData(agent, task);
  let context = '';
  if (agent.slug === 'chief-of-staff') {
    const rows = ledger.tasks(40).map((t) => `${t.ts} | ${t.agent} | ${t.task} | ${t.status}`).join('\n');
    context = `\n\nLEDGER (recent tasks):\n${rows || '(empty)'}`;
  }
  if (data) context += `\n\nAPIFY DATA (${note}):\n${JSON.stringify(data).slice(0, 12000)}`;

  const messages = [
    { role: 'system', content: agent.system },
    { role: 'user', content: `${instruction}${context}` },
  ];

  const useCouncil = agent.council && cfg.council.enabled && task.council !== false;
  let output;
  let meta = { note, council: false };
  if (useCouncil) {
    try {
      const c = await runCouncil(messages);
      output = c.final;
      meta = { note, council: true, aggregate: c.aggregate, members: c.stage1.map((s) => s.member) };
    } catch (e) {
      // Konsey düşerse tek modelle devam et; ama bunu defterde belirt.
      const r = await llm.chat(cfg.models.default, messages);
      output = r.content;
      meta = { note: `${note || ''} | Council failed (${e.message}), single model used`, council: false };
    }
  } else {
    output = (await llm.chat(cfg.models.default, messages)).content;
  }
  return { output, meta };
}

// Hemen id döndürür; iş arka planda sürer. Dışarı gönderim yoktur: dış çıktılar "held" olarak biter.
async function submit({ employee, instruction, query, location, council, source = 'boss' }) {
  const agent = find(employee);
  if (!agent) throw new Error(`Unknown employee: ${employee}`);
  if (!instruction || !String(instruction).trim()) throw new Error('Task description is empty');
  const id = crypto.randomUUID();
  const base = { id, agent: agent.role, slug: agent.slug, task: String(instruction).slice(0, 300), source };
  await ledger.append({ ...base, status: 'In Progress' });

  (async () => {
    await acquire();
    try {
      const { output, meta } = await execute({ id, agent, instruction, query, location, council });
      await ledger.append({ ...base, status: agent.outbound ? 'Draft Ready (held for boss)' : 'Completed', output, meta });
    } catch (e) {
      await ledger.append({ ...base, status: 'Failed', error: e.message });
    } finally {
      release();
    }
  })();
  return { id, agent: agent.role };
}

module.exports = { submit };
