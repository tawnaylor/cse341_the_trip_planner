const { ObjectId } = require('mongodb');
const { isAuthenticated } = require('./authenticate');
test.each([
  {}, { user: { _id: new ObjectId() } },
  { isAuthenticated: () => false, user: { _id: new ObjectId() } },
  { isAuthenticated: () => true, user: { _id: 'google123' } },
  { isAuthenticated: () => true }
])('rejects missing or invalid session %#', req => {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }; const next = jest.fn();
  isAuthenticated(req, res, next);
  expect(res.status).toHaveBeenCalledWith(401); expect(next).not.toHaveBeenCalled();
});
test('accepts Passport authentication with a local ID', () => {
  const next = jest.fn();
  isAuthenticated({ isAuthenticated: () => true, user: { _id: new ObjectId() } }, {}, next);
  expect(next).toHaveBeenCalledTimes(1);
});