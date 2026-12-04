const express = require('express');
const request = require('supertest');
const { ObjectId } = require('mongodb');
const controller = require('../controllers/users');
const usersRouter = require('./users');

jest.mock('../controllers/users', () => ({
  getUsers: jest.fn(),
  getUserById: jest.fn(),
  createUser: jest.fn(),
  updateUser: jest.fn(),
  deleteUser: jest.fn()
}));

const ownerId = new ObjectId().toString();
const participantId = new ObjectId().toString();

const validUser = {
  displayName: 'Test Participant',
  email: 'participant@example.com',
  homeCity: 'Seattle',
  avatarUrl: 'https://example.com/avatar.png'
};

const app = express();

app.use(express.json());

// Simulate an authenticated session for testing
// This middleware exists only in the test application
app.use((req, res, next) => {
  const signedIn = req.get('X-Test-Auth') === 'true';

  req.isAuthenticated = () => signedIn;

  if (signedIn) {
    req.user = {
      _id: ownerId,
      displayName: 'Test Owner',
      email: 'owner@example.com'
    };
  }

  next();
});

app.use('/users', usersRouter);

beforeEach(() => {
  jest.resetAllMocks();

  controller.getUsers.mockImplementation((req, res) =>
    res.status(200).json([validUser])
  );

  controller.getUserById.mockImplementation((req, res) =>
    res.status(200).json({
      _id: req.params.id,
      ...validUser
    })
  );

  controller.createUser.mockImplementation((req, res) =>
    res.status(201).json({
      _id: participantId,
      ...req.body
    })
  );

  controller.updateUser.mockImplementation((req, res) =>
    res.status(200).json({
      _id: req.params.id,
      ...req.body
    })
  );

  controller.deleteUser.mockImplementation((req, res) =>
    res.status(200).json({
      message: 'User deleted successfully'
    })
  );
});

describe('Users routes', () => {

  describe('Authentication', () => {
    test.each([
      ['get', '/users'],
      ['get', `/users/${participantId}`],
      ['post', '/users'],
      ['put', `/users/${participantId}`],
      ['delete', `/users/${participantId}`]
    ])('%s %s requires authentication', async (method, url) => {
      const response = await request(app)[method](url);

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Sign in is required');

      for (const handler of Object.values(controller)) {
        expect(handler).not.toHaveBeenCalled();
      }
    });
  });

  describe('GET /users', () => {
    test('returns users for an authenticated request', async () => {
      const response = await request(app)
        .get('/users')
        .set('X-Test-Auth', 'true');

      expect(response.status).toBe(200);
      expect(Array.isArray(response.body)).toBe(true);
      expect(controller.getUsers).toHaveBeenCalledTimes(1);
    });

    test('prevents caching of user information', async () => {
      const response = await request(app)
        .get('/users')
        .set('X-Test-Auth', 'true');

      expect(response.headers['cache-control']).toBe('no-store');
    });
  });

  describe('GET /users/:id', () => {
    test('returns a user with a valid ID', async () => {
      const response = await request(app)
        .get(`/users/${participantId}`)
        .set('X-Test-Auth', 'true');

      expect(response.status).toBe(200);
      expect(response.body._id).toBe(participantId);
      expect(controller.getUserById).toHaveBeenCalledTimes(1);
    });

    test('rejects an invalid MongoDB ID', async () => {
      const response = await request(app)
        .get('/users/invalid-id')
        .set('X-Test-Auth', 'true');

      expect(response.status).toBe(400);
      expect(controller.getUserById).not.toHaveBeenCalled();
    });
  });

  describe('POST /users', () => {
    test('creates a valid participant', async () => {
      const response = await request(app)
        .post('/users')
        .set('X-Test-Auth', 'true')
        .send(validUser);

      expect(response.status).toBe(201);
      expect(response.body.displayName).toBe(validUser.displayName);
      expect(controller.createUser).toHaveBeenCalledTimes(1);
    });

    test('accepts a participant without optional fields', async () => {
      const response = await request(app)
        .post('/users')
        .set('X-Test-Auth', 'true')
        .send({
          displayName: 'New Participant',
          email: 'new@example.com'
        });

      expect(response.status).toBe(201);
    });

    test('trims names and normalizes email addresses', async () => {
      const response = await request(app)
        .post('/users')
        .set('X-Test-Auth', 'true')
        .send({
          displayName: '  New Participant  ',
          email: '  NEW@EXAMPLE.COM  '
        });

      expect(response.status).toBe(201);
      expect(response.body.displayName).toBe('New Participant');
      expect(response.body.email).toBe('new@example.com');
    });

    test.each([
      ['missing display name', {
        email: 'test@example.com'
      }],
      ['missing email', {
        displayName: 'Test User'
      }],
      ['invalid email', {
        ...validUser, email: 'invalid-email'
      }],
      ['short display name', {
        ...validUser, displayName: 'A'
      }],
      ['long display name', {
        ...validUser, displayName: 'A'.repeat(101)
      }],
      ['blank display name', {
        ...validUser, displayName: '   '
      }],
      ['non-string display name', {
        ...validUser, displayName: 123
      }],
      ['non-string email', {
        ...validUser, email: 123
      }],
      ['invalid home city', {
        ...validUser, homeCity: 123
      }],
      ['long home city', {
        ...validUser, homeCity: 'A'.repeat(101)
      }],
      ['invalid avatar URL', {
        ...validUser, avatarUrl: 'invalid-url'
      }],
      ['insecure avatar URL', {
        ...validUser, avatarUrl: 'http://example.com/avatar.png'
      }],
      ['non-string avatar URL', {
        ...validUser, avatarUrl: 123
      }],
      ['Google identity override', {
        ...validUser, googleId: 'fake-google-id'
      }],
      ['MongoDB identity override', {
        ...validUser, _id: participantId
      }],
      ['ownership override', {
        ...validUser, createdBy: participantId
      }],
      ['creation date override', {
        ...validUser, createdAt: '2026-12-04'
      }],
      ['unknown role field', {
        ...validUser, role: 'admin'
      }],
      ['array body', []]
    ])('rejects %s', async (description, body) => {
      const response = await request(app)
        .post('/users')
        .set('X-Test-Auth', 'true')
        .send(body);

      expect(response.status).toBe(400);
      expect(controller.createUser).not.toHaveBeenCalled();
    });
  });

  describe('PUT /users/:id', () => {
    test('updates a valid user profile', async () => {
      const response = await request(app)
        .put(`/users/${participantId}`)
        .set('X-Test-Auth', 'true')
        .send({
          displayName: 'Updated Participant',
          homeCity: 'Richland'
        });

      expect(response.status).toBe(200);
      expect(response.body.displayName).toBe('Updated Participant');
      expect(controller.updateUser).toHaveBeenCalledTimes(1);
    });

    test('accepts an update containing only home city', async () => {
      const response = await request(app)
        .put(`/users/${participantId}`)
        .set('X-Test-Auth', 'true')
        .send({ homeCity: 'Seattle' });

      expect(response.status).toBe(200);
    });

    test('rejects an invalid user ID', async () => {
      const response = await request(app)
        .put('/users/invalid-id')
        .set('X-Test-Auth', 'true')
        .send({ displayName: 'Updated Name' });

      expect(response.status).toBe(400);
      expect(controller.updateUser).not.toHaveBeenCalled();
    });

    test.each([
      ['empty update', {}],
      ['short display name', { displayName: 'A' }],
      ['non-string display name', { displayName: 123 }],
      ['invalid avatar URL', { avatarUrl: 'not-a-url' }],
      ['invalid home city', { homeCity: 123 }],
      ['email override', { email: 'other@example.com' }],
      ['Google identity override', { googleId: 'fake-id' }],
      ['ownership override', { createdBy: participantId }],
      ['MongoDB identity override', { _id: ownerId }]
    ])('rejects %s', async (description, body) => {
      const response = await request(app)
        .put(`/users/${participantId}`)
        .set('X-Test-Auth', 'true')
        .send(body);

      expect(response.status).toBe(400);
      expect(controller.updateUser).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /users/:id', () => {
    test('deletes a user with a valid ID', async () => {
      const response = await request(app)
        .delete(`/users/${participantId}`)
        .set('X-Test-Auth', 'true');

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('User deleted successfully');
      expect(controller.deleteUser).toHaveBeenCalledTimes(1);
    });

    test('rejects an invalid user ID', async () => {
      const response = await request(app)
        .delete('/users/invalid-id')
        .set('X-Test-Auth', 'true');

      expect(response.status).toBe(400);
      expect(controller.deleteUser).not.toHaveBeenCalled();
    });
  });
});
