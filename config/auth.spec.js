const session = require('express-session');
const { ObjectId } = require('mongodb');
const { readAuthSettings, createAuthentication } = require('./auth');
const env = { GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', SESSION_SECRET: 'x'.repeat(64), CALLBACK_URL: 'http://localhost:3000/auth/google/callback' };
test.each(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SESSION_SECRET', 'CALLBACK_URL'])('requires %s before startup', key => {
  expect(() => readAuthSettings({ ...env, [key]: '' })).toThrow(key);
});
test.each(['not a URL', 'http://public.example/auth/google/callback', 'https://app.example/wrong', 'https://app.example/auth/google/callback?next=bad'])('rejects invalid callback %s', url => {
  expect(() => readAuthSettings({ ...env, CALLBACK_URL: url })).toThrow('CALLBACK_URL');
});
test('requires a long session secret', () => expect(() => readAuthSettings({ ...env, SESSION_SECRET: 'short' })).toThrow('32'));
test('requires HTTPS in production', () => expect(() => readAuthSettings({ ...env, NODE_ENV: 'production' })).toThrow('HTTPS'));
test('uses secure cookies for deployed HTTPS', () => {
  const settings = readAuthSettings({ ...env, CALLBACK_URL: 'https://app.example/auth/google/callback', NODE_ENV: 'production' });
  const auth = createAuthentication({ db: {}, settings, store: new session.MemoryStore() });
  expect(auth.cookie).toEqual({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
});
test('serializes only the local user ID and rejects a Google ID', async () => {
  const auth = createAuthentication({ db: {}, settings: readAuthSettings(env), store: new session.MemoryStore() });
  const serialize = user => new Promise((resolve, reject) => auth.passport.serializeUser(user, (err, id) => err ? reject(err) : resolve(id)));
  const id = new ObjectId();
  expect(await serialize({ _id: id, googleId: 'google123' })).toBe(String(id));
  await expect(serialize({ _id: 'google123' })).rejects.toThrow('Invalid local user ID');
});
test('production session store targets the same database and a sessions collection', () => {
  const { MongoStore } = require('connect-mongo');
  const store = new session.MemoryStore();
  const create = jest.spyOn(MongoStore, 'create').mockReturnValue(store);
  try {
    const auth = createAuthentication({ db: {}, settings: readAuthSettings(env), env: { MONGODB_URI: 'mongodb://test.invalid', DB_NAME: 'gtrip_planner_db' } });
    expect(create).toHaveBeenCalledWith({ mongoUrl: 'mongodb://test.invalid', dbName: 'gtrip_planner_db', collectionName: 'sessions', ttl: 28800 });
    expect(auth.store).toBe(store);
  } finally { create.mockRestore(); }
});