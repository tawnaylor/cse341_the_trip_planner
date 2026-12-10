// Shared in-memory stand-ins for the trips, users, and activities collections
const { ObjectId } = require('mongodb');

function createTripsFixture(overrides = {}) {
  const organizerId = new ObjectId();
  const memberId = new ObjectId();
  const outsiderId = new ObjectId();
  const tripId = new ObjectId();
  const trip = {
    _id: tripId,
    name: 'Coastal Weekend',
    destination: 'Santa Barbara',
    startDate: new Date('2026-07-10T00:00:00.000Z'),
    endDate: new Date('2026-07-12T00:00:00.000Z'),
    organizerId,
    memberIds: [organizerId, memberId],
    status: 'planning',
    itinerary: [],
    ...overrides
  };

  const trips = {
    find: jest.fn(() => ({ sort: () => ({ toArray: jest.fn().mockResolvedValue([trip]) }) })),
    findOne: jest.fn().mockImplementation(async (q) => (String(q._id) === String(tripId) ? trip : null)),
    insertOne: jest.fn().mockResolvedValue({ insertedId: tripId }),
    updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 })
  };
  const users = { findOne: jest.fn().mockResolvedValue(null) };
  const activityList = [];
  const activities = {
    find: jest.fn(() => ({ toArray: jest.fn().mockResolvedValue(activityList) })),
    updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 })
  };
  const collections = { trips, users, activities };
  const db = { collection: jest.fn((name) => collections[name]) };

  return { db, trip, trips, users, activities, activityList, organizerId, memberId, outsiderId, tripId };
}

module.exports = { createTripsFixture };
