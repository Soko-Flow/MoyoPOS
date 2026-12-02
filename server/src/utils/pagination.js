const { z } = require("zod");
const { pagination, MAX_LIMIT } = require("./validators");

const paginationQuery = z.object(pagination);

function toOffset({ page, limit }) {
  return (page - 1) * limit;
}

module.exports = { paginationQuery, toOffset, MAX_LIMIT };
