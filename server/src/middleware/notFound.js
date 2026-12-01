const { NotFoundError } = require("../errors");

module.exports = (req, res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.path} not found`));
};
