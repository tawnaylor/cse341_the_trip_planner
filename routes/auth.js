const router = require('express').Router();
const { randomBytes, timingSafeEqual } = require('node:crypto');
const { isAuthenticated } = require('../middleware/authenticate');
const { publicUser } = require('../services/authUsers');

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function ready(req, res, next) {
  if (!req.app.locals.authentication) {
    return res.status(503).json({ message: 'Authentication is not configured.' });
  }
  next();
}

router.get('/google', ready, (req, res, next) => {
  req.app.locals.authentication.passport.authenticate('google', { scope: ['profile', 'email'] })(req, res, next);
});

router.get('/google/callback', ready, (req, res, next) => {
  req.app.locals.authentication.passport.authenticate('google')(req, res, next);
}, (req, res, next) => {
  req.session.save((err) => err ? next(err) : res.redirect('/api-docs/'));
});

router.get('/me', isAuthenticated, (req, res) => {
  res.json(publicUser(req.user));
});

function token(req) {
  if (!req.session.logoutToken) req.session.logoutToken = randomBytes(32).toString('hex');
  return req.session.logoutToken;
}

router.get('/csrf', ready, isAuthenticated, (req, res) => {
  res.json({ csrfToken: token(req) });
});

router.get('/logout', ready, isAuthenticated, (req, res) => {
  res.set('Content-Security-Policy', "default-src 'none'; form-action 'self'; frame-ancestors 'none'");
  res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sign out</title></head>
    <body><h1>Sign out of Group Trip Planner?</h1><form action="/auth/logout" method="post">
    <input type="hidden" name="csrfToken" value="${token(req)}"><button type="submit">Sign out</button>
    </form><p><a href="/api-docs/">Return to API documentation</a></p></body></html>`);
});

router.post('/logout', ready, isAuthenticated, require('express').urlencoded({ extended: false, limit: '2kb' }), (req, res, next) => {
  const actual = req.get('X-CSRF-Token') || req.body?.csrfToken;
  const expected = req.session.logoutToken;
  if (typeof actual !== 'string' || typeof expected !== 'string' ||
      actual.length !== expected.length || !/^[a-f0-9]{64}$/.test(actual) ||
      !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) {
    return res.status(403).json({ message: 'Invalid or missing CSRF token.' });
  }
  req.logout((err) => {
    if (err) return next(err);
    req.session.destroy((destroyError) => {
      if (destroyError) return next(destroyError);
      const auth = req.app.locals.authentication;
      res.clearCookie(auth.settings.cookieName, auth.cookie);
      if (req.is('application/x-www-form-urlencoded')) return res.redirect(303, '/api-docs/');
      res.json({ message: 'Signed out' });
    });
  });
});

router.use((err, req, res, next) => {
  if (res.headersSent || err.type === 'entity.parse.failed' || err.type === 'entity.too.large') return next(err);
  console.error('Authentication request failed.');
  res.status(500).json({ message: 'Authentication could not be completed. Please try again.' });
});

module.exports = router;
