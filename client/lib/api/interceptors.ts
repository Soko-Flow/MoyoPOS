import axios from "axios";
import type {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from "axios";
import { HEADERS, MAX_RETRIES, RETRY_BASE_DELAY_MS } from "./constants";
import { ApiError, toApiError } from "./errors";
import { getAccessToken } from "./session";

const RETRY_STATUSES = new Set([502, 503, 504]);
const SAFE_METHODS = new Set(["get", "head"]);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function bearerOf(config: InternalAxiosRequestConfig): string | undefined {
  const value = config.headers.get(HEADERS.authorization);
  return typeof value === "string" ? value.replace(/^Bearer /, "") : undefined;
}

function isRetryable(
  error: AxiosError,
  config: InternalAxiosRequestConfig,
): boolean {
  if (!SAFE_METHODS.has((config.method ?? "get").toLowerCase())) return false;
  if (error.code === "ERR_CANCELED") return false;
  const status = error.response?.status;
  return status === undefined || RETRY_STATUSES.has(status);
}

export function installInterceptors(instance: AxiosInstance): void {
  instance.interceptors.request.use(async (config) => {
    config.headers.set(HEADERS.requestId, crypto.randomUUID());
    if (!config.skipAuth) {
      const token = await getAccessToken();
      if (!token) {
        throw new ApiError({
          status: 401,
          code: "SIGNED_OUT",
          message: "Please sign in again.",
        });
      }
      config.headers.set(HEADERS.authorization, `Bearer ${token.token}`);
      config._authSession = token.session;
    }
    return config;
  });

  instance.interceptors.response.use(undefined, async (error: unknown) => {
    if (axios.isAxiosError(error) && error.config) {
      const config = error.config;
      const status = error.response?.status;

      if (status === 401 && !config.skipAuth && !config._authRetried) {
        config._authRetried = true;
        const token = await getAccessToken({ rejected: bearerOf(config) });
        if (token && token.session === config._authSession)
          return instance(config);
      }

      const attempt = config._retryCount ?? 0;
      if (attempt < MAX_RETRIES && isRetryable(error, config)) {
        config._retryCount = attempt + 1;
        await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt);
        return instance(config);
      }
    }
    throw toApiError(error);
  });
}
