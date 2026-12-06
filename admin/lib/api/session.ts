"use client";

import axios from "axios";
import {
  ACCESS_TOKEN_MIN_TTL_MS,
  API_BASE_URL,
  BASE_HEADERS,
  DEVICE_KEY,
  REFRESH_KEY,
  REQUEST_TIMEOUT_MS,
} from "./config";
import { toApiError } from "./errors";
import type { ApiEnvelope, Device, Tokens } from "./types";

/**
 * Token handling for the browser (see README, "Tokens").
 *
 * - The access token (10 minutes) lives only in this tab's memory.
 * - The refresh token is in localStorage so every tab shares one session:
 *   the server keeps one session per device, and this browser is one device.
 * - Refreshes run under a Web Lock and re-read the token inside it, so two
 *   tabs never send the same refresh token (the server would treat that as
 *   theft and revoke the session).
 * - After IDLE_LIMIT_MS without activity the session is signed out and the
 *   refresh token revoked on the server.
 */

export const IDLE_LIMIT_MS = 60 * 60 * 1000;
const ACTIVE_KEY = "moyo-admin:active";
const LOCK = "moyo-admin:refresh";

export type AccessToken = { token: string; session: number };
export type SessionState = "signedIn" | "signedOut";
type Listener = (state: SessionState) => void;

/** No interceptors: used for refresh and logout only. */
const bare = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: BASE_HEADERS,
});

let access: { token: string; expiresAt: number } | null = null;
let generation = 0;
let refreshing: Promise<AccessToken | null> | null = null;
const listeners = new Set<Listener>();

const hasWindow = () => typeof window !== "undefined";

function readRefresh(): string | null {
  return hasWindow() ? window.localStorage.getItem(REFRESH_KEY) : null;
}

function emit(state: SessionState) {
  for (const listener of listeners) listener(state);
}

export function onSessionChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function hasSession(): boolean {
  return readRefresh() !== null;
}

/* ------------------------------ Device and idle ---------------------------- */

function browserName(ua: string): string {
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\//.test(ua)) return "Opera";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Browser";
}

function osName(ua: string): string {
  if (/Windows/.test(ua)) return "Windows";
  if (/Mac OS X|Macintosh/.test(ua)) return "macOS";
  if (/Android/.test(ua)) return "Android";
  if (/iPhone|iPad/.test(ua)) return "iOS";
  if (/Linux/.test(ua)) return "Linux";
  return "";
}

export function currentDevice(): Device {
  let id = window.localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    window.localStorage.setItem(DEVICE_KEY, id);
  }
  const ua = navigator.userAgent;
  const os = osName(ua);
  return {
    id,
    name: `Moyo Admin · ${browserName(ua)}${os ? ` on ${os}` : ""}`,
    platform: "web",
  };
}

let lastMark = 0;
/** Called on user activity and API calls; throttled. */
export function markActive() {
  if (!hasWindow()) return;
  const now = Date.now();
  if (now - lastMark < 30_000) return;
  lastMark = now;
  window.localStorage.setItem(ACTIVE_KEY, String(now));
}

function idleTooLong(): boolean {
  const last = Number(window.localStorage.getItem(ACTIVE_KEY) ?? 0);
  return !last || Date.now() - last > IDLE_LIMIT_MS;
}

/* --------------------------------- Lifecycle -------------------------------- */

function apply(tokens: Tokens) {
  access = {
    token: tokens.accessToken,
    expiresAt: Date.now() + tokens.accessTokenExpiresIn * 1000,
  };
  window.localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
}

/** After a sign-in: keep the tokens and tell the app. */
export function startSession(tokens: Tokens) {
  generation += 1;
  lastMark = 0;
  markActive();
  apply(tokens);
  emit("signedIn");
}

function dropLocal() {
  generation += 1;
  access = null;
  if (hasWindow()) window.localStorage.removeItem(REFRESH_KEY);
}

/** Signs out here and revokes the refresh token on the server (best effort). */
export async function endSession() {
  const refreshToken = readRefresh();
  dropLocal();
  emit("signedOut");
  if (refreshToken) {
    await bare.post("/auth/logout", { refreshToken }).catch(() => undefined);
  }
}

/** The server refused the session (revoked, expired, suspended). */
export function sessionGone() {
  if (!access && !readRefresh()) return;
  dropLocal();
  emit("signedOut");
}

async function withLock<T>(run: () => Promise<T>): Promise<T> {
  if (hasWindow() && "locks" in navigator && navigator.locks) {
    return (await navigator.locks.request(LOCK, run)) as T;
  }
  return await run();
}

async function refreshNow(): Promise<AccessToken | null> {
  const started = generation;
  return await withLock(async () => {
    if (started !== generation) return null;
    if (idleTooLong()) {
      await endSession();
      return null;
    }
    const refreshToken = readRefresh();
    if (!refreshToken) {
      sessionGone();
      return null;
    }
    try {
      const { data } = await bare.post<ApiEnvelope<{ tokens: Tokens }>>(
        "/auth/refresh",
        { refreshToken },
      );
      if (started !== generation) return null;
      apply(data.data.tokens);
      return { token: data.data.tokens.accessToken, session: generation };
    } catch (err) {
      const error = toApiError(err);
      if (error.status === 401 || error.status === 422) {
        sessionGone();
        return null;
      }
      throw error;
    }
  });
}

/**
 * A valid access token, refreshing it when it's missing, about to expire or
 * was just refused (`rejected`). Refreshes in this tab are serialised.
 */
export async function getAccessToken({
  rejected,
}: { rejected?: string } = {}): Promise<AccessToken | null> {
  if (
    access &&
    access.token !== rejected &&
    access.expiresAt - Date.now() > ACCESS_TOKEN_MIN_TTL_MS
  ) {
    return { token: access.token, session: generation };
  }
  refreshing ??= refreshNow().finally(() => {
    refreshing = null;
  });
  return await refreshing;
}

/** Keeps every tab of this browser on the same session. */
export function watchOtherTabs(): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== REFRESH_KEY) return;
    if (event.newValue === null) {
      if (access) {
        dropLocal();
        emit("signedOut");
      }
    } else if (event.oldValue === null) {
      // Signed in from another tab.
      generation += 1;
      access = null;
      emit("signedIn");
    }
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

/** Signs out when the console sat unused for too long. */
export function watchIdle(): () => void {
  const onActivity = () => markActive();
  const events = ["pointerdown", "keydown"] as const;
  for (const name of events) window.addEventListener(name, onActivity);
  const timer = window.setInterval(() => {
    if (hasSession() && idleTooLong()) void endSession();
  }, 60_000);
  return () => {
    for (const name of events) window.removeEventListener(name, onActivity);
    window.clearInterval(timer);
  };
}
