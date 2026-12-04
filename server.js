'use strict';
// Boss Command Center + otonom ajans sunucusu. Bağımlılık yok (Node >= 18).
const http = require('http');
const cfg = require('./agency/config');
const { handler } = require('./agency/http');
const scheduler = require('./agency/scheduler');

http.createServer(handler).listen(cfg.port, () => {
  console.log(`Boss Command Center http://0.0.0.0:${cfg.port}  (LiteLLM: ${cfg.litellm.baseUrl})`);
  if (!cfg.dashboardToken) console.warn('UYARI: DASHBOARD_TOKEN tanımlı değil; panel herkese açık. Canlıya almadan önce ayarlayın.');
  scheduler.start();
});
