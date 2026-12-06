const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function secureApiUrl(raw: string): string {
  const url = new URL(raw);
  if (url.protocol !== "https:" && !LOOPBACK.has(url.hostname))
    throw new Error(
      "NEXT_PUBLIC_API_URL must use https:// unless it is localhost",
    );
  return raw.replace(/\/+$/, "");
}

export const API_URL = secureApiUrl(
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000",
);
export const API_BASE_URL = `${API_URL}/api/v1`;

const NGROK_HOST = /\.ngrok(-free)?\.(app|dev|io)$/;

/**
 * Headers on every API request. Behind a free ngrok tunnel (development),
 * ngrok answers browsers with a warning page (200, no CORS headers) unless
 * this header is sent. The server allows it in CORS.
 */
export const BASE_HEADERS: Record<string, string> = {
  Accept: "application/json",
  ...(NGROK_HOST.test(new URL(API_URL).hostname) && {
    "ngrok-skip-browser-warning": "true",
  }),
};

export const REQUEST_TIMEOUT_MS = 15_000;
/** Refresh the access token when it has less than this left. */
export const ACCESS_TOKEN_MIN_TTL_MS = 30_000;
export const MAX_RETRIES = 2;
export const RETRY_BASE_DELAY_MS = 400;

export const HEADERS = {
  authorization: "Authorization",
  requestId: "X-Request-Id",
} as const;

/** Stable id for this browser, sent as the sign-in device. Not a secret. */
export const DEVICE_KEY = "moyo-admin:device";
/** The refresh token, kept for this tab only (see README). */
export const REFRESH_KEY = "moyo-admin:refresh";
