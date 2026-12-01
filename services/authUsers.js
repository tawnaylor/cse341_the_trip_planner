// Google owns the login identity; request bodies never set it
const { ObjectId } = require('mongodb');

const validId = (id) => /^[a-fA-F0-9]{24}$/.test(String(id || ''));
const publicUser = (user) => {
  const result = { _id: String(user._id), displayName: user.displayName, email: user.email };
  for (const key of ['avatarUrl', 'homeCity', 'createdAt']) {
    if (user[key] !== undefined) result[key] = user[key];
  }
  return result;
};

async function ensureUserIndex(db) {
  await db.collection('users').createIndex(
    { googleId: 1 },
    { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } }
  );
}

async function findOrCreateGoogleUser(db, profile) {
  const email = profile.emails?.find((item) => item.verified === true)?.value;
  if (!/^[a-zA-Z0-9_-]{1,255}$/.test(profile.id || '') ||
      typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof profile.displayName !== 'string' || !profile.displayName.trim()) {
    return null;
  }
  const record = {
    googleId: profile.id,
    displayName: profile.displayName.trim().slice(0, 100),
    email: email.trim().toLowerCase(),
    createdAt: new Date()
  };
  const photo = profile.photos?.[0]?.value;
  if (typeof photo === 'string' && /^https:\/\//i.test(photo)) record.avatarUrl = photo;
  const users = db.collection('users');
  try {
    // Match ONLY the provider identity
    // Preserve profile edits
    return await users.findOneAndUpdate(
      { googleId: profile.id }, { $setOnInsert: record },
      { upsert: true, returnDocument: 'after', includeResultMetadata: false }
    );
  } catch (err) {
    if (err.code === 11000) {
      const existing = await users.findOne({ googleId: profile.id });
      if (existing) return existing;
    }
    throw err;
  }
}

async function loadUser(db, id) {
  if (!validId(id)) return null;
  return db.collection('users').findOne({ _id: new ObjectId(String(id)) });
}

module.exports = { validId, publicUser, ensureUserIndex, findOrCreateGoogleUser, loadUser };