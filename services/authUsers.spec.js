const { ObjectId } = require('mongodb');
const { publicUser, ensureUserIndex, findOrCreateGoogleUser, loadUser } = require('./authUsers');
let users, db, profile, user;
beforeEach(() => {
  user = { _id: new ObjectId(), googleId: 'provider123', displayName: 'Saved name', email: 'member@example.com' };
  users = { findOneAndUpdate: jest.fn().mockResolvedValue(user), findOne: jest.fn().mockResolvedValue(user), createIndex: jest.fn() };
  db = { collection: jest.fn(() => users) };
  profile = { id: 'provider123', displayName: ' Google Name ', emails: [{ value: 'MEMBER@example.com', verified: true }], photos: [{ value: 'https://example.com/avatar.png' }] };
});
test('login matches only provider ID and preserves existing profile edits', async () => {
  expect(await findOrCreateGoogleUser(db, profile)).toEqual(user);
  const [filter, update, options] = users.findOneAndUpdate.mock.calls[0];
  expect(filter).toEqual({ googleId: profile.id });
  expect(Object.keys(update)).toEqual(['$setOnInsert']);
  expect(update.$setOnInsert).toEqual({ googleId: profile.id, displayName: 'Google Name', email: 'member@example.com', avatarUrl: 'https://example.com/avatar.png', createdAt: expect.any(Date) });
  expect(options).toEqual({ upsert: true, returnDocument: 'after', includeResultMetadata: false });
});
test.each([
  { id: '' }, { id: 'bad/id' }, { emails: [] },
  { emails: [{ value: 'member@example.com', verified: false }] },
  { emails: [{ value: 'invalid', verified: true }] }, { displayName: '  ' }
])('rejects invalid provider profile %j without a database write', async (change) => {
  expect(await findOrCreateGoogleUser(db, { ...profile, ...change })).toBeNull();
  expect(users.findOneAndUpdate).not.toHaveBeenCalled();
});
test('does not save unsafe avatar schemes', async () => {
  profile.photos = [{ value: 'javascript:alert(1)' }];
  await findOrCreateGoogleUser(db, profile);
  expect(users.findOneAndUpdate.mock.calls[0][1].$setOnInsert.avatarUrl).toBeUndefined();
});
test('concurrent first login retrieves the winner of the unique index race', async () => {
  users.findOneAndUpdate.mockRejectedValue({ code: 11000 });
  expect(await findOrCreateGoogleUser(db, profile)).toEqual(user);
  expect(users.findOne).toHaveBeenCalledWith({ googleId: profile.id });
});
test('propagates database failures', async () => {
  users.findOneAndUpdate.mockRejectedValue(new Error('database unavailable'));
  await expect(findOrCreateGoogleUser(db, profile)).rejects.toThrow('database unavailable');
});
test('enforces uniqueness for Google identities while allowing non-Google records', async () => {
  await ensureUserIndex(db);
  expect(users.createIndex).toHaveBeenCalledWith({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });
});
test('restores a session using a local ObjectId', async () => {
  await loadUser(db, String(user._id));
  expect(users.findOne).toHaveBeenCalledWith({ _id: user._id });
});
test.each([null, 'google-profile-id', 'bad'])('invalid stored session ID %s is not queried', async (id) => {
  expect(await loadUser(db, id)).toBeNull();
  expect(users.findOne).not.toHaveBeenCalled();
});
test('public profile excludes provider identity, credentials and arbitrary fields', () => {
  expect(publicUser({ ...user, accessToken: 'secret', password: 'secret', role: 'admin' })).toEqual({ _id: String(user._id), displayName: user.displayName, email: user.email });
});