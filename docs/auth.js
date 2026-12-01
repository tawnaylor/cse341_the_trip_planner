// Authentication contracts
const { response } = require('./common');
const signedOut = response('Sign in is required', 'Error');
const unavailable = response('Authentication is not configured', 'Error');
const failure = response('Authentication or session request failed', 'Error');

module.exports = {
  '/auth/google': {
    get: {
      tags: ['Authentication'], summary: 'Start Google sign-in in a browser tab',
      description: 'Open /auth/google directly in a browser. Google login is an interactive redirect flow; do not start it with Try it out.',
      responses: { 302: { description: 'Redirect to Google' }, 500: failure, 503: unavailable }
    }
  },
  '/auth/google/callback': {
    get: {
      tags: ['Authentication'], summary: 'Google callback; used automatically after login',
      description: 'Google supplies the code and state. They must belong to the browser session that started login. Do not execute this manually.',
      parameters: [
        { name: 'code', in: 'query', type: 'string', description: 'Authorization code supplied by Google on success' },
        { name: 'state', in: 'query', type: 'string', description: 'One-use state supplied by Google' },
        { name: 'error', in: 'query', type: 'string', description: 'Google error if consent is denied' }
      ],
      responses: {
        302: { description: 'Signed in; redirect to /api-docs/' },
        401: { description: 'Google sign-in denied or profile invalid' },
        403: { description: 'Invalid, missing or reused OAuth state' }, 500: failure, 503: unavailable
      }
    }
  },
  '/auth/me': {
    get: {
      tags: ['Authentication'], summary: 'Get the signed-in user',
      responses: { 200: response('Your local user profile', 'SignedInUser'), 401: signedOut, 500: failure }
    }
  },
  '/auth/csrf': {
    get: {
      tags: ['Authentication'], summary: 'Get the token required for POST logout',
      responses: { 200: response('Copy csrfToken into the logout X-CSRF-Token header', 'CsrfToken'), 401: signedOut, 500: failure, 503: unavailable }
    }
  },
  '/auth/logout': {
    get: {
      tags: ['Authentication'], summary: 'Open the logout confirmation in a browser',
      description: 'GET displays an HTML form. Confirming the form sends POST and ends the session.',
      produces: ['text/html', 'application/json'],
      responses: { 200: { description: 'HTML confirmation form', schema: { type: 'string' } }, 401: signedOut, 500: failure, 503: unavailable }
    },
    post: {
      tags: ['Authentication'], summary: 'End your session',
      description: 'In Swagger, get /auth/csrf first and use its token in the header. No body is needed. The browser confirmation form alternatively submits csrfToken as form data and receives a 303 redirect.',
      parameters: [{ name: 'X-CSRF-Token', in: 'header', required: true, type: 'string', description: 'Token from GET /auth/csrf (Swagger flow)' }],
      responses: {
        200: response('Signed out', 'Message'), 303: { description: 'Form logout: redirect to /api-docs/' },
        400: response('Invalid request body', 'Error'), 401: signedOut,
        403: response('Invalid CSRF token or cross-origin request', 'Error'),
        413: response('Request body too large', 'Error'), 500: failure, 503: unavailable
      }
    }
  }
};
