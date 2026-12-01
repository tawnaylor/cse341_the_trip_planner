// Exercise real Passport sessions/state; mock only Google's network calls and MongoDB.
const request = require('supertest');
const session = require('express-session');
const { ObjectId } = require('mongodb');
const { createApp } = require('../server');
const { createAuthentication, readAuthSettings } = require('../config/auth');
let app, agent, auth, users, user, profile, store;
beforeEach(() => {
  user = { _id: new ObjectId('67a123456789abcdef000002'), googleId: 'provider123', displayName: 'Demo member', email: 'member@example.com', createdAt: new Date('2026-01-01') };
  profile = { id: 'provider123', displayName: 'Demo member', emails: [{ value: user.email, verified: true }] };
  users = { findOneAndUpdate: jest.fn().mockResolvedValue(user), findOne: jest.fn().mockResolvedValue(user) };
  store = new session.MemoryStore();
  auth = createAuthentication({ db: { collection: () => users }, store, settings: readAuthSettings({ GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', SESSION_SECRET: 'test-only-secret'.repeat(4), CALLBACK_URL: 'http://localhost:3000/auth/google/callback' }) });
  const strategy = auth.passport._strategy('google');
  strategy._oauth2.getOAuthAccessToken = jest.fn((code, params, callback) => callback(null, 'test-access', 'test-refresh', {}));
  strategy.userProfile = jest.fn((accessToken, callback) => callback(null, profile));
  app = createApp({ authentication: auth });
  agent = request.agent(app);
});
afterEach(() => jest.restoreAllMocks());
async function begin() {
  const res = await agent.get('/auth/google');
  expect(res.status).toBe(302);
  return { res, state: new URL(res.headers.location).searchParams.get('state') };
}
async function login() {
  const { state } = await begin();
  return agent.get('/auth/google/callback').query({ code: 'test-code', state });
}
test('starts Google authorization with state and requested scopes', async () => {
  const { res, state } = await begin();
  const url = new URL(res.headers.location);
  expect(url.hostname).toBe('accounts.google.com');
  expect(state).toBeTruthy();
  expect(url.searchParams.get('scope')).toContain('email');
  expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/auth/google/callback');
  expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
  expect(res.headers['set-cookie'][0]).toMatch(/SameSite=Lax/);
});
test('successful callback rotates session and restores local identity', async () => {
  const { res: initial, state } = await begin();
  const res = await agent.get('/auth/google/callback').query({ code: 'test-code', state });
  expect(res.status).toBe(302); expect(res.headers.location).toBe('/api-docs/');
  expect(res.headers['set-cookie'][0].split(';')[0]).not.toBe(initial.headers['set-cookie'][0].split(';')[0]);
  const me = await agent.get('/auth/me');
  expect(me.status).toBe(200); expect(me.body._id).toBe(String(user._id));
  expect(me.body.googleId).toBeUndefined(); expect(me.body.accessToken).toBeUndefined();
  expect(me.headers['cache-control']).toBe('no-store');
  const sessions = await new Promise((resolve, reject) => store.all((err, records) => err ? reject(err) : resolve(records)));
  const loggedIn = Object.values(sessions).find(s => s.passport);
  expect(loggedIn.passport).toEqual({ user: String(user._id) });
  expect(JSON.stringify(sessions)).not.toContain('test-access');
});
test.each([undefined, 'wrong-state'])('rejects callback with invalid state %s', async state => {
  await begin();
  const res = await agent.get('/auth/google/callback').query({ code: 'test-code', state });
  expect(res.status).toBe(403); // Passport OAuth2 StateStore rejects CSRF as 403.
  expect(users.findOneAndUpdate).not.toHaveBeenCalled();
});
test('does not accept a callback without the original browser session', async () => {
  const { state } = await begin();
  const res = await request(app).get('/auth/google/callback').query({ code: 'test-code', state });
  expect(res.status).toBe(403); expect(users.findOneAndUpdate).not.toHaveBeenCalled();
});
test('OAuth state cannot be reused', async () => {
  const { state } = await begin();
  expect((await agent.get('/auth/google/callback').query({ code: 'test-code', state })).status).toBe(302);
  expect((await agent.get('/auth/google/callback').query({ code: 'test-code', state })).status).toBe(403);
});
test('Google denial does not create a user', async () => {
  const res = await agent.get('/auth/google/callback?error=access_denied');
  expect(res.status).toBe(401); expect(users.findOneAndUpdate).not.toHaveBeenCalled();
});
test('unverified Google email cannot establish a login', async () => {
  profile.emails[0].verified = false;
  expect((await login()).status).toBe(401);
  expect((await agent.get('/auth/me')).status).toBe(401);
});
test('database failure during login is generic and does not expose details', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  users.findOneAndUpdate.mockRejectedValue(new Error('Private Mongo credentials'));
  const res = await login();
  expect(res.status).toBe(500); expect(res.text).not.toContain('Private');
});
test('deleted user no longer has an authenticated session', async () => {
  await login(); users.findOne.mockResolvedValue(null);
  expect((await agent.get('/auth/me')).status).toBe(401);
});
test('deserialization failure is a generic server error', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await login(); users.findOne.mockRejectedValue(new Error('Private Mongo credentials'));
  const res = await agent.get('/auth/me');
  expect(res.status).toBe(500); expect(res.text).not.toContain('Private');
});
test('logout GET displays confirmation without ending the session', async () => {
  await login();
  const res = await agent.get('/auth/logout');
  expect(res.status).toBe(200); expect(res.text).toContain('method="post"');
  expect((await agent.get('/auth/me')).status).toBe(200);
});
test('logout requires a token and invalidates the old session cookie', async () => {
  const loggedIn = await login();
  const cookie = loggedIn.headers['set-cookie'][0].split(';')[0];
  expect((await agent.post('/auth/logout')).status).toBe(403);
  const { body } = await agent.get('/auth/csrf');
  const res = await agent.post('/auth/logout').set('X-CSRF-Token', body.csrfToken);
  expect(res.status).toBe(200); expect(res.body.message).toBe('Signed out');
  expect((await agent.get('/auth/me')).status).toBe(401);
  expect((await request(app).get('/auth/me').set('Cookie', cookie)).status).toBe(401);
});
test('logout confirmation form works with a valid token', async () => {
  await login(); const { body } = await agent.get('/auth/csrf');
  expect((await agent.post('/auth/logout').type('form').send({ csrfToken: body.csrfToken })).status).toBe(303);
  expect((await agent.get('/auth/me')).status).toBe(401);
});
test('rejects cross-origin writes even with an authenticated cookie', async () => {
  await login(); const { body } = await agent.get('/auth/csrf');
  expect((await agent.post('/auth/logout').set('Origin', 'https://other.example').set('X-CSRF-Token', body.csrfToken)).status).toBe(403);
  expect((await agent.post('/auth/logout').set('Sec-Fetch-Site', 'cross-site')).status).toBe(403);
  expect((await agent.get('/auth/me')).status).toBe(200);
});
test('rejects form writes to JSON API routes', async () => {
  await login();
  expect((await agent.post('/users').type('form').send({ displayName: 'Name' })).status).toBe(415);
});
test('rejects malformed JSON with 400', async () => {
  const res = await agent.post('/auth/logout').set('Content-Type', 'application/json').send('{bad');
  expect(res.status).toBe(400);
});
test.each(['/auth/me', '/auth/csrf', '/auth/logout', '/trips/67a123456789abcdef000001/activities', '/trips/67a123456789abcdef000001/expenses'])('signed-out requests to %s are rejected', async path => {
  expect((await agent.get(path)).status).toBe(401);
});
test('unconfigured test app cannot start login or grant identity', async () => {
  const offline = createApp();
  expect((await request(offline).get('/auth/google')).status).toBe(503);
  expect((await request(offline).get('/auth/me')).status).toBe(401);
});
test('Swagger documents login and current-user schema', () => {
  const doc = require('../swagger-generated.json');
  expect(doc.paths['/auth/google'].get).toBeDefined();
  expect(doc.paths['/auth/me'].get.responses['200'].schema.$ref).toBe('#/definitions/SignedInUser');
  expect(doc.paths['/auth/logout'].post).toBeDefined();
  expect(doc.paths['/trips/{tripId}/activities/{activityId}/vote'].put).toBeDefined();
});