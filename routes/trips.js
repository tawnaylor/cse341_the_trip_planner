// OWNER: ROSANA GARCIA
// Trips routes. Add GET, POST, PUT, and DELETE here.

const express = require('express');
// Pattern: router.METHOD(path, isAuthenticated, validationRules, controller.fn)
const router = express.Router();
const tripsController = require('../controllers/trips');
const {
  requireAuthenticatedUser,
  loadTrip,
  requireTripMember,
  requireTripOwner,
  preventIdentityOverride
} = require('../validation/trips');

// USING SWAGGER COMMENTS FOR DOCUMENTATION

// GET - LIST ONLY TRIPS BELONGING TO THE AUTHENTICATED USER (OWNER OR MEMBER)
router.get(
  '/trips',
  requireAuthenticatedUser,
  tripsController.getTrips
  /* #swagger.tags = ['Trips']
     #swagger.summary = 'List all trips for the authenticated user'
     #swagger.responses[200] = { description: 'List of trips where the user is organizer or member' }
     #swagger.responses[401] = { description: 'Authentication required' }
     #swagger.responses[500] = { description: 'Unexpected server error' }
  */
);

// GET - GET ONE TRIP BY ID (ONLY IF AUTHENTICATED USER IS OWNER OR MEMBER)
router.get(
  '/trips/:id',
  requireAuthenticatedUser,
  loadTrip,
  requireTripMember,
  tripsController.getTripById
  /* #swagger.tags = ['Trips']
     #swagger.summary = 'Get one trip by ID'
     #swagger.parameters['id'] = { in: 'path', required: true, type: 'string', description: 'Trip ObjectId' }
     #swagger.responses[200] = { description: 'Trip details' }
     #swagger.responses[400] = { description: 'Invalid trip ID format' }
     #swagger.responses[401] = { description: 'Authentication required' }
     #swagger.responses[403] = { description: 'Access denied: user is not a member of this trip' }
     #swagger.responses[404] = { description: 'Trip not found' }
     #swagger.responses[500] = { description: 'Unexpected server error' }
  */
);

// POST - CREATE A NEW TRIP (OWNER IS ASSIGNED FROM AUTHENTICATED SESSION)
router.post(
  '/trips',
  requireAuthenticatedUser,
  preventIdentityOverride,
  tripsController.createTrip
  /* #swagger.tags = ['Trips']
     #swagger.summary = 'Create a trip'
     #swagger.requestBody = {
       required: true,
       content: {
         'application/json': {
           schema: { $ref: '#/components/schemas/TripInput' }
         }
       }
     }
     #swagger.responses[201] = { description: 'Trip created successfully' }
     #swagger.responses[400] = { description: 'Validation error or forbidden identity fields in body' }
     #swagger.responses[401] = { description: 'Authentication required' }
     #swagger.responses[500] = { description: 'Unexpected server error' }
  */
);

// PUT - UPDATE A TRIP (ONLY THE TRIP OWNER CAN MODIFY)
router.put(
  '/trips/:id',
  requireAuthenticatedUser,
  loadTrip,
  requireTripOwner,
  preventIdentityOverride,
  tripsController.updateTrip
  /* #swagger.tags = ['Trips']
     #swagger.summary = 'Update a trip'
     #swagger.parameters['id'] = { in: 'path', required: true, type: 'string', description: 'Trip ObjectId' }
     #swagger.requestBody = {
       required: true,
       content: {
         'application/json': {
           schema: { $ref: '#/components/schemas/TripUpdateInput' }
         }
       }
     }
     #swagger.responses[200] = { description: 'Trip updated successfully' }
     #swagger.responses[400] = { description: 'Invalid trip ID, validation error, or forbidden identity fields' }
     #swagger.responses[401] = { description: 'Authentication required' }
     #swagger.responses[403] = { description: 'Access denied: only the trip organizer can modify this trip' }
     #swagger.responses[404] = { description: 'Trip not found' }
     #swagger.responses[500] = { description: 'Unexpected server error' }
  */
);

// DELETE - DELETE A TRIP (ONLY THE TRIP OWNER CAN DELETE)
router.delete(
  '/trips/:id',
  requireAuthenticatedUser,
  loadTrip,
  requireTripOwner,
  tripsController.deleteTrip
  /* #swagger.tags = ['Trips']
     #swagger.summary = 'Delete a trip'
     #swagger.parameters['id'] = { in: 'path', required: true, type: 'string', description: 'Trip ObjectId' }
     #swagger.responses[200] = { description: 'Trip deleted successfully' }
     #swagger.responses[400] = { description: 'Invalid trip ID format' }
     #swagger.responses[401] = { description: 'Authentication required' }
     #swagger.responses[403] = { description: 'Access denied: only the trip organizer can delete this trip' }
     #swagger.responses[404] = { description: 'Trip not found' }
     #swagger.responses[500] = { description: 'Unexpected server error' }
  */
);

// POST - ADD A MEMBER BY EMAIL OR USER ID (ONLY THE TRIP OWNER)
router.post(
  '/trips/:id/members',
  requireAuthenticatedUser,
  loadTrip,
  requireTripOwner,
  tripsController.addMember
);

// PUT - LOCK VOTED ACTIVITIES INTO THE ITINERARY (ONLY THE TRIP OWNER)
router.put(
  '/trips/:id/lock',
  requireAuthenticatedUser,
  loadTrip,
  requireTripOwner,
  tripsController.lockTrip
);

module.exports = router;