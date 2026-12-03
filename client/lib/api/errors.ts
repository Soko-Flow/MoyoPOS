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

  get isNetworkError(): boolean {
    return this.code === "NETWORK_ERROR" || this.code === "TIMEOUT";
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
    if (error.code === "ERR_CANCELED") {
      return new ApiError({
        status: 0,
        code: "CANCELED",
        message: "The request was cancelled.",
      });
    }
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
      message: "Can't reach the MarketFlow server.",
    });
  }

  return new ApiError({
    status: 0,
    code: "UNKNOWN",
    message: "Something went wrong.",
  });
}
