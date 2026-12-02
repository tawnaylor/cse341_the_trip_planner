// OWNER: ROSANA GARCIA
// Trips routes. Add GET, POST, PUT, and DELETE here.
// const controller = require('../controllers/trips');
// const validate = require('../validation/trips');
// const { isAuthenticated } = require('../middleware/authenticate');

// TODO (Member 2): add routes

const express = require('express');
// Pattern: router.METHOD(path, isAuthenticated, validationRules, controller.fn)
const router = express.Router();
const tripsController = require('../controllers/tripsController');

//USING SWAGGER COMMENTS FOR DOCUMENTATION

// GET
router.get('/trips', tripsController.getTrips
    /* #swagger.tags = ['Trips']
       #swagger.summary = 'List all trips'
    */
);
router.get('/trips/:id', tripsController.getTripById
    /* #swagger.tags = ['Trips']
       #swagger.summary = 'Get one trip by ID'
    */
);

// POST
router.post('/trips', tripsController.createTrip // Create a new trip
    /* #swagger.tags = ['Trips']
       #swagger.summary = 'Create a trip'
       #swagger.requestBody = { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/TripInput' } } } }
    */
);

// PUT - UPDATE
router.put('/trips/:id', tripsController.updateTrip
    /* #swagger.tags = ['Trips']
       #swagger.summary = 'Update a trip'
       #swagger.requestBody = { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/TripUpdateInput' } } } }
    */
);

// DELETE
router.delete('/trips/:id', tripsController.deleteTrip
    /* #swagger.tags = ['Trips']
       #swagger.summary = 'Delete a trip'
    */
);

module.exports = router;
