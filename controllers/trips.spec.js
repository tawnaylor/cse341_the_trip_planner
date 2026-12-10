// Direct controller tests for stored fields, the lock rules, member adds, and generic 500s
jest.mock('../db/connect', () => ({ getDb: jest.fn() }));
const { ObjectId } = require('mongodb');
const { getDb } = require('../db/connect');
const controller = require('./trips');
const { createTripsFixture } = require('../tests/helpers/tripsFixture');

let f;
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  f = createTripsFixture();
  getDb.mockReturnValue(f.db);
});
afterEach(() => jest.restoreAllMocks());

function invoke(name, { body = {}, trip = f.trip, authUserId = String(f.organizerId) } = {}) {
  const req = { body, trip, authUserId, params: { id: String(f.tripId) } };
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return controller[name](req, res).then(() => res);
}

test('createTrip stores all pitch fields and de-duplicates the organizer in memberIds', async () => {
  const res = await invoke('createTrip', {
    body: { name: 'Mountain Trip', destination: 'Denver', description: 'Hiking',
      startDate: '2026-08-01', endDate: '2026-08-03', memberIds: [String(f.organizerId), String(f.memberId)] }
  });
  expect(res.status).toHaveBeenCalledWith(201);
  const stored = f.trips.insertOne.mock.calls[0][0];
  expect(Object.keys(stored).sort()).toEqual([
    'createdAt', 'description', 'destination', 'endDate', 'itinerary', 'memberIds',
    'name', 'organizerId', 'startDate', 'status'
  ]);
  expect(stored.memberIds).toHaveLength(2);
});

test('getTrips queries by organizer or membership', async () => {
  const res = await invoke('getTrips');
  expect(res.status).toHaveBeenCalledWith(200);
  expect(f.trips.find.mock.calls[0][0].$or).toHaveLength(4);
});

test('getTripById returns 404 when no trip was loaded', async () => {
  const res = await invoke('getTripById', { trip: null });
  expect(res.status).toHaveBeenCalledWith(404);
});

test('updateTrip rejects an end date before the stored start date', async () => {
  const res = await invoke('updateTrip', { body: { endDate: '2026-07-01' } });
  expect(res.status).toHaveBeenCalledWith(400);
  expect(f.trips.updateOne).not.toHaveBeenCalled();
});

test('updateTrip allows completed only after the trip is locked', async () => {
  const locked = { ...f.trip, status: 'locked' };
  const res = await invoke('updateTrip', { body: { status: 'completed' }, trip: locked });
  expect(res.status).toHaveBeenCalledWith(200);
});

test('updateTrip keeps the organizer in memberIds', async () => {
  await invoke('updateTrip', { body: { memberIds: [String(f.memberId)] } });
  const set = f.trips.updateOne.mock.calls[0][1].$set;
  expect(set.memberIds.map(String)).toContain(String(f.organizerId));
});

test('deleteTrip returns 404 when nothing was deleted', async () => {
  f.trips.deleteOne.mockResolvedValue({ deletedCount: 0 });
  expect((await invoke('deleteTrip')).status).toHaveBeenCalledWith(404);
});

test('lockTrip puts undated winners last with a null day and marks losers rejected', async () => {
  const dated = { _id: new ObjectId(), title: 'Dated', date: '2026-07-12', votes: [f.memberId] };
  const undated = { _id: new ObjectId(), title: 'Undated', votes: [f.memberId, f.organizerId] };
  const loser = { _id: new ObjectId(), title: 'Loser', votes: [] };
  f.activityList.push(undated, loser, dated);
  const res = await invoke('lockTrip');
  expect(res.status).toHaveBeenCalledWith(200);
  const { itinerary } = res.json.mock.calls[0][0];
  expect(itinerary).toEqual([
    { day: 3, activityId: dated._id, title: 'Dated' },
    { day: null, activityId: undated._id, title: 'Undated' }
  ]);
  const [selected, rejected] = f.activities.updateMany.mock.calls;
  expect(selected[0]._id.$in).toEqual([dated._id, undated._id]);
  expect(selected[1]).toEqual({ $set: { status: 'selected' } });
  expect(rejected[0]._id.$nin).toEqual([dated._id, undated._id]);
  expect(rejected[1]).toEqual({ $set: { status: 'rejected' } });
});

test('lockTrip returns 400 if another request locked the trip first', async () => {
  f.activityList.push({ _id: new ObjectId(), title: 'A', votes: [f.memberId] });
  f.trips.updateOne.mockResolvedValue({ matchedCount: 0 });
  const res = await invoke('lockTrip');
  expect(res.status).toHaveBeenCalledWith(400);
  expect(f.activities.updateMany).not.toHaveBeenCalled();
});

test('addMember rejects bodies without exactly one of email or userId', async () => {
  expect((await invoke('addMember', { body: {} })).status).toHaveBeenCalledWith(400);
});

test('addMember uses $addToSet so a double click cannot duplicate a member', async () => {
  const friend = { _id: new ObjectId() };
  f.users.findOne.mockResolvedValue(friend);
  await invoke('addMember', { body: { userId: String(friend._id) } });
  expect(f.trips.updateOne.mock.calls[0][1]).toEqual({ $addToSet: { memberIds: friend._id } });
});

test.each(['getTrips', 'createTrip', 'deleteTrip', 'lockTrip', 'addMember'])(
  '%s returns a generic 500 and never exposes the error message', async (name) => {
    getDb.mockImplementation(() => { throw new Error('mongodb://user:pass@secret-host'); });
    const body = {
      createTrip: { name: 'Mountain Trip', destination: 'Denver', startDate: '2026-08-01', endDate: '2026-08-03' },
      addMember: { email: 'a@b.co' }
    }[name] || {};
    const res = await invoke(name, { body });
    expect(res.status).toHaveBeenCalledWith(500);
    expect(JSON.stringify(res.json.mock.calls)).not.toMatch(/secret-host|mongodb/);
  });
