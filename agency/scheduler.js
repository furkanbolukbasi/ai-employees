'use strict';
// Patron müdahale etmeden şirketin kendi kendine çalışması: schedule.json'daki işleri saatinde tetikler.
// Bağımlılık yok; 30 sn'de bir kontrol eder, aynı işi günde bir kez çalıştırır (yeniden başlatmada da).
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { submit } = require('./orchestrator');

const stateFile = path.join(cfg.dataDir, 'scheduler-state.json');
const load = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } };

function nowParts(tz) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false });
  const p = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
  const dow = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday];
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour === '24' ? '00' : p.hour}:${p.minute}`, dow };
}

function jobs() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'schedule.json'), 'utf8'));
}

async function tick() {
  const { date, hm, dow } = nowParts(cfg.timezone);
  const state = load();
  let changed = false;
  for (const [i, j] of jobs().entries()) {
    const key = `${date}#${i}`;
    if (state[key] || !j.days.includes(dow) || hm < j.at) continue; // vaktinden sonra ilk tikte yakalanır
    state[key] = new Date().toISOString();
    changed = true;
    try {
      await submit({ employee: j.agent, instruction: j.instruction, query: j.query, location: j.location, source: 'schedule' });
    } catch (e) {
      console.error('[scheduler]', j.agent, e.message);
    }
  }
  if (changed) {
    // eski günleri temizle
    for (const k of Object.keys(state)) if (!k.startsWith(date)) delete state[k];
    fs.writeFileSync(stateFile, JSON.stringify(state));
  }
}

function start() {
  if (!cfg.schedulerEnabled) return console.log('[scheduler] kapalı');
  console.log(`[scheduler] ${jobs().length} iş, saat dilimi ${cfg.timezone}`);
  setInterval(() => tick().catch((e) => console.error('[scheduler]', e.message)), 30000).unref?.();
  tick().catch(() => {});
}

module.exports = { start, tick, nowParts };
