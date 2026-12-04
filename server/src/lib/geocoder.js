const { createHash } = require("node:crypto");
const env = require("../config/env");
const { getRedis } = require("./redis");
const logger = require("./logger").child({ module: "geocoder" });

// Nominatim's usage policy: at most 1 request per second, a User-Agent that
// names the app, cache the results, no autocomplete. Lookups only run when a
// user saves a location, never in the background.
// https://operations.osmfoundation.org/policies/nominatim/
const MIN_INTERVAL_MS = 1100;
const TIMEOUT_MS = 5000;
const FOUND_TTL_SECONDS = 30 * 24 * 60 * 60;
const MISS_TTL_SECONDS = 24 * 60 * 60;
const CACHE_PREFIX = "geocode:v1:";

let queue = Promise.resolve();
let lastRequestAt = 0;

/** Runs requests one after another, at most one per MIN_INTERVAL_MS. */
function throttled(task) {
  const run = queue.then(async () => {
    const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
    return task();
  });
  queue = run.catch(() => undefined);
  return run;
}

async function search(params) {
  const url = new URL("/search", env.GEOCODER_URL);
  url.search = new URLSearchParams({
    ...params,
    format: "jsonv2",
    limit: "1",
  }).toString();

  return await throttled(async () => {
    const res = await fetch(url, {
      headers: {
        "User-Agent": env.GEOCODER_USER_AGENT,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Geocoder answered ${res.status}`);
    const [first] = await res.json();
    const latitude = Number(first?.lat);
    const longitude = Number(first?.lon);
    return Number.isFinite(latitude) && Number.isFinite(longitude)
      ? { latitude, longitude }
      : null;
  });
}

async function cached(key, lookup) {
  const redis = getRedis();
  const cacheKey =
    CACHE_PREFIX + createHash("sha256").update(key).digest("hex");
  if (redis) {
    const hit = await redis.get(cacheKey).catch(() => null);
    if (hit) return JSON.parse(hit);
  }
  const value = await lookup();
  if (redis) {
    await redis
      .set(
        cacheKey,
        JSON.stringify(value),
        "EX",
        value ? FOUND_TTL_SECONDS : MISS_TTL_SECONDS,
      )
      .catch(() => undefined);
  }
  return value;
}

/**
 * Finds coordinates for an address. Tries the street address first, then
 * only the city (its centre). Best effort: returns null when the lookup is
 * off, finds nothing or fails, and never throws.
 *
 * @returns {Promise<{ latitude: number, longitude: number, precision: "ADDRESS" | "CITY" } | null>}
 */
async function geocode({ address, city, country }) {
  if (!env.GEOCODER_URL || !city || !country) return null;
  const countrycodes = country.toLowerCase();

  try {
    if (address) {
      const found = await cached(
        `address|${countrycodes}|${city}|${address}`.toLowerCase(),
        () => search({ street: address, city, countrycodes }),
      );
      if (found) return { ...found, precision: "ADDRESS" };
    }
    const found = await cached(
      `city|${countrycodes}|${city}`.toLowerCase(),
      () => search({ city, countrycodes }),
    );
    return found ? { ...found, precision: "CITY" } : null;
  } catch (err) {
    logger.warn({ err }, "Address lookup failed");
    return null;
  }
}

module.exports = { geocode };
