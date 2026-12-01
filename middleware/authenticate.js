const { validId } = require('../services/authUsers.js');
const isAuthenticated = (req, res, next) => {
  if (typeof req.isAuthenticated !== 'function' || !req.isAuthenticated() || !validId(req.user?._id)) {
    return res.status(401).json({ message: 'Sign in is required' });
  }
  next();
};

module.exports = { isAuthenticated };
