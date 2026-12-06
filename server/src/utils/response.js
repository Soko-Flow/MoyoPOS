function ok(res, data, meta) {
  const body = { data };
  if (meta) body.meta = meta;
  return res.status(200).json(body);
}

function created(res, data, { location } = {}) {
  if (location) res.location(location);
  return res.status(201).json({ data });
}

function accepted(res, data = null) {
  return res.status(202).json({ data });
}

function noContent(res) {
  return res.status(204).send();
}

function paginated(res, items, { page, limit, total }) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return res.status(200).json({
    data: items,
    meta: {
      page,
      limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    },
  });
}

/** Sends a generated file (a PDF) as a download. Never cached. */
function file(res, { filename, contentType, content }) {
  res.set({
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename="${filename.replace(/[^\w.-]/g, "_")}"`,
    "Cache-Control": "private, no-store",
  });
  return res.status(200).send(content);
}

module.exports = { ok, created, accepted, noContent, paginated, file };
