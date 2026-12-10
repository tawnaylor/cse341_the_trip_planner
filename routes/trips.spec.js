// Trips route tests: authentication, authorization, validation, and the lock and members routes
// MongoDB and sessions simulated here
const express = require('express');
const request = require('supertest');
const { ObjectId } = require('mongodb');

jest.mock('../db/connect', () => ({ getDb: jest.fn() }));
const { getDb } = require('../db/connect');
const router = require('./trips');
const { createTripsFixture } = require('../tests/helpers/tripsFixture');

let f, app, user, signedIn;
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  f = createTripsFixture();
  getDb.mockReturnValue(f.db);
  user = { _id: f.organizerId };
  signedIn = true;
  app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = user;
    req.isAuthenticated = () => signedIn;
    next();
  });
  app.use(router);
});
afterEach(() => jest.restoreAllMocks());

const validTrip = {
  name: 'Mountain Trip', destination: 'Denver',
  startDate: '2026-08-01', endDate: '2026-08-03'
};

describe('authentication', () => {
  test.each([
    ['get', '/trips'], ['post', '/trips'],
    ['get', () => `/trips/${f.tripId}`], ['put', () => `/trips/${f.tripId}`],
    ['delete', () => `/trips/${f.tripId}`],
    ['post', () => `/trips/${f.tripId}/members`], ['put', () => `/trips/${f.tripId}/lock`]
  ])('%s %s returns 401 when signed out', async (method, url) => {
    signedIn = false;
    const res = await request(app)[method](typeof url === 'function' ? url() : url).send({});
    expect(res.status).toBe(401);
    expect(f.db.collection).not.toHaveBeenCalled();
  });
});

describe('GET /trips', () => {
  test('lists the signed-in user trips', async () => {
    const res = await request(app).get('/trips');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });
  test('returns a generic 500 without leaking the error', async () => {
    f.trips.find.mockImplementation(() => { throw new Error('secret db host'); });
    const res = await request(app).get('/trips');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/secret/);
  });
});

describe('GET /trips/:id', () => {
  test('returns the trip to a member', async () => {
    user = { _id: f.memberId };
    const res = await request(app).get(`/trips/${f.tripId}`);
    expect(res.status).toBe(200);
    expect(res.body._id).toBe(String(f.tripId));
  });
  test('returns 403 to a non-member', async () => {
    user = { _id: f.outsiderId };
    expect((await request(app).get(`/trips/${f.tripId}`)).status).toBe(403);
  });
  test('returns 400 for a bad ID', async () => {
    expect((await request(app).get('/trips/not-an-id')).status).toBe(400);
  });
  test('returns 404 when the trip does not exist', async () => {
    expect((await request(app).get(`/trips/${new ObjectId()}`)).status).toBe(404);
  });
});

describe('POST /trips', () => {
  test('creates a trip with the organizer, planning status, itinerary, and createdAt', async () => {
    const res = await request(app).post('/trips').send(validTrip);
    expect(res.status).toBe(201);
    const stored = f.trips.insertOne.mock.calls[0][0];
    expect(String(stored.organizerId)).toBe(String(f.organizerId));
    expect(stored.status).toBe('planning');
    expect(stored.itinerary).toEqual([]);
    expect(stored.createdAt).toBeInstanceOf(Date);
    expect(stored.memberIds.map(String)).toContain(String(f.organizerId));
  });
  test.each([
    ['missing name', { ...validTrip, name: undefined }],
    ['short name', { ...validTrip, name: 'ab' }],
    ['end before start', { ...validTrip, endDate: '2026-07-01' }],
    ['unknown field', { ...validTrip, extra: 1 }],
    ['bad member id', { ...validTrip, memberIds: ['nope'] }]
  ])('returns 400 for %s', async (label, body) => {
    expect((await request(app).post('/trips').send(body)).status).toBe(400);
    expect(f.trips.insertOne).not.toHaveBeenCalled();
  });
  test('rejects organizerId in the body', async () => {
    const res = await request(app).post('/trips').send({ ...validTrip, organizerId: String(f.outsiderId) });
    expect(res.status).toBe(400);
  });
});

describe('PUT /trips/:id', () => {
  test('lets the organizer update', async () => {
    const res = await request(app).put(`/trips/${f.tripId}`).send({ name: 'Renamed Trip' });
    expect(res.status).toBe(200);
    expect(f.trips.updateOne).toHaveBeenCalled();
  });
  test('returns 403 for a non-organizer member', async () => {
    user = { _id: f.memberId };
    expect((await request(app).put(`/trips/${f.tripId}`).send({ name: 'Renamed Trip' })).status).toBe(403);
  });
  test('returns 400 for an empty body', async () => {
    expect((await request(app).put(`/trips/${f.tripId}`).send({})).status).toBe(400);
  });
  test('no longer accepts status locked', async () => {
    expect((await request(app).put(`/trips/${f.tripId}`).send({ status: 'locked' })).status).toBe(400);
  });
  test('rejects completed unless the trip is locked', async () => {
    expect((await request(app).put(`/trips/${f.tripId}`).send({ status: 'completed' })).status).toBe(400);
  });
});

describe('DELETE /trips/:id', () => {
  test('lets the organizer delete', async () => {
    const res = await request(app).delete(`/trips/${f.tripId}`);
    expect(res.status).toBe(200);
    expect(f.trips.deleteOne).toHaveBeenCalledWith({ _id: f.tripId });
  });
  test('returns 403 for a non-organizer member', async () => {
    user = { _id: f.memberId };
    expect((await request(app).delete(`/trips/${f.tripId}`)).status).toBe(403);
  });
});

describe('POST /trips/:id/members', () => {
  const url = () => `/trips/${f.tripId}/members`;
  test('adds a Google user by email', async () => {
    const friend = { _id: new ObjectId(), email: 'friend@example.com', googleId: 'g1' };
    f.users.findOne.mockResolvedValue(friend);
    const res = await request(app).post(url()).send({ email: 'Friend@Example.com' });
    expect(res.status).toBe(200);
    expect(f.users.findOne).toHaveBeenCalledWith({ email: 'friend@example.com', googleId: { $exists: true } });
    expect(f.trips.updateOne).toHaveBeenCalledWith({ _id: f.tripId }, { $addToSet: { memberIds: friend._id } });
  });
  test('adds a user by userId', async () => {
    const friend = { _id: new ObjectId() };
    f.users.findOne.mockResolvedValue(friend);
    const res = await request(app).post(url()).send({ userId: String(friend._id) });
    expect(res.status).toBe(200);
  });
  test('returns 404 when the user does not exist', async () => {
    expect((await request(app).post(url()).send({ email: 'none@example.com' })).status).toBe(404);
  });
  test('returns 409 when already a member', async () => {
    f.users.findOne.mockResolvedValue({ _id: f.memberId });
    const res = await request(app).post(url()).send({ userId: String(f.memberId) });
    expect(res.status).toBe(409);
    expect(f.trips.updateOne).not.toHaveBeenCalled();
  });
  test.each([
    ['empty body', {}], ['both fields', { email: 'a@b.co', userId: String(new ObjectId()) }],
    ['bad email', { email: 'nope' }], ['bad userId', { userId: 'nope' }], ['extra field', { email: 'a@b.co', x: 1 }]
  ])('returns 400 for %s', async (label, body) => {
    expect((await request(app).post(url()).send(body)).status).toBe(400);
  });
  test('returns 403 for a non-organizer', async () => {
    user = { _id: f.memberId };
    expect((await request(app).post(url()).send({ email: 'a@b.co' })).status).toBe(403);
  });
  test('returns 404 for a missing trip and 400 for a bad ID', async () => {
    expect((await request(app).post(`/trips/${new ObjectId()}/members`).send({ email: 'a@b.co' })).status).toBe(404);
    expect((await request(app).post('/trips/bad/members').send({ email: 'a@b.co' })).status).toBe(400);
  });
});

describe('PUT /trips/:id/lock', () => {
  const url = () => `/trips/${f.tripId}/lock`;
  test('locks the voted activities into the itinerary', async () => {
    const a1 = { _id: new ObjectId(), title: 'Beach day', date: '2026-07-11', votes: [f.memberId] };
    const a2 = { _id: new ObjectId(), title: 'Arrival dinner', date: '2026-07-10', votes: [f.memberId, f.organizerId] };
    const a3 = { _id: new ObjectId(), title: 'Unvoted', votes: [] };
    f.activityList.push(a1, a2, a3);
    const res = await request(app).put(url());
    expect(res.status).toBe(200);
    expect(res.body.itinerary).toEqual([
      { day: 1, activityId: String(a2._id), title: 'Arrival dinner' },
      { day: 2, activityId: String(a1._id), title: 'Beach day' }
    ]);
    expect(f.trips.updateOne).toHaveBeenCalledWith(
      { _id: f.tripId, status: 'planning' },
      { $set: { status: 'locked', itinerary: expect.any(Array) } }
    );
    expect(f.activities.updateMany).toHaveBeenCalledTimes(2);
  });
  test('returns 400 when no activity has a vote', async () => {
    f.activityList.push({ _id: new ObjectId(), title: 'Unvoted', votes: [] });
    expect((await request(app).put(url())).status).toBe(400);
    expect(f.trips.updateOne).not.toHaveBeenCalled();
  });
  test('returns 400 when the trip is already locked', async () => {
    f.trip.status = 'locked';
    expect((await request(app).put(url())).status).toBe(400);
  });
  test('returns 403 for a non-organizer', async () => {
    user = { _id: f.memberId };
    expect((await request(app).put(url())).status).toBe(403);
  });
  test('returns 404 for a missing trip and 400 for a bad ID', async () => {
    expect((await request(app).put(`/trips/${new ObjectId()}/lock`)).status).toBe(404);
    expect((await request(app).put('/trips/bad/lock')).status).toBe(400);
  });
});
