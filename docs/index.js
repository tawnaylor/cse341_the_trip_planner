// API document from the small documentation files
const { response } = require('./common');

module.exports = {
  swagger: '2.0',

  info: {
    title: 'Group Trip Planner API',
    version: '1.0.0',
    description:
      'Plan group trips, propose and vote on activities, ' +
      'manage participants, track shared expenses, and calculate settlements. ' +
      'Open /auth/google in a browser tab to sign in, then return to /api-docs/ on the same host. ' +
      'GET /auth/me returns your local MongoDB user ID. ' +
      'Protected routes use your browser session. ' +
      'The Users endpoints manage your profile and non-login participant records. ' +
      'Google OAuth manages login identities.'
  },

  basePath: '/',

  // Try it out uses the host serving /api-docs/
  consumes: ['application/json'],
  produces: ['application/json'],

  tags: [
    {
      name: 'Authentication',
      description: 'Google login, current user and logout'
    },
    {
      name: 'Users',
      description: 'Manage user profiles and participant records'
    },
    {
      name: 'Trips',
      description: 'Create, view, update and delete trips for the signed-in user'
    },
    {
      name: 'Activities',
      description: 'Create, view, update, delete and vote on activities'
    },
    {
      name: 'Expenses',
      description: 'Shared expenses and settlement; amounts are integer cents'
    },
    {
      name: 'General',
      description: 'API welcome message'
    }
  ],

  paths: {
    '/': {
      get: {
        tags: ['General'],
        summary: 'API welcome message',
        responses: {
          200: response('API is running', 'Welcome')
        }
      }
    },

    ...require('./auth'),
    ...require('./users'),
    ...require('./trips'),
    ...require('./activities'),
    ...require('./expenses')
  },

  definitions: require('./schemas')
};
