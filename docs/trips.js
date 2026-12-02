// Trips contracts. Authenticated user must be organizer or member for trip access.
const { ref, response, idParameter, bodyParameter, errors, bodyErrors } = require('./common');

const trip = [idParameter('id')];
const writeErrors = {
  ...errors,
  ...bodyErrors,
  400: response('Invalid ID, request fields, date range, or forbidden identity fields', 'Error')
};

module.exports = {
  '/trips': {
    get: {
      tags: ['Trips'],
      summary: 'List all trips for the authenticated user',
      description: 'Requires an active session. Returns only trips where the signed-in user is the organizer or in memberIds.',
      responses: {
        ...errors,
        200: {
          description: 'Trips returned',
          schema: { type: 'array', items: ref('Trip') }
        }
      }
    },
    post: {
      tags: ['Trips'],
      summary: 'Create a trip',
      description: 'Requires an active session. The signed-in user becomes organizerId and is included in memberIds; do not send organizerId or _id.',
      parameters: [bodyParameter('TripInput')],
      responses: {
        ...writeErrors,
        201: response('Trip created', 'Trip')
      }
    }
  },
  '/trips/{id}': {
    get: {
      tags: ['Trips'],
      summary: 'Get one trip by ID',
      description: 'Requires an active session. The signed-in user must be the trip organizer or in memberIds.',
      parameters: trip,
      responses: {
        ...errors,
        200: response('Trip returned', 'Trip')
      }
    },
    put: {
      tags: ['Trips'],
      summary: 'Update a trip',
      description: 'Requires an active session. Only the trip organizer can update the trip; do not send organizerId or _id.',
      parameters: [...trip, bodyParameter('TripUpdateInput')],
      responses: {
        ...writeErrors,
        200: response('Trip updated', 'Message')
      }
    },
    delete: {
      tags: ['Trips'],
      summary: 'Delete a trip',
      description: 'Requires an active session. Only the trip organizer can delete the trip.',
      parameters: trip,
      responses: {
        ...writeErrors,
        200: response('Trip deleted', 'Message')
      }
    }
  }
};