const { createHmac, timingSafeEqual } = require("node:crypto");
const authConfig = require("../auth/auth.config");
const config = require("./marketing.config");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const sign = (userId) =>
  createHmac("sha256", config.unsubscribeSecret())
    .update(`unsubscribe:${userId}`)
    .digest("base64url");

const unsubscribeToken = (userId) => `${userId}.${sign(userId)}`;

function readUnsubscribeToken(token) {
  const [userId, mac, extra] = String(token).split(".");
  if (extra !== undefined || !mac || !UUID.test(userId ?? "")) return null;
  const expected = Buffer.from(sign(userId));
  const given = Buffer.from(mac);
  return given.length === expected.length && timingSafeEqual(given, expected)
    ? userId
    : null;
}

const unsubscribeUrl = (userId) =>
  `${config.publicApiUrl()}/api/v1/email/unsubscribe/${unsubscribeToken(userId)}`;

const hashEmail = (email) =>
  createHmac("sha256", authConfig.otpPepper())
    .update(`email:${String(email).trim().toLowerCase()}`)
    .digest("hex");

module.exports = {
  unsubscribeToken,
  readUnsubscribeToken,
  unsubscribeUrl,
  hashEmail,
};
