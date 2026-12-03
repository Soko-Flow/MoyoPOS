const { ZodError } = require("zod");
const Sentry = require("@sentry/node");
const env = require("../config/env");
const { prismaToAppError } = require("../lib/prismaErrors");
const {
  AppError,
  ValidationError,
  BadRequestError,
  ConflictError,
} = require("../errors");

function normalizeError(err) {
  if (err instanceof AppError) return err;

  if (err instanceof ZodError) {
    return new ValidationError(
      "Invalid request data",
      err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  }

  const prismaError = prismaToAppError(err);
  if (prismaError) return prismaError;

  if (err.type === "entity.parse.failed")
    return new BadRequestError("Invalid JSON body");
  if (err.type === "entity.too.large") {
    return new AppError("Request body too large", {
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
  }

  if (err.code === "23505") return new ConflictError("Resource already exists");
  if (err.code === "23503")
    return new ConflictError("Operation conflicts with related data");

  const status = err.status || err.statusCode;
  if (status >= 400 && status < 500) {
    return new AppError(err.message, {
      statusCode: status,
      code: "REQUEST_ERROR",
    });
  }

  return err;
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const normalized = normalizeError(err);
  const known = normalized instanceof AppError;
  const statusCode = known ? normalized.statusCode : 500;
  const code = known ? normalized.code : "INTERNAL_ERROR";
  const isServerError = statusCode >= 500;

  if (isServerError) {
    req.log.error({ err, code }, "Server error");

    Sentry.withScope((scope) => {
      scope.setTag("request_id", req.id);
      scope.setTag("error_code", code);
      scope.setContext("request", {
        method: req.method,
        route: req.route?.path ?? req.path,
      });
      if (req.user?.id) scope.setUser({ id: req.user.id });
      if (req.user?.companyId) scope.setTag("company_id", req.user.companyId);
      Sentry.captureException(err);
    });
  } else {
    req.log.warn({ code, statusCode }, normalized.message);
  }

  res.status(statusCode).json({
    error: {
      code,
      message: isServerError ? "Internal server error" : normalized.message,
      requestId: req.id,
      ...(known && normalized.details ? { details: normalized.details } : {}),
      ...(env.NODE_ENV === "development" && isServerError
        ? { stack: err.stack }
        : {}),
    },
  });
}

module.exports = errorHandler;
