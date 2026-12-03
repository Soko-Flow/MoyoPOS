import path from "node:path";

// In development, read client/.env.local (Next only loads it for the renderer).
// The packaged app has no such file, so this is skipped there.
try {
  process.loadEnvFile(path.join(__dirname, "..", ".env.local"));
} catch {
  // no .env.local: use the real environment and the defaults below
}

/** An environment value without stray spaces or Windows line endings ("" when unset). */
const env = (name: string): string => (process.env[name] ?? "").trim();

export const API_URL = (
  env("MARKETFLOW_API_URL") || "http://localhost:4000"
).replace(/\/+$/, "");

// The OAuth client of type "Desktop app" (the same one the API uses). Not a secret.
export const GOOGLE_CLIENT_ID = env("MARKETFLOW_GOOGLE_CLIENT_ID");

// The page that runs WebAuthn in the system browser (swiftgoma-site, PASSKEY_ORIGINS on the API).
export const PASSKEY_PAGE_URL =
  env("MARKETFLOW_PASSKEY_PAGE_URL") || "https://swiftgoma.com/passkey/";

// Cloudflare Turnstile site key (public) and the page that renders the widget.
export const TURNSTILE_SITE_KEY = env("MARKETFLOW_TURNSTILE_SITE_KEY");
export const TURNSTILE_PAGE_URL =
  env("MARKETFLOW_TURNSTILE_PAGE_URL") || "https://swiftgoma.com/turnstile/";

