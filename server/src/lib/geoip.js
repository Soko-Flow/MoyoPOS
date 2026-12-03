const fs = require("node:fs");
const env = require("../config/env");
const logger = require("./logger").child({ module: "geoip" });

const UNKNOWN = Object.freeze({ country: null, countryCode: null, city: null });

let reader = null;
let attempted = false;

function loadGeoip() {
  if (attempted) return reader;
  attempted = true;
  if (!env.GEOIP_DB_PATH) return null;

  try {
    const { Reader } = require("@maxmind/geoip2-node");
    reader = Reader.openBuffer(fs.readFileSync(env.GEOIP_DB_PATH));
    logger.info("GeoIP database loaded");
  } catch (err) {
    logger.warn({ err }, "GeoIP database unavailable, locations disabled");
  }
  return reader;
}

function lookupIp(ip) {
  const db = loadGeoip();
  if (!db || !ip) return UNKNOWN;

  const address = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  try {
    const res = db.city(address);
    return {
      country: res.country?.names?.en ?? null,
      countryCode: res.country?.isoCode ?? null,
      city: res.city?.names?.en ?? null,
    };
  } catch {
    return UNKNOWN;
  }
}

module.exports = { loadGeoip, lookupIp };
