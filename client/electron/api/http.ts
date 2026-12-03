import axios from "axios";
import type { AxiosRequestConfig } from "axios";
import { API_URL } from "../config";

export type ApiErrorBody = {
  status: number;
  code: string;
  message: string;
  requestId?: string;
  details?: unknown;
};

export class HttpError extends Error {
  constructor(readonly body: ApiErrorBody) {
    super(body.message);
    this.name = "HttpError";
  }
}

export const http = axios.create({
  baseURL: `${API_URL}/api/v1`,
  timeout: 15_000,
  headers: { Accept: "application/json" },
});

export function toErrorBody(error: unknown): ApiErrorBody {
  if (error instanceof HttpError) return error.body;
  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    const body = (
      error.response?.data as { error?: Partial<ApiErrorBody> } | undefined
    )?.error;
    if (body?.code) {
      return {
        status,
        code: body.code,
        message: body.message ?? "Request failed",
        requestId: body.requestId,
        details: body.details,
      };
    }
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
      return {
        status: 0,
        code: "TIMEOUT",
        message: "The server took too long to answer.",
      };
    }
    if (status)
      return {
        status,
        code: "HTTP_ERROR",
        message: `Request failed (${status}).`,
      };
    return {
      status: 0,
      code: "NETWORK_ERROR",
      message: "Can't reach the MarketFlow server.",
    };
  }
  return { status: 0, code: "UNKNOWN", message: "Something went wrong." };
}

export async function post<T>(
  url: string,
  body?: unknown,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await http.post<{ data: T }>(url, body, config);
  return response.data?.data as T;
}
