const { ConflictError, NotFoundError } = require("../errors");

function isPrismaKnownError(err) {
  return (
    typeof err?.code === "string" &&
    /^P\d{4}$/.test(err.code) &&
    "clientVersion" in err
  );
}

function uniqueFields(err) {
  const target = err.meta?.target;
  if (Array.isArray(target)) return target;
  if (typeof target === "string") return [target];
  const fields = err.meta?.driverAdapterError?.cause?.constraint?.fields;
  return Array.isArray(fields) ? fields : [];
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
