import path from "node:path";

try {
  process.loadEnvFile(path.join(__dirname, "..", ".env.local"));
} catch {}

const env = (name: string): string => (process.env[name] ?? "").trim();

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function secureApiUrl(raw: string): string {
  const url = new URL(raw);
  if (url.protocol !== "https:" && !LOOPBACK.has(url.hostname))
    throw new Error(
      "MOYO_API_URL must use https:// unless it is localhost",
    );
  return raw.replace(/\/+$/, "");
}

export const API_URL = secureApiUrl(
  env("MOYO_API_URL") || "http://localhost:4000",
);

export const GOOGLE_CLIENT_ID = env("MOYO_GOOGLE_CLIENT_ID");

export const PASSKEY_PAGE_URL =
  env("MOYO_PASSKEY_PAGE_URL") || "https://swiftgoma.com/passkey/";

export const TURNSTILE_SITE_KEY = env("MOYO_TURNSTILE_SITE_KEY");
export const TURNSTILE_PAGE_URL =
  env("MOYO_TURNSTILE_PAGE_URL") || "https://swiftgoma.com/turnstile/";
