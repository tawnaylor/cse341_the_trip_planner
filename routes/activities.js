const router = require('express').Router();
const controller = require('../controllers/activities');
const validate = require('../validation/activities');
const { isAuthenticated } = require('../middleware/authenticate');

function requireSession(req, res, next) {
  if (typeof req.isAuthenticated !== 'function' || !req.isAuthenticated() ||
      !/^[a-fA-F0-9]{24}$/.test(String(req.user?._id))) {
    return res.status(401).json({ message: 'Sign in is required' });
  }
  next();
}

router.get('/trips/:tripId/activities', isAuthenticated, requireSession,
  validate.tripIdRules, validate.handleValidation, (req, res) => {
    return controller.getAll(req, res);
  });

router.get('/trips/:tripId/activities/:activityId', isAuthenticated, requireSession,
  validate.tripIdRules, validate.activityIdRules, validate.handleValidation, (req, res) => {
    return controller.getOne(req, res);
  });

router.post('/trips/:tripId/activities', isAuthenticated, requireSession,
  validate.tripIdRules, validate.activityBodyRules, validate.handleValidation, (req, res) => {
    return controller.create(req, res);
  });

router.put('/trips/:tripId/activities/:activityId', isAuthenticated, requireSession,
  validate.tripIdRules, validate.activityIdRules, validate.activityBodyRules,
  validate.handleValidation, (req, res) => {
    return controller.update(req, res);
  });

router.delete('/trips/:tripId/activities/:activityId', isAuthenticated, requireSession,
  validate.tripIdRules, validate.activityIdRules, validate.handleValidation, (req, res) => {
    return controller.remove(req, res);
  });

router.put('/trips/:tripId/activities/:activityId/vote', isAuthenticated, requireSession,
  validate.tripIdRules, validate.activityIdRules, validate.voteBodyRules,
  validate.handleValidation, (req, res) => {
    return controller.vote(req, res);
  });

module.exports = router;
