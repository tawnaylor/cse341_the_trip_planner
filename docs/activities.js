// Activities contracts. Edit here when these endpoints change
const { ref, response, idParameter, bodyParameter, errors, bodyErrors } = require('./common');
const trip = [idParameter('tripId')];
const activity = [...trip, idParameter('activityId')];
const writeErrors = {
  ...errors, ...bodyErrors,
  400: response('Invalid ID/body, activity date outside trip dates, or trip not open for planning', 'Error')
};

module.exports = {
  '/trips/{tripId}/activities': {
    get: {
      tags: ['Activities'], summary: 'List activities for a trip, most votes first',
      description: 'Trip members and organizers only. Equal counts use activity ID order. This does not select an itinerary winner.',
      parameters: trip,
      responses: { ...errors, 200: { description: 'Activities returned', schema: { type: 'array', items: ref('Activity') } } }
    },
    post: {
      tags: ['Activities'], summary: 'Suggest an activity for a trip',
      description: 'Trip members and organizers may propose activities while the trip is planning.',
      parameters: [...trip, bodyParameter('ActivityInput')],
      responses: { ...writeErrors, 201: response('Activity created', 'Activity') }
    }
  },
  '/trips/{tripId}/activities/{activityId}': {
    get: {
      tags: ['Activities'], summary: 'Get one activity in a trip', parameters: activity,
      responses: { ...errors, 200: response('Activity returned', 'Activity') }
    },
    put: {
      tags: ['Activities'], summary: 'Replace editable activity fields',
      description: 'Only the proposer or organizer may edit while planning. Omitted optional fields are removed. Votes and status are preserved.',
      parameters: [...activity, bodyParameter('ActivityInput')],
      responses: { ...writeErrors, 200: response('Activity updated', 'Message') }
    },
    delete: {
      tags: ['Activities'], summary: 'Delete an activity', parameters: activity,
      description: 'Only the proposer or organizer may delete while planning.',
      responses: { ...writeErrors, 204: { description: 'Activity deleted; no response body' } }
    }
  },
  '/trips/{tripId}/activities/{activityId}/vote': {
    put: {
      tags: ['Activities'], summary: 'Toggle your vote for an activity', parameters: activity,
      description: 'Trip members and organizers may vote while planning. No body; an empty JSON object is also accepted. The voter is the signed-in local user. Every request toggles, including retries: check your vote before retrying an uncertain request. Users can vote on multiple activities. Winner selection is separate.',
      responses: { ...writeErrors, 200: response('Vote added or removed', 'VoteResult') }
    }
  }
};
