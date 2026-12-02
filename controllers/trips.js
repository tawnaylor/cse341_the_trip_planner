// OWNER: Member 2
// Trips controller. One exported function per route.
// Wrap each function in try/catch and return 400, 404, or 500 as needed.
// const { ObjectId } = require('mongodb');
// const { getDb } = require('../db/connect');

// TODO (Member 2): add controller functions
/**
 * @file tripsController.js
 * @description CRUD controller for the Trips collection (Group Trip Planner API).
 *
 * Handlers:
 *  GET    /trips      -> getTrips
 *  GET    /trips/:id  -> getTripById
 *  POST   /trips      -> createTrip
 *  PUT    /trips/:id  -> updateTrip
 *  DELETE /trips/:id  -> deleteTrip
 *
 * Every handler validates input with Joi (400), uses try/catch,
 * returns 404 when the trip does not exist and 500 on server errors.
 */
const Joi = require('joi');
const Trip = require('../models/trip');

// Joi validations
const idValidation = (id) => {
    return Joi.string().hex().length(24).required().validate(id);
};

const createValidation = (data) => {
    const schema = Joi.object({
        name: Joi.string().min(3).max(80).required(),
        destination: Joi.string().min(2).required(),
        description: Joi.string().max(500).allow('').optional(),
        startDate: Joi.date().required(),
        endDate: Joi.date().min(Joi.ref('startDate')).required()
            .messages({ 'date.min': '"endDate" must be on or after "startDate"' }),
        organizerId: Joi.string().hex().length(24).required(),
        memberIds: Joi.array().items(Joi.string().hex().length(24)).optional()
    });
    return schema.validate(data);
};

const updateValidation = (data) => {
    const schema = Joi.object({
        name: Joi.string().min(3).max(80),
        destination: Joi.string().min(2),
        description: Joi.string().max(500).allow(''),
        startDate: Joi.date(),
        endDate: Joi.date(),
        status: Joi.string().valid('planning', 'locked', 'completed')
    }).min(1); // At least one field must be provided
    return schema.validate(data);
};

// Mongoose validation errors are client errors (400); anything else is a server error (500)
const errorStatus = (error) => (error.name === 'ValidationError' ? 400 : 500);

/**
 * GET /trips
 * Lists all trips, sorted by start date.
 * @returns {200} Array of trips | {500} Server error
 */
exports.getTrips = async (req, res) => {
    try {
        const trips = await Trip.find().sort({ startDate: 1 });
        return res.status(200).json(trips);
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
};

/**
 * GET /trips/:id
 * Gets one trip by ID.
 * @returns {200} The trip | {400} Invalid ID | {404} Not found | {500} Server error
 */
exports.getTripById = async (req, res) => {
    try {
        const { error } = idValidation(req.params.id);
        if (error) {
            return res.status(400).json({ error: 'Invalid ID format' });
        }
        const trip = await Trip.findById(req.params.id);
        if (!trip) {
            return res.status(404).json({ error: "The trip doesn't exist" });
        }
        return res.status(200).json(trip);
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
};

/**
 * POST /trips
 * Creates a trip. The organizer is always included in memberIds and the
 * status starts as 'planning' (model default).
 *
 * @body {string}   name          Required, 3 to 80 chars
 * @body {string}   destination   Required
 * @body {string}   [description] Max 500 chars
 * @body {Date}     startDate     Required
 * @body {Date}     endDate       Required, on or after startDate
 * @body {string}   organizerId   Required, user ObjectId
 * @body {string[]} [memberIds]   Optional, user ObjectIds
 *
 * @returns {201} { id } | {400} Validation error | {500} Server error
 */
exports.createTrip = async (req, res) => {
    try {
        const { error, value } = createValidation(req.body);
        if (error) {
            return res.status(400).json({ error: error.details[0].message });
        }
        // The organizer is always a member (no duplicates)
        value.memberIds = [...new Set([value.organizerId, ...(value.memberIds || [])])];

        const savedTrip = await new Trip(value).save();
        return res.status(201).json({ id: savedTrip._id });
    } catch (error) {
        return res.status(errorStatus(error)).json({ error: error.message });
    }
};

/**
 * PUT /trips/:id
 * Updates a trip. At least one field is required. If only one of
 * startDate / endDate is sent, it is compared with the stored one.
 *
 * @body {string} [name] @body {string} [destination] @body {string} [description]
 * @body {Date}   [startDate] @body {Date} [endDate]
 * @body {string} [status] planning | locked | completed
 *
 * @returns {204} Updated | {400} Invalid ID/body/dates | {404} Not found | {500} Server error
 */
exports.updateTrip = async (req, res) => {
    try {
        const idCheck = idValidation(req.params.id);
        if (idCheck.error) {
            return res.status(400).json({ error: 'Invalid ID format' });
        }
        const { error, value } = updateValidation(req.body);
        if (error) {
            return res.status(400).json({ error: error.details[0].message });
        }
        const trip = await Trip.findById(req.params.id);
        if (!trip) {
            return res.status(404).json({ error: 'Trip not found' });
        }

        const newStart = value.startDate || trip.startDate;
        const newEnd = value.endDate || trip.endDate;
        if (newEnd < newStart) {
            return res.status(400).json({ error: '"endDate" must be on or after "startDate"' });
        }

        trip.set(value);
        await trip.save();
        return res.status(204).send();
    } catch (error) {
        return res.status(errorStatus(error)).json({ error: error.message });
    }
};

/**
 * DELETE /trips/:id
 * @returns {200} { message } | {400} Invalid ID | {404} Not found | {500} Server error
 */
exports.deleteTrip = async (req, res) => {
    try {
        const { error } = idValidation(req.params.id);
        if (error) {
            return res.status(400).json({ error: 'Invalid ID format' });
        }
        const result = await Trip.findByIdAndDelete(req.params.id);
        if (!result) {
            return res.status(404).json({ error: 'The trip selected is not in the record' });
        }
        return res.status(200).json({ message: 'Trip deleted successfully' });
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
};
module.exports = {};
