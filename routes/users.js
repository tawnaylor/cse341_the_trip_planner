/**
 * Users routes.
 * Handles authenticated user profiles and participant management.
 */

const router = require('express').Router();
const controller = require('../controllers/users');
const {
  validateUserId,
  createUserRules,
  updateUserRules,
  validate
} = require('../validation/users');

const {
  isAuthenticated
} = require('../middleware/authenticate');

// Prevent user information from being cached
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// GET /users
router.get(
  '/',
  isAuthenticated,
  controller.getUsers
);

// GET /users/:id
router.get(
  '/:id',
  isAuthenticated,
  validateUserId,
  validate,
  controller.getUserById
);

// POST /users
router.post(
  '/',
  isAuthenticated,
  createUserRules,
  validate,
  controller.createUser
);

// PUT /users/:id
router.put(
  '/:id',
  isAuthenticated,
  validateUserId,
  updateUserRules,
  validate,
  controller.updateUser
);

// DELETE /users/:id
router.delete(
  '/:id',
  isAuthenticated,
  validateUserId,
  validate,
  controller.deleteUser
);

module.exports = router;
