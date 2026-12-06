"use client";

import axios from "axios";
import type {
  AxiosError,
  AxiosRequestConfig,
  InternalAxiosRequestConfig,
} from "axios";
import {
  API_BASE_URL,
  BASE_HEADERS,
  HEADERS,
  MAX_RETRIES,
  REQUEST_TIMEOUT_MS,
  RETRY_BASE_DELAY_MS,
} from "./config";
import { ApiError, toApiError } from "./errors";
import { getAccessToken, markActive, sessionGone } from "./session";
import type { ApiEnvelope, Paged } from "./types";

declare module "axios" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface AxiosRequestConfig<D> {
    skipAuth?: boolean;
    _authRetried?: boolean;
    _authSession?: number;
    _retryCount?: number;
  }
}

const RETRY_STATUSES = new Set([502, 503, 504]);
const SAFE_METHODS = new Set(["get", "head"]);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: BASE_HEADERS,
});

function bearerOf(config: InternalAxiosRequestConfig): string | undefined {
  const value = config.headers.get(HEADERS.authorization);
  return typeof value === "string" ? value.replace(/^Bearer /, "") : undefined;
}

function isRetryable(error: AxiosError, config: InternalAxiosRequestConfig) {
  if (!SAFE_METHODS.has((config.method ?? "get").toLowerCase())) return false;
  if (error.code === "ERR_CANCELED") return false;
  const status = error.response?.status;
  return status === undefined || RETRY_STATUSES.has(status);
}

api.interceptors.request.use(async (config) => {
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
    markActive();
  }
  return config;
});

api.interceptors.response.use(undefined, async (error: unknown) => {
  if (axios.isAxiosError(error) && error.config) {
    const config = error.config;
    const status = error.response?.status;

    if (status === 401 && !config.skipAuth) {
      if (!config._authRetried) {
        config._authRetried = true;
        const token = await getAccessToken({ rejected: bearerOf(config) });
        if (token && token.session === config._authSession)
          return api(config);
      } else {
        sessionGone();
      }
    }

    const attempt = config._retryCount ?? 0;
    if (attempt < MAX_RETRIES && isRetryable(error, config)) {
      config._retryCount = attempt + 1;
      await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt);
      return api(config);
    }
  }
  throw toApiError(error);
});

/* --------------------------------- Helpers --------------------------------- */

type Query = Record<string, string | number | boolean | undefined | null>;

/** Drops empty values so the server's defaults apply. */
function clean(query?: Query) {
  if (!query) return undefined;
  return Object.fromEntries(
    Object.entries(query).filter(
      ([, value]) => value !== undefined && value !== null && value !== "",
    ),
  );
}

export async function get<T>(
  url: string,
  query?: Query,
  config?: AxiosRequestConfig,
): Promise<T> {
  const { data } = await api.get<ApiEnvelope<T>>(url, {
    ...config,
    params: clean(query),
  });
  return data.data;
}

export async function getPage<T>(url: string, query?: Query): Promise<Paged<T>> {
  const { data } = await api.get<ApiEnvelope<T[]>>(url, {
    params: clean(query),
  });
  return {
    items: data.data,
    meta: data.meta ?? {
      page: 1,
      limit: data.data.length,
      total: data.data.length,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
    },
  };
}

async function send<T>(
  method: "post" | "put" | "patch" | "delete",
  url: string,
  body?: unknown,
  config?: AxiosRequestConfig,
): Promise<T> {
  const { data, status } = await api.request<ApiEnvelope<T>>({
    ...config,
    method,
    url,
    data: body,
  });
  if (status === 204) return undefined as T;
  return data.data;
}

export const post = <T>(url: string, body?: unknown, config?: AxiosRequestConfig) =>
  send<T>("post", url, body ?? {}, config);
export const put = <T>(url: string, body?: unknown) => send<T>("put", url, body);
export const patch = <T>(url: string, body?: unknown) =>
  send<T>("patch", url, body);
export const del = <T>(url: string, body?: unknown) =>
  send<T>("delete", url, body);

export const path = (strings: TemplateStringsArray, ...ids: string[]) =>
  strings.reduce(
    (out, part, i) => out + part + (i < ids.length ? encodeURIComponent(ids[i]) : ""),
    "",
  );
