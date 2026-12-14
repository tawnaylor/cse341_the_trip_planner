// Direct controller tests for expenses: access checks, stored fields,
// settlement output, and error handling. MongoDB is mocked
const { ObjectId } = require('mongodb');

jest.mock('../db/connect', () => ({ getDb: jest.fn() }));
const { getDb } = require('../db/connect');
const controller = require('./expenses');

const tripId = new ObjectId('67a123456789abcdef000001');
const alice = new ObjectId('67a123456789abcdef000002');
const bob = new ObjectId('67a123456789abcdef000003');
const stranger = new ObjectId('67a123456789abcdef000004');
const expenseId = new ObjectId('67a123456789abcdef000005');

const validBody = {
  description: 'Dinner',
  amount: 30.01,
  paidBy: String(alice),
  splitType: 'equal',
  category: 'food',
  date: '2026-07-01',
};

let trip, expense, tripsCol, expensesCol;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  trip = { _id: tripId, memberIds: [alice, bob] };
  expense = { _id: expenseId, tripId, amountCents: 3000, paidBy: alice, splitType: 'equal', splits: [] };
  tripsCol = { findOne: jest.fn(async () => trip) };
  expensesCol = {
    findOne: jest.fn(async () => expense),
    find: jest.fn(() => ({ sort: () => ({ toArray: async () => [expense] }), toArray: async () => [expense] })),
    insertOne: jest.fn(async () => ({ insertedId: expenseId })),
    replaceOne: jest.fn(async () => ({})),
    deleteOne: jest.fn(async () => ({ deletedCount: 1 })),
  };
  getDb.mockReturnValue({ collection: (name) => (name === 'trips' ? tripsCol : expensesCol) });
});

// Calls a controller function with a fake req/res and returns the res
async function invoke(name, opts = {}) {
  const { params = {}, body = {} } = opts;
  // passing user: undefined must stay undefined (signed out)
  const user = 'user' in opts ? opts.user : { _id: alice };
  const req = { params, body, user };
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  await controller[name](req, res);
  return res;
}

afterEach(() => jest.restoreAllMocks());

const GENERIC_500 = { message: 'An unexpected server error occurred' };

const tripParams = { tripId: String(tripId) };
const idParams = { id: String(expenseId) };

describe('requireSession', () => {
  it('calls next for a valid session user', () => {
    const next = jest.fn();
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    controller.requireSession({ user: { _id: alice } }, res, next);
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it.each([[undefined], [{}], [{ _id: 'not-an-id' }]])('returns 401 for user %p', (user) => {
    const next = jest.fn();
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    controller.requireSession({ user }, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('listByTrip', () => {
  it('returns the trip expenses newest first', async () => {
    const res = await invoke('listByTrip', { params: tripParams });
    expect(expensesCol.find).toHaveBeenCalledWith({ tripId });
    expect(res.status).toHaveBeenCalledWith(200);
    const { amountCents, ...rest } = expense;
    expect(res.json).toHaveBeenCalledWith([{ ...rest, amount: 30 }]);
  });

  it('returns 401 without a session user', async () => {
    const res = await invoke('listByTrip', { params: tripParams, user: undefined });
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('returns 404 for an unknown trip', async () => {
    tripsCol.findOne.mockResolvedValue(null);
    const res = await invoke('listByTrip', { params: tripParams });
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('returns 403 for a non-member', async () => {
    const res = await invoke('listByTrip', { params: tripParams, user: { _id: stranger } });
    expect(res.status).toHaveBeenCalledWith(403);
    expect(expensesCol.find).not.toHaveBeenCalled();
  });

  it('returns 500 when the database fails', async () => {
    tripsCol.findOne.mockRejectedValue(new Error('db down'));
    const res = await invoke('listByTrip', { params: tripParams });
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(GENERIC_500);
  });
});

describe('getOne', () => {
  it('returns the expense for a member', async () => {
    const res = await invoke('getOne', { params: idParams });
    expect(expensesCol.findOne).toHaveBeenCalledWith({ _id: expenseId });
    expect(res.status).toHaveBeenCalledWith(200);
    const { amountCents, ...rest } = expense;
    expect(res.json).toHaveBeenCalledWith({ ...rest, amount: 30 });
  });

  it('returns 404 for a missing expense', async () => {
    expensesCol.findOne.mockResolvedValue(null);
    const res = await invoke('getOne', { params: idParams });
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('returns 403 for a non-member', async () => {
    const res = await invoke('getOne', { params: idParams, user: { _id: stranger } });
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('returns 500 when the database fails', async () => {
    expensesCol.findOne.mockRejectedValue(new Error('db down'));
    const res = await invoke('getOne', { params: idParams });
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(GENERIC_500);
  });
});

describe('create', () => {
  it('stores ObjectId fields and an empty splits array for an equal split', async () => {
    const res = await invoke('create', { params: tripParams, body: validBody });
    const doc = expensesCol.insertOne.mock.calls[0][0];
    expect(doc).toMatchObject({ tripId, paidBy: alice, splitType: 'equal', splits: [], amountCents: 3001 });
    expect(doc.date).toBeInstanceOf(Date);
    expect(res.status).toHaveBeenCalledWith(201);
    const { amountCents, ...rest } = doc;
    expect(res.json).toHaveBeenCalledWith({ _id: expenseId, ...rest, amount: 30.01 });
  });

  it('ignores extra body fields such as tripId', async () => {
    await invoke('create', { params: tripParams, body: { ...validBody, tripId: String(new ObjectId()), extra: 1 } });
    const doc = expensesCol.insertOne.mock.calls[0][0];
    expect(doc.tripId).toEqual(tripId);
    expect(doc).not.toHaveProperty('extra');
  });

  it('accepts a percentage split that adds up to 100', async () => {
    const res = await invoke('create', {
      params: tripParams,
      body: { ...validBody, splitType: 'percentage', splits: [
        { userId: String(alice), percent: 60 }, { userId: String(bob), percent: 40 }] },
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(expensesCol.insertOne.mock.calls[0][0].splits[0].userId).toEqual(alice);
  });

  it('rejects percentages that do not add up to 100', async () => {
    const res = await invoke('create', {
      params: tripParams,
      body: { ...validBody, splitType: 'percentage', splits: [
        { userId: String(alice), percent: 60 }, { userId: String(bob), percent: 30 }] },
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Percentages must add up to 100' });
    expect(expensesCol.insertOne).not.toHaveBeenCalled();
  });

  it('rejects the same person listed twice in a split', async () => {
    const res = await invoke('create', {
      params: tripParams,
      body: { ...validBody, splitType: 'custom', splits: [
        { userId: String(alice), amount: 10 }, { userId: String(alice), amount: 20.01 }] },
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Each person can appear only once in splits' });
    expect(expensesCol.insertOne).not.toHaveBeenCalled();
  });

  it('rejects a payer who is not a trip member', async () => {
    const res = await invoke('create', { params: tripParams, body: { ...validBody, paidBy: String(stranger) } });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'paidBy must be a trip member' });
  });

  it('rejects a split for someone who is not a trip member', async () => {
    const res = await invoke('create', {
      params: tripParams,
      body: { ...validBody, splitType: 'custom', splits: [
        { userId: String(alice), amount: 15 }, { userId: String(stranger), amount: 15.01 }] },
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Every split must be for a trip member' });
  });

  it('returns 403 for a non-member', async () => {
    const res = await invoke('create', { params: tripParams, body: validBody, user: { _id: stranger } });
    expect(res.status).toHaveBeenCalledWith(403);
    expect(expensesCol.insertOne).not.toHaveBeenCalled();
  });

  it('returns 500 when the insert fails', async () => {
    expensesCol.insertOne.mockRejectedValue(new Error('db down'));
    const res = await invoke('create', { params: tripParams, body: validBody });
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(GENERIC_500);
  });

  // Regression tests for the dollar-based API
  it.each([undefined, NaN, Infinity, -5, 0, 10.999, 1000000001])(
    'rejects an invalid dollar amount: %p',
    async (amount) => {
      const res = await invoke('create', {
        params: tripParams,
        body: { ...validBody, amount },
      });
      expect(res.status).toHaveBeenCalledWith(400);
      expect(expensesCol.insertOne).not.toHaveBeenCalled();
    }
  );

  it('rejects a percentage split with a missing amount without hanging', async () => {
    const res = await invoke('create', {
      params: tripParams,
      body: { ...validBody, amount: undefined, splitType: 'percentage', splits: [
        { userId: String(alice), percent: 60 }, { userId: String(bob), percent: 40 }] },
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(expensesCol.insertOne).not.toHaveBeenCalled();
  });

  it('rejects an invalid custom split amount', async () => {
    const res = await invoke('create', {
      params: tripParams,
      body: { ...validBody, splitType: 'custom', splits: [
        { userId: String(alice), amount: -5 }, { userId: String(bob), amount: 35.01 }] },
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(expensesCol.insertOne).not.toHaveBeenCalled();
  });

  it('stores custom splits in cents and returns them in dollars', async () => {
    const res = await invoke('create', {
      params: tripParams,
      body: { ...validBody, splitType: 'custom', splits: [
        { userId: String(alice), amount: 10 }, { userId: String(bob), amount: 20.01 }] },
    });
    expect(res.status).toHaveBeenCalledWith(201);
    const doc = expensesCol.insertOne.mock.calls[0][0];
    expect(doc.amountCents).toBe(3001);
    expect(doc.splits).toEqual([
      { userId: alice, amountCents: 1000 },
      { userId: bob, amountCents: 2001 },
    ]);
    const response = res.json.mock.calls[0][0];
    expect(response.amount).toBe(30.01);
    expect(response).not.toHaveProperty('amountCents');
    expect(response.splits).toEqual([
      { userId: alice, amount: 10 },
      { userId: bob, amount: 20.01 },
    ]);
  });
});

describe('500 responses', () => {
  it('logs the real error but never sends it to the client', async () => {
    tripsCol.findOne.mockRejectedValue(new Error('secret connection string'));
    const res = await invoke('listByTrip', { params: tripParams });
    expect(console.error).toHaveBeenCalledWith('Expenses request failed:', 'secret connection string');
    expect(JSON.stringify(res.json.mock.calls)).not.toContain('secret');
  });
});

describe('update', () => {
  it('replaces the expense and keeps it in the same trip', async () => {
    const res = await invoke('update', {
      params: idParams, body: { ...validBody, tripId: String(new ObjectId()) } });
    const [filter, doc] = expensesCol.replaceOne.mock.calls[0];
    expect(filter).toEqual({ _id: expenseId });
    expect(doc.tripId).toEqual(tripId);
    expect(res.status).toHaveBeenCalledWith(200);
    const { amountCents, ...rest } = doc;
    expect(res.json).toHaveBeenCalledWith({ _id: expenseId, ...rest, amount: 30.01 });
  });

  it('returns 404 for a missing expense', async () => {
    expensesCol.findOne.mockResolvedValue(null);
    const res = await invoke('update', { params: idParams, body: validBody });
    expect(res.status).toHaveBeenCalledWith(404);
    expect(expensesCol.replaceOne).not.toHaveBeenCalled();
  });

  it('returns 400 when the new split math is invalid', async () => {
    const res = await invoke('update', {
      params: idParams,
      body: { ...validBody, splitType: 'custom', splits: [
        { userId: String(alice), amount: 0.01 }, { userId: String(bob), amount: 0.01 }] },
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(expensesCol.replaceOne).not.toHaveBeenCalled();
  });

  it('returns 403 for a non-member', async () => {
    const res = await invoke('update', { params: idParams, body: validBody, user: { _id: stranger } });
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('returns 500 when the replace fails', async () => {
    expensesCol.replaceOne.mockRejectedValue(new Error('db down'));
    const res = await invoke('update', { params: idParams, body: validBody });
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(GENERIC_500);
  });

  it('rejects an invalid dollar amount without replacing the expense', async () => {
    const res = await invoke('update', {
      params: idParams,
      body: { ...validBody, amount: undefined },
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(expensesCol.replaceOne).not.toHaveBeenCalled();
  });
});

describe('remove', () => {
  it('deletes the expense for a member', async () => {
    const res = await invoke('remove', { params: idParams });
    expect(expensesCol.deleteOne).toHaveBeenCalledWith({ _id: expenseId });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ message: 'Expense deleted' });
  });

  it('returns 404 for a missing expense', async () => {
    expensesCol.findOne.mockResolvedValue(null);
    const res = await invoke('remove', { params: idParams });
    expect(res.status).toHaveBeenCalledWith(404);
    expect(expensesCol.deleteOne).not.toHaveBeenCalled();
  });

  it('returns 403 for a non-member', async () => {
    const res = await invoke('remove', { params: idParams, user: { _id: stranger } });
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('returns 500 when the delete fails', async () => {
    expensesCol.deleteOne.mockRejectedValue(new Error('db down'));
    const res = await invoke('remove', { params: idParams });
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(GENERIC_500);
  });
});

describe('settlement', () => {
  it('returns balances and a payment list', async () => {
    const res = await invoke('settlement', { params: tripParams });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      balances: { [alice]: 15, [bob]: -15 },
      payments: [{ from: String(bob), to: String(alice), amount: 15 }],
    });
  });

  it('returns zero balances and no payments when there are no expenses', async () => {
    expensesCol.find.mockReturnValue({ toArray: async () => [] });
    const res = await invoke('settlement', { params: tripParams });
    expect(res.json).toHaveBeenCalledWith({ balances: { [alice]: 0, [bob]: 0 }, payments: [] });
  });

  it('includes a former member who still appears in an old expense', async () => {
    const gone = new ObjectId('67a123456789abcdef000009');
    expense = { ...expense, paidBy: gone, amountCents: 3000 };
    const res = await invoke('settlement', { params: tripParams });
    expect(res.json).toHaveBeenCalledWith({
      balances: { [alice]: -15, [bob]: -15, [gone]: 30 },
      payments: [
        { from: String(alice), to: String(gone), amount: 15 },
        { from: String(bob), to: String(gone), amount: 15 },
      ],
    });
  });

  it('returns 403 for a non-member', async () => {
    const res = await invoke('settlement', { params: tripParams, user: { _id: stranger } });
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('returns 404 for an unknown trip', async () => {
    tripsCol.findOne.mockResolvedValue(null);
    const res = await invoke('settlement', { params: tripParams });
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('returns 500 when the database fails', async () => {
    expensesCol.find.mockImplementation(() => { throw new Error('db down'); });
    const res = await invoke('settlement', { params: tripParams });
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(GENERIC_500);
  });
});
