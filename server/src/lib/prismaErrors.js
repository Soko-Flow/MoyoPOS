const { ConflictError, NotFoundError } = require("../errors");

function isPrismaKnownError(err) {
  return (
    typeof err?.code === "string" &&
    /^P\d{4}$/.test(err.code) &&
    "clientVersion" in err
  );
}

// Prisma's default unique index name: <table>_<column>_<column>_key.
function indexColumns(index, table) {
  let middle = index.replace(/_key$/, "");
  if (table && middle.startsWith(`${table}_`))
    middle = middle.slice(table.length + 1);
  return middle.split("_");
}

function uniqueFields(err) {
  const target = err.meta?.target;
  if (Array.isArray(target)) return target;
  if (typeof target === "string") return [target];
  // With the pg adapter the constraint comes either as its fields or only as
  // its index name.
  const cause = err.meta?.driverAdapterError?.cause;
  const fields = cause?.constraint?.fields;
  if (Array.isArray(fields))
    return fields.map((f) => String(f).replace(/"/g, ""));
  const index = cause?.constraint?.index;
  return typeof index === "string" ? indexColumns(index, cause?.table) : [];
}

function isUniqueViolation(err, field) {
  if (!isPrismaKnownError(err) || err.code !== "P2002") return false;
  if (!field) return true;
  return uniqueFields(err).some((f) => String(f).includes(field));
}

function prismaToAppError(err) {
  if (!isPrismaKnownError(err)) return null;
  switch (err.code) {
    case "P2002":
      return new ConflictError("Resource already exists");
    case "P2003":
      return new ConflictError("Operation conflicts with related data");
    case "P2025":
      return new NotFoundError();
    default:
      return null;
  }
}

module.exports = { isPrismaKnownError, isUniqueViolation, prismaToAppError };
