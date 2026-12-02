const Joi = require('joi');
const { ObjectId } = require('mongodb');
const { getDb } = require('../db/connect');

const isValidObjectId = (value) => /^[a-fA-F0-9]{24}$/.test(String(value));

const toObjectIdArray = (ids = []) =>
  [...new Set(ids.map((id) => String(id)))].map((id) => new ObjectId(id));

// Joi validation for creating a trip (organizerId comes from authenticated session)
const createValidation = (data) => {
  const schema = Joi.object({
    name: Joi.string().trim().min(3).max(80).required(),
    destination: Joi.string().trim().min(2).required(),
    description: Joi.string().max(500).allow('').optional(),
    startDate: Joi.date().required(),
    endDate: Joi.date()
      .min(Joi.ref('startDate'))
      .required()
      .messages({ 'date.min': '"endDate" must be on or after "startDate"' }),
    memberIds: Joi.array()
      .items(Joi.string().custom((val, helpers) => {
        if (!isValidObjectId(val)) return helpers.error('any.invalid');
        return val;
      }, 'ObjectId check'))
      .unique()
      .optional()
  }).unknown(false);

  return schema.validate(data);
};

// Joi validation for updating a trip
const updateValidation = (data) => {
  const schema = Joi.object({
    name: Joi.string().trim().min(3).max(80),
    destination: Joi.string().trim().min(2),
    description: Joi.string().max(500).allow(''),
    startDate: Joi.date(),
    endDate: Joi.date(),
    status: Joi.string().valid('planning', 'locked', 'completed'),
    memberIds: Joi.array()
      .items(Joi.string().custom((val, helpers) => {
        if (!isValidObjectId(val)) return helpers.error('any.invalid');
        return val;
      }, 'ObjectId check'))
      .unique()
  })
    .min(1)
    .unknown(false);

  return schema.validate(data);
};

const errorStatus = (error) => (error.name === 'ValidationError' ? 400 : 500);

// GET /trips
// USES IMPORTED VALIDATION: requireAuthenticatedUser (SETS req.authUserId FROM SESSION AND RETURNS 401 IF NO SESSION)
const getTrips = async (req, res) => {
  try {
    const userObjectId = new ObjectId(req.authUserId);

    // Return only trips where the authenticated user is the organizer or a listed member
    const trips = await getDb()
      .collection('trips')
      .find({
        $or: [
          { organizerId: userObjectId },
          { organizerId: req.authUserId },
          { memberIds: userObjectId },
          { memberIds: req.authUserId }
        ]
      })
      .sort({ startDate: 1 })
      .toArray();

    return res.status(200).json(trips);
  } catch (error) {
    return res.status(errorStatus(error)).json({ message: error.message });
  }
};

// GET /trips/:id
// USES IMPORTED VALIDATIONS: loadTrip (VALIDATES :id AND ATTACHES req.trip) AND requireTripMember (CHECKS SESSION USER IS ORGANIZER OR MEMBER)
const getTripById = async (req, res) => {
  try {
    // USING req.trip ALREADY LOADED BY IMPORTED loadTrip VALIDATION
    if (!req.trip) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    return res.status(200).json(req.trip);
  } catch (error) {
    return res.status(errorStatus(error)).json({ message: error.message });
  }
};

// POST /trips
// USES IMPORTED VALIDATIONS: requireAuthenticatedUser (SETS req.authUserId FROM SESSION) AND preventIdentityOverride (BLOCKS organizerId/_id IN BODY)
const createTrip = async (req, res) => {
  try {
    const { error, value } = createValidation(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    // USING req.authUserId SET BY IMPORTED requireAuthenticatedUser VALIDATION
    const organizerId = new ObjectId(req.authUserId);
    const memberIds = toObjectIdArray([req.authUserId, ...(value.memberIds || [])]);

    const newTrip = {
      name: value.name,
      destination: value.destination,
      ...(value.description !== undefined ? { description: value.description } : {}),
      startDate: new Date(value.startDate),
      endDate: new Date(value.endDate),
      organizerId,
      memberIds,
      status: 'planning'
    };

    const result = await getDb().collection('trips').insertOne(newTrip);
    return res.status(201).json({ ...newTrip, _id: result.insertedId });
  } catch (error) {
    return res.status(errorStatus(error)).json({ message: error.message });
  }
};

// PUT /trips/:id
// USES IMPORTED VALIDATIONS: requireAuthenticatedUser, loadTrip (req.trip), requireTripOwner (CHECKS req.authUserId IS organizerId), AND preventIdentityOverride
const updateTrip = async (req, res) => {
  try {
    const { error, value } = updateValidation(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    // USING req.trip ALREADY LOADED AND AUTHORIZED BY IMPORTED loadTrip AND requireTripOwner VALIDATIONS
    const existingTrip = req.trip;
    if (!existingTrip) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    const newStart = value.startDate ? new Date(value.startDate) : new Date(existingTrip.startDate);
    const newEnd = value.endDate ? new Date(value.endDate) : new Date(existingTrip.endDate);

    if (newEnd < newStart) {
      return res.status(400).json({ message: '"endDate" must be on or after "startDate"' });
    }

    const updates = { ...value };
    if (value.startDate) updates.startDate = new Date(value.startDate);
    if (value.endDate) updates.endDate = new Date(value.endDate);
    if (value.memberIds) {
      // Keep organizer included in memberIds if memberIds is updated
      updates.memberIds = toObjectIdArray([
        String(existingTrip.organizerId),
        ...value.memberIds
      ]);
    }

    const result = await getDb()
      .collection('trips')
      .updateOne({ _id: existingTrip._id }, { $set: updates });

    if (!result.matchedCount) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    return res.status(200).json({ message: 'Trip updated successfully' });
  } catch (error) {
    return res.status(errorStatus(error)).json({ message: error.message });
  }
};

// DELETE /trips/:id
// USES IMPORTED VALIDATIONS: requireAuthenticatedUser, loadTrip (req.trip), AND requireTripOwner (BLOCKS NON-OWNER MEMBERS FROM DELETING)
const deleteTrip = async (req, res) => {
  try {
    // USING req.trip._id ALREADY LOADED AND AUTHORIZED BY IMPORTED loadTrip AND requireTripOwner VALIDATIONS
    if (!req.trip) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    const result = await getDb()
      .collection('trips')
      .deleteOne({ _id: req.trip._id });

    if (!result.deletedCount) {
      return res.status(404).json({ message: 'The trip selected is not in the record' });
    }

    return res.status(200).json({ message: 'Trip deleted successfully' });
  } catch (error) {
    return res.status(errorStatus(error)).json({ message: error.message });
  }
};

module.exports = {
  getTrips,
  getTripById,
  createTrip,
  updateTrip,
  deleteTrip
};