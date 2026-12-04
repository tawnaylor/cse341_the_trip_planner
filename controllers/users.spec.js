const { ObjectId } = require('mongodb');
const { getDb } = require('../db/connect');
const controller = require('./users');

jest.mock('../db/connect', () => ({
  getDb: jest.fn()
}));

const ownerId = new ObjectId();
const participantId = new ObjectId();
const otherId = new ObjectId();

const owner = {
  _id: ownerId,
  googleId: 'google-test-123',
  displayName: 'Test Owner',
  email: 'owner@example.com'
};

const participant = {
  _id: participantId,
  displayName: 'Test Participant',
  email: 'participant@example.com',
  createdBy: ownerId
};

const otherUser = {
  _id: otherId,
  googleId: 'google-other-123',
  displayName: 'Other User',
  email: 'other@example.com'
};

let users;
let trips;
let activities;
let expenses;
let req;
let res;

beforeEach(() => {
  jest.resetAllMocks();

  users = {
    find: jest.fn(),
    findOne: jest.fn(),
    insertOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
    deleteOne: jest.fn()
  };

  trips = {
    findOne: jest.fn().mockResolvedValue(null)
  };

  activities = {
    findOne: jest.fn().mockResolvedValue(null)
  };

  expenses = {
    findOne: jest.fn().mockResolvedValue(null)
  };

  getDb.mockReturnValue({
    collection: jest.fn((name) => ({
      users,
      trips,
      activities,
      expenses
    })[name])
  });

  req = {
    user: owner,
    params: { id: String(participantId) },
    body: {}
  };

  res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis()
  };
});

describe('Users controller', () => {

  describe('getUsers', () => {
    test('returns visible users without private identity fields', async () => {
      users.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          toArray: jest.fn().mockResolvedValue([
            owner,
            participant
          ])
        })
      });

      await controller.getUsers(req, res);

      expect(res.status).toHaveBeenCalledWith(200);

      const result = res.json.mock.calls[0][0];

      expect(result).toHaveLength(2);
      expect(result[0]).not.toHaveProperty('googleId');
      expect(result[1]).not.toHaveProperty('createdBy');

      expect(users.find).toHaveBeenCalledWith({
        $or: [
          { _id: ownerId },
          {
            createdBy: ownerId,
            googleId: { $exists: false }
          }
        ]
      });
    });

    test('returns 500 when the database fails', async () => {
      users.find.mockImplementation(() => {
        throw new Error('Database unavailable');
      });

      await controller.getUsers(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('getUserById', () => {
    test('returns an owned participant', async () => {
      users.findOne.mockResolvedValue(participant);

      await controller.getUserById(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: String(participantId),
          displayName: participant.displayName
        })
      );
    });

    test('returns the authenticated user profile', async () => {
      req.params.id = String(ownerId);
      users.findOne.mockResolvedValue(owner);

      await controller.getUserById(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
    });

    test('returns 404 when the user does not exist', async () => {
      users.findOne.mockResolvedValue(null);

      await controller.getUserById(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    test('returns 403 for another user account', async () => {
      req.params.id = String(otherId);
      users.findOne.mockResolvedValue(otherUser);

      await controller.getUserById(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
    });

    test('returns 500 when the database fails', async () => {
      users.findOne.mockRejectedValue(new Error('Database error'));

      await controller.getUserById(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('createUser', () => {
    test('creates a participant without a Google identity', async () => {
      req.body = {
        displayName: 'New Participant',
        email: 'new@example.com',
        homeCity: 'Seattle',
        avatarUrl: 'https://example.com/avatar.png'
      };

      users.insertOne.mockResolvedValue({
        insertedId: participantId
      });

      await controller.createUser(req, res);

      expect(res.status).toHaveBeenCalledWith(201);

      const saved = users.insertOne.mock.calls[0][0];

      expect(saved.createdBy).toEqual(ownerId);
      expect(saved.createdAt).toBeInstanceOf(Date);
      expect(saved).not.toHaveProperty('googleId');
      expect(saved.homeCity).toBe('Seattle');
      expect(saved.avatarUrl).toBe(req.body.avatarUrl);
    });

    test('creates a participant without optional fields', async () => {
      req.body = {
        displayName: 'New Participant',
        email: 'new@example.com'
      };

      users.insertOne.mockResolvedValue({
        insertedId: participantId
      });

      await controller.createUser(req, res);

      expect(res.status).toHaveBeenCalledWith(201);

      const saved = users.insertOne.mock.calls[0][0];

      expect(saved).not.toHaveProperty('homeCity');
      expect(saved).not.toHaveProperty('avatarUrl');
    });

    test('returns 500 when insertion fails', async () => {
      users.insertOne.mockRejectedValue(new Error('Database error'));

      await controller.createUser(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('updateUser', () => {
    test('updates an owned participant', async () => {
      req.body = { displayName: 'Updated Participant' };

      users.findOne.mockResolvedValue(participant);
      users.findOneAndUpdate.mockResolvedValue({
        ...participant,
        displayName: 'Updated Participant'
      });

      await controller.updateUser(req, res);

      expect(res.status).toHaveBeenCalledWith(200);

      expect(users.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: participantId },
        { $set: { displayName: 'Updated Participant' } },
        {
          returnDocument: 'after',
          includeResultMetadata: false
        }
      );
    });

    test('updates the authenticated user profile', async () => {
      req.params.id = String(ownerId);
      req.body = { homeCity: 'Richland' };

      users.findOne.mockResolvedValue(owner);
      users.findOneAndUpdate.mockResolvedValue({
        ...owner,
        homeCity: 'Richland'
      });

      await controller.updateUser(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
    });

    test('returns 404 for a missing user', async () => {
      users.findOne.mockResolvedValue(null);

      await controller.updateUser(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    test('returns 403 when updating another account', async () => {
      users.findOne.mockResolvedValue(otherUser);

      await controller.updateUser(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(users.findOneAndUpdate).not.toHaveBeenCalled();
    });

    test('returns 400 for an empty update', async () => {
      users.findOne.mockResolvedValue(participant);

      await controller.updateUser(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    test('returns 404 if the user disappears before updating', async () => {
      req.body = { displayName: 'Updated Name' };

      users.findOne.mockResolvedValue(participant);
      users.findOneAndUpdate.mockResolvedValue(null);

      await controller.updateUser(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    test('returns 500 when updating fails', async () => {
      users.findOne.mockRejectedValue(new Error('Database error'));

      await controller.updateUser(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('deleteUser', () => {
    test('deletes an unreferenced owned participant', async () => {
      users.findOne.mockResolvedValue(participant);
      users.deleteOne.mockResolvedValue({ deletedCount: 1 });

      await controller.deleteUser(req, res);

      expect(res.status).toHaveBeenCalledWith(200);

      expect(users.deleteOne).toHaveBeenCalledWith({
        _id: participantId,
        createdBy: ownerId,
        googleId: { $exists: false }
      });
    });

    test('returns 404 for a missing user', async () => {
      users.findOne.mockResolvedValue(null);

      await controller.deleteUser(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    test('returns 403 when deleting another account', async () => {
      users.findOne.mockResolvedValue(otherUser);

      await controller.deleteUser(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(users.deleteOne).not.toHaveBeenCalled();
    });

    test('prevents deletion of a Google account', async () => {
      req.params.id = String(ownerId);
      users.findOne.mockResolvedValue(owner);

      await controller.deleteUser(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(users.deleteOne).not.toHaveBeenCalled();
    });

    test.each(['trips', 'activities', 'expenses'])(
      'prevents deletion when referenced by %s',
      async (collection) => {
        users.findOne.mockResolvedValue(participant);

        const collections = {
          trips,
          activities,
          expenses
        };

        collections[collection].findOne.mockResolvedValue({
          _id: new ObjectId()
        });

        await controller.deleteUser(req, res);

        expect(res.status).toHaveBeenCalledWith(400);
        expect(users.deleteOne).not.toHaveBeenCalled();
      }
    );

    test('returns 404 if no document is deleted', async () => {
      users.findOne.mockResolvedValue(participant);
      users.deleteOne.mockResolvedValue({ deletedCount: 0 });

      await controller.deleteUser(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    test('returns 500 when deletion fails', async () => {
      users.findOne.mockRejectedValue(new Error('Database error'));

      await controller.deleteUser(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });
});
