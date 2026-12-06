import axios from "axios";
import type { ApiErrorBody } from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(body: ApiErrorBody) {
    super(body.message);
    this.name = "ApiError";
    this.status = body.status;
    this.code = body.code;
    this.requestId = body.requestId;
    this.details = body.details;
  }

  get fieldErrors(): Record<string, string> {
    if (this.code !== "VALIDATION_ERROR" || !Array.isArray(this.details))
      return {};
    const result: Record<string, string> = {};
    for (const item of this.details as { path?: string; message?: string }[]) {
      if (!item?.path || !item.message) continue;
      const key = item.path.replace(/^(body|query|params)\./, "");
      result[key] ??= item.message;
    }
    return result;
  }
}

export function isApiError(error: unknown, code?: string): error is ApiError {
  return (
    error instanceof ApiError && (code === undefined || error.code === code)
  );
}

/** The admin closed a re-auth or approval prompt: nothing to report. */
export const cancelled = () =>
  new ApiError({ status: 0, code: "CANCELLED", message: "Cancelled." });

export const isCancelled = (error: unknown) => isApiError(error, "CANCELLED");

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    const body = (
      error.response?.data as { error?: Partial<ApiErrorBody> } | undefined
    )?.error;
    const requestId =
      body?.requestId ??
      (error.response?.headers?.["x-request-id"] as string | undefined);

    if (body?.code) {
      return new ApiError({
        status,
        code: body.code,
        message: body.message ?? "Request failed.",
        requestId,
        details: body.details,
      });
    }
    if (error.code === "ERR_CANCELED") return cancelled();
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
      return new ApiError({
        status: 0,
        code: "TIMEOUT",
        message: "The server took too long to answer.",
      });
    }
    if (status) {
      return new ApiError({
        status,
        code: "HTTP_ERROR",
        message: `Request failed (${status}).`,
        requestId,
      });
    }
    return new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message: "Can't reach the Moyo server.",
    });
  }

  if (error instanceof DOMException) {
    // navigator.credentials: the user closed the passkey prompt.
    if (error.name === "NotAllowedError" || error.name === "AbortError")
      return cancelled();
    return new ApiError({
      status: 0,
      code: "PASSKEY_FAILED",
      message: error.message,
    });
  }

  return new ApiError({
    status: 0,
    code: "UNKNOWN",
    message: "Something went wrong.",
  });
}
