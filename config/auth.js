const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const { Passport } = require('passport');
const { Strategy: GoogleStrategy } = require('passport-google-oauth20');
const { validId, findOrCreateGoogleUser, loadUser } = require('../services/authUsers.js');

function readAuthSettings(env = process.env) {
  for (const key of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'CALLBACK_URL', 'SESSION_SECRET']) {
    if (!env[key]?.trim()) throw new Error(`${key} is required for Google sign-in`);
  }
  if (env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters');
  let callback;
  try { callback = new URL(env.CALLBACK_URL); } catch { throw new Error('CALLBACK_URL must be an absolute URL'); }
  const local = ['localhost', '127.0.0.1'].includes(callback.hostname);
  if ((callback.protocol !== 'https:' && !(local && callback.protocol === 'http:')) ||
      callback.username || callback.password || callback.search || callback.hash ||
      callback.pathname !== '/auth/google/callback') {
    throw new Error('CALLBACK_URL must end with /auth/google/callback and use HTTPS (HTTP is allowed on localhost)');
  }
  if (env.NODE_ENV === 'production' && callback.protocol !== 'https:') {
    throw new Error('Production OAuth requires an HTTPS CALLBACK_URL');
  }
  return {
    clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET,
    callbackURL: callback.href, origin: callback.origin,
    secret: env.SESSION_SECRET, secure: callback.protocol === 'https:',
    cookieName: 'gtp.sid'
  };
}

function createAuthentication({ db, settings, store, env = process.env }) {
  const passport = new Passport();
  passport.use(new GoogleStrategy({
    clientID: settings.clientId, clientSecret: settings.clientSecret,
    callbackURL: settings.callbackURL, state: true
  }, async (accessToken, refreshToken, profile, done) => {
    try { done(null, (await findOrCreateGoogleUser(db, profile)) || false); }
    catch (err) { done(err); }
  }));
  passport.serializeUser((user, done) => {
    if (!validId(user?._id)) return done(new Error('Invalid local user ID'));
    done(null, String(user._id));
  });
  passport.deserializeUser(async (id, done) => {
    try { done(null, (await loadUser(db, id)) || false); }
    catch (err) { done(err); }
  });
  const sessionStore = store || MongoStore.create({
    mongoUrl: env.MONGODB_URI, dbName: env.DB_NAME || 'groupTripPlanner',
    collectionName: 'sessions', ttl: 60 * 60 * 8
  });
  sessionStore.on('error', () => console.error('Session storage error.'));
  const cookie = { httpOnly: true, secure: settings.secure, sameSite: 'lax', path: '/' };
  return {
    passport, settings, store: sessionStore, cookie,
    middleware: [
      session({
        name: settings.cookieName, secret: settings.secret, store: sessionStore,
        resave: false, saveUninitialized: false,
        cookie: { ...cookie, maxAge: 8 * 60 * 60 * 1000 }
      }),
      passport.initialize(), passport.session()
    ]
  };
}

module.exports = { readAuthSettings, createAuthentication };
