'use strict';
// LLM Council (karpathy/llm-council yaklaşımının Node portu), LiteLLM üzerinden çalışır.
//  Aşama 1: her üye soruya bağımsız yanıt verir.
//  Aşama 2: yanıtlar anonimleştirilir (Response A/B/C); her üye hepsini değerlendirip sıralar.
//  Aşama 3: "chairman" modeli yanıtları ve sıralamaları görüp tek, en iyi nihai yanıtı yazar.
// Müşteriye giden çıktılarda kullanılır; maliyet ~ (2N+1) çağrı olduğundan iç işlerde kapalıdır.
const llm = require('./llm');
const cfg = require('./config');

const LABELS = 'ABCDEFGH'.split('');

function parseRanking(text, n) {
  const idx = text.lastIndexOf('FINAL RANKING:');
  const tail = idx >= 0 ? text.slice(idx) : text;
  const found = [...tail.matchAll(/Response ([A-H])/g)].map((m) => m[1]);
  const seen = [];
  for (const l of found) if (!seen.includes(l) && LABELS.indexOf(l) < n) seen.push(l);
  return seen;
}

async function runCouncil(messages, { members = cfg.council.members, chairman = cfg.models.chairman } = {}) {
  const question = messages.filter((m) => m.role !== 'system').map((m) => `${m.role}: ${m.content}`).join('\n');

  // Aşama 1
  const settled = await Promise.allSettled(members.map((m) => llm.chat(m, messages)));
  const stage1 = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') stage1.push({ member: members[i], label: LABELS[stage1.length], content: r.value.content });
  });
  if (!stage1.length) throw new Error('Council: no member could respond');

  // With a single response ranking is pointless; the chairman still polishes it.
  let stage2 = [];
  if (stage1.length > 1) {
    const block = stage1.map((s) => `Response ${s.label}:\n${s.content}`).join('\n\n---\n\n');
    const rankPrompt =
      `Evaluate the anonymous responses below to the task for accuracy, usefulness and suitability for a client.\n\n` +
      `TASK:\n${question}\n\n${block}\n\n` +
      `First assess each response briefly. Then, at the very end, rank them in exactly this format:\n` +
      `FINAL RANKING:\n1. Response X\n2. Response Y\n...`;
    const ranked = await Promise.allSettled(
      stage1.map((s) => llm.chat(s.member, [{ role: 'user', content: rankPrompt }], { temperature: 0.1 }))
    );
    ranked.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        stage2.push({ member: stage1[i].member, content: r.value.content, ranking: parseRanking(r.value.content, stage1.length) });
      }
    });
  }

  // Ortalama sıra (düşük = iyi)
  const agg = {};
  for (const s of stage2) s.ranking.forEach((l, pos) => (agg[l] = (agg[l] || []).concat(pos + 1)));
  const aggregate = Object.entries(agg)
    .map(([label, pos]) => ({ label, avgRank: +(pos.reduce((a, b) => a + b, 0) / pos.length).toFixed(2), votes: pos.length }))
    .sort((a, b) => a.avgRank - b.avgRank);

  // Aşama 3
  const chairPrompt =
    `You are the chairman of the council. Write the BEST final answer to be sent to a client.\n\nTASK:\n${question}\n\n` +
    stage1.map((s) => `Response ${s.label}:\n${s.content}`).join('\n\n---\n\n') +
    (aggregate.length ? `\n\nCouncil ranking (best to worst): ${aggregate.map((a) => `Response ${a.label}`).join(' > ')}` : '') +
    `\n\nRules: output only the final text; do not mention the council or response labels; do not invent figures; combine the strongest ideas.`;
  const sys = messages.find((m) => m.role === 'system');
  const final = await llm.chat(chairman, [...(sys ? [sys] : []), { role: 'user', content: chairPrompt }], { temperature: 0.3 });

  return { final: final.content, stage1, stage2, aggregate, chairman };
}

module.exports = { runCouncil, parseRanking };
