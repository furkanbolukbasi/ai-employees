'use strict';
// LiteLLM proxy istemcisi (OpenAI uyumlu /v1/chat/completions). OpenRouter modelleri
// ve (opsiyonel) OpenJarvis yerel modeli LiteLLM config.yaml üzerinden takma adla çağrılır.
const cfg = require('./config');

async function chat(model, messages, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || cfg.litellm.timeoutMs);
  try {
    const res = await fetch(`${cfg.litellm.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.litellm.key ? { Authorization: `Bearer ${cfg.litellm.key}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: opts.temperature ?? 0.4,
        ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`LiteLLM ${res.status}: ${text.slice(0, 300)}`);
    const data = JSON.parse(text);
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error('LiteLLM returned an empty response');
    return { content: String(content).trim(), model: data.model || model, usage: data.usage || null };
  } finally {
    clearTimeout(timer);
  }
}

async function health() {
  try {
    const res = await fetch(`${cfg.litellm.baseUrl}/health/liveliness`, { signal: AbortSignal.timeout(4000) });
    return res.ok;
  } catch {
    return false;
  }
}

module.exports = { chat, health };
