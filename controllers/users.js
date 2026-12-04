/**
 * Users controller
 * Handles user profiles and non-login participant records
 * Google OAuth remains responsible for authentication identity
 */

const { ObjectId } = require('mongodb');
const { getDb } = require('../db/connect');
const { publicUser } = require('../services/authUsers');

// Users may manage their own profile or participants they created
const canManageUser = (user, authenticatedId) => {
  return String(user._id) === String(authenticatedId) ||
    (!user.googleId &&
      String(user.createdBy) === String(authenticatedId));
};

// Return a safe response without exposing database errors
const serverError = (res) => {
  return res.status(500).json({
    message: 'An unexpected error occurred while processing the user request'
  });
};

// Limit visibility to the signed-in user and their participants
const visibleUsers = (authenticatedId) => ({
  $or: [
    { _id: new ObjectId(String(authenticatedId)) },
    {
      createdBy: new ObjectId(String(authenticatedId)),
      googleId: { $exists: false }
    }
  ]
});

// GET /users
const getUsers = async (req, res) => {
  try {
    const users = await getDb()
      .collection('users')
      .find(visibleUsers(req.user._id))
      .sort({ displayName: 1 })
      .toArray();

    return res.status(200).json(users.map(publicUser));
  } catch (error) {
    return serverError(res);
  }
};

// GET /users/:id
const getUserById = async (req, res) => {
  try {
    const user = await getDb()
      .collection('users')
      .findOne({ _id: new ObjectId(req.params.id) });

    if (!user) {
      return res.status(404).json({
        message: 'User not found'
      });
    }

    if (!canManageUser(user, req.user._id)) {
      return res.status(403).json({
        message: 'You do not have permission to view this user'
      });
    }

    return res.status(200).json(publicUser(user));
  } catch (error) {
    return serverError(res);
  }
};

// POST /users
const createUser = async (req, res) => {
  try {
    const { displayName, email, homeCity, avatarUrl } = req.body;

    // This is a participant record, not a Google login account
    const newUser = {
      displayName,
      email,
      createdBy: new ObjectId(String(req.user._id)),
      createdAt: new Date()
    };

    if (homeCity !== undefined) {
      newUser.homeCity = homeCity;
    }

    if (avatarUrl !== undefined) {
      newUser.avatarUrl = avatarUrl;
    }

    const result = await getDb()
      .collection('users')
      .insertOne(newUser);

    return res.status(201).json(
      publicUser({
        ...newUser,
        _id: result.insertedId
      })
    );
  } catch (error) {
    return serverError(res);
  }
};

// PUT /users/:id
const updateUser = async (req, res) => {
  try {
    const users = getDb().collection('users');
    const id = new ObjectId(req.params.id);

    const existingUser = await users.findOne({ _id: id });

    if (!existingUser) {
      return res.status(404).json({
        message: 'User not found'
      });
    }

    if (!canManageUser(existingUser, req.user._id)) {
      return res.status(403).json({
        message: 'You do not have permission to update this user'
      });
    }

    // Only explicitly permitted profile fields can be updated
    const updates = {};

    for (const field of ['displayName', 'homeCity', 'avatarUrl']) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        message: 'At least one profile field is required'
      });
    }

    const result = await users.findOneAndUpdate(
      { _id: id },
      { $set: updates },
      {
        returnDocument: 'after',
        includeResultMetadata: false
      }
    );

    if (!result) {
      return res.status(404).json({
        message: 'User not found'
      });
    }

    return res.status(200).json(publicUser(result));
  } catch (error) {
    return serverError(res);
  }
};

// DELETE /users/:id
const deleteUser = async (req, res) => {
  try {
    const db = getDb();
    const users = db.collection('users');
    const id = new ObjectId(req.params.id);

    const existingUser = await users.findOne({ _id: id });

    if (!existingUser) {
      return res.status(404).json({
        message: 'User not found'
      });
    }

    if (!canManageUser(existingUser, req.user._id)) {
      return res.status(403).json({
        message: 'You do not have permission to delete this user'
      });
    }

    // Google-authenticated accounts cannot be deleted here
    if (existingUser.googleId) {
      return res.status(403).json({
        message: 'Google-authenticated accounts cannot be deleted through this endpoint'
      });
    }

    // Support both ObjectId and string references
    const references = [id, String(id)];

    const [trip, activity, expense] = await Promise.all([
      db.collection('trips').findOne({
        $or: [
          { organizerId: { $in: references } },
          { memberIds: { $in: references } }
        ]
      }),

      db.collection('activities').findOne({
        $or: [
          { proposedBy: { $in: references } },
          { votes: { $in: references } }
        ]
      }),

      db.collection('expenses').findOne({
        $or: [
          { paidBy: { $in: references } },
          { 'splits.userId': { $in: references } }
        ]
      })
    ]);

    if (trip || activity || expense) {
      return res.status(400).json({
        message: 'This user cannot be deleted while associated with trips, activities or expenses'
      });
    }

    const result = await users.deleteOne({
      _id: id,
      createdBy: new ObjectId(String(req.user._id)),
      googleId: { $exists: false }
    });

    if (!result.deletedCount) {
      return res.status(404).json({
        message: 'User not found'
      });
    }

    return res.status(200).json({
      message: 'User deleted successfully'
    });
  } catch (error) {
    return serverError(res);
  }
};

module.exports = {
  getUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser
};
