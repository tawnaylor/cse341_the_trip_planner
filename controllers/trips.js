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
    status: Joi.string().valid('completed'),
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

// Log the real cause on the server, but never send it to the client
const serverError = (res, error) => {
  console.error('Trips request failed:', error.message);
  return res.status(500).json({ message: 'An unexpected server error occurred' });
};

// Day number (1-based) of a YYYY-MM-DD activity date within the trip, or null when undated
const dayNumber = (startDate, date) => {
  if (!date) return null;
  const start = new Date(startDate);
  const startUtc = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const [y, m, d] = String(date).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - startUtc) / 86400000) + 1;
};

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
    return serverError(res, error);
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
    return serverError(res, error);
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
      status: 'planning',
      itinerary: [],
      createdAt: new Date()
    };

    const result = await getDb().collection('trips').insertOne(newTrip);
    return res.status(201).json({ ...newTrip, _id: result.insertedId });
  } catch (error) {
    return serverError(res, error);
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

    if (value.status === 'completed' && existingTrip.status !== 'locked') {
      return res.status(400).json({ message: 'Only a locked trip can be marked completed' });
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
    return serverError(res, error);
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
    return serverError(res, error);
  }
};

// POST /trips/:id/members
// Body: { "email": "..." } (a signed-in Google user) or { "userId": "..." } (for example a participant from GET /users)
const addMemberValidation = (data) =>
  Joi.object({
    email: Joi.string().trim().email().max(254),
    userId: Joi.string().pattern(/^[a-fA-F0-9]{24}$/)
  })
    .xor('email', 'userId')
    .unknown(false)
    .validate(data);

const addMember = async (req, res) => {
  try {
    const { error, value } = addMemberValidation(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const db = getDb();
    const filter = value.email
      ? { email: value.email.toLowerCase(), googleId: { $exists: true } }
      : { _id: new ObjectId(value.userId) };
    const user = await db.collection('users').findOne(filter);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const alreadyMember = (req.trip.memberIds || []).some(
      (id) => String(id) === String(user._id)
    );
    if (alreadyMember) {
      return res.status(409).json({ message: 'User is already a member of this trip' });
    }

    await db
      .collection('trips')
      .updateOne({ _id: req.trip._id }, { $addToSet: { memberIds: user._id } });

    return res.status(200).json({ message: 'Member added', userId: user._id });
  } catch (error) {
    return serverError(res, error);
  }
};

// PUT /trips/:id/lock
// Winners are activities with at least one vote. They become the itinerary and are marked selected; the rest are rejected
const lockTrip = async (req, res) => {
  try {
    const trip = req.trip;
    if (trip.status !== 'planning') {
      return res.status(400).json({ message: 'This trip is not open for planning' });
    }

    const db = getDb();
    const activities = db.collection('activities');
    const all = await activities.find({ tripId: trip._id }).toArray();
    const winners = all
      .filter((a) => Array.isArray(a.votes) && a.votes.length > 0)
      .sort((a, b) => {
        if (a.date && b.date && a.date !== b.date) return a.date < b.date ? -1 : 1;
        if (!a.date !== !b.date) return a.date ? -1 : 1;
        return b.votes.length - a.votes.length || String(a._id).localeCompare(String(b._id));
      });

    if (winners.length === 0) {
      return res.status(400).json({ message: 'At least one activity needs a vote before the trip can be locked' });
    }

    const itinerary = winners.map((a) => ({
      day: dayNumber(trip.startDate, a.date),
      activityId: a._id,
      title: a.title
    }));

    // Only one request can move the trip from planning to locked
    const claim = await db
      .collection('trips')
      .updateOne({ _id: trip._id, status: 'planning' }, { $set: { status: 'locked', itinerary } });
    if (!claim.matchedCount) {
      return res.status(400).json({ message: 'This trip is not open for planning' });
    }

    const winnerIds = winners.map((a) => a._id);
    await activities.updateMany({ tripId: trip._id, _id: { $in: winnerIds } }, { $set: { status: 'selected' } });
    await activities.updateMany({ tripId: trip._id, _id: { $nin: winnerIds } }, { $set: { status: 'rejected' } });

    return res.status(200).json({ message: 'Trip locked', itinerary });
  } catch (error) {
    return serverError(res, error);
  }
};

module.exports = {
  getTrips,
  getTripById,
  createTrip,
  updateTrip,
  deleteTrip,
  addMember,
  lockTrip
};
