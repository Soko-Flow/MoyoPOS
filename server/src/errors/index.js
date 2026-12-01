class AppError extends Error {
  constructor(
    message,
    { statusCode = 500, code = "INTERNAL_ERROR", details, cause } = {},
  ) {
    super(message, { cause });
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

class BadRequestError extends AppError {
  constructor(message = "Bad request", details) {
    super(message, { statusCode: 400, code: "BAD_REQUEST", details });
  }
}
class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(message, { statusCode: 401, code: "UNAUTHORIZED" });
  }
}
class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to do this") {
    super(message, { statusCode: 403, code: "FORBIDDEN" });
  }
}
class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(message, { statusCode: 404, code: "NOT_FOUND" });
  }
}
class ConflictError extends AppError {
  constructor(message = "Conflict", details) {
    super(message, { statusCode: 409, code: "CONFLICT", details });
  }
}
class ValidationError extends AppError {
  constructor(message = "Invalid request data", details) {
    super(message, { statusCode: 422, code: "VALIDATION_ERROR", details });
  }
}

class ExternalServiceError extends AppError {
  constructor(message = "External service failed", { cause } = {}) {
    super(message, { statusCode: 502, code: "EXTERNAL_SERVICE_ERROR", cause });
  }
}

class TooManyRequestsError extends AppError {
  constructor(message = "Too many requests, please try again later") {
    super(message, { statusCode: 429, code: "TOO_MANY_REQUESTS" });
  }
}

module.exports = {
  AppError,
  BadRequestError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  ValidationError,
  ExternalServiceError,
  TooManyRequestsError,
};
