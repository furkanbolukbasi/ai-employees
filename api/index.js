// Vercel girişi: yalnızca panel/API. Zamanlayıcı ve kalıcı defter için Docker ile bir VM kullanın (docs/DEPLOY.md).
// Gizli değerler (webhook URL'si, token) artık kodda değil, ortam değişkenlerinde tutulur.
const { handler } = require('../agency/http');
module.exports = handler;
