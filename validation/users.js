/**
 * Users validation middleware
 * Google OAuth owns authentication identity
 * Request bodies cannot assign or modify Google identities
 */

const { body, param, validationResult } = require('express-validator');

// Validate MongoDB ObjectId parameters
const validateUserId = [
  param('id')
    .isMongoId()
    .withMessage('Invalid user ID')
];

// Reject fields that are not explicitly permitted
const allowFields = (allowedFields) => (req, res, next) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({
      message: 'A valid JSON object is required'
    });
  }

  const invalidFields = Object.keys(req.body).filter(
    (field) => !allowedFields.includes(field)
  );

  if (invalidFields.length > 0) {
    return res.status(400).json({
      message: 'Request contains unsupported or protected fields',
      errors: invalidFields.map((field) => ({
        field,
        message: 'This field cannot be assigned or modified'
      }))
    });
  }

  next();
};

// Shared optional profile fields
const optionalProfileFields = () => [
  body('homeCity')
    .optional()
    .isString()
    .withMessage('Home city must be a string')
    .bail()
    .trim()
    .isLength({ max: 100 })
    .withMessage('Home city cannot exceed 100 characters'),

  body('avatarUrl')
    .optional()
    .isString()
    .withMessage('Avatar URL must be a string')
    .bail()
    .trim()
    .isURL({
      protocols: ['https'],
      require_protocol: true
    })
    .withMessage('Avatar URL must be a valid HTTPS URL')
];

// POST /users
const createUserRules = [
  allowFields([
    'displayName',
    'email',
    'homeCity',
    'avatarUrl'
  ]),

  body('displayName')
    .isString()
    .withMessage('Display name is required')
    .bail()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Display name must contain 2-100 characters'),

  body('email')
    .isString()
    .withMessage('Email is required')
    .bail()
    .trim()
    .isEmail()
    .withMessage('A valid email address is required')
    .bail()
    .isLength({ max: 254 })
    .withMessage('Email cannot exceed 254 characters')
    .customSanitizer((value) => value.toLowerCase()),

  ...optionalProfileFields()
];

// PUT /users/:id
const updateUserRules = [
  allowFields([
    'displayName',
    'homeCity',
    'avatarUrl'
  ]),

  body().custom((value) => {
    if (Object.keys(value).length === 0) {
      throw new Error('At least one profile field is required');
    }

    return true;
  }),

  body('displayName')
    .optional()
    .isString()
    .withMessage('Display name must be a string')
    .bail()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Display name must contain 2-100 characters'),

  ...optionalProfileFields()
];

// Return consistent validation errors
const validate = (req, res, next) => {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.status(400).json({
      message: 'Validation failed',
      errors: errors.array().map((error) => ({
        field: error.path || 'body',
        message: error.msg
      }))
    });
  }

  next();
};

module.exports = {
  validateUserId,
  createUserRules,
  updateUserRules,
  validate
};
