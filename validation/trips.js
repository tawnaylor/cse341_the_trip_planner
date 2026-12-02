// OWNER: ROSANA GARCIA
// Trips validation rules (express-validator). Return 400 when rules fail.
// const { body, param, validationResult } = require('express-validator');

// TODO (Member 2): add validation rules

const { ObjectId } = require('mongodb');
const { getDb } = require('../db/connect');

const isValidObjectId = (value) =>
  typeof value === 'string' && /^[a-fA-F0-9]{24}$/.test(value);

const sameId = (a, b) =>
  a != null && b != null && String(a) === String(b);

const getSessionUserId = (req) => {
  // Soporta sesión estándar con req.user._id o req.session.userId si aplica
  const rawId = req.user?._id ?? req.user?.id ?? req.session?.userId;
  if (!rawId || !isValidObjectId(String(rawId))) {
    return null;
  }
  return String(rawId);
};

// 1. Verifica que haya un usuario autenticado en la sesión
const requireAuthenticatedUser = (req, res, next) => {
  if (typeof req.isAuthenticated === 'function' && !req.isAuthenticated()) {
    return res.status(401).json({ message: 'Authentication is required' });
  }

  const userId = getSessionUserId(req);
  if (!userId) {
    return res.status(401).json({ message: 'Valid authenticated user session is required' });
  }

  req.authUserId = userId;
  next();
};

// 2. Valida :id, busca el viaje en MongoDB y lo adjunta a req.trip
const loadTrip = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid trip ID format' });
    }

    const trip = await getDb()
      .collection('trips')
      .findOne({ _id: new ObjectId(id) });

    if (!trip) {
      return res.status(404).json({ message: 'Trip not found' });
    }

    req.trip = trip;
    next();
  } catch (err) {
    console.error('Error loading trip in validation:', err.message);
    return res.status(500).json({ message: 'An unexpected server error occurred' });
  }
};

// 3. Permite acceso solo a miembros o al organizador (owner) del viaje
const requireTripMember = (req, res, next) => {
  const userId = req.authUserId || getSessionUserId(req);
  if (!userId) {
    return res.status(401).json({ message: 'Authentication is required' });
  }

  const trip = req.trip;
  if (!trip) {
    return res.status(404).json({ message: 'Trip not found' });
  }

  const isOwner = sameId(trip.organizerId, userId);
  const isMember =
    Array.isArray(trip.memberIds) &&
    trip.memberIds.some((memberId) => sameId(memberId, userId));

  if (!isOwner && !isMember) {
    return res.status(403).json({ message: 'You are not a member of this trip' });
  }

  req.isTripOwner = isOwner;
  next();
};

// 4. Exige ser el owner (organizerId) del viaje para modificar o eliminar
const requireTripOwner = (req, res, next) => {
  const userId = req.authUserId || getSessionUserId(req);
  if (!userId) {
    return res.status(401).json({ message: 'Authentication is required' });
  }

  const trip = req.trip;
  if (!trip) {
    return res.status(404).json({ message: 'Trip not found' });
  }

  if (!sameId(trip.organizerId, userId)) {
    return res.status(403).json({
      message: 'Only the trip organizer can modify or delete this trip'
    });
  }

  req.isTripOwner = true;
  next();
};

// 5. Evita que el cliente envíe organizerId o _id en el body para forzar propiedad
const preventIdentityOverride = (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    if ('organizerId' in req.body || '_id' in req.body) {
      return res.status(400).json({
        message: 'organizerId and _id cannot be provided or modified directly in the request body'
      });
    }
  }
  next();
};

module.exports = {
  requireAuthenticatedUser,
  loadTrip,
  requireTripMember,
  requireTripOwner,
  preventIdentityOverride
};