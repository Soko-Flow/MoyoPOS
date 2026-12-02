module.exports = (schema) => (req, res, next) => {
  const result = schema.safeParse({
    body: req.body,
    query: req.query,
    params: req.params,
    headers: req.headers,
  });
  if (!result.success) return next(result.error);
  req.valid = result.data;
  next();
};
