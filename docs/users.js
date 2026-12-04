const {
  ref,
  response,
  idParameter,
  bodyParameter,
  errors,
  bodyErrors
} = require('./common');

const userErrors = {
  ...errors,
  400: response('Invalid user ID, request data, or existing references', 'Error'),
  403: response('You do not have permission to perform this operation', 'Error'),
  404: response('User not found', 'Error')
};

module.exports = {
  '/users': {
    get: {
      tags: ['Users'],
      summary: 'List accessible users',
      description:
        'Returns the authenticated user profile and participant records created by that user',
      responses: {
        200: {
          description: 'Users returned successfully',
          schema: {
            type: 'array',
            items: ref('SignedInUser')
          }
        },
        ...userErrors
      }
    },

    post: {
      tags: ['Users'],
      summary: 'Create a participant',
      description:
        'Creates a non-login participant owned by the authenticated user. Google OAuth is required to create a login identity',
      parameters: [
        bodyParameter('UserInput')
      ],
      responses: {
        201: response(
          'Participant created successfully',
          'SignedInUser'
        ),
        ...userErrors,
        ...bodyErrors
      }
    }
  },

  '/users/{id}': {
    get: {
      tags: ['Users'],
      summary: 'Get one user',
      description:
        'Retrieve your own profile or a participant you created',
      parameters: [
        idParameter('id')
      ],
      responses: {
        200: response(
          'User returned successfully',
          'SignedInUser'
        ),
        ...userErrors
      }
    },

    put: {
      tags: ['Users'],
      summary: 'Update a user profile',
      description:
        'Update your own profile or an owned participant. Email, Google identity, and ownership fields cannot be changed',
      parameters: [
        idParameter('id'),
        bodyParameter('UserUpdateInput')
      ],
      responses: {
        200: response(
          'User updated successfully',
          'SignedInUser'
        ),
        ...userErrors,
        ...bodyErrors
      }
    },

    delete: {
      tags: ['Users'],
      summary: 'Delete a participant',
      description:
        'Delete a participant you created. Google-authenticated accounts and participants referenced by trips, activities, or expenses cannot be deleted here',
      parameters: [
        idParameter('id')
      ],
      responses: {
        200: response(
          'User deleted successfully',
          'Message'
        ),
        ...userErrors,
        ...bodyErrors
      }
    }
  }
};
