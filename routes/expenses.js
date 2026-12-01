const router = require('express').Router();
const controller = require('../controllers/expenses');
const { idParam, expenseBody, handleValidation } = require('../validation/expenses');
const { isAuthenticated } = require('../middleware/authenticate');

const { requireSession } = controller;

router.get('/trips/:tripId/expenses', isAuthenticated, requireSession,
  idParam('tripId'), handleValidation, (req, res) => {
    return controller.listByTrip(req, res);
  });

router.get('/trips/:tripId/settlement', isAuthenticated, requireSession,
  idParam('tripId'), handleValidation, (req, res) => {
    return controller.settlement(req, res);
  });

router.post('/trips/:tripId/expenses', isAuthenticated, requireSession,
  idParam('tripId'), expenseBody, handleValidation, (req, res) => {
    return controller.create(req, res);
  });

router.get('/expenses/:id', isAuthenticated, requireSession,
  idParam('id'), handleValidation, (req, res) => {
    return controller.getOne(req, res);
  });

router.put('/expenses/:id', isAuthenticated, requireSession,
  idParam('id'), expenseBody, handleValidation, (req, res) => {
    return controller.update(req, res);
  });

router.delete('/expenses/:id', isAuthenticated, requireSession,
  idParam('id'), handleValidation, (req, res) => {
    return controller.remove(req, res);
  });

module.exports = router;
