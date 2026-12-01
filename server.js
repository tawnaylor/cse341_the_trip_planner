require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { initDb } = require('./db/connect');
const routes = require('./routes');
const { notFound } = require('./middleware/errorHandler');
const { readAuthSettings, createAuthentication } = require('./config/auth');
const { ensureUserIndex } = require('./services/authUsers.js');

// tests import app without opening database connections
function createApp({ authentication } = {}) {
  const app = express();
  app.locals.authentication = authentication;
  if (authentication?.settings.secure) app.set('trust proxy', 1);
  app.use(cors({ origin: authentication ? authentication.settings.origin : false, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  if (authentication) app.use(authentication.middleware);

  // Swagger and login use the same origin
  app.use((req, res, next) => {
    if (!authentication || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('Origin');
    if ((origin && origin !== authentication.settings.origin) ||
        (!origin && req.get('Sec-Fetch-Site') === 'cross-site')) {
      return res.status(403).json({ message: 'Cross-origin writes are not allowed' });
    }
    if (req.path !== '/auth/logout' && req.get('Content-Type') && !req.is('application/json')) {
      return res.status(415).json({ message: 'Use application/json for API request bodies' });
    }
    next();
  });

  app.use('/', routes);
  app.use(notFound);
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON body.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Request body is too large.' });
    console.error('Unexpected server error.');
    res.status(500).json({ message: 'An unexpected server error occurred' });
  });
  return app;
}

// validate credentials, initialize users index and persistent sessions before listening
async function start() {
  const settings = readAuthSettings();
  const db = await initDb();
  await ensureUserIndex(db);
  const authentication = createAuthentication({ db, settings });
  const app = createApp({ authentication });
  const port = process.env.PORT || 3000;
  return app.listen(port, '0.0.0.0', () => console.log(`Server running on port ${port}`));
}

if (require.main === module) {
  start().catch((err) => {
    const configurationError = /^(GOOGLE_CLIENT_ID|GOOGLE_CLIENT_SECRET|CALLBACK_URL|SESSION_SECRET|Production OAuth)/.test(err.message);
    console.error(configurationError ? err.message : 'Startup failed. Check database access and the users googleId index');
    process.exit(1);
  });
}

module.exports = createApp();
module.exports.createApp = createApp;
module.exports.start = start;
