const { randomUUID } = require("node:crypto");
const requestContext = require("../lib/requestContext");

const SAFE_ID = /^[\w-]{1,64}$/;

module.exports = (req, res, next) => {
  const incoming = req.headers["x-request-id"];
  const id =
    typeof incoming === "string" && SAFE_ID.test(incoming)
      ? incoming
      : randomUUID();

  req.id = id;
  res.setHeader("X-Request-Id", id);
  requestContext.run({ requestId: id }, next);
};
