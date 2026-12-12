// all shared request/response shapes
const { id } = require('./common');

const tripFields = {
  name: {
    type: 'string', minLength: 3, maxLength: 80,
    description: 'Required on create; trimmed, 3-80 characters'
  },
  destination: {
    type: 'string', minLength: 2,
    description: 'Required on create; trimmed, at least 2 characters'
  },
  description: {
    type: 'string', maxLength: 500,
    description: 'Optional; at most 500 characters'
  },
  startDate: {
    type: 'string', format: 'date-time',
    description: 'Trip start date (ISO 8601 date or date-time)'
  },
  endDate: {
    type: 'string', format: 'date-time',
    description: 'Trip end date (ISO 8601 date or date-time; must be on or after startDate)'
  },
  memberIds: {
    type: 'array', items: id, uniqueItems: true,
    description: 'Optional array of local user IDs (24-hex ObjectId strings)'
  }
};
const tripCreateRequired = ['name', 'destination', 'startDate', 'endDate'];
const tripStatuses = ['planning', 'locked', 'completed'];

const activityFields = {
  title: {
    type: 'string', minLength: 3, maxLength: 100, pattern: '\\S',
    description: 'Required; trimmed, 3-100 characters with non-whitespace text'
  },
  description: { type: 'string', maxLength: 500, description: 'Optional; trimmed, at most 500 characters' },
  date: { type: 'string', format: 'date', description: 'Optional YYYY-MM-DD within the trip dates (UTC)' },
  estimatedCost: { type: 'number', minimum: 0, description: 'Optional cost in the agreed trip currency' }
};
const splitTypes = ['equal', 'percentage', 'custom'];
const categories = ['lodging', 'food', 'transport', 'activity', 'other'];
const split = {
  type: 'object', required: ['userId'],
  properties: {
    userId: id,
    percent: { type: 'number', minimum: 0, exclusiveMinimum: true, maximum: 100 },
    amount: { type: 'number', minimum: 0, exclusiveMinimum: true, maximum: 1000000000, description: 'Dollars, at most 2 decimal places' }
  }
};
const expenseFields = {
  description: { type: 'string', minLength: 2, maxLength: 100 },
  amount: { type: 'number', minimum: 0, exclusiveMinimum: true, maximum: 1000000000, description: 'Dollars, at most 2 decimal places', example: 120.5 },
  paidBy: { ...id, description: 'Local user ID of the trip member who paid' },
  splitType: { type: 'string', enum: splitTypes },
  splits: {
    type: 'array', items: split,
    description: 'For percentage: userId and percent, totaling 100. For custom: userId and amount in dollars, totaling the expense. For equal: leave empty.'
  },
  category: { type: 'string', enum: categories },
  date: { type: 'string', description: 'An ISO 8601 date or date-time', example: '2026-07-01' }
};
const expenseRequired = ['description', 'amount', 'paidBy', 'splitType', 'category', 'date'];

module.exports = {
  UserInput: {
    type: 'object',
    required: ['displayName', 'email'],
    additionalProperties: false,
    properties: {
      displayName: {
        type: 'string',
        minLength: 2,
        maxLength: 100
      },
      email: {
        type: 'string',
        format: 'email',
        maxLength: 254
      },
      homeCity: {
        type: 'string',
        maxLength: 100
      },
      avatarUrl: {
        type: 'string',
        format: 'uri',
        description: 'Optional valid HTTPS URL'
      }
    },
    example: {
      displayName: 'Demo Traveler',
      email: 'traveler@example.com',
      homeCity: 'Seattle',
      avatarUrl: 'https://example.com/avatar.png'
    }
  },

  UserUpdateInput: {
    type: 'object',
    minProperties: 1,
    additionalProperties: false,
    properties: {
      displayName: {
        type: 'string',
        minLength: 2,
        maxLength: 100
      },
      homeCity: {
        type: 'string',
        maxLength: 100
      },
      avatarUrl: {
        type: 'string',
        format: 'uri',
        description: 'Optional valid HTTPS URL'
      }
    },
    example: {
      displayName: 'Updated Demo Traveler',
      homeCity: 'Richland'
    }
  },

  SignedInUser: {
    type: 'object', required: ['_id', 'displayName', 'email'],
    properties: {
      _id: id, displayName: { type: 'string' }, email: { type: 'string', format: 'email' },
      avatarUrl: { type: 'string', format: 'uri' }, homeCity: { type: 'string' },
      createdAt: { type: 'string', format: 'date-time' }
    }
  },
  TripInput: {
    type: 'object',
    required: tripCreateRequired,
    additionalProperties: false,
    properties: tripFields,
    example: {
      name: 'Coastal Weekend',
      destination: 'Santa Barbara',
      description: 'Three-day beach trip',
      startDate: '2026-07-10T00:00:00.000Z',
      endDate: '2026-07-12T00:00:00.000Z',
      memberIds: ['67a123456789abcdef000002']
    }
  },
  TripUpdateInput: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...tripFields,
      status: { type: 'string', enum: ['completed'], description: 'Only a locked trip can be marked completed. Use PUT /trips/{id}/lock to lock.' }
    },
    example: {
      name: 'Coastal Weekend Extended',
      status: 'completed'
    }
  },
  TripMemberInput: {
    type: 'object', additionalProperties: false,
    properties: {
      email: { type: 'string', format: 'email', description: 'Email of a signed-in Google user' },
      userId: id
    },
    example: { email: 'friend@example.com' }
  },
  ItineraryItem: {
    type: 'object', required: ['day', 'activityId', 'title'],
    properties: {
      day: { type: 'integer', minimum: 1, description: 'Trip day number, or null when the activity has no date' },
      activityId: id, title: { type: 'string' }
    }
  },
  TripLockResult: {
    type: 'object', required: ['message', 'itinerary'],
    properties: { message: { type: 'string' }, itinerary: { type: 'array', items: { $ref: '#/definitions/ItineraryItem' } } },
    example: { message: 'Trip locked', itinerary: [{ day: 1, activityId: '67a123456789abcdef000003', title: 'Visit the night market' }] }
  },
  Trip: {
    type: 'object',
    required: ['_id', 'organizerId', 'memberIds', 'status', ...tripCreateRequired],
    properties: {
      ...tripFields,
      _id: id,
      organizerId: id,
      memberIds: { type: 'array', items: id, uniqueItems: true },
      status: { type: 'string', enum: tripStatuses },
      itinerary: { type: 'array', items: { $ref: '#/definitions/ItineraryItem' } },
      createdAt: { type: 'string', format: 'date-time' }
    }
  },
  ActivityInput: {
    type: 'object', required: ['title'], additionalProperties: false, properties: activityFields,
    example: { title: 'Visit the night market', description: 'Explore the food stalls together', estimatedCost: 15 }
  },
  Activity: {
    type: 'object', required: ['_id', 'tripId', 'proposedBy', 'title', 'votes', 'status'],
    properties: {
      ...activityFields, _id: id, tripId: id, proposedBy: id,
      votes: { type: 'array', items: id, uniqueItems: true },
      status: { type: 'string', enum: ['proposed', 'selected', 'rejected'] }
    }
  },
  VoteResult: {
    type: 'object', required: ['message', 'activityId', 'voted', 'voteCount'],
    properties: {
      message: { type: 'string' }, activityId: id,
      voted: { type: 'boolean', description: 'Whether you have a vote after this request' },
      voteCount: { type: 'integer', minimum: 0 }
    },
    example: { message: 'Vote added', activityId: '67a123456789abcdef000003', voted: true, voteCount: 1 }
  },
  ExpenseInput: {
    type: 'object', required: expenseRequired, properties: expenseFields,
    example: {
      description: 'Cabin rental', amount: 450, paidBy: '67a123456789abcdef000002',
      splitType: 'equal', splits: [], category: 'lodging', date: '2026-07-01'
    }
  },
  Expense: {
    type: 'object', required: ['_id', 'tripId', ...expenseRequired, 'splits'],
    properties: { ...expenseFields, _id: id, tripId: id, date: { type: 'string', format: 'date-time' } }
  },
  Settlement: {
    type: 'object', required: ['balances', 'payments'],
    properties: {
      balances: {
        type: 'object', additionalProperties: { type: 'number' },
        description: 'Net dollars per local user ID; positive means owed money, negative means owes money'
      },
      payments: {
        type: 'array', items: {
          type: 'object', required: ['from', 'to', 'amount'],
          properties: { from: id, to: id, amount: { type: 'number', minimum: 0, exclusiveMinimum: true } }
        }
      }
    },
    example: {
      balances: { '67a123456789abcdef000002': 15, '67a123456789abcdef000003': -15 },
      payments: [{ from: '67a123456789abcdef000003', to: '67a123456789abcdef000002', amount: 15 }]
    }
  },
  Message: { type: 'object', required: ['message'], properties: { message: { type: 'string' } } },
  Error: {
    type: 'object', required: ['message'],
    properties: {
      message: { type: 'string' },
      errors: {
        type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } }
      }
    }
  },
  ExpenseError: {
    type: 'object', description: 'Validation returns errors; other failures return message.',
    properties: {
      message: { type: 'string' },
      errors: {
        type: 'array', items: {
          type: 'object', properties: {
            type: { type: 'string' }, path: { type: 'string' },
            location: { type: 'string' }, msg: { type: 'string' }
          }
        }
      }
    }
  },
  CsrfToken: {
    type: 'object', required: ['csrfToken'], properties: { csrfToken: { type: 'string', pattern: '^[a-f0-9]{64}$' } }
  },
  Welcome: {
    type: 'object', required: ['message', 'docs'],
    properties: { message: { type: 'string' }, docs: { type: 'string' } },
    example: { message: 'Group Trip Planner API', docs: '/api-docs' }
  }
};