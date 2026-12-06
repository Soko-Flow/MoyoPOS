"use client";

import { useEffect, useSyncExternalStore } from "react";
import axios from "axios";
import {
  API_BASE_URL,
  BASE_HEADERS,
  HEADERS,
  REQUEST_TIMEOUT_MS,
} from "@/lib/api/constants";
import { toApiError } from "@/lib/api/errors";
import type { MfaMethod } from "@/lib/api/types";

/**
 * The website's own sign-in, separate from the desktop app (which keeps its
 * tokens in Electron). Staff often use the business's shared PCs, so the
 * refresh token lives in sessionStorage: closing the tab signs them out.
 * The access token stays in memory only.
 */

const SESSION_KEY = "moyo.web.session";
const DEVICE_KEY = "moyo.web.device";
const MIN_TTL_MS = 30_000;

export type WebSessionState = "loading" | "signedIn" | "signedOut";

type Tokens = {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
};

export type WebSignInResult =
  | { status: "signedIn" }
  | {
      status: "mfaRequired";
      mfaToken: string;
      methods: MfaMethod[];
      emailCodeSent: boolean;
    };

let access: { token: string; expiresAt: number } | null = null;
let refreshing: Promise<string | null> | null = null;
let state: WebSessionState = "loading";
const listeners = new Set<() => void>();

const bare = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: BASE_HEADERS,
});

function setState(next: WebSessionState) {
  if (state === next) return;
  state = next;
  for (const listener of listeners) listener();
}

function storedRefreshToken(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function store(tokens: Tokens) {
  access = {
    token: tokens.accessToken,
    expiresAt: Date.now() + tokens.accessTokenExpiresIn * 1000,
  };
  try {
    sessionStorage.setItem(SESSION_KEY, tokens.refreshToken);
  } catch {
    // Private mode: the session lasts until the page reloads.
  }
  setState("signedIn");
}

export function clearWebSession() {
  access = null;
  refreshing = null;
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing stored.
  }
  setState("signedOut");
}

/** A stable id for this browser, so sessions show one device per browser. */
function device() {
  let id: string | null = null;
  try {
    id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
  } catch {
    id = crypto.randomUUID();
  }
  return { id, name: browserName(), platform: "web" as const };
}

function browserName() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad/.test(ua)
        ? "iOS"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  return os ? `${browser} on ${os}` : browser;
}

const requestId = () => ({ [HEADERS.requestId]: crypto.randomUUID() });

async function refresh(): Promise<string | null> {
  const refreshToken = storedRefreshToken();
  if (!refreshToken) {
    clearWebSession();
    return null;
  }
  try {
    const res = await bare.post<{ data: { tokens: Tokens } }>(
      "/auth/refresh",
      { refreshToken },
      { headers: requestId() },
    );
    store(res.data.data.tokens);
    return access!.token;
  } catch (error) {
    const apiError = toApiError(error);
    // Only a refused token ends the session; a network error keeps it.
    if (apiError.status === 401 || apiError.status === 422) clearWebSession();
    else if (state === "loading") setState("signedOut");
    throw apiError;
  }
}

/** A valid access token, refreshing it once at a time; null when signed out. */
export async function getWebAccessToken({
  force = false,
}: { force?: boolean } = {}): Promise<string | null> {
  if (!force && access && access.expiresAt - Date.now() > MIN_TTL_MS) {
    return access.token;
  }
  const request = (refreshing ??= refresh().finally(() => {
    if (refreshing === request) refreshing = null;
  }));
  return await request;
}

/** Restores the session after a page load (once per tab). */
export async function restoreWebSession(): Promise<void> {
  if (state !== "loading") return;
  if (!storedRefreshToken()) {
    setState("signedOut");
    return;
  }
  await getWebAccessToken().catch(() => undefined);
}

function finishSignIn(data: {
  tokens?: Tokens;
  mfaRequired?: boolean;
  mfaToken?: string;
  methods?: MfaMethod[];
  emailCodeSent?: boolean;
}): WebSignInResult {
  if (data.mfaRequired) {
    return {
      status: "mfaRequired",
      mfaToken: data.mfaToken!,
      methods: data.methods ?? [],
      emailCodeSent: Boolean(data.emailCodeSent),
    };
  }
  store(data.tokens!);
  return { status: "signedIn" };
}

export async function webSignIn(
  email: string,
  password: string,
): Promise<WebSignInResult> {
  try {
    const res = await bare.post(
      "/auth/login",
      { email, password, device: device() },
      { headers: requestId() },
    );
    return finishSignIn(res.data.data);
  } catch (error) {
    throw toApiError(error);
  }
}

export async function webVerifyMfa(
  mfaToken: string,
  method: MfaMethod,
  code: string,
): Promise<WebSignInResult> {
  try {
    const res = await bare.post(
      "/auth/mfa/challenge/verify",
      { mfaToken, method, code, device: device() },
      { headers: requestId() },
    );
    return finishSignIn(res.data.data);
  } catch (error) {
    throw toApiError(error);
  }
}

export async function webSendMfaEmail(mfaToken: string): Promise<void> {
  try {
    await bare.post(
      "/auth/mfa/challenge/email",
      { mfaToken },
      { headers: requestId() },
    );
  } catch (error) {
    throw toApiError(error);
  }
}

export async function webSignOut(): Promise<void> {
  const refreshToken = storedRefreshToken();
  clearWebSession();
  if (!refreshToken) return;
  await bare
    .post("/auth/logout", { refreshToken }, { headers: requestId() })
    .catch(() => undefined);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The website session state; starts the restore on first use. */
export function useWebSession(): WebSessionState {
  const current = useSyncExternalStore(
    subscribe,
    () => state,
    () => "loading" as const,
  );
  useEffect(() => {
    void restoreWebSession();
  }, []);
  return current;
}
