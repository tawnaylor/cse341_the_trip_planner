const Joi = require('joi');
const { ObjectId } = require('mongodb');
const { getDb } = require('../db/connect');

const isValidId = (value) => /^[a-fA-F0-9]{24}$/.test(String(value));

const toObjectIdArray = (ids = []) =>
  [...new Set(ids.map((id) => String(id)))].map((id) => new ObjectId(id));

const createValidation = (data) => {
  const schema = Joi.object({
    name: Joi.string().min(3).max(80).required(),
    destination: Joi.string().min(2).required(),
    description: Joi.string().max(500).allow('').optional(),
    startDate: Joi.date().required(),
    endDate: Joi.date()
      .min(Joi.ref('startDate'))
      .required()
      .messages({ 'date.min': '"endDate" must be on or after "startDate"' }),
    organizerId: Joi.string().pattern(/^[a-fA-F0-9]{24}$/).required(),
    memberIds: Joi.array().items(Joi.string().pattern(/^[a-fA-F0-9]{24}$/)).optional()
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
  }).min(1);
  return schema.validate(data);
};

const getTrips = async (req, res) => {
  try {
    const trips = await getDb()
      .collection('trips')
      .find({})
      .sort({ startDate: 1 })
      .toArray();
    return res.status(200).json(trips);
  } catch (err) {
    console.error('Get trips failed:', err.message);
    return res.status(500).json({ message: 'An unexpected server error occurred' });
  }
};

const getTripById = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid trip ID' });
    }

    const trip = await getDb()
      .collection('trips')
      .findOne({ _id: new ObjectId(req.params.id) });

    if (!trip) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    return res.status(200).json(trip);
  } catch (err) {
    console.error('Get trip by ID failed:', err.message);
    return res.status(500).json({ message: 'An unexpected server error occurred' });
  }
};

const createTrip = async (req, res) => {
  try {
    const { error, value } = createValidation(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const members = toObjectIdArray([value.organizerId, ...(value.memberIds || [])]);
    const tripDoc = {
      name: value.name,
      destination: value.destination,
      ...(value.description !== undefined ? { description: value.description } : {}),
      startDate: new Date(value.startDate),
      endDate: new Date(value.endDate),
      organizerId: new ObjectId(value.organizerId),
      memberIds: members,
      status: 'planning'
    };

    const result = await getDb().collection('trips').insertOne(tripDoc);
    return res.status(201).json({ ...tripDoc, _id: result.insertedId });
  } catch (err) {
    console.error('Create trip failed:', err.message);
    return res.status(500).json({ message: 'An unexpected server error occurred' });
  }
};

const updateTrip = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid trip ID' });
    }

    const { error, value } = updateValidation(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const tripId = new ObjectId(req.params.id);
    const tripsCollection = getDb().collection('trips');
    const existingTrip = await tripsCollection.findOne({ _id: tripId });

    if (!existingTrip) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    const newStart = value.startDate ? new Date(value.startDate) : new Date(existingTrip.startDate);
    const newEnd = value.endDate ? new Date(value.endDate) : new Date(existingTrip.endDate);

    if (newEnd < newStart) {
      return res.status(400).json({ message: '"endDate" must be on or after "startDate"' });
    }

    const setFields = { ...value };
    if (value.startDate) setFields.startDate = new Date(value.startDate);
    if (value.endDate) setFields.endDate = new Date(value.endDate);

    const result = await tripsCollection.updateOne({ _id: tripId }, { $set: setFields });
    if (!result.matchedCount) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    return res.status(200).json({ message: 'Trip updated' });
  } catch (err) {
    console.error('Update trip failed:', err.message);
    return res.status(500).json({ message: 'An unexpected server error occurred' });
  }
};

const deleteTrip = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid trip ID' });
    }

    const result = await getDb()
      .collection('trips')
      .deleteOne({ _id: new ObjectId(req.params.id) });

    if (!result.deletedCount) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    return res.status(200).json({ message: 'Trip deleted successfully' });
  } catch (err) {
    console.error('Delete trip failed:', err.message);
    return res.status(500).json({ message: 'An unexpected server error occurred' });
  }
};

module.exports = {
  getTrips,
  getTripById,
  createTrip,
  updateTrip,
  deleteTrip
};